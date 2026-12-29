import { requirePageAuth } from '@/lib/auth';
import { REQUEST_STATUS_LABELS, type RequestStatus } from '@/lib/crm';
import { getDb } from '@/lib/db';
import { hasPermission } from '@/lib/permissions';
import RequestsManager, { type RequestItem } from './RequestsManager';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'আবেদন তালিকা — অ্যাডমিন' };

export default async function RequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  const auth = await requirePageAuth('requests:read', { nextPath: '/admin/requests' });
  const params = await searchParams;
  const db = getDb();

  const status = params.status ?? '';
  const q = (params.q ?? '').trim();
  const where: string[] = [];
  const values: unknown[] = [];
  if (status && (Object.keys(REQUEST_STATUS_LABELS) as string[]).includes(status)) {
    where.push('r.status = ?');
    values.push(status);
  }
  if (q) {
    const p = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    where.push("(r.name LIKE ? ESCAPE '\\' OR r.phone LIKE ? ESCAPE '\\' OR r.token LIKE ? ESCAPE '\\' OR r.email LIKE ? ESCAPE '\\')");
    values.push(p, p, p, p);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT r.id, r.token, r.customer_id, r.name, r.phone, r.email, r.message, r.status, r.ip, r.created_at,
              s.name_bn AS service_bn, c.code AS customer_code
       FROM service_requests r
       LEFT JOIN services s ON s.id = r.service_id
       LEFT JOIN customers c ON c.id = r.customer_id
       ${whereSql}
       ORDER BY r.id DESC LIMIT 300`
    )
    .all(...values) as RequestItem[];
  const canWrite = hasPermission(auth.user.role, 'requests:write');

  const counts: Record<string, number> = {};
  for (const row of db.prepare('SELECT status, COUNT(*) AS c FROM service_requests GROUP BY status').all() as { status: string; c: number }[]) {
    counts[row.status] = row.c;
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">ওয়েবসাইট আবেদন / Service requests</h1>
        <p className="mt-1 text-sm text-slate-500">
          নতুন: {counts.NEW ?? 0} · যোগাযোগ: {counts.CONTACTED ?? 0} · গৃহীত: {counts.CONVERTED ?? 0} · বন্ধ: {counts.CLOSED ?? 0}
        </p>
      </div>

      <form method="GET" action="/admin/requests" className="flex flex-wrap items-end gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="min-w-[200px] flex-1">
          <label htmlFor="q" className="mb-1 block text-xs font-medium text-slate-600">খুঁজুন (নাম, ফোন, টোকেন)</label>
          <input id="q" name="q" defaultValue={q} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600" />
        </div>
        <div>
          <label htmlFor="status" className="mb-1 block text-xs font-medium text-slate-600">স্ট্যাটাস</label>
          <select id="status" name="status" defaultValue={status} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <option value="">সব</option>
            {(Object.keys(REQUEST_STATUS_LABELS) as RequestStatus[]).map((s) => (
              <option key={s} value={s}>{REQUEST_STATUS_LABELS[s]}</option>
            ))}
          </select>
        </div>
        <button type="submit" className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-900">ফিল্টার</button>
        <a href="/admin/requests" className="text-sm text-slate-500 hover:underline">রিসেট</a>
      </form>

      <RequestsManager initialRequests={rows} canWrite={canWrite} />
    </div>
  );
}
