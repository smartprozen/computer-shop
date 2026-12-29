import { getDb } from '../lib/db';
import { seedDatabase } from '../lib/db';

// 1. Re-run the seed twice; nothing should change.
const db = getDb();
const before = {
  settings: (db.prepare('SELECT COUNT(*) AS c FROM shop_settings').get() as { c: number }).c,
  services: (db.prepare('SELECT COUNT(*) AS c FROM services').get() as { c: number }).c,
  items: (db.prepare('SELECT COUNT(*) AS c FROM service_items').get() as { c: number }).c,
  users: (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c,
};
const r1 = seedDatabase(db);
const r2 = seedDatabase(db);
const after = {
  settings: (db.prepare('SELECT COUNT(*) AS c FROM shop_settings').get() as { c: number }).c,
  services: (db.prepare('SELECT COUNT(*) AS c FROM services').get() as { c: number }).c,
  items: (db.prepare('SELECT COUNT(*) AS c FROM service_items').get() as { c: number }).c,
  users: (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c,
};

const failures: string[] = [];
if (r1.adminCreated || r1.servicesCreated || r1.settingsCreated) failures.push('Seed was not idempotent (run 1 changed rows)');
if (r2.adminCreated || r2.servicesCreated || r2.settingsCreated) failures.push('Seed was not idempotent (run 2 changed rows)');
if (JSON.stringify(before) !== JSON.stringify(after)) failures.push(`Counts changed: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
if (after.services !== 20) failures.push(`Expected 20 services, got ${after.services}`);
if (after.users !== 1) failures.push(`Expected 1 seeded user, got ${after.users}`);

const admin = db
  .prepare("SELECT username, email, role, is_active, must_change_password, password_hash, substr(password_hash,1,4) AS prefix FROM users WHERE role='SUPER_ADMIN'")
  .get() as { username: string; email: string; role: string; is_active: number; must_change_password: number; prefix: string };
if (admin.username !== 'admin') failures.push('Admin username mismatch');
if (admin.role !== 'SUPER_ADMIN') failures.push('Admin role mismatch');
if (admin.prefix !== '$2b$' && admin.prefix !== '$2a$') failures.push('Password hash is not bcrypt');
if (admin.must_change_password !== 1) failures.push('Admin must_change_password flag not set');

const shopName = (db.prepare("SELECT value FROM shop_settings WHERE key='shop_name'").get() as { value: string })?.value;
if (shopName !== 'কম্পিউটার শপ') failures.push(`shop_name mismatch: ${shopName}`);

const journal = db.pragma('journal_mode', { simple: true }) as string;
if (journal.toLowerCase() !== 'wal') failures.push(`journal_mode is ${journal}, expected wal`);

const fk = db.pragma('foreign_keys', { simple: true });
if (fk !== 1) failures.push('foreign_keys not enabled');

const nullPortals = db.prepare("SELECT slug FROM services WHERE portal_url = ''").all() as { slug: string }[];
console.log('Services without portal (shop-only):', nullPortals.map((s) => s.slug).join(', '));
console.log('Per-service item counts:', JSON.stringify(
  db.prepare('SELECT s.slug, COUNT(i.id) AS c FROM services s LEFT JOIN service_items i ON i.service_id = s.id GROUP BY s.id ORDER BY s.sort_order').all()
));

// 2. Admin can log in with the seed password (bcrypt check).
import bcrypt from 'bcryptjs';
import { ADMIN_DEFAULT_PASSWORD } from '../lib/db';
const ok = bcrypt.compareSync(ADMIN_DEFAULT_PASSWORD, (db.prepare("SELECT password_hash FROM users WHERE username='admin'").get() as { password_hash: string }).password_hash);
if (!ok) failures.push('Admin@123 does not verify against stored hash');

if (failures.length) {
  console.error('FAIL:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('PASS: seed is idempotent, 20 services, Super Admin verified, WAL + FK enabled');
