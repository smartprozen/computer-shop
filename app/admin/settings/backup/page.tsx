import { requirePageAuth } from '@/lib/auth';
import { getDb, getDbPath } from '@/lib/db';
import BackupManager from './BackupManager';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'ব্যাকআপ — অ্যাডমিন' };

export default async function BackupPage() {
  await requirePageAuth('backup:manage', { nextPath: '/admin/settings/backup' });
  const db = getDb();
  const counts = {
    customers: (db.prepare('SELECT COUNT(*) AS c FROM customers').get() as { c: number }).c,
    links: (db.prepare('SELECT COUNT(*) AS c FROM vault_links').get() as { c: number }).c,
    requests: (db.prepare('SELECT COUNT(*) AS c FROM service_requests').get() as { c: number }).c,
    services: (db.prepare('SELECT COUNT(*) AS c FROM services').get() as { c: number }).c,
    audit: (db.prepare('SELECT COUNT(*) AS c FROM audit_logs').get() as { c: number }).c,
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-base-content">ব্যাকআপ ও পুনরুদ্ধার / Backup &amp; restore</h1>
        <p className="mt-1 text-sm text-base-content/60">
          SQLite স্ন্যাপশট (VACUUM INTO) বা শুধু কনফিগারেশন JSON ডাউনলোড করুন। JSON ইমপোর্ট শুধু গোপন নয় এমন সেটিংস ফিরিয়ে আনে; পাসওয়ার্ড বা Google secret কখনো এক্সপোর্ট হয় না।
        </p>
      </div>

      <div className="grid gap-3 card border border-base-300 bg-base-100 p-5 text-sm shadow-sm sm:grid-cols-3">
        <p>গ্রাহক: <strong>{counts.customers}</strong></p>
        <p>ভল্ট লিংক: <strong>{counts.links}</strong></p>
        <p>আবেদন: <strong>{counts.requests}</strong></p>
        <p>সেবা: <strong>{counts.services}</strong></p>
        <p>অডিট লগ: <strong>{counts.audit}</strong></p>
        <p className="break-all font-mono text-xs text-base-content/60 sm:col-span-3">DB: {getDbPath()}</p>
      </div>

      <div className="card border border-base-300 bg-base-100 p-6 shadow-sm">
        <BackupManager />
      </div>

      <p className="text-xs text-base-content/60">
        নিয়মিত ব্যাকআপের জন্য সার্ভারে <span className="font-mono">scripts/backup.sh</span> ও <span className="font-mono">scripts/cron.example</span> দেখুন।
      </p>
    </div>
  );
}
