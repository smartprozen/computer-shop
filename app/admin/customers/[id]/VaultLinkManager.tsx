'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/client';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { ActionButton } from '@/components/ui/action-button';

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
  active: { label: 'সক্রিয়', cls: 'badge badge-success' },
  expired: { label: 'মেয়াদ শেষ', cls: 'badge badge-warning' },
  inactive: { label: 'নিষ্ক্রিয়', cls: 'badge badge-neutral' },
};

const inputCls = 'w-full';
const labelCls = 'mb-1 block text-sm font-medium text-base-content/70';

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
      <form onSubmit={onAdd} className="space-y-3 rounded-xl border border-base-300 bg-base-200 p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="vl-label" className={labelCls}>লেবেল <span className="text-error">*</span></label>
            <Input id="vl-label" required maxLength={150} value={form.label} onChange={(e) => set('label', e.target.value)} placeholder="যেমন: NID স্ক্যান PDF" className={inputCls} />
          </div>
          <div>
            <label htmlFor="vl-cat" className={labelCls}>ক্যাটাগরি</label>
            <Select id="vl-cat" value={form.category} onChange={(e) => set('category', e.target.value)} className="bg-base-100">
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </Select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="vl-url" className={labelCls}>লিংক (http/https) <span className="text-error">*</span></label>
            <Input id="vl-url" required type="url" value={form.url} onChange={(e) => set('url', e.target.value)} placeholder="https://drive.google.com/..." className={`font-mono`} />
          </div>
          <div>
            <label htmlFor="vl-mime" className={labelCls}>ফাইলের ধরন (mime tag)</label>
            <Input id="vl-mime" maxLength={40} value={form.mimeTag} onChange={(e) => set('mimeTag', e.target.value)} placeholder="pdf / jpg / folder" className={inputCls} />
          </div>
          <div>
            <label htmlFor="vl-exp" className={labelCls}>মেয়াদ শেষ (ঐচ্ছিক)</label>
            <Input id="vl-exp" type="date" value={form.expiresAt} onChange={(e) => set('expiresAt', e.target.value)} className={inputCls} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="vl-notes" className={labelCls}>নোট</label>
            <Input id="vl-notes" maxLength={500} value={form.notes} onChange={(e) => set('notes', e.target.value)} className={inputCls} />
          </div>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-base-content/80">
          <input type="checkbox" checked={form.isFolder} onChange={(e) => set('isFolder', e.target.checked)} className="h-4 w-4 accent-primary" />
          এটি একটি ফোল্ডার লিংক
        </label>
        {error ? <p role="alert" className="rounded-lg border border-error/40 bg-error/10 px-3 py-2 text-sm text-error">{error}</p> : null}
        {okMsg ? <p role="status" className="rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-sm text-success">{okMsg}</p> : null}
        <ActionButton type="submit" disabled={busy} className="btn btn-primary btn-sm">
          {busy ? 'যোগ হচ্ছে…' : '+ লিংক যোগ করুন'}
        </ActionButton>
      </form>

      {links.length === 0 ? (
        <p className="text-sm text-base-content/60">এই গ্রাহকের জন্য এখনো কোনো লিংক নেই।</p>
      ) : (
        <ul className="space-y-2">
          {links.map((l) => {
            const badge = STATE_BADGE[l.state] ?? STATE_BADGE.active;
            return (
              <li key={l.id} className="rounded-xl border border-base-300 p-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-base-content">
                      <span>{l.is_folder ? '📁' : '📄'}</span>
                      <span>{l.label}</span>
                      <span className="rounded bg-base-200 px-1.5 py-0.5 text-[11px] font-normal text-base-content/70">
                        {CATEGORIES.find((c) => c.value === l.category)?.label ?? l.category}
                      </span>
                      {l.mime_tag ? <span className="rounded bg-base-200 px-1.5 py-0.5 font-mono text-[11px] text-base-content/70">{l.mime_tag}</span> : null}
                      <span className={`bn rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.cls}`}>{badge.label}</span>
                    </p>
                    <p className="mt-1 truncate font-mono text-xs text-base-content/60" title={l.url}>{l.url}</p>
                    <p className="mt-1 text-[11px] text-base-content/50">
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
                        className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-primary/90"
                      >
                        খুলুন ↗
                      </a>
                    ) : null}
                    <ActionButton type="button" onClick={() => onCopy(l)} className="btn btn-outline btn-xs">
                      {copiedId === l.id ? 'কপি হয়েছে ✓' : 'কপি'}
                    </ActionButton>
                    <ActionButton type="button" onClick={() => onToggle(l.id, l.is_active !== 1)} className="btn btn-outline btn-xs">
                      {l.is_active === 1 ? 'নিষ্ক্রিয় করুন' : 'সক্রিয় করুন'}
                    </ActionButton>
                    <ActionButton type="button" onClick={() => onDelete(l.id, l.label)} className="btn btn-outline btn-error btn-xs">
                      মুছুন
                    </ActionButton>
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
