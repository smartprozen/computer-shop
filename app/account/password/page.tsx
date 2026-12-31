import { requirePageAuth } from '@/lib/auth';
import { getSetting } from '@/lib/db';
import { getDb } from '@/lib/db';
import { isStaff } from '@/lib/permissions';
import ChangePasswordForm from './ChangePasswordForm';

export const dynamic = 'force-dynamic';

export default async function PasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ required?: string }>;
}) {
  const params = await searchParams;
  const auth = await requirePageAuth(undefined, { allowPasswordPage: true, nextPath: '/account/password' });
  const db = getDb();
  const shopName = getSetting(db, 'shop_name') ?? 'কম্পিউটার শপ';
  const required = auth.user.must_change_password === 1 || params.required === '1';
  const homePath = isStaff(auth.user.role) ? '/admin' : '/';

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-5 bg-base-200 px-4 py-10">
      <a href="/" className="bn text-2xl font-bold text-primary">
        {shopName}
      </a>
      <div className="text-center">
        <h1 className="text-xl font-semibold text-base-content">পাসওয়ার্ড পরিবর্তন / Change password</h1>
        <p className="mt-1 text-sm text-base-content/60">
          {auth.user.full_name || auth.user.username} · {auth.user.role}
        </p>
      </div>
      <ChangePasswordForm required={required} homePath={homePath} />
    </main>
  );
}
