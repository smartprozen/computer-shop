#!/usr/bin/env node
/**
 * Consistent SQLite backup (VACUUM INTO) with rotation. Safe to run from cron while the app is live.
 *
 * Reads DB_PATH / DATA_DIR / BACKUP_DIR / BACKUP_KEEP from the environment or .env.local / .env.production.
 * Usage: npm run backup   (or: node scripts/backup.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    if (process.env[m[1]] !== undefined) continue;
    let value = m[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[m[1]] = value;
  }
}
loadEnvFile('.env.local');
loadEnvFile('.env.production');
loadEnvFile('.env');

const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(process.cwd(), 'data');
const dbPath = process.env.DB_PATH ? path.resolve(process.env.DB_PATH) : path.join(dataDir, 'app.sqlite');
const backupDir = process.env.BACKUP_DIR ? path.resolve(process.env.BACKUP_DIR) : path.join(process.cwd(), 'backups');
const keep = Math.max(1, Number(process.env.BACKUP_KEEP || 14) || 14);

if (!fs.existsSync(dbPath)) {
  console.error(`[backup] database not found: ${dbPath}`);
  process.exit(1);
}

fs.mkdirSync(backupDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
const target = path.join(backupDir, `app-${stamp}.sqlite`);

const db = new Database(dbPath, { fileMustExist: true });
try {
  db.pragma('busy_timeout = 5000');
  db.prepare('VACUUM INTO ?').run(target);
} finally {
  db.close();
}

const size = fs.statSync(target).size;
console.log(`[backup] wrote ${target} (${size} bytes)`);

// Rotate: keep the newest N files.
const files = fs
  .readdirSync(backupDir)
  .filter((f) => /^app-\d{8}T\d{6}Z\.sqlite$/.test(f))
  .sort()
  .reverse();
for (const old of files.slice(keep)) {
  try {
    fs.rmSync(path.join(backupDir, old));
    console.log(`[backup] removed old backup ${old}`);
  } catch (err) {
    console.warn(`[backup] could not remove ${old}: ${err.message}`);
  }
}
