import { redirect } from 'next/navigation';
import { getAuthFromCookies } from '@/lib/auth';
import { getDb, getSetting } from '@/lib/db';
import { googleConfigUsable, safeRedirectPath } from '@/lib/oauth';
import { getGoogleConfig } from '@/lib/settings';
import LoginForm from './LoginForm';

export const dynamic = 'force-dynamic';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const params = await searchParams;
  const auth = await getAuthFromCookies();
  if (auth) {
    redirect(auth.user.must_change_password === 1 ? '/account/password?required=1' : auth.user.role === 'CUSTOMER' ? '/' : '/admin');
  }
  const db = getDb();
  const shopName = getSetting(db, 'shop_name') ?? 'কম্পিউটার শপ';
  const googleEnabled = googleConfigUsable(getGoogleConfig(db));
  const nextPath = safeRedirectPath(params.next, '');

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-base-200 px-4 py-10">
      <a href="/" className="bn text-center text-3xl font-bold text-primary">
        {shopName}
      </a>
      <LoginForm nextPath={nextPath} googleEnabled={googleEnabled} initialError={params.error} />
      <p className="max-w-md text-center text-xs text-base-content/60">
        প্রথমবার লগইন করলে পাসওয়ার্ড পরিবর্তন করতে হবে। শুধু অনুমোদিত কর্মী ও গ্রাহকরা লগইন করুন।
      </p>
    </main>
  );
}
