import Link from 'next/link';
import type { ShopSettings } from '@/lib/shop';
import { Button } from '@/components/ui/button';

export default function SiteHeader({ shop, signedIn }: { shop: ShopSettings; signedIn: boolean }) {
  return (
    <header className="sticky top-0 z-30 border-b border-base-300 bg-base-100/95 backdrop-blur">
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
          <span className="bn text-lg font-bold text-base-content">{shop.name}</span>
        </Link>
        <nav className="flex items-center gap-1 sm:gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link href="/#services" className="bn">সেবাসমূহ</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/track" className="bn">আবেদন ট্র্যাক</Link>
          </Button>
          {signedIn ? (
            <Button asChild size="sm">
              <Link href="/admin" className="bn">অ্যাডমিন</Link>
            </Button>
          ) : (
            <Button asChild variant="outline" size="sm">
              <Link href="/login" className="bn">লগইন</Link>
            </Button>
          )}
        </nav>
      </div>
    </header>
  );
}
