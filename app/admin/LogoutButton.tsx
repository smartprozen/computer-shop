'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/client';

export default function LogoutButton() {
  const [busy, setBusy] = useState(false);

  async function onLogout() {
    setBusy(true);
    await apiFetch('/api/auth/logout', { method: 'POST', body: {} });
    window.location.href = '/login';
  }

  return (
    <button
      type="button"
      onClick={onLogout}
      disabled={busy}
      className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
    >
      {busy ? '…' : 'লগআউট / Logout'}
    </button>
  );
}
