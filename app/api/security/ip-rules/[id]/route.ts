import { logAudit } from '@/lib/audit';
import { can, getAuthFromRequest, verifyCsrf } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { jsonFail, jsonOk } from '@/lib/http';
import { getRequestContext } from '@/lib/security';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export async function DELETE(req: Request, { params }: Params) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed.', 403);
  const { id: rawId } = await params;
  if (!/^\d+$/.test(rawId)) return jsonFail('Invalid rule id.', 400);
  const id = Number(rawId);
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'security:manage')) return jsonFail('Forbidden.', 403);

  const rule = db.prepare('SELECT * FROM ip_rules WHERE id = ?').get(id) as
    | { id: number; type: 'WHITELIST' | 'BLOCK'; ip_or_cidr: string; is_active: number }
    | undefined;
  if (!rule) return jsonFail('নিয়ম পাওয়া যায়নি। / Rule not found.', 404);
  if (rule.is_active !== 1) return jsonOk({ ok: true, alreadyInactive: true });

  db.prepare('UPDATE ip_rules SET is_active = 0 WHERE id = ?').run(id);
  logAudit(db, getRequestContext(req), {
    actorUserId: auth.user.id,
    actorLabel: auth.user.username,
    action: rule.type === 'WHITELIST' ? 'ip.whitelist.remove' : 'ip.block.remove',
    entityType: 'ip_rule',
    entityId: id,
    meta: { ipOrCidr: rule.ip_or_cidr },
  });
  return jsonOk({ ok: true });
}
