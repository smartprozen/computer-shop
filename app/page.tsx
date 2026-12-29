import type { Metadata } from 'next';
import Link from 'next/link';
import MaintenanceNotice from '@/components/site/MaintenanceNotice';
import ServiceExplorer from '@/components/site/ServiceExplorer';
import SiteFooter from '@/components/site/SiteFooter';
import SiteHeader from '@/components/site/SiteHeader';
import { getAuthFromCookies } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { getShopSettings, listActiveServices } from '@/lib/shop';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const shop = getShopSettings(getDb());
  return {
    title: `${shop.name} — ${shop.nameEn}`,
    description: shop.tagline || `${shop.name}: অনলাইন সেবা ও আবেদন সহায়তা কেন্দ্র`,
  };
}

export default async function HomePage() {
  const db = getDb();
  const shop = getShopSettings(db);
  if (shop.maintenanceMode) return <MaintenanceNotice shopName={shop.name} />;

  const services = listActiveServices(db);
  const auth = await getAuthFromCookies();

  return (
    <div className="min-h-screen bg-slate-50">
      <SiteHeader shop={shop} signedIn={Boolean(auth)} />

      <section className="relative overflow-hidden border-b border-slate-200 bg-white">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-64 opacity-10"
          style={{ background: `radial-gradient(60% 100% at 50% 0%, ${shop.accent}, transparent)` }}
        />
        <div className="relative mx-auto max-w-6xl px-4 py-14 text-center sm:py-20">
          <span
            className="bn inline-block rounded-full px-3 py-1 text-xs font-semibold text-white"
            style={{ backgroundColor: shop.accent }}
          >
            অনলাইন সেবা ও আবেদন সহায়তা
          </span>
          <h1 className="bn mt-5 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">{shop.name}</h1>
          {shop.tagline ? <p className="bn mx-auto mt-4 max-w-2xl text-lg text-slate-600">{shop.tagline}</p> : null}
          <p className="mx-auto mt-2 max-w-2xl text-sm text-slate-500">
            {services.length} services · Official portal links · Document checklists · Application tracking
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <a
              href="#services"
              className="bn rounded-xl px-5 py-2.5 font-medium text-white shadow-sm hover:opacity-90"
              style={{ backgroundColor: shop.accent }}
            >
              সেবাসমূহ দেখুন
            </a>
            <Link
              href="/request"
              className="bn rounded-xl border border-slate-300 bg-white px-5 py-2.5 font-medium text-slate-700 hover:bg-slate-50"
            >
              আবেদন / জিজ্ঞাসা করুন
            </Link>
          </div>
          {shop.phone || shop.address ? (
            <div className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-1 text-sm text-slate-600">
              {shop.phone ? (
                <span>
                  📞{' '}
                  <a href={`tel:${shop.phone.replace(/\s+/g, '')}`} className="font-medium text-slate-800 hover:underline">
                    {shop.phone}
                  </a>
                </span>
              ) : null}
              {shop.address ? <span className="bn">📍 {shop.address}</span> : null}
            </div>
          ) : null}
        </div>
      </section>

      <section id="services" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-12">
        <div className="mb-6 text-center">
          <h2 className="bn text-2xl font-bold text-slate-900 sm:text-3xl">আমাদের সেবাসমূহ</h2>
          <p className="mt-2 text-sm text-slate-500">
            সেবা বেছে নিয়ে প্রয়োজনীয় কাগজপত্র, সরকারি পোর্টাল ও ফি-র তথ্য দেখুন।
          </p>
        </div>
        <ServiceExplorer services={services} accent={shop.accent} />
      </section>

      <section className="border-y border-slate-200 bg-white py-12">
        <div className="mx-auto max-w-6xl px-4">
          <h2 className="bn text-center text-2xl font-bold text-slate-900">কীভাবে কাজ করে</h2>
          <div className="mt-8 grid gap-6 sm:grid-cols-3">
            {[
              { n: '১', t: 'সেবা ও কাগজপত্র দেখুন', d: 'প্রতিটি সেবার পেজে প্রয়োজনীয় ডকুমেন্ট, সরকারি পোর্টালের লিংক ও ফি-র তথ্য আছে।' },
              { n: '২', t: 'আবেদন / জিজ্ঞাসা পাঠান', d: 'নাম, ফোন নম্বর ও সেবা দিয়ে অনলাইনে ফরম পাঠান। একটি ট্র্যাকিং টোকেন পাবেন।' },
              { n: '৩', t: 'টোকেন দিয়ে ট্র্যাক করুন', d: 'দোকানে যোগাযোগের পর টোকেন দিয়ে আবেদনের অবস্থা দেখতে পারবেন।' },
            ].map((s) => (
              <div key={s.n} className="rounded-2xl border border-slate-200 p-6">
                <span
                  className="bn flex h-10 w-10 items-center justify-center rounded-full text-lg font-bold text-white"
                  style={{ backgroundColor: shop.accent }}
                >
                  {s.n}
                </span>
                <h3 className="bn mt-4 text-lg font-semibold text-slate-900">{s.t}</h3>
                <p className="bn mt-2 text-sm leading-relaxed text-slate-600">{s.d}</p>
              </div>
            ))}
          </div>
          <div className="mt-8 text-center">
            <Link
              href="/request"
              className="bn inline-block rounded-xl px-6 py-2.5 font-medium text-white shadow-sm hover:opacity-90"
              style={{ backgroundColor: shop.accent }}
            >
              এখনই আবেদন / জিজ্ঞাসা পাঠান
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 pt-10">
        <div className="bn rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm leading-relaxed text-amber-900">
          <strong>জরুরি নোটিশ:</strong> {shop.disclaimer} ফি ও নিয়ম সরকারি পোর্টালে যাচাই করে নিন। দোকান শুধু আবেদন প্রস্তুত ও সহায়তা করে; অনুমোদনের নিশ্চয়তা দেয় না।
        </div>
      </section>

      <SiteFooter shop={shop} />
    </div>
  );
}
