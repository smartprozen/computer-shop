import { getDb, getDbPath } from '../lib/db';

const db = getDb();
const settings = (db.prepare('SELECT COUNT(*) AS c FROM shop_settings').get() as { c: number }).c;
const services = (db.prepare('SELECT COUNT(*) AS c FROM services').get() as { c: number }).c;
const items = (db.prepare('SELECT COUNT(*) AS c FROM service_items').get() as { c: number }).c;
const admins = (db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'SUPER_ADMIN'").get() as { c: number }).c;
const journal = (db.pragma('journal_mode', { simple: true }) as string);

console.log('DB path:', getDbPath());
console.log('journal_mode:', journal);
console.log('shop_settings:', settings);
console.log('services:', services);
console.log('service_items:', items);
console.log('super_admins:', admins);
if (services !== 20) {
  console.error('Expected 20 services');
  process.exit(1);
}
