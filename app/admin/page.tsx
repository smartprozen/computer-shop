import { requirePageAuth } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { hasPermission, ROLE_LABELS, type Role } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

function count(db: ReturnType<typeof getDb>, sql: string, ...params: unknown[]): number {
  return (db.prepare(sql).get(...params) as { c: number }).c;
}

export default async function AdminDashboard({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const auth = await requirePageAuth();
  const params = await searchParams;
  const db = getDb();
  const now = new Date().toISOString();

  const stats = [
    { label: 'সক্রিয় সেবা / Active services', value: count(db, 'SELECT COUNT(*) AS c FROM services WHERE is_active = 1') },
    { label: 'গ্রাহক / Customers', value: count(db, 'SELECT COUNT(*) AS c FROM customers') },
    { label: 'চলমান কাজ / In progress', value: count(db, "SELECT COUNT(*) AS c FROM customers WHERE status IN ('PENDING', 'PROCESSING')") },
    { label: 'নতুন আবেদন / New requests', value: count(db, "SELECT COUNT(*) AS c FROM service_requests WHERE status = 'NEW'") },
    { label: 'সক্রিয় সেশন / Active sessions', value: count(db, 'SELECT COUNT(*) AS c FROM sessions WHERE revoked_at IS NULL AND expires_at > ?', now) },
    { label: 'কর্মী অ্যাকাউন্ট / Staff accounts', value: count(db, "SELECT COUNT(*) AS c FROM users WHERE is_active = 1 AND role != 'CUSTOMER'") },
    { label: 'ভল্ট লিংক / Vault links', value: hasPermission(auth.user.role, 'files:manage') ? count(db, 'SELECT COUNT(*) AS c FROM vault_links') : '—' },
    { label: 'অডিট লগ / Audit rows', value: hasPermission(auth.user.role, 'audit:read') ? count(db, 'SELECT COUNT(*) AS c FROM audit_logs') : '—' },
  ];

  const recent =
    hasPermission(auth.user.role, 'audit:read')
      ? (db
          .prepare('SELECT id, actor_label, action, ip, created_at FROM audit_logs ORDER BY id DESC LIMIT 8')
          .all() as { id: number; actor_label: string; action: string; ip: string; created_at: string }[])
      : [];

  const quickActions: { href: string; label: string }[] = [];
  if (hasPermission(auth.user.role, 'customers:write')) quickActions.push({ href: '/admin/customers/new', label: 'নতুন গ্রাহক' });
  if (hasPermission(auth.user.role, 'customers:read')) quickActions.push({ href: '/admin/customers', label: 'গ্রাহক তালিকা' });
  if (hasPermission(auth.user.role, 'files:manage')) quickActions.push({ href: '/admin/vault', label: 'ভল্ট লিংক' });
  if (hasPermission(auth.user.role, 'requests:read')) quickActions.push({ href: '/admin/requests', label: 'আবেদনসমূহ' });
  if (hasPermission(auth.user.role, 'users:manage')) quickActions.push({ href: '/admin/users', label: 'ব্যবহারকারী' });
  if (hasPermission(auth.user.role, 'security:manage')) quickActions.push({ href: '/admin/security', label: 'নিরাপত্তা' });
  if (hasPermission(auth.user.role, 'audit:read')) quickActions.push({ href: '/admin/audit', label: 'অডিট লগ' });
  if (hasPermission(auth.user.role, 'settings:manage')) {
    quickActions.push({ href: '/admin/settings/shop', label: 'দোকান সেটিংস' });
    quickActions.push({ href: '/admin/settings/auth', label: 'গুগল লগইন সেটিংস' });
  }
  if (hasPermission(auth.user.role, 'backup:manage')) quickActions.push({ href: '/admin/settings/backup', label: 'ব্যাকআপ' });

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

      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <p className="bn text-xs text-slate-500 sm:text-sm">{s.label}</p>
            <p className="mt-2 text-2xl font-bold text-slate-900 sm:text-3xl">{s.value}</p>
          </div>
        ))}
      </section>

      {quickActions.length > 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">দ্রুত অ্যাকশন / Quick actions</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {quickActions.map((a, i) => (
              <a
                key={a.href}
                href={a.href}
                className={
                  i === 0
                    ? 'rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800'
                    : 'rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50'
                }
              >
                {a.label}
              </a>
            ))}
          </div>
        </section>
      ) : null}

      {recent.length > 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900">সাম্প্রতিক অডিট লগ</h2>
            {hasPermission(auth.user.role, 'audit:read') ? (
              <a href="/admin/audit" className="text-sm text-teal-700 hover:underline">সব দেখুন →</a>
            ) : null}
          </div>
          <p className="mt-3 text-xs text-slate-400 sm:hidden">টেবিল বাঁয়ে-ডানে স্ক্রল করুন →</p>
          <div className="mt-2 overflow-x-auto sm:mt-3">
            <table className="w-full min-w-[520px] text-left text-sm">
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
                    <td className="whitespace-nowrap py-2 pr-4 text-slate-500">{r.created_at.replace('T', ' ').slice(0, 19)}</td>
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
