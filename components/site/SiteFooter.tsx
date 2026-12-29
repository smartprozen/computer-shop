import Link from 'next/link';
import type { ShopSettings } from '@/lib/shop';

export default function SiteFooter({ shop }: { shop: ShopSettings }) {
  return (
    <footer className="mt-16 border-t border-slate-200 bg-white">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <p className="bn text-lg font-bold text-slate-900">{shop.name}</p>
          {shop.tagline ? <p className="bn mt-1 text-sm text-slate-600">{shop.tagline}</p> : null}
          <p className="mt-3 text-xs text-slate-500">{shop.nameEn}</p>
        </div>
        <div className="text-sm text-slate-600">
          <p className="font-semibold text-slate-900">যোগাযোগ / Contact</p>
          {shop.phone ? (
            <p className="mt-2">
              ফোন:{' '}
              <a href={`tel:${shop.phone.replace(/\s+/g, '')}`} className="text-teal-700 hover:underline">
                {shop.phone}
              </a>
            </p>
          ) : (
            <p className="mt-2 text-slate-400">ফোন নম্বর অ্যাডমিন প্যানেল থেকে যোগ করুন</p>
          )}
          {shop.address ? <p className="bn mt-1">{shop.address}</p> : null}
        </div>
        <div className="text-sm">
          <p className="font-semibold text-slate-900">দ্রুত লিংক / Quick links</p>
          <ul className="mt-2 space-y-1.5 text-slate-600">
            <li>
              <Link href="/#services" className="hover:text-teal-700">
                সেবাসমূহ
              </Link>
            </li>
            <li>
              <Link href="/request" className="hover:text-teal-700">
                আবেদন / জিজ্ঞাসা
              </Link>
            </li>
            <li>
              <Link href="/track" className="hover:text-teal-700">
                আবেদন ট্র্যাক করুন
              </Link>
            </li>
            <li>
              <Link href="/login" className="hover:text-teal-700">
                কর্মী লগইন
              </Link>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-slate-100 px-4 py-5">
        <p className="bn mx-auto max-w-6xl text-xs leading-relaxed text-slate-500">{shop.disclaimer}</p>
        <p className="mx-auto mt-2 max-w-6xl text-xs text-slate-400">
          © {new Date().getFullYear()} {shop.nameEn} · computershop.smartprozen.com
        </p>
      </div>
    </footer>
  );
}
