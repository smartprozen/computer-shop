import { NextResponse } from 'next/server';
import { logAudit } from '@/lib/audit';
import { can, getAuthFromRequest } from '@/lib/auth';
import { isLinkExpired, type VaultLinkRow } from '@/lib/crm';
import { getDb, nowIso } from '@/lib/db';
import { jsonFail } from '@/lib/http';
import { getRequestContext } from '@/lib/security';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

/** Audited redirect: logs the access, then 302s to the stored link URL. */
export async function GET(req: Request, { params }: Params) {
  const { id: rawId } = await params;
  if (!/^\d+$/.test(rawId)) return jsonFail('Invalid link id.', 400);
  const id = Number(rawId);
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'files:manage')) return jsonFail('Forbidden.', 403);

  const link = db.prepare('SELECT * FROM vault_links WHERE id = ?').get(id) as VaultLinkRow | undefined;
  if (!link) return jsonFail('লিংক পাওয়া যায়নি। / Link not found.', 404);
  if (link.is_active !== 1) return jsonFail('এই লিংকটি নিষ্ক্রিয়। / This link is inactive.', 410, { code: 'inactive' });
  if (isLinkExpired(link)) return jsonFail('এই লিংকের মেয়াদ শেষ হয়েছে। / This link has expired.', 410, { code: 'expired' });

  // Defense in depth: only redirect to http(s).
  let target: URL;
  try {
    target = new URL(link.url);
  } catch {
    return jsonFail('Invalid stored link.', 400);
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    return jsonFail('Blocked link scheme.', 400, { code: 'invalid_url' });
  }

  const ctx = getRequestContext(req);
  db.prepare('UPDATE vault_links SET last_accessed_at = ? WHERE id = ?').run(nowIso(), id);
  logAudit(db, ctx, {
    actorUserId: auth.user.id,
    actorLabel: auth.user.username,
    action: 'vault.link.access',
    entityType: 'vault_link',
    entityId: id,
    meta: { customerId: link.customer_id, label: link.label, category: link.category },
  });

  const res = NextResponse.redirect(target.toString(), { status: 302 });
  res.headers.set('Cache-Control', 'no-store');
  res.headers.set('Referrer-Policy', 'no-referrer');
  return res;
}
