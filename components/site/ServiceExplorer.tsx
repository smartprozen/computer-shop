'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { ServiceCard } from '@/lib/shop';

const FEE_LABEL: Record<string, string> = {
  verified: 'যাচাইকৃত ফি',
  verify_on_portal: 'পোর্টালে যাচাই করুন',
  shop_set: 'দোকানের মূল্য',
};

const FEE_CLASS: Record<string, string> = {
  verified: 'bg-green-100 text-green-800',
  verify_on_portal: 'bg-amber-100 text-amber-800',
  shop_set: 'bg-sky-100 text-sky-800',
};

export default function ServiceExplorer({ services, accent }: { services: ServiceCard[]; accent: string }) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return services;
    return services.filter((s) =>
      [s.name_bn, s.name_en, s.description_bn, s.description_en, s.slug].some((v) => (v ?? '').toLowerCase().includes(q))
    );
  }, [services, query]);

  return (
    <div>
      <div className="mx-auto max-w-xl">
        <label htmlFor="serviceSearch" className="sr-only">
          সেবা খুঁজুন / Search services
        </label>
        <div className="relative">
          <input
            id="serviceSearch"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="সেবা খুঁজুন… যেমন: পাসপোর্ট, NID, টাইপিং / Search services"
            className="bn w-full rounded-xl border border-slate-300 bg-white px-4 py-3 pr-11 text-slate-900 shadow-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
            autoComplete="off"
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true">
            🔍
          </span>
        </div>
        <p className="mt-2 text-center text-xs text-slate-500" aria-live="polite">
          {filtered.length} / {services.length} টি সেবা দেখানো হচ্ছে
        </p>
      </div>

      {filtered.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <p className="bn text-slate-600">কোনো সেবা পাওয়া যায়নি। অন্য শব্দ দিয়ে খুঁজুন অথবা আমাদের সাথে যোগাযোগ করুন।</p>
          <Link href="/request" className="mt-4 inline-block rounded-lg px-4 py-2 text-sm font-medium text-white" style={{ backgroundColor: accent }}>
            জিজ্ঞাসা পাঠান
          </Link>
        </div>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((s) => (
            <Link
              key={s.id}
              href={`/services/${s.slug}`}
              className="group flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-teal-300 hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="bn text-lg font-semibold leading-snug text-slate-900 group-hover:text-teal-700">{s.name_bn}</h3>
              </div>
              <p className="mt-0.5 text-xs font-medium uppercase tracking-wide text-slate-400">{s.name_en}</p>
              <p className="bn mt-2 flex-1 text-sm leading-relaxed text-slate-600">{s.description_bn}</p>
              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
                <span className={`bn rounded-full px-2.5 py-1 font-medium ${FEE_CLASS[s.fee_verified] ?? FEE_CLASS.verify_on_portal}`}>
                  {FEE_LABEL[s.fee_verified] ?? FEE_LABEL.verify_on_portal}
                </span>
                {s.portal_url ? <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-600">অফিসিয়াল পোর্টাল</span> : null}
              </div>
              <span className="bn mt-4 text-sm font-medium" style={{ color: accent }}>
                কাগজপত্র ও নিয়ম দেখুন →
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
