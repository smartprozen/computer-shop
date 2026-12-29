import Link from 'next/link';
import type { ShopSettings } from '@/lib/shop';

export default function SiteHeader({ shop, signedIn }: { shop: ShopSettings; signedIn: boolean }) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="h-1 w-full" style={{ backgroundColor: shop.accent }} />
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Link href="/" className="flex items-center gap-2.5">
          {shop.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shop.logoUrl} alt={shop.name} className="h-9 w-9 rounded-lg object-cover" />
          ) : (
            <span
              className="flex h-9 w-9 items-center justify-center rounded-lg text-lg font-bold text-white"
              style={{ backgroundColor: shop.accent }}
            >
              {shop.name.trim().charAt(0) || 'ক'}
            </span>
          )}
          <span className="bn text-lg font-bold text-slate-900">{shop.name}</span>
        </Link>
        <nav className="flex items-center gap-1 text-sm sm:gap-2">
          <Link href="/#services" className="rounded-lg px-3 py-1.5 font-medium text-slate-600 hover:bg-slate-100">
            সেবাসমূহ
          </Link>
          <Link href="/track" className="rounded-lg px-3 py-1.5 font-medium text-slate-600 hover:bg-slate-100">
            আবেদন ট্র্যাক
          </Link>
          {signedIn ? (
            <Link
              href="/admin"
              className="rounded-lg px-3 py-1.5 font-medium text-white hover:opacity-90"
              style={{ backgroundColor: shop.accent }}
            >
              অ্যাডমিন
            </Link>
          ) : (
            <Link href="/login" className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50">
              লগইন
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
