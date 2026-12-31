import Link from 'next/link';
import { requirePageAuth } from '@/lib/auth';
import { CUSTOMER_STATUS_LABELS, likePattern, type CustomerStatus } from '@/lib/crm';
import { getDb } from '@/lib/db';
import { hasPermission } from '@/lib/permissions';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'গ্রাহক তালিকা — অ্যাডমিন' };

type Row = {
  id: number;
  code: string;
  name: string;
  phone: string;
  status: CustomerStatus;
  priority: string;
  fee_charged: number;
  created_at: string;
  service_bn: string | null;
  assigned_name: string | null;
  link_count: number;
};

const STATUS_BADGE: Record<CustomerStatus, string> = {
  PENDING: 'bg-base-200 text-base-content/80',
  PROCESSING: 'badge badge-warning',
  COMPLETED: 'badge badge-info',
  DELIVERED: 'badge badge-success',
};

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; serviceId?: string }>;
}) {
  const auth = await requirePageAuth('customers:read', { nextPath: '/admin/customers' });
  const params = await searchParams;
  const db = getDb();

  const q = (params.q ?? '').trim();
  const status = params.status ?? '';
  const serviceId = params.serviceId ?? '';

  const where: string[] = [];
  const values: unknown[] = [];
  if (q) {
    where.push("(c.name LIKE ? ESCAPE '\\' OR c.phone LIKE ? ESCAPE '\\' OR c.code LIKE ? ESCAPE '\\' OR c.email LIKE ? ESCAPE '\\')");
    const p = likePattern(q);
    values.push(p, p, p, p);
  }
  if (status && ['PENDING', 'PROCESSING', 'COMPLETED', 'DELIVERED'].includes(status)) {
    where.push('c.status = ?');
    values.push(status);
  }
  if (serviceId && /^\d+$/.test(serviceId)) {
    where.push('c.service_id = ?');
    values.push(Number(serviceId));
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT c.id, c.code, c.name, c.phone, c.status, c.priority, c.fee_charged, c.created_at,
              s.name_bn AS service_bn, u.full_name AS assigned_name,
              (SELECT COUNT(*) FROM vault_links v WHERE v.customer_id = c.id) AS link_count
       FROM customers c
       LEFT JOIN services s ON s.id = c.service_id
       LEFT JOIN users u ON u.id = c.assigned_to
       ${whereSql}
       ORDER BY c.id DESC LIMIT 300`
    )
    .all(...values) as Row[];
  const services = db.prepare('SELECT id, name_bn FROM services ORDER BY sort_order, id').all() as { id: number; name_bn: string }[];
  const canWrite = hasPermission(auth.user.role, 'customers:write');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-base-content">গ্রাহক / Customers</h1>
          <p className="mt-1 text-sm text-base-content/60">মোট {rows.length} টি গ্রাহক দেখানো হচ্ছে</p>
        </div>
        {canWrite ? (
          <Link href="/admin/customers/new" className="btn btn-primary btn-sm">
            + নতুন গ্রাহক / New customer
          </Link>
        ) : null}
      </div>

      <form method="GET" action="/admin/customers" className="flex flex-wrap items-end gap-2 rounded-xl border border-base-300 bg-base-100 p-4 shadow-sm">
        <div className="min-w-[200px] flex-1">
          <label htmlFor="q" className="mb-1 block text-xs font-medium text-base-content/70">খুঁজুন (নাম, ফোন, কোড)</label>
          <Input id="q" name="q" defaultValue={q} placeholder="যেমন: CS-2026-0001 বা 017…" className="text-sm" />
        </div>
        <div>
          <label htmlFor="status" className="mb-1 block text-xs font-medium text-base-content/70">স্ট্যাটাস</label>
          <Select id="status" name="status" defaultValue={status} className="text-sm">
            <option value="">সব</option>
            {(Object.keys(CUSTOMER_STATUS_LABELS) as CustomerStatus[]).map((s) => (
              <option key={s} value={s}>{CUSTOMER_STATUS_LABELS[s]}</option>
            ))}
          </Select>
        </div>
        <div>
          <label htmlFor="serviceId" className="mb-1 block text-xs font-medium text-base-content/70">সেবা</label>
          <Select id="serviceId" name="serviceId" defaultValue={serviceId} className="max-w-[220px]">
            <option value="">সব সেবা</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>{s.name_bn}</option>
            ))}
          </Select>
        </div>
        <Button type="submit" variant="secondary" size="sm">ফিল্টার</Button>
        <a href="/admin/customers" className="text-sm text-base-content/60 hover:underline">রিসেট</a>
      </form>

      <p className="text-xs text-base-content/50 sm:hidden">টেবিল বাঁয়ে-ডানে স্ক্রল করুন →</p>
      <div className="card overflow-x-auto border border-base-300 bg-base-100 shadow-sm">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="bg-base-200 text-base-content/60">
            <tr>
              <th className="px-4 py-3 font-medium">কোড</th>
              <th className="px-4 py-3 font-medium">নাম</th>
              <th className="px-4 py-3 font-medium">মোবাইল</th>
              <th className="px-4 py-3 font-medium">সেবা</th>
              <th className="px-4 py-3 font-medium">স্ট্যাটাস</th>
              <th className="px-4 py-3 font-medium">দায়িত্বে</th>
              <th className="px-4 py-3 font-medium">লিংক</th>
              <th className="px-4 py-3 font-medium">তৈরি</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-base-200 hover:bg-base-200">
                <td className="px-4 py-2.5 font-mono text-xs">
                  <Link href={`/admin/customers/${r.id}`} className="text-primary hover:underline">{r.code}</Link>
                </td>
                <td className="px-4 py-2.5">
                  <Link href={`/admin/customers/${r.id}`} className="font-medium text-base-content hover:text-primary">
                    {r.name}
                  </Link>
                  {r.priority === 'urgent' ? <span className="bn ml-2 rounded bg-error/15 px-1.5 py-0.5 text-[11px] font-medium text-error">জরুরি</span> : null}
                </td>
                <td className="px-4 py-2.5 font-mono text-xs">{r.phone}</td>
                <td className="bn px-4 py-2.5 text-base-content/80">{r.service_bn ?? '—'}</td>
                <td className="px-4 py-2.5">
                  <span className={`bn inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE[r.status]}`}>
                    {CUSTOMER_STATUS_LABELS[r.status]}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-base-content/70">{r.assigned_name || '—'}</td>
                <td className="px-4 py-2.5 text-base-content/70">{r.link_count}</td>
                <td className="px-4 py-2.5 text-xs text-base-content/60">{r.created_at.replace('T', ' ').slice(0, 16)}</td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="bn px-4 py-10 text-left text-base-content/60 sm:text-center">কোনো গ্রাহক পাওয়া যায়নি।</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
