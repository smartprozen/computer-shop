'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/client';
import { ActionButton } from '@/components/ui/action-button';

export default function LogoutButton() {
  const [busy, setBusy] = useState(false);

  async function onLogout() {
    setBusy(true);
    await apiFetch('/api/auth/logout', { method: 'POST', body: {} });
    window.location.href = '/login';
  }

  return (
    <ActionButton
      type="button"
      onClick={onLogout}
      disabled={busy}
      className="btn btn-outline btn-sm"
    >
      {busy ? '…' : 'লগআউট / Logout'}
    </ActionButton>
  );
}
