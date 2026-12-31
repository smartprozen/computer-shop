'use client';

import Link from 'next/link';
import { useState } from 'react';
import { apiFetch } from '@/lib/client';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ActionButton } from '@/components/ui/action-button';

type ServiceOption = { id: number; slug: string; name_bn: string; name_en: string };

export default function RequestForm({
  services,
  defaultSlug,
  accent,
  phone,
}: {
  services: ServiceOption[];
  defaultSlug: string;
  accent: string;
  phone: string;
}) {
  const [name, setName] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [email, setEmail] = useState('');
  const [serviceSlug, setServiceSlug] = useState(defaultSlug);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ token: string; trackUrl: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const res = await apiFetch<{ token: string; trackUrl: string }>('/api/requests', {
      method: 'POST',
      body: { name, phone: phoneInput, email, serviceSlug, message },
    });
    setBusy(false);
    if (!res.ok || !res.data?.token) {
      setError(res.data?.error ?? 'আবেদন পাঠানো যায়নি। আবার চেষ্টা করুন। / Could not send the request.');
      return;
    }
    setResult({ token: res.data.token, trackUrl: res.data.trackUrl ?? `/track?token=${res.data.token}` });
  }

  async function copyToken() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.token);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  if (result) {
    return (
      <div className="rounded-2xl border border-success/40 bg-success/10 p-6 sm:p-8">
        <p className="text-3xl" aria-hidden="true">
          ✅
        </p>
        <h2 className="bn mt-3 text-2xl font-bold text-base-content">আবেদন গৃহীত হয়েছে</h2>
        <p className="bn mt-2 text-sm text-base-content/80">
          আপনার ট্র্যাকিং টোকেন নিচে দেওয়া হলো। এটি সংরক্ষণ করুন। দোকান থেকে যোগাযোগের পর এই টোকেন দিয়ে অবস্থা দেখতে পারবেন।
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <code className="rounded-lg border border-base-300 bg-base-100 px-4 py-2 text-lg font-bold tracking-wider text-base-content">
            {result.token}
          </code>
          <ActionButton
            type="button"
            onClick={copyToken}
            className="btn btn-outline btn-sm"
          >
            {copied ? 'কপি হয়েছে ✓' : 'টোকেন কপি করুন'}
          </ActionButton>
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link href={result.trackUrl} className="bn rounded-lg px-5 py-2.5 font-medium text-white hover:opacity-90" style={{ backgroundColor: accent }}>
            আবেদন ট্র্যাক করুন
          </Link>
          <ActionButton
            type="button"
            onClick={() => {
              setResult(null);
              setName('');
              setPhoneInput('');
              setEmail('');
              setMessage('');
              setServiceSlug(defaultSlug);
            }}
            className="bn btn btn-outline"
          >
            নতুন আবেদন
          </ActionButton>
          {phone ? (
            <a href={`tel:${phone.replace(/\s+/g, '')}`} className="bn btn btn-outline">
              📞 {phone}
            </a>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5 card border border-base-300 bg-base-100 p-6 shadow-sm sm:p-8">
      {error ? (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      ) : null}

      <div>
        <label htmlFor="req-name" className="bn mb-1 block text-sm font-medium text-base-content/80">
          আপনার নাম <span className="text-error">*</span>
        </label>
        <Input
          id="req-name"
          required
          minLength={2}
          maxLength={100}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className=""
          placeholder="যেমন: মোঃ রহিম উদ্দিন"
          autoComplete="name"
        />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="req-phone" className="bn mb-1 block text-sm font-medium text-base-content/80">
            মোবাইল নম্বর <span className="text-error">*</span>
          </label>
          <Input
            id="req-phone"
            required
            inputMode="tel"
            maxLength={20}
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value)}
            className=""
            placeholder="01XXXXXXXXX"
            autoComplete="tel"
          />
          <p className="bn mt-1 text-xs text-base-content/60">যেমন: 01712345678 বা +8801712345678</p>
        </div>
        <div>
          <label htmlFor="req-email" className="mb-1 block text-sm font-medium text-base-content/80">
            ইমেইল <span className="text-base-content/50">(ঐচ্ছিক)</span>
          </label>
          <Input
            id="req-email"
            type="email"
            maxLength={120}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className=""
            placeholder="you@example.com"
            autoComplete="email"
          />
        </div>
      </div>

      <div>
        <label htmlFor="req-service" className="bn mb-1 block text-sm font-medium text-base-content/80">
          কোন সেবা দরকার?
        </label>
        <Select
          id="req-service"
          value={serviceSlug}
          onChange={(e) => setServiceSlug(e.target.value)}
          className="bn"
        >
          <option value="">সাধারণ জিজ্ঞাসা / অন্যান্য</option>
          {services.map((s) => (
            <option key={s.id} value={s.slug}>
              {s.name_bn} ({s.name_en})
            </option>
          ))}
        </Select>
      </div>

      <div>
        <label htmlFor="req-message" className="bn mb-1 block text-sm font-medium text-base-content/80">
          বিস্তারিত <span className="text-base-content/50">(ঐচ্ছিক)</span>
        </label>
        <Textarea
          id="req-message"
          rows={4}
          maxLength={1000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className=""
          placeholder="আপনার প্রয়োজন বা প্রশ্ন লিখুন…"
        />
        <p className="mt-1 text-right text-xs text-base-content/50">{message.length}/1000</p>
      </div>

      <ActionButton
        type="submit"
        disabled={busy}
        className="bn w-full"
        style={{ backgroundColor: accent }}
      >
        {busy ? 'পাঠানো হচ্ছে… / Sending…' : 'আবেদন / জিজ্ঞাসা পাঠান'}
      </ActionButton>
      <p className="bn text-xs leading-relaxed text-base-content/60">
        আপনার দেওয়া তথ্য শুধু সেবা দিতে ব্যবহার করা হবে। সরকারি ফরমে পাসওয়ার্ড বা গোপন কোড এখানে পাঠাবেন না।
      </p>
    </form>
  );
}
