'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/client';

export type UserItem = {
  id: number;
  username: string;
  email: string | null;
  phone: string;
  full_name: string;
  role: string;
  is_active: number;
  must_change_password: number;
  auth_provider: string;
  last_login_at: string | null;
  last_login_ip: string | null;
  created_at: string;
  active_sessions: number;
};

const ROLE_OPTIONS = [
  { value: 'SUPER_ADMIN', label: 'সুপার অ্যাডমিন' },
  { value: 'MANAGER', label: 'ম্যানেজার' },
  { value: 'OPERATOR', label: 'অপারেটর' },
  { value: 'VIEWER', label: 'ভিউয়ার' },
  { value: 'CUSTOMER', label: 'গ্রাহক (Google)' },
];

const ROLE_CLS: Record<string, string> = {
  SUPER_ADMIN: 'bg-purple-100 text-purple-800',
  MANAGER: 'bg-sky-100 text-sky-800',
  OPERATOR: 'bg-teal-100 text-teal-800',
  VIEWER: 'bg-slate-100 text-slate-700',
  CUSTOMER: 'bg-amber-100 text-amber-800',
};

const inputCls =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100';
const labelCls = 'mb-1 block text-xs font-medium text-slate-600';

export default function UsersManager({ initialUsers, currentUserId }: { initialUsers: UserItem[]; currentUserId: number }) {
  const [users, setUsers] = useState<UserItem[]>(initialUsers);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    username: '',
    fullName: '',
    email: '',
    phone: '',
    role: 'OPERATOR',
    password: '',
    mustChangePassword: true,
  });
  const [creating, setCreating] = useState(false);
  const [resetFor, setResetFor] = useState<number | null>(null);
  const [resetPwd, setResetPwd] = useState('');

  function patchUser(id: number, user: Partial<UserItem>) {
    setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, ...user } : u)));
  }

  async function onToggleActive(u: UserItem) {
    setMessage(null);
    setBusyId(u.id);
    const res = await apiFetch<{ user: UserItem; revokedSessions: number }>(`/api/users/${u.id}`, {
      method: 'PATCH',
      body: { isActive: u.is_active !== 1 },
    });
    setBusyId(null);
    if (!res.ok || !res.data?.user) {
      setMessage({ kind: 'err', text: res.data?.error ?? 'পরিবর্তন ব্যর্থ হয়েছে।' });
      return;
    }
    patchUser(u.id, { ...res.data.user, active_sessions: res.data.revokedSessions > 0 ? 0 : u.active_sessions });
    setMessage({
      kind: 'ok',
      text: u.is_active === 1 ? 'অ্যাকাউন্ট নিষ্ক্রিয় ও সব সেশন বাতিল হয়েছে।' : 'অ্যাকাউন্ট সক্রিয় হয়েছে।',
    });
  }

  async function onChangeRole(u: UserItem, role: string) {
    if (role === u.role) return;
    setMessage(null);
    setBusyId(u.id);
    const res = await apiFetch<{ user: UserItem }>(`/api/users/${u.id}`, { method: 'PATCH', body: { role } });
    setBusyId(null);
    if (!res.ok || !res.data?.user) {
      setMessage({ kind: 'err', text: res.data?.error ?? 'ভূমিকা বদলানো যায়নি।' });
      return;
    }
    patchUser(u.id, res.data.user);
    setMessage({ kind: 'ok', text: `${u.username} এর ভূমিকা বদলানো হয়েছে।` });
  }

  async function onRevoke(u: UserItem) {
    if (!window.confirm(`${u.username} এর সব সেশন বাতিল করবেন?`)) return;
    setMessage(null);
    setBusyId(u.id);
    const res = await apiFetch<{ revoked: number }>(`/api/users/${u.id}/revoke`, { method: 'POST', body: {} });
    setBusyId(null);
    if (!res.ok) {
      setMessage({ kind: 'err', text: res.data?.error ?? 'সেশন বাতিল ব্যর্থ হয়েছে।' });
      return;
    }
    patchUser(u.id, { active_sessions: 0 });
    setMessage({ kind: 'ok', text: `${res.data?.revoked ?? 0} টি সেশন বাতিল হয়েছে।` });
  }

  async function onResetPassword(u: UserItem) {
    if (resetPwd.length < 8) {
      setMessage({ kind: 'err', text: 'নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।' });
      return;
    }
    setBusyId(u.id);
    const res = await apiFetch<{ user: UserItem; revokedSessions: number }>(`/api/users/${u.id}`, {
      method: 'PATCH',
      body: { password: resetPwd },
    });
    setBusyId(null);
    if (!res.ok || !res.data?.user) {
      setMessage({ kind: 'err', text: res.data?.error ?? 'পাসওয়ার্ড রিসেট ব্যর্থ হয়েছে।' });
      return;
    }
    patchUser(u.id, res.data.user);
    setResetFor(null);
    setResetPwd('');
    setMessage({ kind: 'ok', text: 'পাসওয়ার্ড রিসেট হয়েছে; ব্যবহারকারীকে পরের লগইনে পাসওয়ার্ড বদলাতে হবে।' });
  }

  async function onDelete(u: UserItem) {
    if (!window.confirm(`${u.username} অ্যাকাউন্ট স্থায়ীভাবে মুছবেন?`)) return;
    setMessage(null);
    setBusyId(u.id);
    const res = await apiFetch(`/api/users/${u.id}`, { method: 'DELETE' });
    setBusyId(null);
    if (!res.ok) {
      setMessage({ kind: 'err', text: res.data?.error ?? 'মুছে ফেলা যায়নি।' });
      return;
    }
    setUsers((prev) => prev.filter((x) => x.id !== u.id));
    setMessage({ kind: 'ok', text: 'ব্যবহারকারী মুছে ফেলা হয়েছে।' });
  }

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setCreating(true);
    const res = await apiFetch<{ user: UserItem }>('/api/users', {
      method: 'POST',
      body: {
        username: createForm.username,
        fullName: createForm.fullName,
        email: createForm.email,
        phone: createForm.phone,
        role: createForm.role,
        password: createForm.password,
        mustChangePassword: createForm.mustChangePassword,
      },
    });
    setCreating(false);
    if (!res.ok || !res.data?.user) {
      setMessage({ kind: 'err', text: res.data?.error ?? 'তৈরি করা যায়নি।' });
      return;
    }
    setUsers((prev) => [...prev, { ...res.data!.user, active_sessions: 0 }]);
    setCreateForm({ username: '', fullName: '', email: '', phone: '', role: 'OPERATOR', password: '', mustChangePassword: true });
    setShowCreate(false);
    setMessage({ kind: 'ok', text: 'নতুন ব্যবহারকারী তৈরি হয়েছে।' });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">মোট {users.length} টি অ্যাকাউন্ট</p>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
        >
          {showCreate ? 'ফর্ম বন্ধ করুন' : '+ নতুন কর্মী'}
        </button>
      </div>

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

      {showCreate ? (
        <form onSubmit={onCreate} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-slate-900">নতুন কর্মী অ্যাকাউন্ট</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label htmlFor="u-username" className={labelCls}>ইউজারনেম *</label>
              <input id="u-username" required value={createForm.username} onChange={(e) => setCreateForm({ ...createForm, username: e.target.value })} className={inputCls} autoComplete="off" />
            </div>
            <div>
              <label htmlFor="u-fullname" className={labelCls}>পূর্ণ নাম</label>
              <input id="u-fullname" value={createForm.fullName} onChange={(e) => setCreateForm({ ...createForm, fullName: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="u-email" className={labelCls}>ইমেইল</label>
              <input id="u-email" type="email" value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="u-phone" className={labelCls}>মোবাইল</label>
              <input id="u-phone" value={createForm.phone} onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="u-role" className={labelCls}>ভূমিকা *</label>
              <select id="u-role" value={createForm.role} onChange={(e) => setCreateForm({ ...createForm, role: e.target.value })} className={`${inputCls} bg-white`}>
                {ROLE_OPTIONS.filter((r) => r.value !== 'CUSTOMER').map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="u-password" className={labelCls}>পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর) *</label>
              <input id="u-password" type="password" required minLength={8} value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} className={inputCls} autoComplete="new-password" />
            </div>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={createForm.mustChangePassword} onChange={(e) => setCreateForm({ ...createForm, mustChangePassword: e.target.checked })} className="h-4 w-4 accent-teal-700" />
            প্রথম লগইনে পাসওয়ার্ড বদলাতে বাধ্য করুন
          </label>
          <div className="flex gap-3">
            <button type="submit" disabled={creating} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60">
              {creating ? 'তৈরি হচ্ছে…' : 'তৈরি করুন'}
            </button>
            <button type="button" onClick={() => setShowCreate(false)} className="text-sm text-slate-500 hover:underline">বাতিল</button>
          </div>
        </form>
      ) : null}

      <p className="text-xs text-slate-400 sm:hidden">টেবিল বাঁয়ে-ডানে স্ক্রল করুন →</p>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">ব্যবহারকারী</th>
              <th className="px-4 py-3 font-medium">ভূমিকা</th>
              <th className="px-4 py-3 font-medium">অবস্থা</th>
              <th className="px-4 py-3 font-medium">সেশন</th>
              <th className="px-4 py-3 font-medium">শেষ লগইন</th>
              <th className="px-4 py-3 font-medium">অ্যাকশন</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-t border-slate-100 align-top">
                <td className="px-4 py-2.5">
                  <p className="font-medium text-slate-900">
                    {u.username} {u.id === currentUserId ? <span className="ml-1 rounded bg-teal-100 px-1.5 py-0.5 text-[10px] font-medium text-teal-800">আপনি</span> : null}
                  </p>
                  <p className="text-xs text-slate-500">{u.full_name || '—'} {u.email ? `· ${u.email}` : ''}</p>
                  <p className="text-[11px] text-slate-400">{u.auth_provider === 'google' ? 'Google অ্যাকাউন্ট' : 'লোকাল লগইন'}{u.must_change_password === 1 ? ' · পাসওয়ার্ড বদলানো বাকি' : ''}</p>
                </td>
                <td className="px-4 py-2.5">
                  <select
                    value={u.role}
                    disabled={busyId === u.id}
                    onChange={(e) => onChangeRole(u, e.target.value)}
                    className={`rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs ${ROLE_CLS[u.role] ?? ''}`}
                    aria-label={`${u.username} এর ভূমিকা`}
                  >
                    {ROLE_OPTIONS.map((r) => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-2.5">
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${u.is_active === 1 ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-700'}`}>
                    {u.is_active === 1 ? 'সক্রিয়' : 'নিষ্ক্রিয় / ব্লকড'}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-xs text-slate-600">{u.active_sessions}</td>
                <td className="px-4 py-2.5 text-xs text-slate-500">
                  {u.last_login_at ? u.last_login_at.replace('T', ' ').slice(0, 16) : '—'}
                  {u.last_login_ip ? <span className="block font-mono text-[10px]">{u.last_login_ip}</span> : null}
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" disabled={busyId === u.id || u.id === currentUserId} onClick={() => onToggleActive(u)} className="rounded-lg border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">
                      {u.is_active === 1 ? 'ব্লক করুন' : 'সক্রিয় করুন'}
                    </button>
                    <button type="button" disabled={busyId === u.id || u.active_sessions === 0} onClick={() => onRevoke(u)} className="rounded-lg border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">
                      সেশন বাতিল
                    </button>
                    <button type="button" disabled={busyId === u.id} onClick={() => { setResetFor(resetFor === u.id ? null : u.id); setResetPwd(''); }} className="rounded-lg border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">
                      পাসওয়ার্ড রিসেট
                    </button>
                    {u.id !== currentUserId ? (
                      <button type="button" disabled={busyId === u.id} onClick={() => onDelete(u)} className="rounded-lg border border-red-300 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 disabled:opacity-40">
                        মুছুন
                      </button>
                    ) : null}
                  </div>
                  {resetFor === u.id ? (
                    <div className="mt-2 flex items-center gap-1.5">
                      <input
                        type="password"
                        value={resetPwd}
                        onChange={(e) => setResetPwd(e.target.value)}
                        placeholder="নতুন পাসওয়ার্ড (৮+)"
                        className="w-40 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                        autoComplete="new-password"
                      />
                      <button type="button" disabled={busyId === u.id} onClick={() => onResetPassword(u)} className="rounded-lg bg-teal-700 px-2 py-1 text-[11px] font-medium text-white hover:bg-teal-800 disabled:opacity-60">
                        সেট করুন
                      </button>
                    </div>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
