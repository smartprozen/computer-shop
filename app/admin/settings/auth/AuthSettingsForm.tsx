'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/client';

export type AuthSettingsInitial = {
  enabled: boolean;
  clientId: string;
  hasSecret: boolean;
  redirectUri: string;
  source: 'db' | 'env' | 'none';
  encryptionConfigured: boolean;
  lastTestAt: string;
  lastTestOk: string;
  lastTestMessage: string;
};

export default function AuthSettingsForm({ initial }: { initial: AuthSettingsInitial }) {
  const [enabled, setEnabled] = useState(initial.enabled);
  const [clientId, setClientId] = useState(initial.clientId);
  const [clientSecret, setClientSecret] = useState('');
  const [clearSecret, setClearSecret] = useState(false);
  const [redirectUri, setRedirectUri] = useState(initial.redirectUri);
  const [state, setState] = useState(initial);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState<'save' | 'test' | 'copy' | null>(null);

  function applyState(s: AuthSettingsInitial) {
    setState(s);
    setEnabled(s.enabled);
    setClientId(s.clientId);
    setRedirectUri(s.redirectUri);
  }

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setBusy('save');
    const body: Record<string, unknown> = { enabled, clientId, redirectUri, clearSecret };
    if (clientSecret.trim()) body.clientSecret = clientSecret.trim();
    const res = await apiFetch<AuthSettingsInitial>('/api/settings/auth', { method: 'PUT', body });
    setBusy(null);
    if (!res.ok || !res.data) {
      setMessage({ kind: 'err', text: res.data?.error ?? 'সংরক্ষণ ব্যর্থ হয়েছে। / Save failed.' });
      return;
    }
    applyState(res.data);
    setClientSecret('');
    setClearSecret(false);
    setMessage({ kind: 'ok', text: 'সেটিংস সংরক্ষণ হয়েছে। / Settings saved.' });
  }

  async function onTest() {
    setMessage(null);
    setBusy('test');
    const res = await apiFetch<{ ok: boolean; message: string; testedAt: string }>('/api/settings/auth/test', {
      method: 'POST',
      body: {},
    });
    setBusy(null);
    if (!res.data) {
      setMessage({ kind: 'err', text: 'পরীক্ষা ব্যর্থ হয়েছে। / Test failed.' });
      return;
    }
    const ok = Boolean(res.data.ok);
    setState((prev) => ({
      ...prev,
      lastTestAt: res.data?.testedAt ?? '',
      lastTestOk: ok ? '1' : '0',
      lastTestMessage: res.data?.message ?? '',
    }));
    setMessage({ kind: ok ? 'ok' : 'err', text: res.data.message });
  }

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(redirectUri);
      setMessage({ kind: 'ok', text: 'Redirect URI কপি হয়েছে। / Redirect URI copied.' });
    } catch {
      setMessage({ kind: 'err', text: 'কপি করা যায়নি। হাতে সিলেক্ট করে কপি করুন। / Copy failed. Select and copy manually.' });
    }
  }

  return (
    <form onSubmit={onSave} className="space-y-6">
      {message ? (
        <div
          role="alert"
          className={
            message.kind === 'ok'
              ? 'rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800'
              : 'rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700'
          }
        >
          {message.text}
        </div>
      ) : null}

      {!state.encryptionConfigured ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <strong>ENCRYPTION_KEY</strong> সার্ভারে সেট করা নেই। Client Secret সংরক্ষণ করা যাবে না। হোস্টিং এনভায়রনমেন্টে ৩২ বাইটের কী যোগ করুন।
          <span className="mt-1 block text-xs">ENCRYPTION_KEY is not set on the server. Secrets cannot be saved until it is configured.</span>
        </div>
      ) : null}

      <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 p-4">
        <div>
          <p className="font-medium text-slate-900">Google লগইন চালু / Enable Google login</p>
          <p className="mt-1 text-sm text-slate-500">
            চালু থাকলে লগইন পেজে “Google দিয়ে লগইন” বাটন দেখা যাবে। নতুন Google ব্যবহারকারী শুধু CUSTOMER হিসেবে তৈরি হবে।
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="h-5 w-5 accent-teal-700" />
          <span className="text-sm font-medium">{enabled ? 'চালু' : 'বন্ধ'}</span>
        </label>
      </div>

      <div>
        <label htmlFor="googleClientId" className="mb-1 block text-sm font-medium text-slate-700">
          Google Client ID
        </label>
        <input
          id="googleClientId"
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
          placeholder="1234567890-xxxxxxxx.apps.googleusercontent.com"
          autoComplete="off"
          spellCheck={false}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
        />
      </div>

      <div>
        <label htmlFor="googleClientSecret" className="mb-1 block text-sm font-medium text-slate-700">
          Google Client Secret
        </label>
        <input
          id="googleClientSecret"
          type="password"
          value={clientSecret}
          onChange={(e) => setClientSecret(e.target.value)}
          placeholder={state.hasSecret ? '•••••••• সংরক্ষিত আছে (নতুন দিলে বদলাবে) / saved — type to replace' : 'GOCSPX-…'}
          autoComplete="new-password"
          spellCheck={false}
          disabled={clearSecret}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100 disabled:bg-slate-100"
        />
        <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-slate-500">
          <span>
            অবস্থা / Status:{' '}
            {state.hasSecret ? (
              <span className="font-medium text-green-700">সংরক্ষিত (এনক্রিপ্টেড)</span>
            ) : (
              <span className="font-medium text-amber-700">সংরক্ষিত নেই</span>
            )}
          </span>
          <span>
            উৎস / Source: <span className="font-mono">{state.source}</span>
          </span>
          {state.hasSecret ? (
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input type="checkbox" checked={clearSecret} onChange={(e) => setClearSecret(e.target.checked)} className="accent-red-600" />
              সংরক্ষিত secret মুছুন / Clear saved secret
            </label>
          ) : null}
        </div>
      </div>

      <div>
        <label htmlFor="googleRedirectUri" className="mb-1 block text-sm font-medium text-slate-700">
          Authorized Redirect URI
        </label>
        <div className="flex gap-2">
          <input
            id="googleRedirectUri"
            value={redirectUri}
            onChange={(e) => setRedirectUri(e.target.value)}
            spellCheck={false}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
          />
          <button
            type="button"
            onClick={onCopy}
            disabled={busy === 'copy'}
            className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            কপি
          </button>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Google Cloud Console → APIs &amp; Services → Credentials → OAuth 2.0 Client → Authorized redirect URIs এ এই URI যোগ করুন। এই URI হুবহু মিলতে হবে।
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
        <p className="font-medium text-slate-800">সংযোগ পরীক্ষা / Connection test</p>
        <p className="mt-1 text-xs text-slate-500">
          Client ID, Secret ও Redirect URI পূর্ণ আছে কি না এবং Google sign-in endpoint পাওয়া যায় কি না তা পরীক্ষা করে। Secret-এর সঠিকতা প্রথম আসল Google লগইনে যাচাই হবে।
        </p>
        {state.lastTestAt ? (
          <p className="mt-2 text-xs">
            সর্বশেষ পরীক্ষা: {state.lastTestAt.replace('T', ' ').slice(0, 19)} —{' '}
            <span className={state.lastTestOk === '1' ? 'font-medium text-green-700' : 'font-medium text-red-700'}>
              {state.lastTestOk === '1' ? 'সফল' : 'ব্যর্থ'}
            </span>
            {state.lastTestMessage ? <span className="mt-1 block text-slate-600">{state.lastTestMessage}</span> : null}
          </p>
        ) : null}
        <button
          type="button"
          onClick={onTest}
          disabled={busy === 'test'}
          className="mt-3 rounded-lg border border-teal-700 px-4 py-2 text-sm font-medium text-teal-700 hover:bg-teal-50 disabled:opacity-60"
        >
          {busy === 'test' ? 'পরীক্ষা চলছে… / Testing…' : 'সংযোগ পরীক্ষা / Test connection'}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={busy === 'save'}
          className="rounded-lg bg-teal-700 px-5 py-2.5 font-medium text-white hover:bg-teal-800 disabled:opacity-60"
        >
          {busy === 'save' ? 'সংরক্ষণ হচ্ছে… / Saving…' : 'সংরক্ষণ করুন / Save settings'}
        </button>
        <a href="/admin" className="text-sm text-slate-600 hover:underline">
          ← ড্যাশবোর্ডে ফিরুন
        </a>
      </div>
    </form>
  );
}
