import type Database from 'better-sqlite3';
import { decryptSecret, encryptSecret, isEncryptionConfigured } from './crypto';
import { getSetting, nowIso } from './db';

const DEFAULT_REDIRECT_URI = 'https://computershop.smartprozen.com/api/auth/google/callback';

export type GoogleConfig = {
  enabled: boolean;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  /** Where the effective credentials come from. */
  source: 'db' | 'env' | 'none';
  encryptionConfigured: boolean;
};

/** Read an encrypted secret. Returns '' when missing or undecryptable. */
export function getSecretSetting(db: Database.Database, key: string): string {
  const row = db.prepare('SELECT value, is_secret FROM shop_settings WHERE key = ?').get(key) as
    | { value: string; is_secret: number }
    | undefined;
  if (!row || !row.value) return '';
  if (!row.is_secret) return row.value;
  try {
    return decryptSecret(row.value);
  } catch (err) {
    console.error(`[settings] cannot decrypt secret "${key}" (check ENCRYPTION_KEY)`, err);
    return '';
  }
}

/** Save an encrypted secret (AES-256-GCM). Throws when ENCRYPTION_KEY is missing/invalid. */
export function setSecretSetting(db: Database.Database, key: string, plain: string, updatedBy: number | null = null): void {
  const encrypted = encryptSecret(plain);
  db.prepare(
    `INSERT INTO shop_settings (key, value, is_secret, updated_at, updated_by)
     VALUES (?, ?, 1, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, is_secret = 1, updated_at = excluded.updated_at, updated_by = excluded.updated_by`
  ).run(key, encrypted, nowIso(), updatedBy);
}

export function deleteSetting(db: Database.Database, key: string): void {
  db.prepare('DELETE FROM shop_settings WHERE key = ?').run(key);
}

export function getGoogleConfig(db: Database.Database): GoogleConfig {
  const enabled = getSetting(db, 'google_enabled') === '1';
  const dbClientId = (getSetting(db, 'google_client_id') ?? '').trim();
  const dbSecretRow = db.prepare("SELECT value FROM shop_settings WHERE key = 'google_client_secret'").get() as
    | { value: string }
    | undefined;
  const hasDbSecret = Boolean(dbSecretRow?.value);
  const dbSecret = hasDbSecret ? getSecretSetting(db, 'google_client_secret') : '';

  const envClientId = (process.env.GOOGLE_CLIENT_ID ?? '').trim();
  const envSecret = (process.env.GOOGLE_CLIENT_SECRET ?? '').trim();

  const clientId = dbClientId || envClientId;
  const clientSecret = dbSecret || envSecret;

  let source: GoogleConfig['source'] = 'none';
  if (dbClientId || dbSecret) source = 'db';
  else if (envClientId || envSecret) source = 'env';

  const redirectUri =
    (getSetting(db, 'google_redirect_uri') ?? '').trim() || (process.env.GOOGLE_REDIRECT_URI ?? '').trim() || DEFAULT_REDIRECT_URI;

  return { enabled, clientId, clientSecret, redirectUri, source, encryptionConfigured: isEncryptionConfigured() };
}

export const GOOGLE_SETTING_KEYS = {
  enabled: 'google_enabled',
  clientId: 'google_client_id',
  clientSecret: 'google_client_secret',
  redirectUri: 'google_redirect_uri',
  lastTestAt: 'google_last_test_at',
  lastTestOk: 'google_last_test_ok',
  lastTestMessage: 'google_last_test_message',
} as const;

export { DEFAULT_REDIRECT_URI };
