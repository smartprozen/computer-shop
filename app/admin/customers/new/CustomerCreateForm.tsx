'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/client';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ActionButton } from '@/components/ui/action-button';

type ServiceOption = { id: number; name_bn: string };
type StaffOption = { id: number; full_name: string; username: string };

const inputCls = 'w-full';
const labelCls = 'mb-1 block text-sm font-medium text-base-content/70';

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
        <div role="alert" className="alert alert-error">{error}</div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="c-name" className={labelCls}>নাম <span className="text-error">*</span></label>
          <Input id="c-name" required value={form.name} onChange={(e) => set('name', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="c-phone" className={labelCls}>মোবাইল <span className="text-error">*</span></label>
          <Input id="c-phone" required value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="01XXXXXXXXX" className={inputCls} />
        </div>
        <div>
          <label htmlFor="c-alt" className={labelCls}>বিকল্প মোবাইল</label>
          <Input id="c-alt" value={form.altPhone} onChange={(e) => set('altPhone', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="c-email" className={labelCls}>ইমেইল</label>
          <Input id="c-email" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="c-idtype" className={labelCls}>পরিচয়পত্রের ধরন</label>
          <Select id="c-idtype" value={form.idRefType} onChange={(e) => set('idRefType', e.target.value)} className="bg-base-100">
            <option value="NONE">নেই / None</option>
            <option value="NID">জাতীয় পরিচয়পত্র / NID</option>
            <option value="BRC">জন্মনিবন্ধন / Birth certificate</option>
            <option value="PASSPORT">পাসপোর্ট / Passport</option>
          </Select>
        </div>
        <div>
          <label htmlFor="c-idnum" className={labelCls}>পরিচয়পত্র নম্বর</label>
          <Input id="c-idnum" value={form.idRefNumber} onChange={(e) => set('idRefNumber', e.target.value)} className={inputCls} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="c-address" className={labelCls}>ঠিকানা</label>
          <Input id="c-address" value={form.address} onChange={(e) => set('address', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="c-service" className={labelCls}>সেবা</label>
          <Select id="c-service" value={form.serviceId} onChange={(e) => set('serviceId', e.target.value)} className="bg-base-100">
            <option value="">— নির্বাচন করুন —</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>{s.name_bn}</option>
            ))}
          </Select>
        </div>
        <div>
          <label htmlFor="c-assignee" className={labelCls}>দায়িত্বে</label>
          <Select id="c-assignee" value={form.assignedTo} onChange={(e) => set('assignedTo', e.target.value)} className="bg-base-100">
            <option value="">আমি (ডিফল্ট)</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>{s.full_name || s.username}</option>
            ))}
          </Select>
        </div>
        <div>
          <label htmlFor="c-priority" className={labelCls}>গুরুত্ব</label>
          <Select id="c-priority" value={form.priority} onChange={(e) => set('priority', e.target.value)} className="bg-base-100">
            <option value="normal">সাধারণ / Normal</option>
            <option value="urgent">জরুরি / Urgent</option>
          </Select>
        </div>
        <div>
          <label htmlFor="c-fee" className={labelCls}>নেওয়া ফি (৳)</label>
          <Input id="c-fee" type="number" min="0" step="0.01" value={form.feeCharged} onChange={(e) => set('feeCharged', e.target.value)} className={inputCls} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="c-notes" className={labelCls}>নোট</label>
          <Textarea id="c-notes" rows={3} value={form.notes} onChange={(e) => set('notes', e.target.value)} className={inputCls} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <ActionButton type="submit" disabled={busy} className="btn btn-primary">
          {busy ? 'সংরক্ষণ হচ্ছে…' : 'গ্রাহক তৈরি করুন'}
        </ActionButton>
        <a href="/admin/customers" className="text-sm text-base-content/70 hover:underline">বাতিল</a>
      </div>
    </form>
  );
}
