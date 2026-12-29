import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_SETTINGS, SERVICES_SEED } from './services-seed';

type DB = Database.Database;

type GlobalWithDb = typeof globalThis & { __shopDb?: DB; __shopDbPath?: string };

const g = globalThis as GlobalWithDb;

export const ADMIN_USERNAME = 'admin';
export const ADMIN_EMAIL = 'admin@computershop.smartprozen.com';
export const ADMIN_DEFAULT_PASSWORD = 'Admin@123';
export const BCRYPT_ROUNDS = 12;

export function getDataDir(): string {
  return process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(process.cwd(), 'data');
}

export function getDbPath(): string {
  return process.env.DB_PATH ? path.resolve(process.env.DB_PATH) : path.join(getDataDir(), 'app.sqlite');
}

function loadSchema(): string {
  const schemaPath = path.join(process.cwd(), 'lib', 'schema.sql');
  return fs.readFileSync(schemaPath, 'utf8');
}

/**
 * Seed settings, 20 services and the Super Admin. Safe to call on every start:
 * existing rows are never overwritten, so admin edits survive restarts.
 */
export function seedDatabase(db: DB): { adminCreated: boolean; servicesCreated: number; settingsCreated: number } {
  let adminCreated = false;
  let servicesCreated = 0;
  let settingsCreated = 0;

  const seed = db.transaction(() => {
    // 1. Default settings (never overwrite existing)
    const insertSetting = db.prepare(
      'INSERT INTO shop_settings (key, value, is_secret) VALUES (?, ?, 0) ON CONFLICT(key) DO NOTHING'
    );
    for (const s of DEFAULT_SETTINGS) {
      settingsCreated += insertSetting.run(s.key, s.value).changes;
    }

    // 2. Super Admin (only if no user with username admin exists)
    const existingAdmin = db
      .prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE')
      .get(ADMIN_USERNAME) as { id: number } | undefined;
    if (!existingAdmin) {
      const hash = bcrypt.hashSync(ADMIN_DEFAULT_PASSWORD, BCRYPT_ROUNDS);
      db.prepare(
        `INSERT INTO users (username, email, full_name, password_hash, role, is_active, must_change_password, auth_provider)
         VALUES (?, ?, ?, ?, 'SUPER_ADMIN', 1, 1, 'local')`
      ).run(ADMIN_USERNAME, ADMIN_EMAIL, 'Super Admin', hash);
      adminCreated = true;
    }

    // 3. Services + checklist items
    const findService = db.prepare('SELECT id FROM services WHERE slug = ?');
    const insertService = db.prepare(
      `INSERT INTO services
        (slug, name_bn, name_en, description_bn, description_en, portal_url, portal_label,
         fee_note, fee_note_en, fee_verified, processing_note, processing_note_en,
         last_checked_at, is_active, sort_order, icon)
       VALUES
        (@slug, @name_bn, @name_en, @description_bn, @description_en, @portal_url, @portal_label,
         @fee_note, @fee_note_en, @fee_verified, @processing_note, @processing_note_en,
         @last_checked_at, 1, @sort_order, @icon)`
    );
    const insertItem = db.prepare(
      `INSERT INTO service_items (service_id, kind, text_bn, text_en, required, sort_order)
       VALUES (?, ?, ?, ?, ?, ?)`
    );

    SERVICES_SEED.forEach((svc, index) => {
      const found = findService.get(svc.slug) as { id: number } | undefined;
      if (found) return;
      const info = insertService.run({ ...svc, sort_order: index + 1 });
      const serviceId = Number(info.lastInsertRowid);
      svc.items.forEach((item, i) => {
        insertItem.run(serviceId, item.kind, item.text_bn, item.text_en, item.required === false ? 0 : 1, i + 1);
      });
      servicesCreated += 1;
    });
  });

  seed();
  return { adminCreated, servicesCreated, settingsCreated };
}

export function getDb(): DB {
  const dbPath = getDbPath();
  if (g.__shopDb && g.__shopDbPath === dbPath && g.__shopDb.open) return g.__shopDb;

  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  db.exec(loadSchema());
  seedDatabase(db);

  g.__shopDb = db;
  g.__shopDbPath = dbPath;
  return db;
}

export function nowIso(): string {
  return new Date().toISOString();
}

/** Read one setting (non-secret). */
export function getSetting(db: DB, key: string): string | null {
  const row = db.prepare('SELECT value FROM shop_settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

/** Upsert a non-secret setting. */
export function setSetting(db: DB, key: string, value: string, updatedBy: number | null = null): void {
  db.prepare(
    `INSERT INTO shop_settings (key, value, is_secret, updated_at, updated_by)
     VALUES (?, ?, 0, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`
  ).run(key, value, nowIso(), updatedBy);
}

export function randomToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

/** Consistent SQLite snapshot using VACUUM INTO. */
export function backupDatabase(db: DB, targetPath: string): void {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  if (fs.existsSync(targetPath)) fs.rmSync(targetPath);
  db.prepare('VACUUM INTO ?').run(targetPath);
}
