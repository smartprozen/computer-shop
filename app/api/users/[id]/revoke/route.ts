import { logAudit } from '@/lib/audit';
import { can, getAuthFromRequest, revokeAllUserSessions, verifyCsrf } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { jsonFail, jsonOk } from '@/lib/http';
import { getRequestContext } from '@/lib/security';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

/** Revoke all sessions for a user (block their current logins). */
export async function POST(req: Request, { params }: Params) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed.', 403);
  const { id: rawId } = await params;
  if (!/^\d+$/.test(rawId)) return jsonFail('Invalid user id.', 400);
  const id = Number(rawId);
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'users:manage')) return jsonFail('Forbidden.', 403);

  const target = db.prepare('SELECT id, username FROM users WHERE id = ?').get(id) as
    | { id: number; username: string }
    | undefined;
  if (!target) return jsonFail('ব্যবহারকারী পাওয়া যায়নি। / User not found.', 404);

  const revoked = revokeAllUserSessions(db, id, id === auth.user.id ? auth.sessionId : undefined);
  logAudit(db, getRequestContext(req), {
    actorUserId: auth.user.id,
    actorLabel: auth.user.username,
    action: 'session.revoke',
    entityType: 'user',
    entityId: id,
    meta: { username: target.username, revoked },
  });
  return jsonOk({ ok: true, revoked });
}
