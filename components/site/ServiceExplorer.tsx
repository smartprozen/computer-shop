'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { ServiceCard } from '@/lib/shop';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

const FEE_LABEL: Record<string, string> = {
  verified: 'যাচাইকৃত ফি',
  verify_on_portal: 'পোর্টালে যাচাই করুন',
  shop_set: 'দোকানের মূল্য',
};

const FEE_CLASS: Record<string, string> = {
  verified: 'badge badge-success',
  verify_on_portal: 'badge badge-warning',
  shop_set: 'badge badge-info',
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
          <Input
            id="serviceSearch"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="সেবা খুঁজুন… যেমন: পাসপোর্ট, NID, টাইপিং / Search services"
            className=""
            autoComplete="off"
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-base-content/50" aria-hidden="true">
            🔍
          </span>
        </div>
        <p className="mt-2 text-center text-xs text-base-content/60" aria-live="polite">
          {filtered.length} / {services.length} টি সেবা দেখানো হচ্ছে
        </p>
      </div>

      {filtered.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-base-300 bg-base-100 px-6 py-12 text-center">
          <p className="bn text-base-content/70">কোনো সেবা পাওয়া যায়নি। অন্য শব্দ দিয়ে খুঁজুন অথবা আমাদের সাথে যোগাযোগ করুন।</p>
          <Button asChild size="sm" className="bn mt-4" style={{ backgroundColor: accent }}>
            <Link href="/request">জিজ্ঞাসা পাঠান</Link>
          </Button>
        </div>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((s) => (
            <Link
              key={s.id}
              href={`/services/${s.slug}`}
              className="group flex flex-col card border border-base-300 bg-base-100 p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="bn text-lg font-semibold leading-snug text-base-content group-hover:text-primary">{s.name_bn}</h3>
              </div>
              <p className="mt-0.5 text-xs font-medium uppercase tracking-wide text-base-content/50">{s.name_en}</p>
              <p className="bn mt-2 flex-1 text-sm leading-relaxed text-base-content/70">{s.description_bn}</p>
              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
                <Badge className={`bn font-medium ${FEE_CLASS[s.fee_verified] ?? FEE_CLASS.verify_on_portal}`}>
                  {FEE_LABEL[s.fee_verified] ?? FEE_LABEL.verify_on_portal}
                </Badge>
                {s.portal_url ? <Badge variant="outline">অফিসিয়াল পোর্টাল</Badge> : null}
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
