import { z } from 'zod';
import { logAudit } from '@/lib/audit';
import { can, getAuthFromRequest, verifyCsrf } from '@/lib/auth';
import { getDb, setSetting } from '@/lib/db';
import { jsonFail, jsonOk, readJson } from '@/lib/http';
import { getRequestContext } from '@/lib/security';
import { getShopSettings, type ShopSettings } from '@/lib/shop';

export const dynamic = 'force-dynamic';

/** Non-secret settings that can be imported from a config backup. */
const ALLOWED_KEYS = [
  'shop_name',
  'shop_name_en',
  'shop_tagline',
  'shop_phone',
  'shop_address',
  'shop_logo_url',
  'theme_accent',
  'currency',
  'legal_disclaimer',
  'maintenance_mode',
] as const;

const importSchema = z.object({
  settings: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional().default({}),
});

export async function POST(req: Request) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed.', 403);
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'backup:manage')) return jsonFail('Forbidden.', 403);

  const raw = await readJson(req);
  // Accept either the full export file ({settings, services, ...}) or just {settings}.
  const parsed = importSchema.safeParse(raw);
  if (!parsed.success) {
    return jsonFail('JSON ফাইল সঠিক নয়। / The JSON file is not valid.', 400, { code: 'invalid_input' });
  }

  const incoming = parsed.data.settings;
  const entries: [string, string][] = [];
  for (const key of ALLOWED_KEYS) {
    if (!(key in incoming)) continue;
    let value: string;
    const rawVal = incoming[key];
    if (typeof rawVal === 'boolean') value = rawVal ? '1' : '0';
    else value = String(rawVal).trim();
    if (key === 'maintenance_mode') value = value === '1' || value === 'true' ? '1' : '0';
    if (key === 'theme_accent' && !/^#[0-9a-fA-F]{6}$/.test(value)) {
      return jsonFail('রঙের মান #RRGGBB ফরম্যাটে হতে হবে। / theme_accent must be #RRGGBB.', 400, {
        code: 'invalid_setting',
      });
    }
    if (key === 'shop_name' && !value) {
      return jsonFail('দোকানের নাম খালি হতে পারে না। / shop_name cannot be empty.', 400, { code: 'invalid_setting' });
    }
    if (value.length > 2000) {
      return jsonFail(`${key} অনেক বড়। / ${key} is too long.`, 400, { code: 'invalid_setting' });
    }
    entries.push([key, value]);
  }

  if (entries.length === 0) {
    return jsonFail('ফাইলে কোনো ব্যবহারযোগ্য সেটিংস নেই। / No importable settings were found in the file.', 400, {
      code: 'no_settings',
    });
  }

  db.transaction(() => {
    for (const [key, value] of entries) setSetting(db, key, value, auth.user.id);
  })();

  logAudit(db, getRequestContext(req), {
    actorUserId: auth.user.id,
    actorLabel: auth.user.username,
    action: 'backup.import',
    entityType: 'backup',
    entityId: 'settings',
    meta: { keys: entries.map(([k]) => k) },
  });

  return jsonOk({ ok: true, imported: entries.map(([k]) => k), settings: getShopSettings(db) as ShopSettings });
}
