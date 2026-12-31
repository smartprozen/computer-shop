'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/client';
import { Input } from '@/components/ui/input';
import { ActionButton } from '@/components/ui/action-button';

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
    <div className="w-full max-w-md card border border-base-300 bg-base-100 p-8 shadow-sm">
      {required ? (
        <div className="mb-5 alert alert-warning">
          নিরাপত্তার জন্য প্রথম লগইনে ডিফল্ট পাসওয়ার্ড পরিবর্তন করুন। না বদলালে অ্যাডমিন প্যানেলে প্রবেশ করা যাবে না।
          <span className="mt-1 block text-xs">First login: change the default password to continue.</span>
        </div>
      ) : null}

      {error ? (
        <div className="mb-4 alert alert-error" role="alert">
          {error}
        </div>
      ) : null}
      {success ? (
        <div className="mb-4 rounded-lg border border-success/40 bg-success/10 px-4 py-3 text-sm text-success">{success}</div>
      ) : null}

      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="currentPassword" className="mb-1 block text-sm font-medium text-base-content/80">
            বর্তমান পাসওয়ার্ড / Current password
          </label>
          <Input
            id="currentPassword"
            type="password"
            autoComplete="current-password"
            required={!required}
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className=""
          />
        </div>
        <div>
          <label htmlFor="newPassword" className="mb-1 block text-sm font-medium text-base-content/80">
            নতুন পাসওয়ার্ড / New password
          </label>
          <Input
            id="newPassword"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className=""
          />
          <p className="mt-1 text-xs text-base-content/60">কমপক্ষে ৮ অক্ষর, একটি ইংরেজি অক্ষর ও একটি সংখ্যা। / At least 8 characters, one letter and one number.</p>
        </div>
        <div>
          <label htmlFor="confirmPassword" className="mb-1 block text-sm font-medium text-base-content/80">
            নতুন পাসওয়ার্ড আবার / Confirm new password
          </label>
          <Input
            id="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className=""
          />
        </div>
        <ActionButton
          type="submit"
          disabled={busy}
          className="btn btn-primary w-full"
        >
          {busy ? 'সংরক্ষণ হচ্ছে… / Saving…' : 'পাসওয়ার্ড পরিবর্তন করুন / Change password'}
        </ActionButton>
      </form>
      {!required ? (
        <a href={homePath} className="mt-4 block text-center text-sm text-primary hover:underline">
          ← ফিরে যান / Back
        </a>
      ) : null}
    </div>
  );
}
