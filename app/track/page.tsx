import Link from 'next/link';
import MaintenanceNotice from '@/components/site/MaintenanceNotice';
import SiteFooter from '@/components/site/SiteFooter';
import SiteHeader from '@/components/site/SiteHeader';
import { getAuthFromCookies } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { getShopSettings } from '@/lib/shop';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'আবেদন ট্র্যাক করুন — কম্পিউটার শপ' };

const STATUS_STEPS = [
  { key: 'NEW', bn: 'নতুন আবেদন', en: 'New' },
  { key: 'CONTACTED', bn: 'যোগাযোগ করা হয়েছে', en: 'Contacted' },
  { key: 'CONVERTED', bn: 'কাজ গৃহীত / চলমান', en: 'In progress' },
  { key: 'CLOSED', bn: 'সম্পন্ন / বন্ধ', en: 'Closed' },
] as const;

const STATUS_ORDER: Record<string, number> = { NEW: 0, CONTACTED: 1, CONVERTED: 2, CLOSED: 3 };

function maskPhone(phone: string): string {
  if (phone.length <= 3) return '•••';
  return '•'.repeat(Math.max(0, phone.length - 3)) + phone.slice(-3);
}

export default async function TrackPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const params = await searchParams;
  const db = getDb();
  const shop = getShopSettings(db);
  if (shop.maintenanceMode) return <MaintenanceNotice shopName={shop.name} />;

  const auth = await getAuthFromCookies();
  const token = (params.token ?? '').trim();

  type Row = {
    token: string;
    name: string;
    phone: string;
    status: string;
    message: string;
    created_at: string;
    updated_at: string;
    service_bn: string | null;
    service_en: string | null;
  };
  let row: Row | null = null;
  if (token) {
    row =
      (db
        .prepare(
          `SELECT r.token, r.name, r.phone, r.status, r.message, r.created_at, r.updated_at,
                  s.name_bn AS service_bn, s.name_en AS service_en
           FROM service_requests r LEFT JOIN services s ON s.id = r.service_id
           WHERE r.token = ?`
        )
        .get(token) as Row | undefined) ?? null;
  }

  const currentStep = row ? (STATUS_ORDER[row.status] ?? 0) : -1;

  return (
    <div className="min-h-screen bg-slate-50">
      <SiteHeader shop={shop} signedIn={Boolean(auth)} />
      <main className="mx-auto max-w-2xl px-4 py-10">
        <Link href="/" className="text-sm text-slate-500 hover:text-slate-800">
          ← হোম
        </Link>
        <h1 className="bn mt-3 text-3xl font-bold text-slate-900">আবেদন ট্র্যাক করুন</h1>
        <p className="bn mt-2 text-slate-600">আবেদনের সময় পাওয়া ট্র্যাকিং টোকেন লিখুন।</p>

        <form method="GET" action="/track" className="mt-5 flex flex-col gap-2 sm:flex-row">
          <label htmlFor="token" className="sr-only">
            ট্র্যাকিং টোকেন
          </label>
          <input
            id="token"
            name="token"
            defaultValue={token}
            required
            minLength={6}
            maxLength={40}
            placeholder="যেমন: A1b2C3d4E5f6"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-mono outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
            autoComplete="off"
          />
          <button
            type="submit"
            className="bn shrink-0 rounded-lg px-5 py-2.5 font-medium text-white hover:opacity-90"
            style={{ backgroundColor: shop.accent }}
          >
            খুঁজুন
          </button>
        </form>

        {token && !row ? (
          <div className="bn mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
            এই টোকেনে কোনো আবেদন পাওয়া যায়নি। টোকেন হুবহু লিখেছেন কি না দেখুন।
          </div>
        ) : null}

        {row ? (
          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">ট্র্যাকিং টোকেন</p>
                <p className="font-mono text-lg font-bold text-slate-900">{row.token}</p>
              </div>
              <span className="bn rounded-full bg-teal-100 px-3 py-1 text-xs font-semibold text-teal-800">
                {STATUS_STEPS.find((s) => s.key === row!.status)?.bn ?? row.status}
              </span>
            </div>

            <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="bn text-slate-500">নাম</dt>
                <dd className="bn font-medium text-slate-900">{row.name}</dd>
              </div>
              <div>
                <dt className="bn text-slate-500">মোবাইল</dt>
                <dd className="font-mono text-slate-900">{maskPhone(row.phone)}</dd>
              </div>
              <div>
                <dt className="bn text-slate-500">সেবা</dt>
                <dd className="bn font-medium text-slate-900">{row.service_bn ?? 'সাধারণ জিজ্ঞাসা'}</dd>
              </div>
              <div>
                <dt className="bn text-slate-500">জমার সময়</dt>
                <dd className="text-slate-900">{row.created_at.replace('T', ' ').slice(0, 16)} UTC</dd>
              </div>
            </dl>

            <ol className="mt-6 space-y-3">
              {STATUS_STEPS.map((s, i) => {
                const done = i <= currentStep;
                return (
                  <li key={s.key} className="flex items-start gap-3">
                    <span
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        done ? 'bg-teal-700 text-white' : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      {i + 1}
                    </span>
                    <div>
                      <p className={`bn text-sm font-medium ${done ? 'text-slate-900' : 'text-slate-400'}`}>{s.bn}</p>
                      <p className="text-xs text-slate-400">{s.en}</p>
                    </div>
                  </li>
                );
              })}
            </ol>

            {row.status === 'NEW' ? (
              <p className="bn mt-5 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                আবেদন জমা হয়েছে। দোকান থেকে যোগাযোগ করতে কিছুটা সময় লাগতে পারে। জরুরি হলে সরাসরি ফোন করুন।
              </p>
            ) : null}
          </section>
        ) : null}

        <p className="bn mt-6 text-center text-sm text-slate-500">
          টোকেন হারিয়ে গেছে?{' '}
          <Link href="/request" className="text-teal-700 hover:underline">
            নতুন আবেদন পাঠান
          </Link>{' '}
          অথবা দোকানে যোগাযোগ করুন।
        </p>
      </main>
      <SiteFooter shop={shop} />
    </div>
  );
}
