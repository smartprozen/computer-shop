'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/client';

export type ShopSettingsInitial = {
  name: string;
  nameEn: string;
  tagline: string;
  phone: string;
  address: string;
  logoUrl: string;
  accent: string;
  currency: string;
  disclaimer: string;
  maintenanceMode: boolean;
};

const inputCls =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100';
const labelCls = 'mb-1 block text-sm font-medium text-slate-700';

export default function ShopSettingsForm({ initial }: { initial: ShopSettingsInitial }) {
  const [form, setForm] = useState(initial);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  function set<K extends keyof ShopSettingsInitial>(key: K, value: ShopSettingsInitial[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setBusy(true);
    const res = await apiFetch<{ settings: ShopSettingsInitial }>('/api/settings/shop', { method: 'PUT', body: form });
    setBusy(false);
    if (!res.ok || !res.data?.settings) {
      setMessage({ kind: 'err', text: res.data?.error ?? 'সংরক্ষণ ব্যর্থ হয়েছে। / Save failed.' });
      return;
    }
    setForm(res.data.settings);
    setMessage({ kind: 'ok', text: 'সেটিংস সংরক্ষণ হয়েছে। / Settings saved.' });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      {message ? (
        <div
          role="status"
          className={
            message.kind === 'ok'
              ? 'rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800'
              : 'rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700'
          }
        >
          {message.text}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="s-name" className={labelCls}>দোকানের নাম (বাংলা) *</label>
          <input id="s-name" required value={form.name} onChange={(e) => set('name', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="s-nameen" className={labelCls}>Shop name (English)</label>
          <input id="s-nameen" value={form.nameEn} onChange={(e) => set('nameEn', e.target.value)} className={inputCls} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="s-tagline" className={labelCls}>ট্যাগলাইন</label>
          <input id="s-tagline" value={form.tagline} onChange={(e) => set('tagline', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="s-phone" className={labelCls}>ফোন</label>
          <input id="s-phone" value={form.phone} onChange={(e) => set('phone', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="s-logo" className={labelCls}>লোগো URL</label>
          <input id="s-logo" type="url" value={form.logoUrl} onChange={(e) => set('logoUrl', e.target.value)} placeholder="https://…" className={`${inputCls} font-mono`} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="s-address" className={labelCls}>ঠিকানা</label>
          <input id="s-address" value={form.address} onChange={(e) => set('address', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="s-accent" className={labelCls}>ব্র্যান্ড রঙ (accent)</label>
          <div className="flex items-center gap-2">
            <input id="s-accent" type="color" value={/^#[0-9a-fA-F]{6}$/.test(form.accent) ? form.accent : '#0d9488'} onChange={(e) => set('accent', e.target.value)} className="h-10 w-14 cursor-pointer rounded border border-slate-300" />
            <input value={form.accent} onChange={(e) => set('accent', e.target.value)} className={`${inputCls} font-mono`} placeholder="#0d9488" />
          </div>
        </div>
        <div>
          <label htmlFor="s-currency" className={labelCls}>মুদ্রা চিহ্ন</label>
          <input id="s-currency" value={form.currency} onChange={(e) => set('currency', e.target.value)} className={inputCls} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="s-disclaimer" className={labelCls}>আইনি দাবিত্যাগ (disclaimer)</label>
          <textarea id="s-disclaimer" rows={3} value={form.disclaimer} onChange={(e) => set('disclaimer', e.target.value)} className={inputCls} />
        </div>
      </div>

      <div className="flex items-start justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
        <div>
          <p className="font-medium text-slate-900">রক্ষণাবেক্ষণ মোড / Maintenance mode</p>
          <p className="mt-1 text-sm text-slate-600">
            চালু থাকলে সাধারণ দর্শকরা রক্ষণাবেক্ষণ বার্তা দেখবে। অ্যাডমিন প্যানেল ও লগইন খোলা থাকবে।
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2">
          <input type="checkbox" checked={form.maintenanceMode} onChange={(e) => set('maintenanceMode', e.target.checked)} className="h-5 w-5 accent-amber-600" />
          <span className="text-sm font-medium">{form.maintenanceMode ? 'চালু' : 'বন্ধ'}</span>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className="rounded-lg bg-teal-700 px-5 py-2.5 font-medium text-white hover:bg-teal-800 disabled:opacity-60">
          {busy ? 'সংরক্ষণ হচ্ছে…' : 'সংরক্ষণ করুন / Save settings'}
        </button>
        <a href="/admin" className="text-sm text-slate-600 hover:underline">← ড্যাশবোর্ডে ফিরুন</a>
      </div>
    </form>
  );
}
