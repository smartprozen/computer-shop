import { can, getAuthFromRequest } from '@/lib/auth';
import { likePattern } from '@/lib/crm';
import { getDb } from '@/lib/db';
import { jsonFail, jsonOk } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** Global vault link search across customers. */
export async function GET(req: Request) {
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'files:manage')) return jsonFail('Forbidden.', 403);

  const url = new URL(req.url);
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
  const category = url.searchParams.get('category') ?? '';
  const state = url.searchParams.get('state') ?? '';
  const customerId = url.searchParams.get('customerId') ?? '';
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? 100) || 100, 1), 300);

  const where: string[] = [];
  const params: unknown[] = [];
  if (q) {
    where.push(
      "(v.label LIKE ? ESCAPE '\\' OR v.url LIKE ? ESCAPE '\\' OR v.notes LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\' OR c.code LIKE ? ESCAPE '\\')"
    );
    const p = likePattern(q);
    params.push(p, p, p, p, p);
  }
  if (category && ['drive', 'onedrive', 'dropbox', 'local', 'cloud', 'other'].includes(category)) {
    where.push('v.category = ?');
    params.push(category);
  }
  if (customerId && /^\d+$/.test(customerId)) {
    where.push('v.customer_id = ?');
    params.push(Number(customerId));
  }
  const now = new Date().toISOString();
  if (state === 'active') {
    where.push('v.is_active = 1 AND (v.expires_at IS NULL OR v.expires_at > ?)');
    params.push(now);
  } else if (state === 'expired') {
    where.push('v.is_active = 1 AND v.expires_at IS NOT NULL AND v.expires_at <= ?');
    params.push(now);
  } else if (state === 'inactive') {
    where.push('v.is_active = 0');
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT v.*, c.name AS customer_name, c.code AS customer_code,
              CASE WHEN v.is_active = 0 THEN 'inactive'
                   WHEN v.expires_at IS NOT NULL AND v.expires_at <= ? THEN 'expired'
                   ELSE 'active' END AS state
       FROM vault_links v JOIN customers c ON c.id = v.customer_id
       ${whereSql}
       ORDER BY v.id DESC
       LIMIT ?`
    )
    .all(now, ...params, limit);

  return jsonOk({ ok: true, links: rows, count: rows.length });
}
