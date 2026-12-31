import { requirePageAuth } from '@/lib/auth';
import { getDb } from '@/lib/db';
import UsersManager, { type UserItem } from './UsersManager';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'ব্যবহারকারী — অ্যাডমিন' };

export default async function UsersPage() {
  const auth = await requirePageAuth('users:manage', { nextPath: '/admin/users' });
  const db = getDb();
  const now = new Date().toISOString();
  const users = db
    .prepare(
      `SELECT u.id, u.username, u.email, u.phone, u.full_name, u.role, u.is_active, u.must_change_password,
              u.auth_provider, u.last_login_at, u.last_login_ip, u.created_at,
              (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.revoked_at IS NULL AND s.expires_at > ?) AS active_sessions
       FROM users u ORDER BY u.id ASC`
    )
    .all(now) as UserItem[];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-base-content">ব্যবহারকারী ও ভূমিকা / Users &amp; roles</h1>
        <p className="mt-1 text-sm text-base-content/60">
          কর্মী অ্যাকাউন্ট তৈরি করুন, ভূমিকা বদলান, অ্যাকাউন্ট ব্লক করুন ও সেশন বাতিল করুন। শেষ সক্রিয় সুপার অ্যাডমিনকে নিষ্ক্রিয় করা যাবে না।
        </p>
      </div>
      <UsersManager initialUsers={users} currentUserId={auth.user.id} />
    </div>
  );
}
