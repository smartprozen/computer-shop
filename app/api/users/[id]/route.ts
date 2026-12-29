import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { logAudit } from '@/lib/audit';
import { can, getAuthFromRequest, revokeAllUserSessions, verifyCsrf } from '@/lib/auth';
import { BCRYPT_ROUNDS, getDb, nowIso } from '@/lib/db';
import { jsonFail, jsonOk, readJson } from '@/lib/http';
import { ROLES, type Role } from '@/lib/permissions';
import { getRequestContext } from '@/lib/security';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

type TargetUser = {
  id: number;
  username: string;
  email: string | null;
  full_name: string;
  role: Role;
  is_active: number;
};

const patchSchema = z.object({
  username: z.string().trim().regex(/^[a-zA-Z0-9._-]{3,40}$/, 'ইউজারনেম ৩–৪০ অক্ষরের হতে হবে।').optional(),
  email: z.union([z.literal(''), z.string().trim().email('সঠিক ইমেইল দিন।').max(120)]).optional(),
  fullName: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  role: z.enum(ROLES).optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(8, 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।').max(200).optional(),
  mustChangePassword: z.boolean().optional(),
});

export async function PATCH(req: Request, { params }: Params) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed.', 403);
  const { id: rawId } = await params;
  if (!/^\d+$/.test(rawId)) return jsonFail('Invalid user id.', 400);
  const id = Number(rawId);
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'users:manage')) return jsonFail('Forbidden.', 403);

  const target = db
    .prepare('SELECT id, username, email, full_name, role, is_active FROM users WHERE id = ?')
    .get(id) as TargetUser | undefined;
  if (!target) return jsonFail('ব্যবহারকারী পাওয়া যায়নি। / User not found.', 404);

  const parsed = patchSchema.safeParse(await readJson(req));
  if (!parsed.success) {
    return jsonFail(parsed.error.issues[0]?.message ?? 'Invalid input', 400, { code: 'invalid_input' });
  }
  const body = parsed.data;

  if (body.username !== undefined && body.username.toLowerCase() !== target.username.toLowerCase()) {
    const dup = db.prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE AND id != ?').get(body.username, id);
    if (dup) return jsonFail('এই ইউজারনেম আগে থেকেই আছে। / Username already exists.', 409, { code: 'username_taken' });
  }
  if (body.email) {
    const dup = db.prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE AND id != ?').get(body.email, id);
    if (dup) return jsonFail('এই ইমেইল আগে থেকেই আছে। / Email already exists.', 409, { code: 'email_taken' });
  }

  // Safety: never leave zero active Super Admins.
  const nextRole = body.role ?? target.role;
  const nextActive = body.isActive === undefined ? target.is_active === 1 : body.isActive;
  const losesSuperAdmin = target.role === 'SUPER_ADMIN' && target.is_active === 1 && (nextRole !== 'SUPER_ADMIN' || !nextActive);
  if (losesSuperAdmin) {
    const others = (
      db
        .prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'SUPER_ADMIN' AND is_active = 1 AND id != ?")
        .get(id) as { c: number }
    ).c;
    if (others === 0) {
      return jsonFail('অন্তত একজন সক্রিয় সুপার অ্যাডমিন থাকতে হবে। / At least one active Super Admin must remain.', 409, {
        code: 'last_super_admin',
      });
    }
  }
  if (id === auth.user.id && body.isActive === false) {
    return jsonFail('নিজের অ্যাকাউন্ট নিষ্ক্রিয় করা যাবে না। / You cannot disable your own account.', 409, {
      code: 'cannot_disable_self',
    });
  }

  const sets: string[] = [];
  const values: unknown[] = [];
  const changed: string[] = [];
  const push = (col: string, val: unknown, key: string) => {
    sets.push(`${col} = ?`);
    values.push(val);
    changed.push(key);
  };

  if (body.username !== undefined) push('username', body.username, 'username');
  if (body.email !== undefined) push('email', body.email || null, 'email');
  if (body.fullName !== undefined) push('full_name', body.fullName, 'fullName');
  if (body.phone !== undefined) push('phone', body.phone, 'phone');
  if (body.role !== undefined && body.role !== target.role) push('role', body.role, 'role');
  const disabling = body.isActive === false && target.is_active === 1;
  if (body.isActive !== undefined && nextActive !== (target.is_active === 1)) push('is_active', nextActive ? 1 : 0, 'isActive');
  if (body.password !== undefined) {
    push('password_hash', bcrypt.hashSync(body.password, BCRYPT_ROUNDS), 'password');
    push('must_change_password', 1, 'mustChangePassword');
    push('failed_attempts', 0, 'failed_attempts');
  } else if (body.mustChangePassword !== undefined) {
    push('must_change_password', body.mustChangePassword ? 1 : 0, 'mustChangePassword');
  }

  if (sets.length === 0) return jsonFail('No changes sent.', 400, { code: 'no_changes' });

  let revoked = 0;
  db.transaction(() => {
    db.prepare(`UPDATE users SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`).run(...values, nowIso(), id);
    if (body.password !== undefined || disabling) {
      revoked = revokeAllUserSessions(db, id, id === auth.user.id ? auth.sessionId : undefined);
    }
  })();

  let action = 'user.update';
  if (body.role !== undefined && body.role !== target.role) action = 'role.change';
  else if (disabling) action = 'user.disable';
  else if (body.isActive === true && target.is_active === 0) action = 'user.enable';
  else if (body.password !== undefined) action = 'user.password_reset';

  logAudit(db, getRequestContext(req), {
    actorUserId: auth.user.id,
    actorLabel: auth.user.username,
    action,
    entityType: 'user',
    entityId: id,
    meta: {
      username: target.username,
      changed,
      ...(body.role !== undefined && body.role !== target.role ? { fromRole: target.role, toRole: body.role } : {}),
      revokedSessions: revoked,
    },
  });

  const user = db
    .prepare(
      `SELECT id, username, email, phone, full_name, role, is_active, must_change_password, auth_provider,
              last_login_at, created_at, updated_at
       FROM users WHERE id = ?`
    )
    .get(id);
  return jsonOk({ ok: true, user, revokedSessions: revoked });
}

