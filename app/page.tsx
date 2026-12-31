import type { Metadata } from 'next';
import Link from 'next/link';
import MaintenanceNotice from '@/components/site/MaintenanceNotice';
import ServiceExplorer from '@/components/site/ServiceExplorer';
import SiteFooter from '@/components/site/SiteFooter';
import SiteHeader from '@/components/site/SiteHeader';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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
    <div className="min-h-screen bg-base-200">
      <SiteHeader shop={shop} signedIn={Boolean(auth)} />

      <section className="relative overflow-hidden border-b border-base-300 bg-base-100">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-64 opacity-10"
          style={{ background: `radial-gradient(60% 100% at 50% 0%, ${shop.accent}, transparent)` }}
        />
        <div className="relative mx-auto max-w-6xl px-4 py-14 text-center sm:py-20">
          <Badge className="bn border-0 px-3 py-3 text-xs font-semibold text-white" style={{ backgroundColor: shop.accent }}>
            অনলাইন সেবা ও আবেদন সহায়তা
          </Badge>
          <h1 className="bn mt-5 text-4xl font-bold tracking-tight text-base-content sm:text-5xl">{shop.name}</h1>
          {shop.tagline ? <p className="bn mx-auto mt-4 max-w-2xl text-lg text-base-content/70">{shop.tagline}</p> : null}
          <p className="mx-auto mt-2 max-w-2xl text-sm text-base-content/60">
            {services.length} services · Official portal links · Document checklists · Application tracking
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Button asChild className="bn">
              <a href="#services">সেবাসমূহ দেখুন</a>
            </Button>
            <Button asChild variant="outline" className="bn">
              <Link href="/request">আবেদন / জিজ্ঞাসা করুন</Link>
            </Button>
          </div>
          {shop.phone || shop.address ? (
            <div className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-1 text-sm text-base-content/70">
              {shop.phone ? (
                <span>
                  📞{' '}
                  <a href={`tel:${shop.phone.replace(/\s+/g, '')}`} className="font-medium text-base-content hover:underline">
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
          <h2 className="bn text-2xl font-bold text-base-content sm:text-3xl">আমাদের সেবাসমূহ</h2>
          <p className="mt-2 text-sm text-base-content/60">
            সেবা বেছে নিয়ে প্রয়োজনীয় কাগজপত্র, সরকারি পোর্টাল ও ফি-র তথ্য দেখুন।
          </p>
        </div>
        <ServiceExplorer services={services} accent={shop.accent} />
      </section>

      <section className="border-y border-base-300 bg-base-100 py-12">
        <div className="mx-auto max-w-6xl px-4">
          <h2 className="bn text-center text-2xl font-bold text-base-content">কীভাবে কাজ করে</h2>
          <div className="mt-8 grid gap-6 sm:grid-cols-3">
            {[
              { n: '১', t: 'সেবা ও কাগজপত্র দেখুন', d: 'প্রতিটি সেবার পেজে প্রয়োজনীয় ডকুমেন্ট, সরকারি পোর্টালের লিংক ও ফি-র তথ্য আছে।' },
              { n: '২', t: 'আবেদন / জিজ্ঞাসা পাঠান', d: 'নাম, ফোন নম্বর ও সেবা দিয়ে অনলাইনে ফরম পাঠান। একটি ট্র্যাকিং টোকেন পাবেন।' },
              { n: '৩', t: 'টোকেন দিয়ে ট্র্যাক করুন', d: 'দোকানে যোগাযোগের পর টোকেন দিয়ে আবেদনের অবস্থা দেখতে পারবেন।' },
            ].map((s) => (
              <Card key={s.n} className="p-6">
                <Badge
                  className="bn flex h-10 w-10 items-center justify-center rounded-full p-0 text-lg font-bold text-white"
                  style={{ backgroundColor: shop.accent }}
                >
                  {s.n}
                </Badge>
                <h3 className="bn mt-4 text-lg font-semibold text-base-content">{s.t}</h3>
                <p className="bn mt-2 text-sm leading-relaxed text-base-content/70">{s.d}</p>
              </Card>
            ))}
          </div>
          <div className="mt-8 text-center">
            <Button asChild className="bn">
              <Link href="/request">এখনই আবেদন / জিজ্ঞাসা পাঠান</Link>
            </Button>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 pt-10">
        <Alert variant="warning" className="bn block leading-relaxed">
          <strong>জরুরি নোটিশ:</strong> {shop.disclaimer} ফি ও নিয়ম সরকারি পোর্টালে যাচাই করে নিন। দোকান শুধু আবেদন প্রস্তুত ও সহায়তা করে; অনুমোদনের নিশ্চয়তা দেয় না।
        </Alert>
      </section>

      <SiteFooter shop={shop} />
    </div>
  );
}
