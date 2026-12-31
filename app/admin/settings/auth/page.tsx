import { requirePageAuth } from '@/lib/auth';
import { isEncryptionConfigured } from '@/lib/crypto';
import { getDb, getSetting } from '@/lib/db';
import { getGoogleConfig, GOOGLE_SETTING_KEYS } from '@/lib/settings';
import AuthSettingsForm, { type AuthSettingsInitial } from './AuthSettingsForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'গুগল লগইন — অ্যাডমিন' };

export default async function AuthSettingsPage() {
  await requirePageAuth('settings:manage', { nextPath: '/admin/settings/auth' });
  const db = getDb();
  const g = getGoogleConfig(db);

  const initial: AuthSettingsInitial = {
    enabled: g.enabled,
    clientId: getSetting(db, GOOGLE_SETTING_KEYS.clientId) ?? '',
    hasSecret: Boolean(db.prepare("SELECT 1 FROM shop_settings WHERE key = 'google_client_secret' AND value != ''").get()),
    redirectUri: g.redirectUri,
    source: g.source,
    encryptionConfigured: isEncryptionConfigured(),
    lastTestAt: getSetting(db, GOOGLE_SETTING_KEYS.lastTestAt) ?? '',
    lastTestOk: getSetting(db, GOOGLE_SETTING_KEYS.lastTestOk) ?? '',
    lastTestMessage: getSetting(db, GOOGLE_SETTING_KEYS.lastTestMessage) ?? '',
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-base-content">Google OAuth সেটিংস</h1>
        <p className="mt-1 text-sm text-base-content/60">
          Client ID ও Client Secret ডেটাবেজে সংরক্ষিত হয়; Secret AES-256-GCM দিয়ে এনক্রিপ্ট করা থাকে। ডেটাবেজে মান না থাকলে ENV ফলব্যাক হিসেবে ব্যবহার হয়।
        </p>
      </div>
      <div className="card border border-base-300 bg-base-100 p-6 shadow-sm">
        <AuthSettingsForm initial={initial} />
      </div>
      <p className="text-xs text-base-content/60">
        Callback path: <span className="font-mono">/api/auth/google/callback</span> · শুধু সুপার অ্যাডমিন এই সেটিংস বদলাতে পারেন। প্রতিটি পরিবর্তন অডিট লগে যায়।
      </p>
    </div>
  );
}
