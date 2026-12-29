import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { logAudit } from '@/lib/audit';
import { getAuthFromRequest, revokeAllUserSessions, verifyCsrf } from '@/lib/auth';
import { BCRYPT_ROUNDS, getDb, nowIso } from '@/lib/db';
import { jsonFail, jsonOk, readJson } from '@/lib/http';
import { getRequestContext } from '@/lib/security';

export const dynamic = 'force-dynamic';

const schema = z.object({
  currentPassword: z.string().max(200).optional().default(''),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters')
    .max(200, 'Password is too long')
    .regex(/[A-Za-z]/, 'Password must contain a letter')
    .regex(/[0-9]/, 'Password must contain a number'),
});

export async function POST(req: Request) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed.', 403);
  const db = getDb();
  const ctx = getRequestContext(req);
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);

  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) return jsonFail(parsed.error.issues[0]?.message ?? 'Invalid input', 400, {
    code: 'weak_password',
  });
  const { currentPassword, newPassword } = parsed.data;

  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(auth.user.id) as { password_hash: string } | undefined;
  if (!row) return jsonFail('User not found.', 404);

  // Local accounts with a password must confirm the current password.
  if (row.password_hash) {
    if (!currentPassword || !bcrypt.compareSync(currentPassword, row.password_hash)) {
      logAudit(db, ctx, { actorUserId: auth.user.id, actorLabel: auth.user.username, action: 'password.change_failed' });
      return jsonFail('Current password is incorrect.', 401, { code: 'bad_current_password' });
    }
  }

  if (row.password_hash && bcrypt.compareSync(newPassword, row.password_hash)) {
    return jsonFail('New password must be different from the current password.', 400, { code: 'same_password' });
  }

  const hash = bcrypt.hashSync(newPassword, BCRYPT_ROUNDS);
  db.prepare(
    `UPDATE users SET password_hash = ?, must_change_password = 0, failed_attempts = 0,
            auth_provider = CASE WHEN auth_provider = '' THEN 'local' ELSE auth_provider END,
            updated_at = ? WHERE id = ?`
  ).run(hash, nowIso(), auth.user.id);

  // Revoke every other session for this user; keep the current one.
  const revoked = revokeAllUserSessions(db, auth.user.id, auth.sessionId);
  logAudit(db, ctx, {
    actorUserId: auth.user.id,
    actorLabel: auth.user.username,
    action: 'password.change',
    meta: { otherSessionsRevoked: revoked },
  });

  return jsonOk({ ok: true, otherSessionsRevoked: revoked });
}
