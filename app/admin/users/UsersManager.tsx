'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/client';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { ActionButton } from '@/components/ui/action-button';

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
  MANAGER: 'badge badge-info',
  OPERATOR: 'badge badge-primary',
  VIEWER: 'bg-base-200 text-base-content/80',
  CUSTOMER: 'badge badge-warning',
};

const inputCls = 'w-full';
const labelCls = 'mb-1 block text-sm font-medium text-base-content/70';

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
        <p className="text-sm text-base-content/60">মোট {users.length} টি অ্যাকাউন্ট</p>
        <ActionButton
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="btn btn-primary btn-sm"
        >
          {showCreate ? 'ফর্ম বন্ধ করুন' : '+ নতুন কর্মী'}
        </ActionButton>
      </div>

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

      {showCreate ? (
        <form onSubmit={onCreate} className="space-y-3 card border border-base-300 bg-base-100 p-5 shadow-sm">
          <h2 className="font-semibold text-base-content">নতুন কর্মী অ্যাকাউন্ট</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label htmlFor="u-username" className={labelCls}>ইউজারনেম *</label>
              <Input id="u-username" required value={createForm.username} onChange={(e) => setCreateForm({ ...createForm, username: e.target.value })} className={inputCls} autoComplete="off" />
            </div>
            <div>
              <label htmlFor="u-fullname" className={labelCls}>পূর্ণ নাম</label>
              <Input id="u-fullname" value={createForm.fullName} onChange={(e) => setCreateForm({ ...createForm, fullName: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="u-email" className={labelCls}>ইমেইল</label>
              <Input id="u-email" type="email" value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="u-phone" className={labelCls}>মোবাইল</label>
              <Input id="u-phone" value={createForm.phone} onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="u-role" className={labelCls}>ভূমিকা *</label>
              <Select id="u-role" value={createForm.role} onChange={(e) => setCreateForm({ ...createForm, role: e.target.value })} className="bg-base-100">
                {ROLE_OPTIONS.filter((r) => r.value !== 'CUSTOMER').map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </Select>
            </div>
            <div>
              <label htmlFor="u-password" className={labelCls}>পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর) *</label>
              <Input id="u-password" type="password" required minLength={8} value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} className={inputCls} autoComplete="new-password" />
            </div>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-base-content/80">
            <input type="checkbox" checked={createForm.mustChangePassword} onChange={(e) => setCreateForm({ ...createForm, mustChangePassword: e.target.checked })} className="h-4 w-4 accent-primary" />
            প্রথম লগইনে পাসওয়ার্ড বদলাতে বাধ্য করুন
          </label>
          <div className="flex gap-3">
            <ActionButton type="submit" disabled={creating} className="btn btn-primary btn-sm">
              {creating ? 'তৈরি হচ্ছে…' : 'তৈরি করুন'}
            </ActionButton>
            <ActionButton type="button" onClick={() => setShowCreate(false)} className="btn btn-ghost btn-sm">বাতিল</ActionButton>
          </div>
        </form>
      ) : null}

      <p className="text-xs text-base-content/50 sm:hidden">টেবিল বাঁয়ে-ডানে স্ক্রল করুন →</p>
      <div className="card overflow-x-auto border border-base-300 bg-base-100 shadow-sm">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="bg-base-200 text-base-content/60">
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
              <tr key={u.id} className="border-t border-base-200 align-top">
                <td className="px-4 py-2.5">
                  <p className="font-medium text-base-content">
                    {u.username} {u.id === currentUserId ? <span className="ml-1 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary">আপনি</span> : null}
                  </p>
                  <p className="text-xs text-base-content/60">{u.full_name || '—'} {u.email ? `· ${u.email}` : ''}</p>
                  <p className="text-[11px] text-base-content/50">{u.auth_provider === 'google' ? 'Google অ্যাকাউন্ট' : 'লোকাল লগইন'}{u.must_change_password === 1 ? ' · পাসওয়ার্ড বদলানো বাকি' : ''}</p>
                </td>
                <td className="px-4 py-2.5">
                  <Select
                    value={u.role}
                    disabled={busyId === u.id}
                    onChange={(e) => onChangeRole(u, e.target.value)}
                    className={`min-w-[150px] rounded-lg border border-base-300 bg-base-100 px-2 py-1 text-xs ${ROLE_CLS[u.role] ?? ''}`}
                    aria-label={`${u.username} এর ভূমিকা`}
                  >
                    {ROLE_OPTIONS.map((r) => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                  </Select>
                </td>
                <td className="px-4 py-2.5">
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${u.is_active === 1 ? 'badge badge-success' : 'badge badge-error'}`}>
                    {u.is_active === 1 ? 'সক্রিয়' : 'নিষ্ক্রিয় / ব্লকড'}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-xs text-base-content/70">{u.active_sessions}</td>
                <td className="px-4 py-2.5 text-xs text-base-content/60">
                  {u.last_login_at ? u.last_login_at.replace('T', ' ').slice(0, 16) : '—'}
                  {u.last_login_ip ? <span className="block font-mono text-[10px]">{u.last_login_ip}</span> : null}
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    <ActionButton type="button" disabled={busyId === u.id || u.id === currentUserId} onClick={() => onToggleActive(u)} className="btn btn-outline btn-xs">
                      {u.is_active === 1 ? 'ব্লক করুন' : 'সক্রিয় করুন'}
                    </ActionButton>
                    <ActionButton type="button" disabled={busyId === u.id || u.active_sessions === 0} onClick={() => onRevoke(u)} className="btn btn-outline btn-xs">
                      সেশন বাতিল
                    </ActionButton>
                    <ActionButton type="button" disabled={busyId === u.id} onClick={() => { setResetFor(resetFor === u.id ? null : u.id); setResetPwd(''); }} className="btn btn-outline btn-xs">
                      পাসওয়ার্ড রিসেট
                    </ActionButton>
                    {u.id !== currentUserId ? (
                      <ActionButton type="button" disabled={busyId === u.id} onClick={() => onDelete(u)} className="btn btn-outline btn-error btn-xs">
                        মুছুন
                      </ActionButton>
                    ) : null}
                  </div>
                  {resetFor === u.id ? (
                    <div className="mt-2 flex items-center gap-1.5">
                      <Input
                        type="password"
                        value={resetPwd}
                        onChange={(e) => setResetPwd(e.target.value)}
                        placeholder="নতুন পাসওয়ার্ড (৮+)"
                        className="text-xs"
                        autoComplete="new-password"
                      />
                      <ActionButton type="button" disabled={busyId === u.id} onClick={() => onResetPassword(u)} className="btn btn-primary btn-xs">
                        সেট করুন
                      </ActionButton>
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
