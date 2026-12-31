import { requirePageAuth } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { getShopSettings } from '@/lib/shop';
import ShopSettingsForm from './ShopSettingsForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'দোকানের সেটিংস — অ্যাডমিন' };

export default async function ShopSettingsPage() {
  await requirePageAuth('settings:manage', { nextPath: '/admin/settings/shop' });
  const settings = getShopSettings(getDb());
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-base-content">দোকানের সেটিংস / Shop settings</h1>
        <p className="mt-1 text-sm text-base-content/60">
          দোকানের নাম, ঠিকানা, রঙ ও রক্ষণাবেক্ষণ মোড এখান থেকে বদলান। পরিবর্তন সাথে সাথে ওয়েবসাইটে দেখা যাবে। প্রতিটি পরিবর্তন অডিট লগে যায়।
        </p>
      </div>
      <div className="card border border-base-300 bg-base-100 p-6 shadow-sm">
        <ShopSettingsForm initial={settings} />
      </div>
    </div>
  );
}
