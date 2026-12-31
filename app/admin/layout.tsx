import { redirect } from 'next/navigation';
import { requirePageAuth } from '@/lib/auth';
import { getDb, getSetting } from '@/lib/db';
import { hasPermission, isStaff, ROLE_LABELS } from '@/lib/permissions';
import AdminNav, { type NavItem } from './AdminNav';
import LogoutButton from './LogoutButton';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const auth = await requirePageAuth();
  if (!isStaff(auth.user.role)) redirect('/');
  if (auth.user.must_change_password === 1) redirect('/account/password?required=1');

  const db = getDb();
  const shopName = getSetting(db, 'shop_name') ?? 'কম্পিউটার শপ';

  const items: NavItem[] = [{ href: '/admin', label: 'ড্যাশবোর্ড', exact: true }];
  if (hasPermission(auth.user.role, 'customers:read')) items.push({ href: '/admin/customers', label: 'গ্রাহক' });
  if (hasPermission(auth.user.role, 'files:manage')) items.push({ href: '/admin/vault', label: 'ভল্ট' });
  if (hasPermission(auth.user.role, 'requests:read')) items.push({ href: '/admin/requests', label: 'আবেদন' });
  if (hasPermission(auth.user.role, 'users:manage')) items.push({ href: '/admin/users', label: 'ব্যবহারকারী' });
  if (hasPermission(auth.user.role, 'security:manage')) items.push({ href: '/admin/security', label: 'নিরাপত্তা' });
  if (hasPermission(auth.user.role, 'audit:read')) items.push({ href: '/admin/audit', label: 'অডিট' });
  if (hasPermission(auth.user.role, 'settings:manage')) {
    items.push({ href: '/admin/settings/shop', label: 'দোকান সেটিংস' });
    items.push({ href: '/admin/settings/auth', label: 'গুগল লগইন' });
  }
  if (hasPermission(auth.user.role, 'backup:manage')) items.push({ href: '/admin/settings/backup', label: 'ব্যাকআপ' });

  return (
    <div className="min-h-screen bg-base-200">
      <header className="border-b border-base-300 bg-base-100">
        <div className="mx-auto max-w-7xl px-4">
          <div className="flex items-center justify-between gap-3 py-2.5">
            <a href="/" className="bn shrink-0 whitespace-nowrap text-lg font-bold text-primary">
              {shopName}
            </a>
            <div className="flex shrink-0 items-center gap-2 text-sm sm:gap-3">
              <span className="hidden text-base-content/60 md:inline">
                {auth.user.username} · <span className="bn">{ROLE_LABELS[auth.user.role]}</span>
              </span>
              <a href="/account/password" className="whitespace-nowrap text-primary hover:underline">
                পাসওয়ার্ড
              </a>
              <LogoutButton />
            </div>
          </div>
          <div className="border-t border-base-200">
            <AdminNav items={items} />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
    </div>
  );
}
