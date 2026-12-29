import { requirePageAuth } from '@/lib/auth';
import { getDb } from '@/lib/db';
import CustomerCreateForm from './CustomerCreateForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'নতুন গ্রাহক — অ্যাডমিন' };

export default async function NewCustomerPage() {
  await requirePageAuth('customers:write', { nextPath: '/admin/customers/new' });
  const db = getDb();
  const services = db.prepare('SELECT id, name_bn FROM services WHERE is_active = 1 ORDER BY sort_order, id').all() as {
    id: number;
    name_bn: string;
  }[];
  const staff = db
    .prepare("SELECT id, full_name, username FROM users WHERE is_active = 1 AND role != 'CUSTOMER' ORDER BY full_name, username")
    .all() as { id: number; full_name: string; username: string }[];

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <a href="/admin/customers" className="text-sm text-slate-500 hover:underline">← গ্রাহক তালিকা</a>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">নতুন গ্রাহক / New customer</h1>
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <CustomerCreateForm services={services} staff={staff} />
      </div>
    </div>
  );
}
