'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/client';

export type LinkItem = {
  id: number;
  label: string;
  url: string;
  category: string;
  mime_tag: string;
  notes: string;
  expires_at: string | null;
  is_folder: number;
  is_active: number;
  last_accessed_at: string | null;
  created_at: string;
  state: 'active' | 'expired' | 'inactive';
};

const CATEGORIES: { value: string; label: string }[] = [
  { value: 'drive', label: 'Google Drive' },
  { value: 'onedrive', label: 'OneDrive' },
  { value: 'dropbox', label: 'Dropbox' },
  { value: 'local', label: 'লোকাল / Local' },
  { value: 'cloud', label: 'ক্লাউড / Cloud' },
  { value: 'other', label: 'অন্যান্য / Other' },
];

const STATE_BADGE: Record<string, { label: string; cls: string }> = {
  active: { label: 'সক্রিয়', cls: 'bg-green-100 text-green-800' },
  expired: { label: 'মেয়াদ শেষ', cls: 'bg-amber-100 text-amber-800' },
  inactive: { label: 'নিষ্ক্রিয়', cls: 'bg-slate-200 text-slate-600' },
};

const inputCls =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100';
const labelCls = 'mb-1 block text-xs font-medium text-slate-600';

export default function VaultLinkManager({ customerId, initialLinks }: { customerId: number; initialLinks: LinkItem[] }) {
  const [links, setLinks] = useState<LinkItem[]>(initialLinks);
  const [form, setForm] = useState({
    label: '',
    url: '',
    category: 'drive',
    mimeTag: '',
    notes: '',
    expiresAt: '',
    isFolder: false,
  });
  const [error, setError] = useState('');
  const [okMsg, setOkMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  function set(key: keyof typeof form, value: string | boolean) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function onAdd(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setOkMsg('');
    setBusy(true);
    const res = await apiFetch<{ link: LinkItem }>(`/api/customers/${customerId}/links`, {
      method: 'POST',
      body: {
        label: form.label,
        url: form.url,
        category: form.category,
        mimeTag: form.mimeTag,
        notes: form.notes,
        expiresAt: form.expiresAt || null,
        isFolder: form.isFolder,
      },
    });
    setBusy(false);
    if (!res.ok || !res.data?.link) {
      setError(res.data?.error ?? 'লিংক যোগ করা যায়নি। / Could not add the link.');
      return;
    }
    const link = res.data.link;
    setLinks((prev) => [{ ...link, state: link.state ?? 'active' }, ...prev]);
    setForm({ label: '', url: '', category: 'drive', mimeTag: '', notes: '', expiresAt: '', isFolder: false });
    setOkMsg('লিংক যোগ হয়েছে। / Link added.');
  }

  async function onDelete(id: number, label: string) {
    if (!window.confirm(`"${label}" লিংকটি স্থায়ীভাবে মুছবেন?`)) return;
    const res = await apiFetch(`/api/links/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      setError(res.data?.error ?? 'মুছে ফেলা যায়নি।');
      return;
    }
    setLinks((prev) => prev.filter((l) => l.id !== id));
  }

  async function onToggle(id: number, nextActive: boolean) {
    const res = await apiFetch<{ link: LinkItem }>(`/api/links/${id}`, { method: 'PATCH', body: { isActive: nextActive } });
    if (!res.ok || !res.data?.link) {
      setError(res.data?.error ?? 'পরিবর্তন ব্যর্থ হয়েছে।');
      return;
    }
    setLinks((prev) => prev.map((l) => (l.id === id ? { ...l, ...res.data!.link } : l)));
  }

  async function onCopy(link: LinkItem) {
    const url = `${window.location.origin}/api/vault/links/${link.id}/open`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(link.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      setError('কপি করা যায়নি। লিংকটি সরাসরি কপি করুন।');
    }
  }

  return (
    <div className="space-y-5">
      <form onSubmit={onAdd} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="vl-label" className={labelCls}>লেবেল <span className="text-red-600">*</span></label>
            <input id="vl-label" required maxLength={150} value={form.label} onChange={(e) => set('label', e.target.value)} placeholder="যেমন: NID স্ক্যান PDF" className={inputCls} />
          </div>
          <div>
            <label htmlFor="vl-cat" className={labelCls}>ক্যাটাগরি</label>
            <select id="vl-cat" value={form.category} onChange={(e) => set('category', e.target.value)} className={`${inputCls} bg-white`}>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="vl-url" className={labelCls}>লিংক (http/https) <span className="text-red-600">*</span></label>
            <input id="vl-url" required type="url" value={form.url} onChange={(e) => set('url', e.target.value)} placeholder="https://drive.google.com/..." className={`${inputCls} font-mono`} />
          </div>
          <div>
            <label htmlFor="vl-mime" className={labelCls}>ফাইলের ধরন (mime tag)</label>
            <input id="vl-mime" maxLength={40} value={form.mimeTag} onChange={(e) => set('mimeTag', e.target.value)} placeholder="pdf / jpg / folder" className={inputCls} />
          </div>
          <div>
            <label htmlFor="vl-exp" className={labelCls}>মেয়াদ শেষ (ঐচ্ছিক)</label>
            <input id="vl-exp" type="date" value={form.expiresAt} onChange={(e) => set('expiresAt', e.target.value)} className={inputCls} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="vl-notes" className={labelCls}>নোট</label>
            <input id="vl-notes" maxLength={500} value={form.notes} onChange={(e) => set('notes', e.target.value)} className={inputCls} />
          </div>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={form.isFolder} onChange={(e) => set('isFolder', e.target.checked)} className="h-4 w-4 accent-teal-700" />
          এটি একটি ফোল্ডার লিংক
        </label>
        {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}
        {okMsg ? <p role="status" className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">{okMsg}</p> : null}
        <button type="submit" disabled={busy} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60">
          {busy ? 'যোগ হচ্ছে…' : '+ লিংক যোগ করুন'}
        </button>
      </form>

      {links.length === 0 ? (
        <p className="text-sm text-slate-500">এই গ্রাহকের জন্য এখনো কোনো লিংক নেই।</p>
      ) : (
        <ul className="space-y-2">
          {links.map((l) => {
            const badge = STATE_BADGE[l.state] ?? STATE_BADGE.active;
            return (
              <li key={l.id} className="rounded-xl border border-slate-200 p-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-900">
                      <span>{l.is_folder ? '📁' : '📄'}</span>
                      <span>{l.label}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-normal text-slate-600">
                        {CATEGORIES.find((c) => c.value === l.category)?.label ?? l.category}
                      </span>
                      {l.mime_tag ? <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">{l.mime_tag}</span> : null}
                      <span className={`bn rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.cls}`}>{badge.label}</span>
                    </p>
                    <p className="mt-1 truncate font-mono text-xs text-slate-500" title={l.url}>{l.url}</p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      মেয়াদ: {l.expires_at ? l.expires_at.replace('T', ' ').slice(0, 16) + ' UTC' : 'নেই'}
                      {l.last_accessed_at ? ` · সর্বশেষ খোলা: ${l.last_accessed_at.replace('T', ' ').slice(0, 16)}` : ''}
                      {l.notes ? ` · ${l.notes}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {l.state === 'active' ? (
                      <a
                        href={`/api/vault/links/${l.id}/open`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
                      >
                        খুলুন ↗
                      </a>
                    ) : null}
                    <button type="button" onClick={() => onCopy(l)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                      {copiedId === l.id ? 'কপি হয়েছে ✓' : 'কপি'}
                    </button>
                    <button type="button" onClick={() => onToggle(l.id, l.is_active !== 1)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                      {l.is_active === 1 ? 'নিষ্ক্রিয় করুন' : 'সক্রিয় করুন'}
                    </button>
                    <button type="button" onClick={() => onDelete(l.id, l.label)} className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50">
                      মুছুন
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
