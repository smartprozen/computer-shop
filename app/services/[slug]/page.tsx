import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import MaintenanceNotice from '@/components/site/MaintenanceNotice';
import SiteFooter from '@/components/site/SiteFooter';
import SiteHeader from '@/components/site/SiteHeader';
import { getAuthFromCookies } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { FEE_BADGE, getServiceBySlug, getShopSettings, listActiveServices } from '@/lib/shop';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';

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
    <div className="min-h-screen bg-base-200">
      <SiteHeader shop={shop} signedIn={Boolean(auth)} />
      <main className="mx-auto max-w-4xl px-4 py-8">
        <Link href="/#services" className="text-sm text-base-content/60 hover:text-base-content">
          ← সব সেবা
        </Link>

        <Card className="mt-3 p-6 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-wide text-base-content/50">{svc.name_en}</p>
          <h1 className="bn mt-1 text-3xl font-bold leading-tight text-base-content">{svc.name_bn}</h1>
          <p className="bn mt-3 text-base-content/70">{svc.description_bn}</p>
          <p className="mt-1 text-sm text-base-content/60">{svc.description_en}</p>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <Badge className={`bn font-semibold ${badge.className}`}>{badge.label}</Badge>
            {svc.last_checked_at ? (
              <Badge variant="outline" className="bn">সর্বশেষ যাচাই: {svc.last_checked_at}</Badge>
            ) : null}
          </div>

          {svc.portal_url ? (
            <Button asChild variant="outline" size="sm" className="mt-5">
              <a href={svc.portal_url} target="_blank" rel="noopener noreferrer" className="bn">
                {svc.portal_label || 'অফিসিয়াল পোর্টাল'} ↗
              </a>
            </Button>
          ) : null}
        </Card>

        <section className="mt-5 grid gap-4 sm:grid-cols-2">
          <Card className="p-5">
            <h2 className="bn text-sm font-semibold text-base-content/60">ফি / Fee</h2>
            <p className="bn mt-2 text-base-content">{svc.fee_note}</p>
            {svc.fee_note_en ? <p className="mt-2 text-xs leading-relaxed text-base-content/60">{svc.fee_note_en}</p> : null}
            {svc.fee_verified !== 'verified' ? (
              <Alert variant="warning" className="bn mt-3 text-xs">
                আবেদনের আগে অফিসিয়াল পোর্টালে সর্বশেষ ফি যাচাই করুন।
              </Alert>
            ) : (
              <Alert variant="success" className="bn mt-3 text-xs">
                সরকারি সূত্র থেকে যাচাই করা তথ্য। তবু আবেদনের আগে পোর্টালে যাচাই করুন।
              </Alert>
            )}
          </Card>
          <Card className="p-5">
            <h2 className="bn text-sm font-semibold text-base-content/60">সময় ও প্রক্রিয়া / Processing</h2>
            <p className="bn mt-2 text-base-content">{svc.processing_note || 'দোকানের সাথে যোগাযোগ করুন।'}</p>
            {svc.processing_note_en ? <p className="mt-2 text-xs leading-relaxed text-base-content/60">{svc.processing_note_en}</p> : null}
          </Card>
        </section>

        <Card className="mt-5 p-6 sm:p-8">
          <h2 className="bn text-xl font-bold text-base-content">প্রয়োজনীয় কাগজপত্র ও চেকলিস্ট</h2>
          <p className="mt-1 text-sm text-base-content/60">Required documents &amp; steps</p>

          {documents.length > 0 ? (
            <div className="mt-5">
              <h3 className="bn text-sm font-semibold text-base-content/80">প্রয়োজনীয় ডকুমেন্ট</h3>
              <ul className="mt-3 space-y-3">
                {documents.map((d) => (
                  <li key={d.id} className="flex gap-3">
                    <span className="mt-0.5 text-primary" aria-hidden="true">
                      {d.required ? '☑' : '☐'}
                    </span>
                    <div>
                      <p className="bn text-base-content">{d.text_bn}</p>
                      {d.text_en ? <p className="text-xs text-base-content/60">{d.text_en}</p> : null}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {steps.length > 0 ? (
            <div className="mt-6">
              <h3 className="bn text-sm font-semibold text-base-content/80">ধাপসমূহ</h3>
              <ol className="mt-3 list-decimal space-y-3 pl-5">
                {steps.map((s) => (
                  <li key={s.id}>
                    <p className="bn text-base-content">{s.text_bn}</p>
                    {s.text_en ? <p className="text-xs text-base-content/60">{s.text_en}</p> : null}
                  </li>
                ))}
              </ol>
            </div>
          ) : null}

          {notes.length > 0 ? (
            <div className="mt-6">
              <h3 className="bn text-sm font-semibold text-base-content/80">গুরুত্বপূর্ণ নোট</h3>
              <ul className="mt-3 space-y-2">
                {notes.map((n) => (
                  <li key={n.id} className="bn rounded-lg bg-base-200 px-3 py-2 text-sm text-base-content/80">
                    • {n.text_bn}
                    {n.text_en ? <span className="mt-0.5 block text-xs text-base-content/60">{n.text_en}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {svc.items.length === 0 ? <p className="bn mt-4 text-sm text-base-content/60">চেকলিস্ট শীঘ্রই যোগ করা হবে।</p> : null}
        </Card>

        <Card className="mt-5 border-primary/30 bg-primary/10 p-6 sm:p-8">
          <h2 className="bn text-xl font-bold text-base-content">এই সেবার জন্য আবেদন করুন</h2>
          <p className="bn mt-2 text-sm text-base-content/80">
            ফরম পূরণ করে পাঠান। আমরা ফোনে যোগাযোগ করব এবং একটি ট্র্যাকিং টোকেন দেব।
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button asChild className="bn" style={{ backgroundColor: shop.accent }}>
              <Link href={`/request?service=${encodeURIComponent(svc.slug)}`}>আবেদন / জিজ্ঞাসা পাঠান</Link>
            </Button>
            {shop.phone ? (
              <Button asChild variant="outline" className="bn">
                <a href={`tel:${shop.phone.replace(/\s+/g, '')}`}>📞 {shop.phone}</a>
              </Button>
            ) : null}
          </div>
          <p className="bn mt-4 text-xs text-base-content/80">{shop.disclaimer}</p>
        </Card>

        <section className="mt-8">
          <h2 className="bn text-lg font-bold text-base-content">অন্যান্য সেবা</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {related.map((r) => (
              <Link
                key={r.id}
                href={`/services/${r.slug}`}
                className="card border border-base-300 bg-base-100 p-4 text-sm shadow-sm hover:border-primary/40"
              >
                <span className="bn font-semibold text-base-content">{r.name_bn}</span>
                <span className="bn mt-1 block text-xs text-base-content/60">{r.name_en}</span>
              </Link>
            ))}
          </div>
        </section>
      </main>
      <SiteFooter shop={shop} />
    </div>
  );
}
