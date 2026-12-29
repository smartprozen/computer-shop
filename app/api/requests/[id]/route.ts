import { z } from 'zod';
import { logAudit } from '@/lib/audit';
import { can, getAuthFromRequest, verifyCsrf } from '@/lib/auth';
import { REQUEST_STATUSES, logActivity, nextCustomerCode } from '@/lib/crm';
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

const patchSchema = z.object({
  status: z.enum(REQUEST_STATUSES).optional(),
  customerId: z.number().int().positive().nullable().optional(),
  createCustomer: z.boolean().optional().default(false),
});

type RequestRow = {
  id: number;
  token: string;
  customer_id: number | null;
  service_id: number | null;
  name: string;
  phone: string;
  email: string;
  message: string;
  status: string;
};

export async function PATCH(req: Request, { params }: Params) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed.', 403);
  const { id: rawId } = await params;
  const id = parseId(rawId);
  if (!id) return jsonFail('Invalid request id.', 400);
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'requests:write')) return jsonFail('Forbidden.', 403);

  const row = db.prepare('SELECT * FROM service_requests WHERE id = ?').get(id) as RequestRow | undefined;
  if (!row) return jsonFail('আবেদন পাওয়া যায়নি। / Request not found.', 404);

  const parsed = patchSchema.safeParse(await readJson(req));
  if (!parsed.success) {
    return jsonFail(parsed.error.issues[0]?.message ?? 'Invalid input', 400, { code: 'invalid_input' });
  }
  const body = parsed.data;
  if (body.status === undefined && body.customerId === undefined && !body.createCustomer) {
    return jsonFail('No changes sent.', 400, { code: 'no_changes' });
  }

  if (body.customerId) {
    const exists = db.prepare('SELECT id FROM customers WHERE id = ?').get(body.customerId);
    if (!exists) return jsonFail('গ্রাহক পাওয়া যায়নি। / Customer not found.', 400, { code: 'invalid_customer' });
  }

  let customerId: number | null | undefined = body.customerId;
  let createdCustomerCode: string | null = null;

  db.transaction(() => {
    if (body.createCustomer && !row.customer_id && !body.customerId) {
      const code = nextCustomerCode(db);
      const info = db
        .prepare(
          `INSERT INTO customers
            (code, name, phone, email, service_id, status, priority, notes, assigned_to, created_by, user_id)
           VALUES (?, ?, ?, ?, ?, 'PENDING', 'normal', ?, ?, ?, NULL)`
        )
        .run(
          code,
          row.name,
          row.phone,
          row.email,
          row.service_id,
          `আবেদন #${row.id} (${row.token}) থেকে তৈরি`,
          auth.user.id,
          auth.user.id
        );
      customerId = Number(info.lastInsertRowid);
      createdCustomerCode = code;
      logActivity(db, customerId, auth.user.id, 'created', `আবেদন #${row.id} থেকে গ্রাহক তৈরি (${code})`);
    }

    const sets: string[] = [];
    const values: unknown[] = [];
    if (body.status !== undefined) {
      sets.push('status = ?');
      values.push(body.status);
    }
    if (customerId !== undefined) {
      sets.push('customer_id = ?');
      values.push(customerId);
    }
    if (sets.length > 0) {
      sets.push('updated_at = ?');
      values.push(nowIso(), id);
      db.prepare(`UPDATE service_requests SET ${sets.join(', ')} WHERE id = ?`).run(...values);
    }
    if (customerId && body.customerId === undefined && body.createCustomer) {
      logActivity(db, customerId, auth.user.id, 'request.link', `আবেদন #${row.id} যুক্ত হয়েছে`);
    }
  })();

  logAudit(db, getRequestContext(req), {
    actorUserId: auth.user.id,
    actorLabel: auth.user.username,
    action: 'request.update',
    entityType: 'service_request',
    entityId: id,
    meta: {
      from: row.status,
      to: body.status ?? row.status,
      customerId: customerId ?? row.customer_id,
      createdCustomerCode,
    },
  });

  const updated = db
    .prepare(
      `SELECT r.*, s.name_bn AS service_bn, s.name_en AS service_en
       FROM service_requests r LEFT JOIN services s ON s.id = r.service_id WHERE r.id = ?`
    )
    .get(id);
  return jsonOk({ ok: true, request: updated, createdCustomerCode });
}
