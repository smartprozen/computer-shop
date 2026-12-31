'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/client';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ActionButton } from '@/components/ui/action-button';

type ServiceOption = { id: number; name_bn: string };
type StaffOption = { id: number; full_name: string; username: string };

export type EditableCustomer = {
  id: number;
  code: string;
  name: string;
  phone: string;
  alt_phone: string;
  id_ref_type: string;
  id_ref_number: string;
  email: string;
  address: string;
  service_id: number | null;
  status: string;
  priority: string;
  fee_charged: number;
  notes: string;
  assigned_to: number | null;
};

const inputCls = 'w-full';
const labelCls = 'mb-1 block text-sm font-medium text-base-content/70';

const STATUS_OPTIONS = [
  { value: 'PENDING', label: 'অপেক্ষমাণ / Pending' },
  { value: 'PROCESSING', label: 'চলমান / Processing' },
  { value: 'COMPLETED', label: 'সম্পন্ন / Completed' },
  { value: 'DELIVERED', label: 'ডেলিভারি হয়েছে / Delivered' },
];

export default function CustomerEditForm({
  customer,
  services,
  staff,
}: {
  customer: EditableCustomer;
  services: ServiceOption[];
  staff: StaffOption[];
}) {
  const [form, setForm] = useState({
    name: customer.name,
    phone: customer.phone,
    altPhone: customer.alt_phone,
    idRefType: customer.id_ref_type,
    idRefNumber: customer.id_ref_number,
    email: customer.email,
    address: customer.address,
    serviceId: customer.service_id ? String(customer.service_id) : '',
    status: customer.status,
    priority: customer.priority,
    feeCharged: String(customer.fee_charged ?? 0),
    notes: customer.notes,
    assignedTo: customer.assigned_to ? String(customer.assigned_to) : '',
  });
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);

  function set(key: keyof typeof form, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setBusy('save');
    const res = await apiFetch('/api/customers/' + customer.id, {
      method: 'PATCH',
      body: {
        name: form.name,
        phone: form.phone,
        altPhone: form.altPhone,
        idRefType: form.idRefType,
        idRefNumber: form.idRefNumber,
        email: form.email,
        address: form.address,
        serviceId: form.serviceId ? Number(form.serviceId) : null,
        status: form.status,
        priority: form.priority,
        feeCharged: Number(form.feeCharged) || 0,
        notes: form.notes,
        assignedTo: form.assignedTo ? Number(form.assignedTo) : null,
      },
    });
    setBusy(null);
    if (!res.ok) {
      setMessage({ kind: 'err', text: res.data?.error ?? 'সংরক্ষণ ব্যর্থ হয়েছে। / Save failed.' });
      return;
    }
    setMessage({ kind: 'ok', text: 'সংরক্ষণ হয়েছে। / Saved.' });
  }

  async function onDelete() {
    if (!window.confirm(`"${customer.name}" (${customer.code}) মুছে ফেলবেন? এর সব ভল্ট লিংক ও ইতিহাস মুছে যাবে।`)) return;
    setBusy('delete');
    const res = await apiFetch('/api/customers/' + customer.id, { method: 'DELETE' });
    setBusy(null);
    if (!res.ok) {
      setMessage({ kind: 'err', text: res.data?.error ?? 'মুছে ফেলা যায়নি। / Delete failed.' });
      return;
    }
    window.location.href = '/admin/customers';
  }

  return (
    <form onSubmit={onSave} className="space-y-5">
      {message ? (
        <div
          role="status"
          className={
            message.kind === 'ok'
              ? 'alert alert-success'
              : 'alert alert-error'
          }
        >
          {message.text}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="e-name" className={labelCls}>নাম</label>
          <Input id="e-name" required value={form.name} onChange={(e) => set('name', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="e-phone" className={labelCls}>মোবাইল</label>
          <Input id="e-phone" required value={form.phone} onChange={(e) => set('phone', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="e-alt" className={labelCls}>বিকল্প মোবাইল</label>
          <Input id="e-alt" value={form.altPhone} onChange={(e) => set('altPhone', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="e-email" className={labelCls}>ইমেইল</label>
          <Input id="e-email" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="e-idtype" className={labelCls}>পরিচয়পত্রের ধরন</label>
          <Select id="e-idtype" value={form.idRefType} onChange={(e) => set('idRefType', e.target.value)} className="bg-base-100">
            <option value="NONE">নেই / None</option>
            <option value="NID">NID</option>
            <option value="BRC">জন্মনিবন্ধন / Birth certificate</option>
            <option value="PASSPORT">পাসপোর্ট / Passport</option>
          </Select>
        </div>
        <div>
          <label htmlFor="e-idnum" className={labelCls}>পরিচয়পত্র নম্বর</label>
          <Input id="e-idnum" value={form.idRefNumber} onChange={(e) => set('idRefNumber', e.target.value)} className={inputCls} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="e-address" className={labelCls}>ঠিকানা</label>
          <Input id="e-address" value={form.address} onChange={(e) => set('address', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="e-status" className={labelCls}>স্ট্যাটাস (ধাপ)</label>
          <Select id="e-status" value={form.status} onChange={(e) => set('status', e.target.value)} className="bg-base-100">
            {STATUS_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </Select>
        </div>
        <div>
          <label htmlFor="e-service" className={labelCls}>সেবা</label>
          <Select id="e-service" value={form.serviceId} onChange={(e) => set('serviceId', e.target.value)} className="bg-base-100">
            <option value="">— নির্বাচন করুন —</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>{s.name_bn}</option>
            ))}
          </Select>
        </div>
        <div>
          <label htmlFor="e-assignee" className={labelCls}>দায়িত্বে</label>
          <Select id="e-assignee" value={form.assignedTo} onChange={(e) => set('assignedTo', e.target.value)} className="bg-base-100">
            <option value="">— কেউ না —</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>{s.full_name || s.username}</option>
            ))}
          </Select>
        </div>
        <div>
          <label htmlFor="e-priority" className={labelCls}>গুরুত্ব</label>
          <Select id="e-priority" value={form.priority} onChange={(e) => set('priority', e.target.value)} className="bg-base-100">
            <option value="normal">সাধারণ / Normal</option>
            <option value="urgent">জরুরি / Urgent</option>
          </Select>
        </div>
        <div>
          <label htmlFor="e-fee" className={labelCls}>নেওয়া ফি (৳)</label>
          <Input id="e-fee" type="number" min="0" step="0.01" value={form.feeCharged} onChange={(e) => set('feeCharged', e.target.value)} className={inputCls} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="e-notes" className={labelCls}>নোট</label>
          <Textarea id="e-notes" rows={3} value={form.notes} onChange={(e) => set('notes', e.target.value)} className={inputCls} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <ActionButton type="submit" disabled={busy !== null} className="btn btn-primary">
          {busy === 'save' ? 'সংরক্ষণ হচ্ছে…' : 'পরিবর্তন সংরক্ষণ করুন'}
        </ActionButton>
        <ActionButton
          type="button"
          onClick={onDelete}
          disabled={busy !== null}
          variant="danger-soft"
        >
          {busy === 'delete' ? 'মুছে ফেলা হচ্ছে…' : 'গ্রাহক মুছুন'}
        </ActionButton>
      </div>
    </form>
  );
}
