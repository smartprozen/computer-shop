'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/client';

type ServiceOption = { id: number; name_bn: string };
type StaffOption = { id: number; full_name: string; username: string };

const inputCls =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100';
const labelCls = 'mb-1 block text-sm font-medium text-slate-700';

export default function CustomerCreateForm({ services, staff }: { services: ServiceOption[]; staff: StaffOption[] }) {
  const [form, setForm] = useState({
    name: '',
    phone: '',
    altPhone: '',
    idRefType: 'NONE',
    idRefNumber: '',
    email: '',
    address: '',
    serviceId: '',
    priority: 'normal',
    feeCharged: '0',
    assignedTo: '',
    notes: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function set(key: keyof typeof form, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const res = await apiFetch<{ id: number }>('/api/customers', {
      method: 'POST',
      body: {
        name: form.name,
        phone: form.phone,
        altPhone: form.altPhone,
        idRefType: form.idRefType,
        idRefNumber: form.idRefNumber,
        email: form.email,
        address: form.address,
        serviceId: form.serviceId ? Number(form.serviceId) : null,
        priority: form.priority,
        feeCharged: Number(form.feeCharged) || 0,
        assignedTo: form.assignedTo ? Number(form.assignedTo) : null,
        notes: form.notes,
      },
    });
    setBusy(false);
    if (!res.ok || !res.data?.id) {
      setError(res.data?.error ?? 'গ্রাহক তৈরি করা যায়নি। / Could not create the customer.');
      return;
    }
    window.location.href = `/admin/customers/${res.data.id}`;
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      {error ? (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="c-name" className={labelCls}>নাম <span className="text-red-600">*</span></label>
          <input id="c-name" required value={form.name} onChange={(e) => set('name', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="c-phone" className={labelCls}>মোবাইল <span className="text-red-600">*</span></label>
          <input id="c-phone" required value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="01XXXXXXXXX" className={inputCls} />
        </div>
        <div>
          <label htmlFor="c-alt" className={labelCls}>বিকল্প মোবাইল</label>
          <input id="c-alt" value={form.altPhone} onChange={(e) => set('altPhone', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="c-email" className={labelCls}>ইমেইল</label>
          <input id="c-email" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="c-idtype" className={labelCls}>পরিচয়পত্রের ধরন</label>
          <select id="c-idtype" value={form.idRefType} onChange={(e) => set('idRefType', e.target.value)} className={`${inputCls} bg-white`}>
            <option value="NONE">নেই / None</option>
            <option value="NID">জাতীয় পরিচয়পত্র / NID</option>
            <option value="BRC">জন্মনিবন্ধন / Birth certificate</option>
            <option value="PASSPORT">পাসপোর্ট / Passport</option>
          </select>
        </div>
        <div>
          <label htmlFor="c-idnum" className={labelCls}>পরিচয়পত্র নম্বর</label>
          <input id="c-idnum" value={form.idRefNumber} onChange={(e) => set('idRefNumber', e.target.value)} className={inputCls} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="c-address" className={labelCls}>ঠিকানা</label>
          <input id="c-address" value={form.address} onChange={(e) => set('address', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="c-service" className={labelCls}>সেবা</label>
          <select id="c-service" value={form.serviceId} onChange={(e) => set('serviceId', e.target.value)} className={`${inputCls} bg-white`}>
            <option value="">— নির্বাচন করুন —</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>{s.name_bn}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="c-assignee" className={labelCls}>দায়িত্বে</label>
          <select id="c-assignee" value={form.assignedTo} onChange={(e) => set('assignedTo', e.target.value)} className={`${inputCls} bg-white`}>
            <option value="">আমি (ডিফল্ট)</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>{s.full_name || s.username}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="c-priority" className={labelCls}>গুরুত্ব</label>
          <select id="c-priority" value={form.priority} onChange={(e) => set('priority', e.target.value)} className={`${inputCls} bg-white`}>
            <option value="normal">সাধারণ / Normal</option>
            <option value="urgent">জরুরি / Urgent</option>
          </select>
        </div>
        <div>
          <label htmlFor="c-fee" className={labelCls}>নেওয়া ফি (৳)</label>
          <input id="c-fee" type="number" min="0" step="0.01" value={form.feeCharged} onChange={(e) => set('feeCharged', e.target.value)} className={inputCls} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="c-notes" className={labelCls}>নোট</label>
          <textarea id="c-notes" rows={3} value={form.notes} onChange={(e) => set('notes', e.target.value)} className={inputCls} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className="rounded-lg bg-teal-700 px-5 py-2.5 font-medium text-white hover:bg-teal-800 disabled:opacity-60">
          {busy ? 'সংরক্ষণ হচ্ছে…' : 'গ্রাহক তৈরি করুন'}
        </button>
        <a href="/admin/customers" className="text-sm text-slate-600 hover:underline">বাতিল</a>
      </div>
    </form>
  );
}
