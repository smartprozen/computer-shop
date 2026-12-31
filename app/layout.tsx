import type { Metadata } from 'next';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  try {
    const { getDb } = await import('@/lib/db');
    const { getShopSettings } = await import('@/lib/shop');
    const shop = getShopSettings(getDb());
    return {
      title: { default: `${shop.name} — ${shop.nameEn}`, template: `%s | ${shop.name}` },
      description: shop.tagline || `${shop.name}: অনলাইন সেবা ও আবেদন সহায়তা কেন্দ্র`,
      applicationName: shop.name,
    };
  } catch {
    return { title: 'কম্পিউটার শপ', description: 'অনলাইন সেবা ও আবেদন সহায়তা কেন্দ্র' };
  }
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="bn" data-theme="shop">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+Bengali:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