export async function DELETE(req: Request, { params }: Params) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed.', 403);
  const { id: rawId } = await params;
  if (!/^\d+$/.test(rawId)) return jsonFail('Invalid user id.', 400);
  const id = Number(rawId);
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'users:manage')) return jsonFail('Forbidden.', 403);

  const target = db.prepare('SELECT id, username, role, is_active FROM users WHERE id = ?').get(id) as
    | { id: number; username: string; role: Role; is_active: number }
    | undefined;
  if (!target) return jsonFail('ব্যবহারকারী পাওয়া যায়নি। / User not found.', 404);
  if (id === auth.user.id) return jsonFail('নিজের অ্যাকাউন্ট মুছবেন না; নিষ্ক্রিয় করুন। / Do not delete your own account.', 409);

  const remainingSuperAdmins = (
    db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'SUPER_ADMIN' AND is_active = 1 AND id != ?").get(id) as { c: number }
  ).c;
  if (target.role === 'SUPER_ADMIN' && remainingSuperAdmins === 0) {
    return jsonFail('অন্তত একজন সক্রিয় সুপার অ্যাডমিন থাকতে হবে। / At least one active Super Admin must remain.', 409, {
      code: 'last_super_admin',
    });
  }

  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  db.prepare('UPDATE customers SET user_id = NULL WHERE user_id = ?').run(id);
  logAudit(db, getRequestContext(req), {
    actorUserId: auth.user.id,
    actorLabel: auth.user.username,
    action: 'user.delete',
    entityType: 'user',
    entityId: id,
    meta: { username: target.username, role: target.role },
  });
  return jsonOk({ ok: true });
}
