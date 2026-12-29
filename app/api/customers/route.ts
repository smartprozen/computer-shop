import { z } from 'zod';
import { logAudit } from '@/lib/audit';
import { can, getAuthFromRequest, verifyCsrf } from '@/lib/auth';
import { likePattern, logActivity, nextCustomerCode } from '@/lib/crm';
import { getDb } from '@/lib/db';
import { jsonFail, jsonOk, readJson } from '@/lib/http';
import { getRequestContext } from '@/lib/security';

export const dynamic = 'force-dynamic';

const createSchema = z.object({
  name: z.string().trim().min(1, 'নাম দিন।').max(120, 'নাম অনেক বড়।'),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{6,20}$/, 'সঠিক মোবাইল নম্বর দিন।'),
  altPhone: z.string().trim().max(30).optional().default(''),
  idRefType: z.enum(['NID', 'BRC', 'PASSPORT', 'NONE']).optional().default('NONE'),
  idRefNumber: z.string().trim().max(60).optional().default(''),
  email: z.union([z.literal(''), z.string().trim().email('সঠিক ইমেইল দিন।').max(120)]).optional().default(''),
  address: z.string().trim().max(300).optional().default(''),
  serviceId: z.number().int().positive().nullable().optional(),
  priority: z.enum(['normal', 'urgent']).optional().default('normal'),
  feeCharged: z.number().min(0).max(10000000).optional().default(0),
  notes: z.string().trim().max(2000).optional().default(''),
  assignedTo: z.number().int().positive().nullable().optional(),
});

export async function GET(req: Request) {
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'customers:read')) return jsonFail('Forbidden.', 403);

  const url = new URL(req.url);
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
  const status = url.searchParams.get('status') ?? '';
  const serviceId = url.searchParams.get('serviceId') ?? '';
  const assignedTo = url.searchParams.get('assignedTo') ?? '';
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? 50) || 50, 1), 200);
  const offset = Math.max(Number(url.searchParams.get('offset') ?? 0) || 0, 0);

  const where: string[] = [];
  const params: unknown[] = [];

  // CUSTOMER role: only own linked records.
  if (auth.user.role === 'CUSTOMER') {
    where.push('c.user_id = ?');
    params.push(auth.user.id);
  }
  if (q) {
    where.push(
      "(c.name LIKE ? ESCAPE '\\' OR c.phone LIKE ? ESCAPE '\\' OR c.code LIKE ? ESCAPE '\\' OR c.email LIKE ? ESCAPE '\\')"
    );
    const p = likePattern(q);
    params.push(p, p, p, p);
  }
  if (status && ['PENDING', 'PROCESSING', 'COMPLETED', 'DELIVERED'].includes(status)) {
    where.push('c.status = ?');
    params.push(status);
  }
  if (serviceId && /^\d+$/.test(serviceId)) {
    where.push('c.service_id = ?');
    params.push(Number(serviceId));
  }
  if (assignedTo && /^\d+$/.test(assignedTo)) {
    where.push('c.assigned_to = ?');
    params.push(Number(assignedTo));
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = (
    db.prepare(`SELECT COUNT(*) AS c FROM customers c ${whereSql}`).get(...params) as { c: number }
  ).c;
  const customers = db
    .prepare(
      `SELECT c.*, s.name_bn AS service_bn, s.name_en AS service_en,
              u.full_name AS assigned_name, u.username AS assigned_username,
              (SELECT COUNT(*) FROM vault_links v WHERE v.customer_id = c.id) AS link_count
       FROM customers c
       LEFT JOIN services s ON s.id = c.service_id
       LEFT JOIN users u ON u.id = c.assigned_to
       ${whereSql}
       ORDER BY c.id DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  return jsonOk({ ok: true, customers, total, limit, offset });
}

export async function POST(req: Request) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed.', 403);
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'customers:write')) return jsonFail('Forbidden.', 403);

  const parsed = createSchema.safeParse(await readJson(req));
  if (!parsed.success) {
    return jsonFail(parsed.error.issues[0]?.message ?? 'Invalid input', 400, { code: 'invalid_input' });
  }
  const body = parsed.data;
  const ctx = getRequestContext(req);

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

  const id = db.transaction(() => {
    const code = nextCustomerCode(db);
    const info = db
      .prepare(
        `INSERT INTO customers
          (code, name, phone, alt_phone, id_ref_type, id_ref_number, email, address, service_id,
           status, priority, fee_charged, notes, assigned_to, created_by, user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?, ?, ?)`
      )
      .run(
        code,
        body.name,
        body.phone,
        body.altPhone,
        body.idRefType,
        body.idRefNumber,
        body.email,
        body.address,
        body.serviceId ?? null,
        body.priority,
        body.feeCharged,
        body.notes,
        body.assignedTo ?? auth.user.id,
        auth.user.id,
        null
      );
    const newId = Number(info.lastInsertRowid);
    logActivity(db, newId, auth.user.id, 'created', `গ্রাহক তৈরি হয়েছে (${code})`);
    return newId;
  })();

  const row = db.prepare('SELECT * FROM customers WHERE id = ?').get(id) as { code: string };
  logAudit(db, ctx, {
    actorUserId: auth.user.id,
    actorLabel: auth.user.username,
    action: 'customer.create',
    entityType: 'customer',
    entityId: id,
    meta: { code: row.code, serviceId: body.serviceId ?? null },
  });

  return jsonOk({ ok: true, id, code: row.code }, { status: 201 });
}
