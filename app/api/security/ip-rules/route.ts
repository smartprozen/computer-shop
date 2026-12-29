import { z } from 'zod';
import { logAudit } from '@/lib/audit';
import { can, getAuthFromRequest, verifyCsrf } from '@/lib/auth';
import { normalizeExpiry } from '@/lib/crm';
import { getDb } from '@/lib/db';
import { jsonFail, jsonOk, readJson } from '@/lib/http';
import { evaluateSecurity, getRequestContext, matchIp, normalizeIpRule } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'security:manage')) return jsonFail('Forbidden.', 403);

  const now = new Date().toISOString();
  const rules = db
    .prepare(
      `SELECT r.*, u.username AS created_by_username,
              CASE WHEN r.is_active = 0 THEN 'inactive'
                   WHEN r.expires_at IS NOT NULL AND r.expires_at <= ? THEN 'expired'
                   ELSE 'active' END AS state
       FROM ip_rules r LEFT JOIN users u ON u.id = r.created_by
       ORDER BY r.id DESC LIMIT 500`
    )
    .all(now);
  const ctx = getRequestContext(req);
  const decision = evaluateSecurity(db, ctx);
  return jsonOk({ ok: true, rules, current: { ip: ctx.ip, trusted: decision.trusted, blocked: decision.blocked } });
}

const createSchema = z.object({
  type: z.enum(['WHITELIST', 'BLOCK']),
  ipOrCidr: z.string().trim().min(1, 'IP বা CIDR দিন।').max(80),
  reason: z.string().trim().max(200).optional().default(''),
  expiresAt: z.union([z.string().max(40), z.null()]).optional(),
});

export async function POST(req: Request) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed.', 403);
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'security:manage')) return jsonFail('Forbidden.', 403);

  const parsed = createSchema.safeParse(await readJson(req));
  if (!parsed.success) {
    return jsonFail(parsed.error.issues[0]?.message ?? 'Invalid input', 400, { code: 'invalid_input' });
  }
  const body = parsed.data;

  const normalized = normalizeIpRule(body.ipOrCidr);
  if (!normalized) {
    return jsonFail('সঠিক IP বা CIDR লিখুন। / Enter a valid IP address or CIDR range.', 400, { code: 'invalid_ip' });
  }

  // Safety: do not allow a block wider than /8 (IPv4) or /16 (IPv6).
  if (normalized.includes('/')) {
    const bits = Number(normalized.split('/')[1]);
    const isV4 = !normalized.includes(':');
    if (isV4 && bits < 8) {
      return jsonFail('/8 এর চেয়ে বড় CIDR ব্লক অনুমোদিত নয়। / CIDR blocks wider than /8 are not allowed.', 400, {
        code: 'range_too_wide',
      });
    }
    if (!isV4 && bits < 16) {
      return jsonFail('IPv6 ব্লক /16 এর চেয়ে বড় হতে পারে না। / IPv6 blocks wider than /16 are not allowed.', 400, {
        code: 'range_too_wide',
      });
    }
  }

  const expiry = normalizeExpiry(body.expiresAt);
  if (!expiry.ok) return jsonFail('মেয়াদ শেষের তারিখ সঠিক নয়। / Invalid expiry date.', 400, { code: 'invalid_expiry' });

  const ctx = getRequestContext(req);
  let autoWhitelisted = false;

  db.transaction(() => {
    const info = db
      .prepare('INSERT INTO ip_rules (type, ip_or_cidr, reason, expires_at, created_by, is_active) VALUES (?, ?, ?, ?, ?, 1)')
      .run(body.type, normalized, body.reason, expiry.value, auth.user.id);

    // Safety lock: if a BLOCK rule covers the acting admin's own IP, whitelist that IP.
    if (body.type === 'BLOCK' && ctx.ip !== '127.0.0.1' && ctx.ip !== '::1' && matchIp(ctx.ip, normalized)) {
      const already = db
        .prepare(
          "SELECT id FROM ip_rules WHERE type = 'WHITELIST' AND is_active = 1 AND ip_or_cidr = ? AND (expires_at IS NULL OR expires_at > ?)"
        )
        .get(ctx.ip, new Date().toISOString());
      if (!already) {
        db.prepare('INSERT INTO ip_rules (type, ip_or_cidr, reason, created_by, is_active) VALUES (?, ?, ?, ?, 1)').run(
          'WHITELIST',
          ctx.ip,
          'auto: admin safety lock',
          auth.user.id
        );
        autoWhitelisted = true;
      }
    }
    return Number(info.lastInsertRowid);
  })();

  const row = db
    .prepare(
      `SELECT r.*, u.username AS created_by_username,
              CASE WHEN r.is_active = 0 THEN 'inactive'
                   WHEN r.expires_at IS NOT NULL AND r.expires_at <= ? THEN 'expired'
                   ELSE 'active' END AS state
       FROM ip_rules r LEFT JOIN users u ON u.id = r.created_by WHERE r.id = (SELECT MAX(id) FROM ip_rules)`
    )
    .get(new Date().toISOString());

  logAudit(db, ctx, {
    actorUserId: auth.user.id,
    actorLabel: auth.user.username,
    action: body.type === 'WHITELIST' ? 'ip.whitelist.add' : 'ip.block.add',
    entityType: 'ip_rule',
    entityId: (row as { id: number }).id,
    meta: { ipOrCidr: normalized, reason: body.reason, expiresAt: expiry.value, autoWhitelisted },
  });

  return jsonOk({ ok: true, rule: row, autoWhitelisted }, { status: 201 });
}

