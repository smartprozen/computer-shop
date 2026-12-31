'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/client';
import { Textarea } from '@/components/ui/textarea';
import { ActionButton } from '@/components/ui/action-button';

export default function BackupManager() {
  const [jsonText, setJsonText] = useState('');
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setMessage({ kind: 'err', text: 'ফাইল ২ MB এর চেয়ে বড়। / File is larger than 2 MB.' });
      return;
    }
    setJsonText(await file.text());
    setMessage(null);
  }

  async function onImport(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    let payload: unknown;
    try {
      payload = JSON.parse(jsonText);
    } catch {
      setMessage({ kind: 'err', text: 'JSON সঠিক নয়। / The JSON is not valid.' });
      return;
    }
    setBusy(true);
    const res = await apiFetch<{ imported: string[] }>('/api/backup/import', { method: 'POST', body: payload });
    setBusy(false);
    if (!res.ok || !res.data?.imported) {
      setMessage({ kind: 'err', text: res.data?.error ?? 'ইমপোর্ট ব্যর্থ হয়েছে। / Import failed.' });
      return;
    }
    setMessage({ kind: 'ok', text: `ইমপোর্ট হয়েছে: ${res.data.imported.join(', ')}` });
  }

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-base-content">ডাউনলোড / Download</h2>
        <div className="flex flex-wrap gap-3">
          <a
            href="/api/backup/export?format=sqlite"
            className="btn btn-primary btn-sm"
          >
            SQLite ব্যাকআপ ডাউনলোড (.sqlite)
          </a>
          <a
            href="/api/backup/export?format=json"
            className="btn btn-outline btn-sm"
          >
            কনফিগারেশন JSON ডাউনলোড
          </a>
        </div>
        <p className="text-xs text-base-content/60">SQLite ফাইলে সব ডেটা থাকে (গ্রাহক, ভল্ট লিংক, অডিট লগ, সেটিংস)। নিরাপদ স্থানে রাখুন।</p>
      </section>

      <section className="space-y-3 border-t border-base-300 pt-5">
        <h2 className="text-lg font-semibold text-base-content">কনফিগারেশন ইমপোর্ট / Import settings</h2>
        <p className="text-xs text-base-content/60">
          আগে ডাউনলোড করা কনফিগারেশন JSON আপলোড করুন বা নিচে পেস্ট করুন। শুধু দোকানের সেটিংস (নাম, ফোন, ঠিকানা, রঙ, রক্ষণাবেক্ষণ মোড ইত্যাদি) পরিবর্তন হবে।
        </p>
        <form onSubmit={onImport} className="space-y-3">
          <input type="file" accept="application/json,.json" onChange={onFile} className="block w-full text-sm text-base-content/70 file:mr-3 file:rounded-lg file:border-0 file:bg-base-200 file:px-3 file:py-2 file:text-sm file:font-medium file:text-base-content/80" />
          <Textarea
            rows={6}
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            placeholder='{"settings": {"shop_name": "কম্পিউটার শপ"}}'
            className="font-mono text-xs"
          />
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
          <ActionButton type="submit" disabled={busy || !jsonText.trim()} className="btn btn-neutral btn-sm">
            {busy ? 'ইমপোর্ট হচ্ছে…' : 'সেটিংস ইমপোর্ট করুন'}
          </ActionButton>
        </form>
      </section>
    </div>
  );
}
