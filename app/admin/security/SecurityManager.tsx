'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/client';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { ActionButton } from '@/components/ui/action-button';

export type IpRuleItem = {
  id: number;
  type: 'WHITELIST' | 'BLOCK';
  ip_or_cidr: string;
  reason: string;
  expires_at: string | null;
  is_active: number;
  created_by_username: string | null;
  created_at: string;
  state: 'active' | 'expired' | 'inactive';
};

export type DeviceBlockItem = {
  id: number;
  device_hash: string;
  reason: string;
  expires_at: string | null;
  is_active: number;
  created_by_username: string | null;
  created_at: string;
  state: 'active' | 'expired' | 'inactive';
};

const STATE_BADGE: Record<string, { label: string; cls: string }> = {
  active: { label: 'সক্রিয়', cls: 'badge badge-success' },
  expired: { label: 'মেয়াদ শেষ', cls: 'badge badge-warning' },
  inactive: { label: 'নিষ্ক্রিয়', cls: 'badge badge-neutral' },
};

const inputCls = 'w-full';
const labelCls = 'mb-1 block text-sm font-medium text-base-content/70';

export default function SecurityManager({
  initialRules,
  initialBlocks,
  stats,
  currentIp,
  currentTrusted,
  blockedEvents,
}: {
  initialRules: IpRuleItem[];
  initialBlocks: DeviceBlockItem[];
  stats: {
    activeIpBlocks: number;
    activeWhitelists: number;
    activeDeviceBlocks: number;
    activeSessions: number;
    disabledUsers: number;
    failedLogins24h: number;
  };
  currentIp: string;
  currentTrusted: boolean;
  blockedEvents: { id: number; actor_label: string; action: string; ip: string; geo: string; meta_json: string; created_at: string }[];
}) {
  const [rules, setRules] = useState<IpRuleItem[]>(initialRules);
  const [blocks, setBlocks] = useState<DeviceBlockItem[]>(initialBlocks);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [ipForm, setIpForm] = useState({ type: 'BLOCK', ipOrCidr: '', reason: '', expiresAt: '' });
  const [devForm, setDevForm] = useState({ deviceHash: '', reason: '', expiresAt: '' });

  async function onAddIpRule(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setBusy(true);
    const res = await apiFetch<{ rule: IpRuleItem; autoWhitelisted: boolean }>('/api/security/ip-rules', {
      method: 'POST',
      body: {
        type: ipForm.type,
        ipOrCidr: ipForm.ipOrCidr,
        reason: ipForm.reason,
        expiresAt: ipForm.expiresAt || null,
      },
    });
    setBusy(false);
    if (!res.ok || !res.data?.rule) {
      setMessage({ kind: 'err', text: res.data?.error ?? 'নিয়ম যোগ করা যায়নি।' });
      return;
    }
    setRules((prev) => [res.data!.rule, ...prev]);
    setIpForm({ type: ipForm.type, ipOrCidr: '', reason: '', expiresAt: '' });
    setMessage({
      kind: 'ok',
      text: res.data.autoWhitelisted
        ? 'নিয়ম যোগ হয়েছে। আপনার বর্তমান IP নিজে থেকেই হোয়াইটলিস্টে যোগ হয়েছে (সুরক্ষা লক)।'
        : 'নিয়ম যোগ হয়েছে।',
    });
  }

  async function onRemoveRule(r: IpRuleItem) {
    if (!window.confirm(`${r.type === 'BLOCK' ? 'ব্লক' : 'হোয়াইটলিস্ট'} নিয়ম (${r.ip_or_cidr}) নিষ্ক্রিয় করবেন?`)) return;
    setMessage(null);
    const res = await apiFetch(`/api/security/ip-rules/${r.id}`, { method: 'DELETE' });
    if (!res.ok) {
      setMessage({ kind: 'err', text: res.data?.error ?? 'নিষ্ক্রিয় করা যায়নি।' });
      return;
    }
    setRules((prev) => prev.map((x) => (x.id === r.id ? { ...x, is_active: 0, state: 'inactive' } : x)));
    setMessage({ kind: 'ok', text: 'নিয়ম নিষ্ক্রিয় হয়েছে।' });
  }

  async function onAddDevice(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setBusy(true);
    const res = await apiFetch<{ block: DeviceBlockItem }>('/api/security/device-blocks', {
      method: 'POST',
      body: { deviceHash: devForm.deviceHash, reason: devForm.reason, expiresAt: devForm.expiresAt || null },
    });
    setBusy(false);
    if (!res.ok || !res.data?.block) {
      setMessage({ kind: 'err', text: res.data?.error ?? 'ডিভাইস ব্লক করা যায়নি।' });
      return;
    }
    setBlocks((prev) => [{ ...res.data!.block, state: 'active', created_by_username: 'আপনি' }, ...prev]);
    setDevForm({ deviceHash: '', reason: '', expiresAt: '' });
    setMessage({ kind: 'ok', text: 'ডিভাইস ব্লক করা হয়েছে।' });
  }

  async function onRemoveDevice(b: DeviceBlockItem) {
    setMessage(null);
    const res = await apiFetch(`/api/security/device-blocks/${b.id}`, { method: 'DELETE' });
    if (!res.ok) {
      setMessage({ kind: 'err', text: res.data?.error ?? 'নিষ্ক্রিয় করা যায়নি।' });
      return;
    }
    setBlocks((prev) => prev.map((x) => (x.id === b.id ? { ...x, is_active: 0, state: 'inactive' } : x)));
    setMessage({ kind: 'ok', text: 'ডিভাইস ব্লক নিষ্ক্রিয় হয়েছে।' });
  }

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'সক্রিয় IP ব্লক', value: stats.activeIpBlocks },
          { label: 'হোয়াইটলিস্ট', value: stats.activeWhitelists },
          { label: 'ডিভাইস ব্লক', value: stats.activeDeviceBlocks },
          { label: 'সক্রিয় সেশন', value: stats.activeSessions },
          { label: 'নিষ্ক্রিয় অ্যাকাউন্ট', value: stats.disabledUsers },
          { label: 'ব্যর্থ লগইন (২৪ঘ)', value: stats.failedLogins24h },
        ].map((s) => (
          <div key={s.label} className="card border border-base-300 bg-base-100 p-3 shadow-sm sm:p-4">
            <p className="bn text-xs text-base-content/60">{s.label}</p>
            <p className="mt-1 text-xl font-bold text-base-content sm:text-2xl">{s.value}</p>
          </div>
        ))}
      </section>

      <div className="rounded-xl border border-base-300 bg-base-200 px-4 py-3 text-sm">
        আপনার বর্তমান IP: <span className="font-mono font-medium text-base-content">{currentIp}</span> ·{' '}
        {currentTrusted ? (
          <span className="font-medium text-success">হোয়াইটলিস্টেড / trusted</span>
        ) : (
          <span className="text-base-content/60">হোয়াইটলিস্টে নেই</span>
        )}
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

      {/* IP rules */}
      <section className="space-y-4 card border border-base-300 bg-base-100 p-5 shadow-sm">
        <div>
          <h2 className="text-lg font-semibold text-base-content">IP ব্লক ও হোয়াইটলিস্ট</h2>
          <p className="mt-1 text-xs text-base-content/60">
            একক IP বা CIDR (যেমন 203.0.113.0/24) দিন। IPv4 ব্লক /8 এর চেয়ে বড় করা যাবে না। আপনার নিজের IP ব্লক করলে সেটি নিজে থেকেই হোয়াইটলিস্টে যোগ হবে।
          </p>
        </div>
        <form onSubmit={onAddIpRule} className="grid gap-3 rounded-xl border border-base-300 bg-base-200 p-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
          <div>
            <label htmlFor="ir-type" className={labelCls}>ধরন</label>
            <Select id="ir-type" value={ipForm.type} onChange={(e) => setIpForm({ ...ipForm, type: e.target.value })} className="bg-base-100">
              <option value="BLOCK">ব্লক / Block</option>
              <option value="WHITELIST">হোয়াইটলিস্ট / Whitelist</option>
            </Select>
          </div>
          <div>
            <label htmlFor="ir-ip" className={labelCls}>IP বা CIDR *</label>
            <Input id="ir-ip" required value={ipForm.ipOrCidr} onChange={(e) => setIpForm({ ...ipForm, ipOrCidr: e.target.value })} placeholder="203.0.113.10 বা 203.0.113.0/24" className={`font-mono`} />
          </div>
          <div>
            <label htmlFor="ir-reason" className={labelCls}>কারণ</label>
            <Input id="ir-reason" value={ipForm.reason} onChange={(e) => setIpForm({ ...ipForm, reason: e.target.value })} placeholder="যেমন: বারবার ব্যর্থ লগইন" className={inputCls} />
          </div>
          <div>
            <label htmlFor="ir-exp" className={labelCls}>মেয়াদ শেষ (ঐচ্ছিক)</label>
            <Input id="ir-exp" type="datetime-local" value={ipForm.expiresAt} onChange={(e) => setIpForm({ ...ipForm, expiresAt: e.target.value })} className={inputCls} />
          </div>
          <ActionButton type="submit" disabled={busy} className="btn btn-primary btn-sm">
            {busy ? 'যোগ হচ্ছে…' : 'নিয়ম যোগ করুন'}
          </ActionButton>
        </form>

        <p className="text-xs text-base-content/50 sm:hidden">টেবিল বাঁয়ে-ডানে স্ক্রল করুন →</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-base-200 text-base-content/60">
              <tr>
                <th className="px-3 py-2 font-medium">ধরন</th>
                <th className="px-3 py-2 font-medium">IP / CIDR</th>
                <th className="px-3 py-2 font-medium">কারণ</th>
                <th className="px-3 py-2 font-medium">অবস্থা</th>
                <th className="px-3 py-2 font-medium">মেয়াদ</th>
                <th className="px-3 py-2 font-medium">যোগ করেছে</th>
                <th className="px-3 py-2 font-medium">অ্যাকশন</th>
              </tr>
            </thead>
            <tbody>
              {rules.map((r) => {
                const badge = STATE_BADGE[r.state] ?? STATE_BADGE.active;
                return (
                  <tr key={r.id} className="border-t border-base-200">
                    <td className="px-3 py-2">
                      <span className={`rounded px-2 py-0.5 text-[11px] font-medium ${r.type === 'BLOCK' ? 'badge badge-error' : 'badge badge-success'}`}>
                        {r.type === 'BLOCK' ? 'ব্লক' : 'হোয়াইটলিস্ট'}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">{r.ip_or_cidr}</td>
                    <td className="px-3 py-2 text-xs text-base-content/70">{r.reason || '—'}</td>
                    <td className="px-3 py-2">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.cls}`}>{badge.label}</span>
                    </td>
                    <td className="px-3 py-2 text-xs text-base-content/60">{r.expires_at ? r.expires_at.replace('T', ' ').slice(0, 16) : 'স্থায়ী'}</td>
                    <td className="px-3 py-2 text-xs text-base-content/60">{r.created_by_username ?? '—'}</td>
                    <td className="px-3 py-2">
                      {r.is_active === 1 ? (
                        <ActionButton type="button" onClick={() => onRemoveRule(r)} variant="danger-soft" size="sm">
                          নিষ্ক্রিয় করুন
                        </ActionButton>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
              {rules.length === 0 ? (
                <tr><td colSpan={7} className="px-3 py-6 text-left text-base-content/60 sm:text-center">কোনো IP নিয়ম নেই।</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      {/* Device blocks */}
      <section className="space-y-4 card border border-base-300 bg-base-100 p-5 shadow-sm">
        <div>
          <h2 className="text-lg font-semibold text-base-content">ডিভাইস ব্লক</h2>
          <p className="mt-1 text-xs text-base-content/60">
            ডিভাইস ফিঙ্গারপ্রিন্ট হ্যাশ (SHA-256) দিয়ে ব্রাউজার/ডিভাইস ব্লক করুন। অডিট লগের device_hash থেকে হ্যাশ কপি করা যায়।
          </p>
        </div>
        <form onSubmit={onAddDevice} className="grid gap-3 rounded-xl border border-base-300 bg-base-200 p-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
          <div>
            <label htmlFor="db-hash" className={labelCls}>ডিভাইস হ্যাশ *</label>
            <Input id="db-hash" required value={devForm.deviceHash} onChange={(e) => setDevForm({ ...devForm, deviceHash: e.target.value })} placeholder="64 অক্ষরের hex" className={`font-mono`} />
          </div>
          <div>
            <label htmlFor="db-reason" className={labelCls}>কারণ</label>
            <Input id="db-reason" value={devForm.reason} onChange={(e) => setDevForm({ ...devForm, reason: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label htmlFor="db-exp" className={labelCls}>মেয়াদ শেষ (ঐচ্ছিক)</label>
            <Input id="db-exp" type="datetime-local" value={devForm.expiresAt} onChange={(e) => setDevForm({ ...devForm, expiresAt: e.target.value })} className={inputCls} />
          </div>
          <ActionButton type="submit" disabled={busy} className="btn btn-primary btn-sm">
            ডিভাইস ব্লক করুন
          </ActionButton>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-base-200 text-base-content/60">
              <tr>
                <th className="px-3 py-2 font-medium">ডিভাইস হ্যাশ</th>
                <th className="px-3 py-2 font-medium">কারণ</th>
                <th className="px-3 py-2 font-medium">অবস্থা</th>
                <th className="px-3 py-2 font-medium">মেয়াদ</th>
                <th className="px-3 py-2 font-medium">অ্যাকশন</th>
              </tr>
            </thead>
            <tbody>
              {blocks.map((b) => {
                const badge = STATE_BADGE[b.state] ?? STATE_BADGE.active;
                return (
                  <tr key={b.id} className="border-t border-base-200">
                    <td className="max-w-[220px] truncate px-3 py-2 font-mono text-xs" title={b.device_hash}>{b.device_hash.slice(0, 20)}…</td>
                    <td className="px-3 py-2 text-xs text-base-content/70">{b.reason || '—'}</td>
                    <td className="px-3 py-2">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.cls}`}>{badge.label}</span>
                    </td>
                    <td className="px-3 py-2 text-xs text-base-content/60">{b.expires_at ? b.expires_at.replace('T', ' ').slice(0, 16) : 'স্থায়ী'}</td>
                    <td className="px-3 py-2">
                      {b.is_active === 1 ? (
                        <ActionButton type="button" onClick={() => onRemoveDevice(b)} variant="danger-soft" size="sm">
                          নিষ্ক্রিয় করুন
                        </ActionButton>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
              {blocks.length === 0 ? (
                <tr><td colSpan={5} className="px-3 py-6 text-left text-base-content/60 sm:text-center">কোনো ডিভাইস ব্লক নেই।</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent blocked events */}
      <section className="card border border-base-300 bg-base-100 p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-base-content">সাম্প্রতিক ব্লক ইভেন্ট</h2>
        {blockedEvents.length === 0 ? (
          <p className="mt-2 text-sm text-base-content/60">কোনো ব্লক ইভেন্ট নেই।</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-base-200 text-base-content/60">
                <tr>
                  <th className="px-3 py-2 font-medium">সময়</th>
                  <th className="px-3 py-2 font-medium">কাজ</th>
                  <th className="px-3 py-2 font-medium">IP</th>
                  <th className="px-3 py-2 font-medium">অবস্থান</th>
                  <th className="px-3 py-2 font-medium">তথ্য</th>
                </tr>
              </thead>
              <tbody>
                {blockedEvents.map((e) => (
                  <tr key={e.id} className="border-t border-base-200">
                    <td className="px-3 py-2 text-xs text-base-content/60">{e.created_at.replace('T', ' ').slice(0, 19)}</td>
                    <td className="px-3 py-2 font-mono text-xs">{e.action}</td>
                    <td className="px-3 py-2 font-mono text-xs">{e.ip || '—'}</td>
                    <td className="px-3 py-2 text-xs text-base-content/70">{e.geo || '—'}</td>
                    <td className="max-w-[220px] truncate px-3 py-2 font-mono text-[11px] text-base-content/60" title={e.meta_json}>{e.meta_json}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
