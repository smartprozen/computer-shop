'use client';

import Link from 'next/link';
import { useState } from 'react';
import { apiFetch } from '@/lib/client';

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
      <div className="rounded-2xl border border-green-200 bg-green-50 p-6 sm:p-8">
        <p className="text-3xl" aria-hidden="true">
          ✅
        </p>
        <h2 className="bn mt-3 text-2xl font-bold text-slate-900">আবেদন গৃহীত হয়েছে</h2>
        <p className="bn mt-2 text-sm text-slate-700">
          আপনার ট্র্যাকিং টোকেন নিচে দেওয়া হলো। এটি সংরক্ষণ করুন। দোকান থেকে যোগাযোগের পর এই টোকেন দিয়ে অবস্থা দেখতে পারবেন।
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <code className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-lg font-bold tracking-wider text-slate-900">
            {result.token}
          </code>
          <button
            type="button"
            onClick={copyToken}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            {copied ? 'কপি হয়েছে ✓' : 'টোকেন কপি করুন'}
          </button>
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link href={result.trackUrl} className="bn rounded-lg px-5 py-2.5 font-medium text-white hover:opacity-90" style={{ backgroundColor: accent }}>
            আবেদন ট্র্যাক করুন
          </Link>
          <button
            type="button"
            onClick={() => {
              setResult(null);
              setName('');
              setPhoneInput('');
              setEmail('');
              setMessage('');
              setServiceSlug(defaultSlug);
            }}
            className="bn rounded-lg border border-slate-300 bg-white px-5 py-2.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            নতুন আবেদন
          </button>
          {phone ? (
            <a href={`tel:${phone.replace(/\s+/g, '')}`} className="bn rounded-lg border border-slate-300 bg-white px-5 py-2.5 font-medium text-slate-700 hover:bg-slate-50">
              📞 {phone}
            </a>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      {error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          {error}
        </div>
      ) : null}

      <div>
        <label htmlFor="req-name" className="bn mb-1 block text-sm font-medium text-slate-700">
          আপনার নাম <span className="text-red-600">*</span>
        </label>
        <input
          id="req-name"
          required
          minLength={2}
          maxLength={100}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="bn w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
          placeholder="যেমন: মোঃ রহিম উদ্দিন"
          autoComplete="name"
        />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="req-phone" className="bn mb-1 block text-sm font-medium text-slate-700">
            মোবাইল নম্বর <span className="text-red-600">*</span>
          </label>
          <input
            id="req-phone"
            required
            inputMode="tel"
            maxLength={20}
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
            placeholder="01XXXXXXXXX"
            autoComplete="tel"
          />
          <p className="bn mt-1 text-xs text-slate-500">যেমন: 01712345678 বা +8801712345678</p>
        </div>
        <div>
          <label htmlFor="req-email" className="mb-1 block text-sm font-medium text-slate-700">
            ইমেইল <span className="text-slate-400">(ঐচ্ছিক)</span>
          </label>
          <input
            id="req-email"
            type="email"
            maxLength={120}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
            placeholder="you@example.com"
            autoComplete="email"
          />
        </div>
      </div>

      <div>
        <label htmlFor="req-service" className="bn mb-1 block text-sm font-medium text-slate-700">
          কোন সেবা দরকার?
        </label>
        <select
          id="req-service"
          value={serviceSlug}
          onChange={(e) => setServiceSlug(e.target.value)}
          className="bn w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
        >
          <option value="">সাধারণ জিজ্ঞাসা / অন্যান্য</option>
          {services.map((s) => (
            <option key={s.id} value={s.slug}>
              {s.name_bn} ({s.name_en})
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="req-message" className="bn mb-1 block text-sm font-medium text-slate-700">
          বিস্তারিত <span className="text-slate-400">(ঐচ্ছিক)</span>
        </label>
        <textarea
          id="req-message"
          rows={4}
          maxLength={1000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="bn w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
          placeholder="আপনার প্রয়োজন বা প্রশ্ন লিখুন…"
        />
        <p className="mt-1 text-right text-xs text-slate-400">{message.length}/1000</p>
      </div>

      <button
        type="submit"
        disabled={busy}
        className="bn w-full rounded-lg px-5 py-3 font-medium text-white hover:opacity-90 disabled:opacity-60"
        style={{ backgroundColor: accent }}
      >
        {busy ? 'পাঠানো হচ্ছে… / Sending…' : 'আবেদন / জিজ্ঞাসা পাঠান'}
      </button>
      <p className="bn text-xs leading-relaxed text-slate-500">
        আপনার দেওয়া তথ্য শুধু সেবা দিতে ব্যবহার করা হবে। সরকারি ফরমে পাসওয়ার্ড বা গোপন কোড এখানে পাঠাবেন না।
      </p>
    </form>
  );
}
