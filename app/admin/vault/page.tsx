import Link from 'next/link';
import { requirePageAuth } from '@/lib/auth';
import { LINK_CATEGORIES, LINK_CATEGORY_LABELS, likePattern, type LinkCategory } from '@/lib/crm';
import { getDb } from '@/lib/db';
import CopyButton from './CopyButton';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'ফাইল ভল্ট — অ্যাডমিন' };

type Row = {
  id: number;
  customer_id: number;
  customer_name: string;
  customer_code: string;
  label: string;
  url: string;
  category: LinkCategory;
  mime_tag: string;
  expires_at: string | null;
  is_folder: number;
  last_accessed_at: string | null;
  state: 'active' | 'expired' | 'inactive';
};

const STATE_BADGE: Record<string, { label: string; cls: string }> = {
  active: { label: 'সক্রিয়', cls: 'bg-green-100 text-green-800' },
  expired: { label: 'মেয়াদ শেষ', cls: 'bg-amber-100 text-amber-800' },
  inactive: { label: 'নিষ্ক্রিয়', cls: 'bg-slate-200 text-slate-600' },
};

export default async function VaultPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; state?: string }>;
}) {
  await requirePageAuth('files:manage', { nextPath: '/admin/vault' });
  const params = await searchParams;
  const db = getDb();

  const q = (params.q ?? '').trim();
  const category = params.category ?? '';
  const state = params.state ?? '';
  const now = new Date().toISOString();

  const where: string[] = [];
  const values: unknown[] = [];
  if (q) {
    where.push(
      "(v.label LIKE ? ESCAPE '\\' OR v.url LIKE ? ESCAPE '\\' OR v.notes LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\' OR c.code LIKE ? ESCAPE '\\')"
    );
    const p = likePattern(q);
    values.push(p, p, p, p, p);
  }
  if (category && (LINK_CATEGORIES as readonly string[]).includes(category)) {
    where.push('v.category = ?');
    values.push(category);
  }
  if (state === 'active') {
    where.push('v.is_active = 1 AND (v.expires_at IS NULL OR v.expires_at > ?)');
    values.push(now);
  } else if (state === 'expired') {
    where.push('v.is_active = 1 AND v.expires_at IS NOT NULL AND v.expires_at <= ?');
    values.push(now);
  } else if (state === 'inactive') {
    where.push('v.is_active = 0');
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT v.id, v.customer_id, v.label, v.url, v.category, v.mime_tag, v.expires_at, v.is_folder, v.last_accessed_at,
              c.name AS customer_name, c.code AS customer_code,
              CASE WHEN v.is_active = 0 THEN 'inactive'
                   WHEN v.expires_at IS NOT NULL AND v.expires_at <= ? THEN 'expired'
                   ELSE 'active' END AS state
       FROM vault_links v JOIN customers c ON c.id = v.customer_id
       ${whereSql}
       ORDER BY v.id DESC LIMIT 300`
    )
    .all(now, ...values) as Row[];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">ফাইল ও ফোল্ডার ভল্ট / Link vault</h1>
        <p className="mt-1 text-sm text-slate-500">সব গ্রাহকের সংরক্ষিত লিংক এক জায়গায় খুঁজুন। মোট {rows.length} টি লিংক।</p>
      </div>

      <form method="GET" action="/admin/vault" className="flex flex-wrap items-end gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="min-w-[220px] flex-1">
          <label htmlFor="q" className="mb-1 block text-xs font-medium text-slate-600">খুঁজুন (লেবেল, URL, গ্রাহক)</label>
          <input id="q" name="q" defaultValue={q} placeholder="যেমন: NID বা CS-2026-0001" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600" />
        </div>
        <div>
          <label htmlFor="category" className="mb-1 block text-xs font-medium text-slate-600">ক্যাটাগরি</label>
          <select id="category" name="category" defaultValue={category} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <option value="">সব</option>
            {LINK_CATEGORIES.map((c) => (
              <option key={c} value={c}>{LINK_CATEGORY_LABELS[c]}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="state" className="mb-1 block text-xs font-medium text-slate-600">অবস্থা</label>
          <select id="state" name="state" defaultValue={state} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <option value="">সব</option>
            <option value="active">সক্রিয়</option>
            <option value="expired">মেয়াদ শেষ</option>
            <option value="inactive">নিষ্ক্রিয়</option>
          </select>
        </div>
        <button type="submit" className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-900">ফিল্টার</button>
        <a href="/admin/vault" className="text-sm text-slate-500 hover:underline">রিসেট</a>
      </form>

      <p className="text-xs text-slate-400 sm:hidden">টেবিল বাঁয়ে-ডানে স্ক্রল করুন →</p>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">গ্রাহক</th>
              <th className="px-4 py-3 font-medium">লেবেল</th>
              <th className="px-4 py-3 font-medium">ক্যাটাগরি</th>
              <th className="px-4 py-3 font-medium">অবস্থা</th>
              <th className="px-4 py-3 font-medium">মেয়াদ</th>
              <th className="px-4 py-3 font-medium">সর্বশেষ খোলা</th>
              <th className="px-4 py-3 font-medium">অ্যাকশন</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const badge = STATE_BADGE[r.state] ?? STATE_BADGE.active;
              return (
                <tr key={r.id} className="border-t border-slate-100 align-top">
                  <td className="px-4 py-2.5">
                    <Link href={`/admin/customers/${r.customer_id}`} className="font-medium text-teal-700 hover:underline">{r.customer_name}</Link>
                    <p className="font-mono text-[11px] text-slate-400">{r.customer_code}</p>
                  </td>
                  <td className="max-w-[260px] px-4 py-2.5">
                    <p className="font-medium text-slate-900">{r.is_folder ? '📁 ' : '📄 '}{r.label}</p>
                    <p className="truncate font-mono text-[11px] text-slate-400" title={r.url}>{r.url}</p>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-600">
                    {LINK_CATEGORY_LABELS[r.category] ?? r.category}
                    {r.mime_tag ? <span className="ml-1 font-mono text-[11px] text-slate-400">{r.mime_tag}</span> : null}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className={`bn inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.cls}`}>{badge.label}</span>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{r.expires_at ? r.expires_at.replace('T', ' ').slice(0, 16) : 'নেই'}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{r.last_accessed_at ? r.last_accessed_at.replace('T', ' ').slice(0, 16) : '—'}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex flex-wrap gap-2">
                      {r.state === 'active' ? (
                        <a href={`/api/vault/links/${r.id}/open`} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-teal-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-teal-800">
                          খুলুন ↗
                        </a>
                      ) : null}
                      <CopyButton text={`${process.env.APP_URL ?? ''}/api/vault/links/${r.id}/open`} />
                    </div>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="bn px-4 py-10 text-left text-slate-500 sm:text-center">কোনো লিংক পাওয়া যায়নি।</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
