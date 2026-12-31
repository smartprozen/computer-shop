import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requirePageAuth } from '@/lib/auth';
import { CUSTOMER_STATUS_LABELS, linkState, type CustomerStatus, type VaultLinkRow } from '@/lib/crm';
import { getDb } from '@/lib/db';
import { hasPermission } from '@/lib/permissions';
import CustomerEditForm from './CustomerEditForm';
import VaultLinkManager from './VaultLinkManager';

export const dynamic = 'force-dynamic';

type ParamProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: ParamProps) {
  const { id } = await params;
  return { title: `গ্রাহক #${id} — অ্যাডমিন` };
}

export default async function CustomerDetailPage({ params }: ParamProps) {
  const auth = await requirePageAuth('customers:read');
  const { id: rawId } = await params;
  if (!/^\d+$/.test(rawId)) notFound();
  const id = Number(rawId);
  const db = getDb();

  const customer = db
    .prepare(
      `SELECT c.*, s.name_bn AS service_bn, s.name_en AS service_en, u.full_name AS assigned_name
       FROM customers c
       LEFT JOIN services s ON s.id = c.service_id
       LEFT JOIN users u ON u.id = c.assigned_to
       WHERE c.id = ?`
    )
    .get(id) as (Record<string, any> & { id: number; code: string; name: string; status: CustomerStatus }) | undefined;
  if (!customer) notFound();

  const canWrite = hasPermission(auth.user.role, 'customers:write');
  const canFiles = hasPermission(auth.user.role, 'files:manage');

  const services = db.prepare('SELECT id, name_bn FROM services ORDER BY sort_order, id').all() as { id: number; name_bn: string }[];
  const staff = db
    .prepare("SELECT id, full_name, username FROM users WHERE is_active = 1 AND role != 'CUSTOMER' ORDER BY full_name, username")
    .all() as { id: number; full_name: string; username: string }[];

  const links = canFiles
    ? (db.prepare('SELECT * FROM vault_links WHERE customer_id = ? ORDER BY id DESC').all(id) as VaultLinkRow[]).map((l) => ({
        id: l.id,
        label: l.label,
        url: l.url,
        category: l.category,
        mime_tag: l.mime_tag,
        notes: l.notes,
        expires_at: l.expires_at,
        is_folder: l.is_folder,
        is_active: l.is_active,
        last_accessed_at: l.last_accessed_at,
        created_at: l.created_at,
        state: linkState(l),
      }))
    : [];

  const activity = db
    .prepare(
      `SELECT a.id, a.action, a.detail, a.created_at, u.username AS actor_username
       FROM activity_log a LEFT JOIN users u ON u.id = a.actor_user_id
       WHERE a.customer_id = ? ORDER BY a.id DESC LIMIT 100`
    )
    .all(id) as { id: number; action: string; detail: string; created_at: string; actor_username: string | null }[];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/admin/customers" className="text-sm text-base-content/60 hover:underline">← গ্রাহক তালিকা</Link>
          <h1 className="mt-2 flex flex-wrap items-center gap-3 text-2xl font-bold text-base-content">
            <span>{customer.name}</span>
            <span className="font-mono text-base font-medium text-base-content/60">{customer.code}</span>
          </h1>
          <p className="mt-1 text-sm text-base-content/60">
            স্ট্যাটাস: <span className="bn font-medium text-base-content">{CUSTOMER_STATUS_LABELS[customer.status]}</span>
            {customer.service_bn ? <span> · সেবা: <span className="bn">{customer.service_bn}</span></span> : null}
            {customer.assigned_name ? <span> · দায়িত্বে: {customer.assigned_name}</span> : null}
          </p>
        </div>
        <div className="text-right text-xs text-base-content/60">
          <p>তৈরি: {String(customer.created_at).replace('T', ' ').slice(0, 16)}</p>
          <p>হালনাগাদ: {String(customer.updated_at).replace('T', ' ').slice(0, 16)}</p>
        </div>
      </div>

      {canWrite ? (
        <section className="card border border-base-300 bg-base-100 p-6 shadow-sm">
          <h2 className="mb-4 text-lg font-semibold text-base-content">গ্রাহকের তথ্য ও স্ট্যাটাস</h2>
          <CustomerEditForm
            customer={{
              id: customer.id,
              code: customer.code,
              name: customer.name,
              phone: customer.phone,
              alt_phone: customer.alt_phone,
              id_ref_type: customer.id_ref_type,
              id_ref_number: customer.id_ref_number,
              email: customer.email,
              address: customer.address,
              service_id: customer.service_id,
              status: customer.status,
              priority: customer.priority,
              fee_charged: customer.fee_charged,
              notes: customer.notes,
              assigned_to: customer.assigned_to,
            }}
            services={services}
            staff={staff}
          />
        </section>
      ) : (
        <section className="card border border-base-300 bg-base-100 p-6 shadow-sm">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div><dt className="text-base-content/60">মোবাইল</dt><dd className="font-mono text-base-content">{customer.phone}</dd></div>
            <div><dt className="text-base-content/60">বিকল্প মোবাইল</dt><dd className="font-mono text-base-content">{customer.alt_phone || '—'}</dd></div>
            <div><dt className="text-base-content/60">ইমেইল</dt><dd className="text-base-content">{customer.email || '—'}</dd></div>
            <div><dt className="text-base-content/60">ঠিকানা</dt><dd className="text-base-content">{customer.address || '—'}</dd></div>
            <div><dt className="text-base-content/60">পরিচয়পত্র</dt><dd className="text-base-content">{customer.id_ref_type} {customer.id_ref_number}</dd></div>
            <div><dt className="text-base-content/60">ফি</dt><dd className="text-base-content">৳{customer.fee_charged}</dd></div>
            <div className="sm:col-span-2"><dt className="text-base-content/60">নোট</dt><dd className="whitespace-pre-line text-base-content">{customer.notes || '—'}</dd></div>
          </dl>
        </section>
      )}

      {canFiles ? (
        <section className="card border border-base-300 bg-base-100 p-6 shadow-sm">
          <h2 className="mb-1 text-lg font-semibold text-base-content">ফাইল ও ফোল্ডার ভল্ট / File &amp; folder vault</h2>
          <p className="mb-4 text-xs text-base-content/60">লিংক শুধু staff খুলতে পারেন। প্রতিটি ওপেন অডিট লগে যায়।</p>
          <VaultLinkManager customerId={customer.id} initialLinks={links} />
        </section>
      ) : null}

      <section className="card border border-base-300 bg-base-100 p-6 shadow-sm">
        <h2 className="mb-4 text-lg font-semibold text-base-content">কাজের ইতিহাস / Activity</h2>
        {activity.length === 0 ? (
          <p className="text-sm text-base-content/60">কোনো ইতিহাস নেই।</p>
        ) : (
          <ol className="space-y-2 text-sm">
            {activity.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-base-200 pb-2 last:border-0">
                <span className="font-mono text-xs text-base-content/50">{a.created_at.replace('T', ' ').slice(0, 19)}</span>
                <span className="font-mono text-xs text-primary">{a.action}</span>
                <span className="bn text-base-content/80">{a.detail}</span>
                {a.actor_username ? <span className="text-xs text-base-content/50">— {a.actor_username}</span> : null}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
