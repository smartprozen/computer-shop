import Link from 'next/link';
import MaintenanceNotice from '@/components/site/MaintenanceNotice';
import SiteFooter from '@/components/site/SiteFooter';
import SiteHeader from '@/components/site/SiteHeader';
import { getAuthFromCookies } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { getShopSettings, listActiveServices } from '@/lib/shop';
import RequestForm from './RequestForm';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'আবেদন / জিজ্ঞাসা — কম্পিউটার শপ' };

export default async function RequestPage({
  searchParams,
}: {
  searchParams: Promise<{ service?: string; error?: string }>;
}) {
  const params = await searchParams;
  const db = getDb();
  const shop = getShopSettings(db);
  if (shop.maintenanceMode) return <MaintenanceNotice shopName={shop.name} />;

  const auth = await getAuthFromCookies();
  const services = listActiveServices(db);
  const defaultSlug = services.find((s) => s.slug === params.service)?.slug ?? '';

  return (
    <div className="min-h-screen bg-base-200">
      <SiteHeader shop={shop} signedIn={Boolean(auth)} />
      <main className="mx-auto max-w-2xl px-4 py-10">
        <Link href="/" className="text-sm text-base-content/60 hover:text-base-content">
          ← হোম
        </Link>
        <h1 className="bn mt-3 text-3xl font-bold text-base-content">আবেদন / জিজ্ঞাসা</h1>
        <p className="bn mt-2 text-base-content/70">
          ফরম পূরণ করে পাঠান। দোকান থেকে ফোনে যোগাযোগ করা হবে। পাঠানোর পর আপনি একটি ট্র্যাকিং টোকেন পাবেন।
        </p>
        <div className="mt-6">
          <RequestForm services={services} defaultSlug={defaultSlug} accent={shop.accent} phone={shop.phone} />
        </div>
        <p className="bn mt-5 text-center text-sm text-base-content/60">
          আবেদন পাঠানোর আগে{' '}
          <Link href="/#services" className="text-primary hover:underline">
            সেবার কাগজপত্রের তালিকা
          </Link>{' '}
          দেখে নিন।
        </p>
      </main>
      <SiteFooter shop={shop} />
    </div>
  );
}
