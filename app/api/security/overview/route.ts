import { can, getAuthFromRequest } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { jsonFail, jsonOk } from '@/lib/http';
import { evaluateSecurity, getRequestContext } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'security:manage')) return jsonFail('Forbidden.', 403);

  const now = new Date().toISOString();
  const c = (sql: string, ...params: unknown[]) => (db.prepare(sql).get(...params) as { c: number }).c;
  const ctx = getRequestContext(req);
  const decision = evaluateSecurity(db, ctx);

  const activeIpBlocks = c(
    "SELECT COUNT(*) AS c FROM ip_rules WHERE type = 'BLOCK' AND is_active = 1 AND (expires_at IS NULL OR expires_at > ?)",
    now
  );
  const activeWhitelists = c(
    "SELECT COUNT(*) AS c FROM ip_rules WHERE type = 'WHITELIST' AND is_active = 1 AND (expires_at IS NULL OR expires_at > ?)",
    now
  );
  const activeDeviceBlocks = c(
    'SELECT COUNT(*) AS c FROM device_blocks WHERE is_active = 1 AND (expires_at IS NULL OR expires_at > ?)',
    now
  );
  const activeSessions = c('SELECT COUNT(*) AS c FROM sessions WHERE revoked_at IS NULL AND expires_at > ?', now);
  const disabledUsers = c('SELECT COUNT(*) AS c FROM users WHERE is_active = 0');
  const failedLogins24h = c(
    "SELECT COUNT(*) AS c FROM login_attempts WHERE success = 0 AND created_at > ?",
    new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  );
  const blockedEvents = db
    .prepare(
      `SELECT id, actor_label, action, ip, geo, meta_json, created_at
       FROM audit_logs
       WHERE action IN ('login.blocked', 'request.blocked', 'login.rate_limited', 'access.blocked')
       ORDER BY id DESC LIMIT 15`
    )
    .all();

  return jsonOk({
    ok: true,
    stats: { activeIpBlocks, activeWhitelists, activeDeviceBlocks, activeSessions, disabledUsers, failedLogins24h },
    current: {
      ip: ctx.ip,
      deviceHash: ctx.deviceHash,
      userAgent: ctx.userAgent,
      trusted: decision.trusted,
      blocked: decision.blocked,
      reason: decision.reason,
    },
    blockedEvents,
  });
}
