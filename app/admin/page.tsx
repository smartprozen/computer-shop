import { requirePageAuth } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { hasPermission, ROLE_LABELS, type Role } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

function count(db: ReturnType<typeof getDb>, sql: string): number {
  return (db.prepare(sql).get() as { c: number }).c;
}

export default async function AdminDashboard({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const auth = await requirePageAuth();
  const params = await searchParams;
  const db = getDb();

  const stats = [
    { label: 'সক্রিয় সেবা / Active services', value: count(db, 'SELECT COUNT(*) AS c FROM services WHERE is_active = 1') },
    { label: 'গ্রাহক / Customers', value: count(db, 'SELECT COUNT(*) AS c FROM customers') },
    { label: 'কর্মী অ্যাকাউন্ট / Staff accounts', value: count(db, "SELECT COUNT(*) AS c FROM users WHERE is_active = 1 AND role != 'CUSTOMER'") },
    { label: 'অডিট লগ / Audit rows', value: hasPermission(auth.user.role, 'audit:read') ? count(db, 'SELECT COUNT(*) AS c FROM audit_logs') : '—' },
  ];

  const recent =
    hasPermission(auth.user.role, 'audit:read')
      ? (db
          .prepare('SELECT id, actor_label, action, ip, created_at FROM audit_logs ORDER BY id DESC LIMIT 8')
          .all() as { id: number; actor_label: string; action: string; ip: string; created_at: string }[])
      : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">অ্যাডমিন ড্যাশবোর্ড</h1>
        <p className="mt-1 text-sm text-slate-500">
          স্বাগতম, {auth.user.full_name || auth.user.username} ({ROLE_LABELS[auth.user.role as Role]})
        </p>
      </div>

      {params.error === 'forbidden' ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          এই পেজে আপনার অনুমতি নেই। / You do not have permission to open that page.
        </div>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">{s.label}</p>
            <p className="mt-2 text-3xl font-bold text-slate-900">{s.value}</p>
          </div>
        ))}
      </section>

      {hasPermission(auth.user.role, 'settings:manage') ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">দ্রুত অ্যাকশন</h2>
          <div className="mt-3 flex flex-wrap gap-3">
            <a href="/admin/settings/auth" className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800">
              গুগল লগইন সেটিংস
            </a>
          </div>
        </section>
      ) : null}

      {recent.length > 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">সাম্প্রতিক অডিট লগ</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-4 font-medium">সময়</th>
                  <th className="py-2 pr-4 font-medium">ব্যবহারকারী</th>
                  <th className="py-2 pr-4 font-medium">কাজ</th>
                  <th className="py-2 font-medium">IP</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100 last:border-0">
                    <td className="py-2 pr-4 text-slate-500">{r.created_at.replace('T', ' ').slice(0, 19)}</td>
                    <td className="py-2 pr-4">{r.actor_label || '—'}</td>
                    <td className="py-2 pr-4 font-mono text-xs">{r.action}</td>
                    <td className="py-2 font-mono text-xs">{r.ip}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
