'use client';

import { useState } from 'react';
import { ActionButton } from '@/components/ui/action-button';

export default function CopyButton({ text, label = 'কপি' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  async function onClick() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }
  return (
    <ActionButton type="button" onClick={onClick} className="btn btn-outline btn-xs">
      {copied ? 'কপি হয়েছে ✓' : label}
    </ActionButton>
  );
}
