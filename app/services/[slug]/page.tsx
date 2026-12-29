import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import MaintenanceNotice from '@/components/site/MaintenanceNotice';
import SiteFooter from '@/components/site/SiteFooter';
import SiteHeader from '@/components/site/SiteHeader';
import { getAuthFromCookies } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { FEE_BADGE, getServiceBySlug, getShopSettings, listActiveServices } from '@/lib/shop';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const svc = getServiceBySlug(getDb(), slug);
  if (!svc) return { title: 'সেবা পাওয়া যায়নি' };
  return { title: `${svc.name_bn} — ${svc.name_en}`, description: svc.description_en };
}

export default async function ServiceDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const db = getDb();
  const shop = getShopSettings(db);
  if (shop.maintenanceMode) return <MaintenanceNotice shopName={shop.name} />;

  const svc = getServiceBySlug(db, slug);
  if (!svc) notFound();

  const auth = await getAuthFromCookies();
  const related = listActiveServices(db)
    .filter((s) => s.slug !== svc.slug)
    .slice(0, 3);
  const badge = FEE_BADGE[svc.fee_verified] ?? FEE_BADGE.verify_on_portal;
  const documents = svc.items.filter((i) => i.kind === 'document');
  const steps = svc.items.filter((i) => i.kind === 'step');
  const notes = svc.items.filter((i) => i.kind === 'note');

  return (
    <div className="min-h-screen bg-slate-50">
      <SiteHeader shop={shop} signedIn={Boolean(auth)} />
      <main className="mx-auto max-w-4xl px-4 py-8">
        <Link href="/#services" className="text-sm text-slate-500 hover:text-slate-800">
          ← সব সেবা
        </Link>

        <header className="mt-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{svc.name_en}</p>
          <h1 className="bn mt-1 text-3xl font-bold leading-tight text-slate-900">{svc.name_bn}</h1>
          <p className="bn mt-3 text-slate-600">{svc.description_bn}</p>
          <p className="mt-1 text-sm text-slate-500">{svc.description_en}</p>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <span className={`bn rounded-full px-3 py-1 text-xs font-semibold ${badge.className}`}>{badge.label}</span>
            {svc.last_checked_at ? (
              <span className="bn rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                সর্বশেষ যাচাই: {svc.last_checked_at}
              </span>
            ) : null}
          </div>

          {svc.portal_url ? (
            <a
              href={svc.portal_url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex items-center gap-2 rounded-lg border border-teal-700 px-4 py-2 text-sm font-medium text-teal-700 hover:bg-teal-50"
            >
              {svc.portal_label || 'অফিসিয়াল পোর্টাল'} ↗
            </a>
          ) : null}
        </header>

        <section className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="bn text-sm font-semibold text-slate-500">ফি / Fee</h2>
            <p className="bn mt-2 text-slate-900">{svc.fee_note}</p>
            {svc.fee_note_en ? <p className="mt-2 text-xs leading-relaxed text-slate-500">{svc.fee_note_en}</p> : null}
            {svc.fee_verified !== 'verified' ? (
              <p className="bn mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                আবেদনের আগে অফিসিয়াল পোর্টালে সর্বশেষ ফি যাচাই করুন।
              </p>
            ) : (
              <p className="bn mt-3 rounded-lg bg-green-50 px-3 py-2 text-xs text-green-800">
                সরকারি সূত্র থেকে যাচাই করা তথ্য। তবু আবেদনের আগে পোর্টালে যাচাই করুন।
              </p>
            )}
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="bn text-sm font-semibold text-slate-500">সময় ও প্রক্রিয়া / Processing</h2>
            <p className="bn mt-2 text-slate-900">{svc.processing_note || 'দোকানের সাথে যোগাযোগ করুন।'}</p>
            {svc.processing_note_en ? <p className="mt-2 text-xs leading-relaxed text-slate-500">{svc.processing_note_en}</p> : null}
          </div>
        </section>

        <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h2 className="bn text-xl font-bold text-slate-900">প্রয়োজনীয় কাগজপত্র ও চেকলিস্ট</h2>
          <p className="mt-1 text-sm text-slate-500">Required documents &amp; steps</p>

          {documents.length > 0 ? (
            <div className="mt-5">
              <h3 className="bn text-sm font-semibold text-slate-700">প্রয়োজনীয় ডকুমেন্ট</h3>
              <ul className="mt-3 space-y-3">
                {documents.map((d) => (
                  <li key={d.id} className="flex gap-3">
                    <span className="mt-0.5 text-teal-700" aria-hidden="true">
                      {d.required ? '☑' : '☐'}
                    </span>
                    <div>
                      <p className="bn text-slate-800">{d.text_bn}</p>
                      {d.text_en ? <p className="text-xs text-slate-500">{d.text_en}</p> : null}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {steps.length > 0 ? (
            <div className="mt-6">
              <h3 className="bn text-sm font-semibold text-slate-700">ধাপসমূহ</h3>
              <ol className="mt-3 list-decimal space-y-3 pl-5">
                {steps.map((s) => (
                  <li key={s.id}>
                    <p className="bn text-slate-800">{s.text_bn}</p>
                    {s.text_en ? <p className="text-xs text-slate-500">{s.text_en}</p> : null}
                  </li>
                ))}
              </ol>
            </div>
          ) : null}

          {notes.length > 0 ? (
            <div className="mt-6">
              <h3 className="bn text-sm font-semibold text-slate-700">গুরুত্বপূর্ণ নোট</h3>
              <ul className="mt-3 space-y-2">
                {notes.map((n) => (
                  <li key={n.id} className="bn rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
                    • {n.text_bn}
                    {n.text_en ? <span className="mt-0.5 block text-xs text-slate-500">{n.text_en}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {svc.items.length === 0 ? <p className="bn mt-4 text-sm text-slate-500">চেকলিস্ট শীঘ্রই যোগ করা হবে।</p> : null}
        </section>

        <section className="mt-5 rounded-2xl border border-teal-200 bg-teal-50 p-6 shadow-sm sm:p-8">
          <h2 className="bn text-xl font-bold text-slate-900">এই সেবার জন্য আবেদন করুন</h2>
          <p className="bn mt-2 text-sm text-slate-700">
            ফরম পূরণ করে পাঠান। আমরা ফোনে যোগাযোগ করব এবং একটি ট্র্যাকিং টোকেন দেব।
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              href={`/request?service=${encodeURIComponent(svc.slug)}`}
              className="bn rounded-lg px-5 py-2.5 font-medium text-white hover:opacity-90"
              style={{ backgroundColor: shop.accent }}
            >
              আবেদন / জিজ্ঞাসা পাঠান
            </Link>
            {shop.phone ? (
              <a
                href={`tel:${shop.phone.replace(/\s+/g, '')}`}
                className="bn rounded-lg border border-slate-300 bg-white px-5 py-2.5 font-medium text-slate-700 hover:bg-slate-50"
              >
                📞 {shop.phone}
              </a>
            ) : null}
          </div>
          <p className="bn mt-4 text-xs text-amber-800">{shop.disclaimer}</p>
        </section>

        <section className="mt-8">
          <h2 className="bn text-lg font-bold text-slate-900">অন্যান্য সেবা</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {related.map((r) => (
              <Link
                key={r.id}
                href={`/services/${r.slug}`}
                className="rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm hover:border-teal-300"
              >
                <span className="bn font-semibold text-slate-900">{r.name_bn}</span>
                <span className="bn mt-1 block text-xs text-slate-500">{r.name_en}</span>
              </Link>
            ))}
          </div>
        </section>
      </main>
      <SiteFooter shop={shop} />
    </div>
  );
}
