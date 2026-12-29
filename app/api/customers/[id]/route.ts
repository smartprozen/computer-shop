import { z } from 'zod';
import { logAudit } from '@/lib/audit';
import { can, getAuthFromRequest, verifyCsrf } from '@/lib/auth';
import {
  CUSTOMER_STATUSES,
  linkState,
  logActivity,
  type CustomerRow,
  type CustomerStatus,
  type VaultLinkRow,
} from '@/lib/crm';
import { getDb, nowIso } from '@/lib/db';
import { jsonFail, jsonOk, readJson } from '@/lib/http';
import { getRequestContext } from '@/lib/security';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

function parseId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function loadCustomer(id: number): CustomerRow | undefined {
  return getDb().prepare('SELECT * FROM customers WHERE id = ?').get(id) as CustomerRow | undefined;
}

export async function GET(req: Request, { params }: Params) {
  const { id: rawId } = await params;
  const id = parseId(rawId);
  if (!id) return jsonFail('Invalid customer id.', 400);
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'customers:read')) return jsonFail('Forbidden.', 403);

  const customer = loadCustomer(id);
  if (!customer) return jsonFail('গ্রাহক পাওয়া যায়নি। / Customer not found.', 404);
  if (auth.user.role === 'CUSTOMER' && customer.user_id !== auth.user.id) {
    return jsonFail('Forbidden.', 403);
  }

  const canFiles = can(auth, 'files:manage');
  const links = canFiles
    ? (db
        .prepare('SELECT * FROM vault_links WHERE customer_id = ? ORDER BY id DESC')
        .all(id) as VaultLinkRow[]).map((l) => ({ ...l, state: linkState(l) }))
    : [];

  const activity = db
    .prepare(
      `SELECT a.id, a.action, a.detail, a.created_at, u.username AS actor_username
       FROM activity_log a LEFT JOIN users u ON u.id = a.actor_user_id
       WHERE a.customer_id = ? ORDER BY a.id DESC LIMIT 100`
    )
    .all(id);

  return jsonOk({ ok: true, customer, links, activity });
}

const patchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().regex(/^[0-9+\-\s]{6,20}$/, 'সঠিক মোবাইল নম্বর দিন।').optional(),
  altPhone: z.string().trim().max(30).optional(),
  idRefType: z.enum(['NID', 'BRC', 'PASSPORT', 'NONE']).optional(),
  idRefNumber: z.string().trim().max(60).optional(),
  email: z.union([z.literal(''), z.string().trim().email('সঠিক ইমেইল দিন।').max(120)]).optional(),
  address: z.string().trim().max(300).optional(),
  serviceId: z.number().int().positive().nullable().optional(),
  status: z.enum(CUSTOMER_STATUSES).optional(),
  priority: z.enum(['normal', 'urgent']).optional(),
  feeCharged: z.number().min(0).max(10000000).optional(),
  notes: z.string().trim().max(2000).optional(),
  assignedTo: z.number().int().positive().nullable().optional(),
});

export async function PATCH(req: Request, { params }: Params) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed.', 403);
  const { id: rawId } = await params;
  const id = parseId(rawId);
  if (!id) return jsonFail('Invalid customer id.', 400);
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'customers:write')) return jsonFail('Forbidden.', 403);

  const customer = loadCustomer(id);
  if (!customer) return jsonFail('গ্রাহক পাওয়া যায়নি। / Customer not found.', 404);

  const parsed = patchSchema.safeParse(await readJson(req));
  if (!parsed.success) {
    return jsonFail(parsed.error.issues[0]?.message ?? 'Invalid input', 400, { code: 'invalid_input' });
  }
  const body = parsed.data;

  if (body.serviceId) {
    const svc = db.prepare('SELECT id FROM services WHERE id = ?').get(body.serviceId);
    if (!svc) return jsonFail('নির্বাচিত সেবা পাওয়া যায়নি। / Service not found.', 400, { code: 'invalid_service' });
  }
  if (body.assignedTo) {
    const staff = db
      .prepare("SELECT id FROM users WHERE id = ? AND is_active = 1 AND role != 'CUSTOMER'")
      .get(body.assignedTo);
    if (!staff) return jsonFail('নির্বাচিত কর্মী পাওয়া যায়নি। / Staff member not found.', 400, { code: 'invalid_assignee' });
  }

  const columns: Record<string, string> = {
    name: 'name',
    phone: 'phone',
    altPhone: 'alt_phone',
    idRefType: 'id_ref_type',
    idRefNumber: 'id_ref_number',
    email: 'email',
    address: 'address',
    serviceId: 'service_id',
    status: 'status',
    priority: 'priority',
    feeCharged: 'fee_charged',
    notes: 'notes',
    assignedTo: 'assigned_to',
  };

  const sets: string[] = [];
  const values: unknown[] = [];
  const changed: string[] = [];
  for (const [key, col] of Object.entries(columns)) {
    if (body[key as keyof typeof body] !== undefined) {
      sets.push(`${col} = ?`);
      values.push(body[key as keyof typeof body]);
      changed.push(key);
    }
  }
  if (sets.length === 0) return jsonFail('No changes sent.', 400, { code: 'no_changes' });

  const prevStatus = customer.status;
  db.transaction(() => {
    db.prepare(`UPDATE customers SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`).run(...values, nowIso(), id);
    if (body.status && body.status !== prevStatus) {
      logActivity(db, id, auth.user.id, 'status', `${prevStatus} → ${body.status}`);
    } else {
      logActivity(db, id, auth.user.id, 'updated', `তথ্য হালনাগাদ: ${changed.join(', ')}`);
    }
  })();

  const ctx = getRequestContext(req);
  logAudit(db, ctx, {
    actorUserId: auth.user.id,
    actorLabel: auth.user.username,
    action: body.status && body.status !== prevStatus ? 'customer.status' : 'customer.update',
    entityType: 'customer',
    entityId: id,
    meta: { code: customer.code, changed, ...(body.status ? { from: prevStatus, to: body.status as CustomerStatus } : {}) },
  });

  const updated = db
    .prepare(
      `SELECT c.*, s.name_bn AS service_bn, s.name_en AS service_en
       FROM customers c LEFT JOIN services s ON s.id = c.service_id WHERE c.id = ?`
    )
    .get(id);
  return jsonOk({ ok: true, customer: updated });
}

export async function DELETE(req: Request, { params }: Params) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed.', 403);
  const { id: rawId } = await params;
  const id = parseId(rawId);
  if (!id) return jsonFail('Invalid customer id.', 400);
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'customers:write')) return jsonFail('Forbidden.', 403);

  const customer = loadCustomer(id);
  if (!customer) return jsonFail('গ্রাহক পাওয়া যায়নি। / Customer not found.', 404);

  db.prepare('DELETE FROM customers WHERE id = ?').run(id);
  logAudit(db, getRequestContext(req), {
    actorUserId: auth.user.id,
    actorLabel: auth.user.username,
    action: 'customer.delete',
    entityType: 'customer',
    entityId: id,
    meta: { code: customer.code, name: customer.name },
  });
  return jsonOk({ ok: true });
}
