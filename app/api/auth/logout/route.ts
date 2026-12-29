import { NextResponse } from 'next/server';
import { logAudit } from '@/lib/audit';
import { clearSessionCookie, getAuthFromRequest, revokeSession, verifyCsrf } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { jsonFail } from '@/lib/http';
import { getRequestContext } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed.', 403);
  const db = getDb();
  const ctx = getRequestContext(req);
  const auth = getAuthFromRequest(req, db);
  if (auth) {
    revokeSession(db, auth.sessionId);
    logAudit(db, ctx, { actorUserId: auth.user.id, actorLabel: auth.user.username, action: 'logout' });
  }
  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res);
  res.headers.set('Cache-Control', 'no-store');
  return res;
}
