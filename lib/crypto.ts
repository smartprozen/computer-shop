import crypto from 'node:crypto';

/**
 * AES-256-GCM encryption for secrets stored in SQLite.
 * ENCRYPTION_KEY must be 32 bytes, encoded as base64 or 64-char hex.
 * Ciphertext format: v1:<iv b64url>:<tag b64url>:<ciphertext b64url>
 */

export function isEncryptionConfigured(): boolean {
  const raw = process.env.ENCRYPTION_KEY ?? '';
  if (!raw) return false;
  try {
    return parseKey(raw).length === 32;
  } catch {
    return false;
  }
}

function parseKey(raw: string): Buffer {
  const value = raw.trim();
  let key: Buffer;
  if (/^[0-9a-fA-F]{64}$/.test(value)) {
    key = Buffer.from(value, 'hex');
  } else {
    key = Buffer.from(value, 'base64');
  }
  if (key.length !== 32) {
    throw new Error('ENCRYPTION_KEY must decode to exactly 32 bytes (use base64 or 64-char hex)');
  }
  return key;
}

export function encryptSecret(plain: string): string {
  const key = parseKey(process.env.ENCRYPTION_KEY ?? '');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${ciphertext.toString('base64url')}`;
}

export function decryptSecret(payload: string): string {
  const key = parseKey(process.env.ENCRYPTION_KEY ?? '');
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Unsupported secret format');
  }
  const iv = Buffer.from(parts[1], 'base64url');
  const tag = Buffer.from(parts[2], 'base64url');
  const ciphertext = Buffer.from(parts[3], 'base64url');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function randomSecret(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length || ab.length === 0) return false;
  return crypto.timingSafeEqual(ab, bb);
}
