'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/client';

export default function ChangePasswordForm({ required, homePath }: { required: boolean; homePath: string }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (newPassword !== confirmPassword) {
      setError('নতুন পাসওয়ার্ড দুইবার এক নয়। / New passwords do not match.');
      return;
    }
    setBusy(true);
    const res = await apiFetch<{ otherSessionsRevoked?: number }>('/api/auth/password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    });
    if (!res.ok) {
      setError(res.data?.error ?? 'পাসওয়ার্ড পরিবর্তন ব্যর্থ হয়েছে। / Password change failed.');
      setBusy(false);
      return;
    }
    setSuccess('পাসওয়ার্ড পরিবর্তন হয়েছে। / Password changed.');
    setBusy(false);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    window.location.href = homePath;
  }

  return (
    <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
      {required ? (
        <div className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          নিরাপত্তার জন্য প্রথম লগইনে ডিফল্ট পাসওয়ার্ড পরিবর্তন করুন। না বদলালে অ্যাডমিন প্যানেলে প্রবেশ করা যাবে না।
          <span className="mt-1 block text-xs">First login: change the default password to continue.</span>
        </div>
      ) : null}

      {error ? (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          {error}
        </div>
      ) : null}
      {success ? (
        <div className="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">{success}</div>
      ) : null}

      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="currentPassword" className="mb-1 block text-sm font-medium text-slate-700">
            বর্তমান পাসওয়ার্ড / Current password
          </label>
          <input
            id="currentPassword"
            type="password"
            autoComplete="current-password"
            required={!required}
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
          />
        </div>
        <div>
          <label htmlFor="newPassword" className="mb-1 block text-sm font-medium text-slate-700">
            নতুন পাসওয়ার্ড / New password
          </label>
          <input
            id="newPassword"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
          />
          <p className="mt-1 text-xs text-slate-500">কমপক্ষে ৮ অক্ষর, একটি ইংরেজি অক্ষর ও একটি সংখ্যা। / At least 8 characters, one letter and one number.</p>
        </div>
        <div>
          <label htmlFor="confirmPassword" className="mb-1 block text-sm font-medium text-slate-700">
            নতুন পাসওয়ার্ড আবার / Confirm new password
          </label>
          <input
            id="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-lg bg-teal-700 px-4 py-2.5 font-medium text-white hover:bg-teal-800 disabled:opacity-60"
        >
          {busy ? 'সংরক্ষণ হচ্ছে… / Saving…' : 'পাসওয়ার্ড পরিবর্তন করুন / Change password'}
        </button>
      </form>
      {!required ? (
        <a href={homePath} className="mt-4 block text-center text-sm text-teal-700 hover:underline">
          ← ফিরে যান / Back
        </a>
      ) : null}
    </div>
  );
}
