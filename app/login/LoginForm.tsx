'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/client';

const ERROR_MESSAGES: Record<string, string> = {
  google_unavailable: 'গুগল লগইন এখন বন্ধ আছে বা সেটআপ অসম্পূর্ণ। / Google login is not configured.',
  google_denied: 'গুগল অনুমতি বাতিল হয়েছে। / Google sign-in was cancelled.',
  google_start_failed: 'গুগল লগইন শুরু করা যায়নি। / Could not start Google sign-in.',
  oauth_state: 'লগইন সেশন মেয়াদোত্তীর্ণ। আবার চেষ্টা করুন। / Login session expired. Try again.',
  oauth_code: 'গুগল থেকে কোড পাওয়া যায়নি। / No authorization code from Google.',
  oauth_failed: 'গুগল লগইন ব্যর্থ হয়েছে। / Google sign-in failed. Try again.',
  oauth_unreachable: 'গুগলের সাথে সংযোগ করা যায়নি। / Could not reach Google.',
  blocked: 'আপনার প্রবেশ ব্লক করা হয়েছে। / Your access is blocked.',
  account_disabled: 'অ্যাকাউন্ট নিষ্ক্রিয়। / Account disabled. Contact an administrator.',
};

export default function LoginForm({
  nextPath,
  googleEnabled,
  initialError,
}: {
  nextPath: string;
  googleEnabled: boolean;
  initialError?: string;
}) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(initialError ? ERROR_MESSAGES[initialError] ?? initialError : '');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const res = await apiFetch<{ redirect?: string; mustChangePassword?: boolean }>('/api/auth/login', {
      method: 'POST',
      body: { identifier, password },
    });
    if (!res.ok) {
      setError(res.data?.error ?? 'লগইন ব্যর্থ হয়েছে। / Login failed.');
      setBusy(false);
      return;
    }
    let target = res.data?.redirect ?? '/admin';
    if (res.data?.mustChangePassword) target = '/account/password?required=1';
    else if (nextPath && nextPath.startsWith('/') && !nextPath.startsWith('//')) target = nextPath;
    window.location.href = target;
  }

  return (
    <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
      <h1 className="bn text-2xl font-bold text-slate-900">লগইন</h1>
      <p className="mt-1 text-sm text-slate-500">Staff and customer sign in</p>

      {error ? (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          {error}
        </div>
      ) : null}

      <form onSubmit={onSubmit} className="mt-5 space-y-4">
        <div>
          <label htmlFor="identifier" className="mb-1 block text-sm font-medium text-slate-700">
            ইউজারনেম বা ইমেইল / Username or email
          </label>
          <input
            id="identifier"
            name="identifier"
            autoComplete="username"
            required
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
            placeholder="admin"
          />
        </div>
        <div>
          <label htmlFor="password" className="mb-1 block text-sm font-medium text-slate-700">
            পাসওয়ার্ড / Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
            placeholder="••••••••"
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-lg bg-teal-700 px-4 py-2.5 font-medium text-white hover:bg-teal-800 disabled:opacity-60"
        >
          {busy ? 'প্রবেশ করছে… / Signing in…' : 'লগইন করুন / Sign in'}
        </button>
      </form>

      {googleEnabled ? (
        <>
          <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
            <span className="h-px flex-1 bg-slate-200" />
            অথবা / or
            <span className="h-px flex-1 bg-slate-200" />
          </div>
          <a
            href={`/api/auth/google/start?next=${encodeURIComponent(nextPath || '/')}`}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.56c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.76c-.98.66-2.24 1.06-3.72 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.11A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.34-2.11V7.05H2.18A11 11 0 0 0 1 12c0 1.78.43 3.46 1.18 4.95l3.66-2.84z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.05l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" />
            </svg>
            Google দিয়ে লগইন / Sign in with Google
          </a>
        </>
      ) : null}
    </div>
  );
}
