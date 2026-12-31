import { requirePageAuth } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { hasPermission, ROLE_LABELS, type Role } from '@/lib/permissions';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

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
        <h1 className="text-2xl font-bold text-base-content">অ্যাডমিন ড্যাশবোর্ড</h1>
        <p className="mt-1 text-sm text-base-content/60">
          স্বাগতম, {auth.user.full_name || auth.user.username} ({ROLE_LABELS[auth.user.role as Role]})
        </p>
      </div>

      {params.error === 'forbidden' ? (
        <Alert variant="destructive">
          এই পেজে আপনার অনুমতি নেই। / You do not have permission to open that page.
        </Alert>
      ) : null}

      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label} className="p-4 sm:p-5">
            <p className="bn text-xs text-base-content/60 sm:text-sm">{s.label}</p>
            <p className="mt-2 text-2xl font-bold text-base-content sm:text-3xl">{s.value}</p>
          </Card>
        ))}
      </section>

      {quickActions.length > 0 ? (
        <Card className="p-5">
          <h2 className="text-lg font-semibold text-base-content">দ্রুত অ্যাকশন / Quick actions</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {quickActions.map((a, i) => (
              <Button key={a.href} asChild variant={i === 0 ? 'default' : 'outline'} size="sm">
                <a href={a.href} className="bn">{a.label}</a>
              </Button>
            ))}
          </div>
        </Card>
      ) : null}

      {recent.length > 0 ? (
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-base-content">সাম্প্রতিক অডিট লগ</h2>
            {hasPermission(auth.user.role, 'audit:read') ? (
              <a href="/admin/audit" className="text-sm text-primary hover:underline">সব দেখুন →</a>
            ) : null}
          </div>
          <p className="mt-3 text-xs text-base-content/50 sm:hidden">টেবিল বাঁয়ে-ডানে স্ক্রল করুন →</p>
          <div className="mt-2 sm:mt-3">
            <Table className="min-w-[520px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="py-2 pr-4">সময়</TableHead>
                  <TableHead className="py-2 pr-4">ব্যবহারকারী</TableHead>
                  <TableHead className="py-2 pr-4">কাজ</TableHead>
                  <TableHead className="py-2">IP</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recent.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap py-2 pr-4 text-base-content/60">{r.created_at.replace('T', ' ').slice(0, 19)}</TableCell>
                    <TableCell className="py-2 pr-4">{r.actor_label || '—'}</TableCell>
                    <TableCell className="py-2 pr-4 font-mono text-xs">{r.action}</TableCell>
                    <TableCell className="py-2 font-mono text-xs">{r.ip}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
