import { requirePageAuth } from '@/lib/auth';
import { likePattern } from '@/lib/crm';
import { getDb } from '@/lib/db';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'অডিট লগ — অ্যাডমিন' };

type AuditRow = {
  id: number;
  actor_label: string;
  action: string;
  entity_type: string;
  entity_id: string;
  ip: string;
  device_hash: string;
  user_agent: string;
  geo: string;
  meta_json: string;
  created_at: string;
};

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string; actor?: string; ip?: string; from?: string; to?: string }>;
}) {
  await requirePageAuth('audit:read', { nextPath: '/admin/audit' });
  const params = await searchParams;
  const db = getDb();

  const action = (params.action ?? '').trim();
  const actor = (params.actor ?? '').trim();
  const ip = (params.ip ?? '').trim();
  const from = (params.from ?? '').trim();
  const to = (params.to ?? '').trim();

  const where: string[] = [];
  const values: unknown[] = [];
  if (action) {
    where.push("action LIKE ? ESCAPE '\\'");
    values.push(likePattern(action));
  }
  if (actor) {
    where.push("actor_label LIKE ? ESCAPE '\\'");
    values.push(likePattern(actor));
  }
  if (ip) {
    where.push('ip = ?');
    values.push(ip);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) {
    where.push('created_at >= ?');
    values.push(`${from}T00:00:00.000Z`);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    where.push('created_at <= ?');
    values.push(`${to}T23:59:59.999Z`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM audit_logs ${whereSql} ORDER BY id DESC LIMIT 200`)
    .all(...values) as AuditRow[];
  const total = (db.prepare(`SELECT COUNT(*) AS c FROM audit_logs ${whereSql}`).get(...values) as { c: number }).c;
  const actions = (db.prepare('SELECT DISTINCT action FROM audit_logs ORDER BY action').all() as { action: string }[]).map((a) => a.action);

  const csvParams = new URLSearchParams();
  if (action) csvParams.set('action', action);
  if (actor) csvParams.set('actor', actor);
  if (ip) csvParams.set('ip', ip);
  if (from) csvParams.set('from', from);
  if (to) csvParams.set('to', to);
  csvParams.set('format', 'csv');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-base-content">অডিট লগ / Audit log</h1>
          <p className="mt-1 text-sm text-base-content/60">
            লগ শুধু যোগ হয়, মুছা যায় না। মোট {total} টি রেকর্ড; সর্বশেষ {rows.length} টি দেখানো হচ্ছে।
          </p>
        </div>
        <a
          href={`/api/audit?${csvParams.toString()}`}
          className="rounded-lg border border-primary px-4 py-2 text-sm font-medium text-primary hover:bg-primary/10"
        >
          CSV ডাউনলোড
        </a>
      </div>

      <form method="GET" action="/admin/audit" className="grid gap-3 card border border-base-300 bg-base-100 p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-6 lg:items-end">
        <div>
          <label htmlFor="action" className="mb-1 block text-xs font-medium text-base-content/70">কাজ (action)</label>
          <Input id="action" name="action" list="audit-actions" defaultValue={action} placeholder="যেমন: login" className="text-sm" />
          <datalist id="audit-actions">
            {actions.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </div>
        <div>
          <label htmlFor="actor" className="mb-1 block text-xs font-medium text-base-content/70">ব্যবহারকারী</label>
          <Input id="actor" name="actor" defaultValue={actor} className="text-sm" />
        </div>
        <div>
          <label htmlFor="ip" className="mb-1 block text-xs font-medium text-base-content/70">IP</label>
          <Input id="ip" name="ip" defaultValue={ip} placeholder="হুবহু IP" className="font-mono text-sm" />
        </div>
        <div>
          <label htmlFor="from" className="mb-1 block text-xs font-medium text-base-content/70">শুরু (তারিখ)</label>
          <Input id="from" name="from" type="date" defaultValue={from} className="text-sm" />
        </div>
        <div>
          <label htmlFor="to" className="mb-1 block text-xs font-medium text-base-content/70">শেষ (তারিখ)</label>
          <Input id="to" name="to" type="date" defaultValue={to} className="text-sm" />
        </div>
        <div className="flex gap-2">
          <Button type="submit" variant="secondary" size="sm">ফিল্টার</Button>
          <a href="/admin/audit" className="self-center text-sm text-base-content/60 hover:underline">রিসেট</a>
        </div>
      </form>

      <p className="text-xs text-base-content/50 sm:hidden">টেবিল বাঁয়ে-ডানে স্ক্রল করুন →</p>
      <div className="card overflow-x-auto border border-base-300 bg-base-100 shadow-sm">
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="bg-base-200 text-base-content/60">
            <tr>
              <th className="px-3 py-2.5 font-medium">#</th>
              <th className="px-3 py-2.5 font-medium">সময় (UTC)</th>
              <th className="px-3 py-2.5 font-medium">ব্যবহারকারী</th>
              <th className="px-3 py-2.5 font-medium">কাজ</th>
              <th className="px-3 py-2.5 font-medium">বস্তু</th>
              <th className="px-3 py-2.5 font-medium">IP / অবস্থান</th>
              <th className="px-3 py-2.5 font-medium">বিস্তারিত</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-base-200 align-top">
                <td className="px-3 py-2 font-mono text-xs text-base-content/50">{r.id}</td>
                <td className="whitespace-nowrap px-3 py-2 text-xs text-base-content/60">{r.created_at.replace('T', ' ').slice(0, 19)}</td>
                <td className="px-3 py-2 text-xs">{r.actor_label || '—'}</td>
                <td className="px-3 py-2 font-mono text-xs text-primary">{r.action}</td>
                <td className="px-3 py-2 text-xs text-base-content/70">{r.entity_type}{r.entity_id ? ` #${r.entity_id}` : ''}</td>
                <td className="px-3 py-2 font-mono text-xs text-base-content/70">
                  {r.ip || '—'}
                  {r.geo ? <span className="block font-sans text-[11px] text-base-content/50">{r.geo}</span> : null}
                </td>
                <td className="max-w-[320px] px-3 py-2">
                  <details>
                    <summary className="cursor-pointer text-xs text-base-content/60">বিস্তারিত দেখুন</summary>
                    <pre className="mt-1 whitespace-pre-wrap break-all rounded bg-base-200 p-2 font-mono text-[11px] text-base-content/70">{r.meta_json}</pre>
                    <p className="mt-1 break-all font-mono text-[10px] text-base-content/50">device: {r.device_hash || '—'}</p>
                    <p className="mt-1 break-all text-[10px] text-base-content/50">UA: {r.user_agent || '—'}</p>
                  </details>
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr><td colSpan={7} className="px-3 py-10 text-left text-base-content/60 sm:text-center">কোনো অডিট রেকর্ড পাওয়া যায়নি।</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
