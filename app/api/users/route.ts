import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { logAudit } from '@/lib/audit';
import { can, getAuthFromRequest, verifyCsrf } from '@/lib/auth';
import { BCRYPT_ROUNDS, getDb, nowIso } from '@/lib/db';
import { jsonFail, jsonOk, readJson } from '@/lib/http';
import { likePattern } from '@/lib/crm';
import { ROLES } from '@/lib/permissions';
import { getRequestContext } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'users:manage')) return jsonFail('Forbidden.', 403);

  const url = new URL(req.url);
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
  const role = url.searchParams.get('role') ?? '';
  const active = url.searchParams.get('active') ?? '';
  const where: string[] = [];
  const params: unknown[] = [];
  if (q) {
    where.push(
      "(u.username LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\' OR u.full_name LIKE ? ESCAPE '\\' OR u.phone LIKE ? ESCAPE '\\')"
    );
    const p = likePattern(q);
    params.push(p, p, p, p);
  }
  if (role && (ROLES as readonly string[]).includes(role)) {
    where.push('u.role = ?');
    params.push(role);
  }
  if (active === '1' || active === '0') {
    where.push('u.is_active = ?');
    params.push(Number(active));
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const now = new Date().toISOString();
  const users = db
    .prepare(
      `SELECT u.id, u.username, u.email, u.phone, u.full_name, u.role, u.is_active, u.must_change_password,
              u.auth_provider, u.last_login_at, u.last_login_ip, u.created_at, u.updated_at,
              (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.revoked_at IS NULL AND s.expires_at > ?) AS active_sessions
       FROM users u ${whereSql}
       ORDER BY u.id ASC LIMIT 500`
    )
    .all(now, ...params);

  return jsonOk({ ok: true, users });
}

const createSchema = z.object({
  username: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9._-]{3,40}$/, 'ইউজারনেম ৩–৪০ অক্ষরের হতে হবে (a-z, 0-9, . _ -)।'),
  email: z.union([z.literal(''), z.string().trim().email('সঠিক ইমেইল দিন।').max(120)]).optional().default(''),
  fullName: z.string().trim().max(120).optional().default(''),
  phone: z.string().trim().max(30).optional().default(''),
  role: z.enum(['SUPER_ADMIN', 'MANAGER', 'OPERATOR', 'VIEWER']),
  password: z.string().min(8, 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।').max(200),
  mustChangePassword: z.boolean().optional().default(true),
});

export async function POST(req: Request) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed.', 403);
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'users:manage')) return jsonFail('Forbidden.', 403);

  const parsed = createSchema.safeParse(await readJson(req));
  if (!parsed.success) {
    return jsonFail(parsed.error.issues[0]?.message ?? 'Invalid input', 400, { code: 'invalid_input' });
  }
  const body = parsed.data;

  const dupUser = db.prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE').get(body.username);
  if (dupUser) return jsonFail('এই ইউজারনেম আগে থেকেই আছে। / Username already exists.', 409, { code: 'username_taken' });
  if (body.email) {
    const dupEmail = db.prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE').get(body.email);
    if (dupEmail) return jsonFail('এই ইমেইল আগে থেকেই আছে। / Email already exists.', 409, { code: 'email_taken' });
  }

  const hash = bcrypt.hashSync(body.password, BCRYPT_ROUNDS);
  const info = db
    .prepare(
      `INSERT INTO users (username, email, phone, password_hash, full_name, role, is_active, must_change_password, auth_provider)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, 'local')`
    )
    .run(body.username, body.email || null, body.phone, hash, body.fullName, body.role, body.mustChangePassword ? 1 : 0);
  const id = Number(info.lastInsertRowid);

  logAudit(db, getRequestContext(req), {
    actorUserId: auth.user.id,
    actorLabel: auth.user.username,
    action: 'user.create',
    entityType: 'user',
    entityId: id,
    meta: { username: body.username, role: body.role, mustChangePassword: body.mustChangePassword },
  });

  const user = db
    .prepare(
      `SELECT id, username, email, phone, full_name, role, is_active, must_change_password, auth_provider, created_at
       FROM users WHERE id = ?`
    )
    .get(id);
  return jsonOk({ ok: true, id, user }, { status: 201 });
}
