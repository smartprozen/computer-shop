'use client';

import Link from 'next/link';
import { useState } from 'react';
import { apiFetch } from '@/lib/client';
import { Select } from '@/components/ui/select';
import { ActionButton } from '@/components/ui/action-button';

export type RequestItem = {
  id: number;
  token: string;
  customer_id: number | null;
  customer_code: string | null;
  name: string;
  phone: string;
  email: string;
  message: string;
  status: string;
  ip: string;
  created_at: string;
  service_bn: string | null;
};

const STATUS_OPTIONS = [
  { value: 'NEW', label: 'নতুন / New' },
  { value: 'CONTACTED', label: 'যোগাযোগ হয়েছে / Contacted' },
  { value: 'CONVERTED', label: 'কাজ গৃহীত / Converted' },
  { value: 'CLOSED', label: 'বন্ধ / Closed' },
];

const STATUS_CLS: Record<string, string> = {
  NEW: 'badge badge-info',
  CONTACTED: 'badge badge-warning',
  CONVERTED: 'badge badge-success',
  CLOSED: 'badge badge-neutral',
};

export default function RequestsManager({
  initialRequests,
  canWrite,
}: {
  initialRequests: RequestItem[];
  canWrite: boolean;
}) {
  const [requests, setRequests] = useState(initialRequests);
  const [messages, setMessages] = useState<Record<number, { kind: 'ok' | 'err'; text: string }>>({});
  const [busyId, setBusyId] = useState<number | null>(null);

  async function update(id: number, body: Record<string, unknown>, okText: string) {
    setBusyId(id);
    const res = await apiFetch<{ request: RequestItem; createdCustomerCode?: string | null }>(`/api/requests/${id}`, {
      method: 'PATCH',
      body,
    });
    setBusyId(null);
    if (!res.ok || !res.data?.request) {
      setMessages((m) => ({ ...m, [id]: { kind: 'err', text: res.data?.error ?? 'আপডেট ব্যর্থ হয়েছে।' } }));
      return;
    }
    setRequests((prev) => prev.map((r) => (r.id === id ? { ...r, ...res.data!.request } : r)));
    const extra = res.data.createdCustomerCode ? ` (${res.data.createdCustomerCode})` : '';
    setMessages((m) => ({ ...m, [id]: { kind: 'ok', text: okText + extra } }));
  }

  if (requests.length === 0) {
    return (
      <div className="card border border-base-300 bg-base-100 px-4 py-10 text-center text-base-content/60 shadow-sm">
        কোনো আবেদন পাওয়া যায়নি।
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {requests.map((r) => (
        <article key={r.id} className="card border border-base-300 bg-base-100 p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-semibold text-base-content">{r.name}</span>
                <span className="font-mono text-xs text-base-content/60">{r.phone}</span>
                {r.email ? <span className="text-xs text-base-content/60">{r.email}</span> : null}
                <span className={`bn rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_CLS[r.status] ?? 'bg-base-200 text-base-content/70'}`}>
                  {STATUS_OPTIONS.find((s) => s.value === r.status)?.label ?? r.status}
                </span>
              </p>
              <p className="mt-1 text-xs text-base-content/60">
                #{r.id} · টোকেন{' '}
                <Link href={`/track?token=${encodeURIComponent(r.token)}`} className="font-mono text-primary hover:underline">
                  {r.token}
                </Link>
                {r.service_bn ? <span className="bn"> · সেবা: {r.service_bn}</span> : null}
                {' '}· {r.created_at.replace('T', ' ').slice(0, 16)} UTC · IP {r.ip || '—'}
              </p>
              {r.message ? <p className="bn mt-2 whitespace-pre-line rounded-lg bg-base-200 px-3 py-2 text-sm text-base-content/80">{r.message}</p> : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {r.customer_id ? (
                <Link href={`/admin/customers/${r.customer_id}`} className="rounded-lg border border-primary px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/10">
                  গ্রাহক {r.customer_code ?? `#${r.customer_id}`}
                </Link>
              ) : canWrite ? (
                <ActionButton
                  type="button"
                  disabled={busyId === r.id}
                  onClick={() => update(r.id, { createCustomer: true, status: 'CONVERTED' }, 'গ্রাহক তৈরি হয়েছে')}
                  className="btn btn-primary btn-sm"
                >
                  গ্রাহকে রূপান্তর করুন
                </ActionButton>
              ) : null}
              {canWrite ? (
                <Select
                  value={r.status}
                  disabled={busyId === r.id}
                  onChange={(e) => update(r.id, { status: e.target.value }, 'স্ট্যাটাস আপডেট হয়েছে।')}
                  className="rounded-lg border border-base-300 bg-base-100 px-2 py-1.5 text-xs"
                  aria-label={`স্ট্যাটাস বদলান #${r.id}`}
                >
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </Select>
              ) : null}
            </div>
          </div>
          {messages[r.id] ? (
            <p
              role="status"
              className={`mt-2 rounded-lg border px-3 py-1.5 text-xs ${
                messages[r.id].kind === 'ok'
                  ? 'border-success/40 bg-success/10 text-success'
                  : 'border-error/40 bg-error/10 text-error'
              }`}
            >
              {messages[r.id].text}
            </p>
          ) : null}
        </article>
      ))}
    </div>
  );
}
