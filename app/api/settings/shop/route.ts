import { z } from 'zod';
import { logAudit } from '@/lib/audit';
import { can, getAuthFromRequest, verifyCsrf } from '@/lib/auth';
import { getDb, setSetting } from '@/lib/db';
import { jsonFail, jsonOk, readJson } from '@/lib/http';
import { getRequestContext } from '@/lib/security';
import { getShopSettings } from '@/lib/shop';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'settings:manage')) return jsonFail('Forbidden.', 403);
  return jsonOk({ ok: true, settings: getShopSettings(db) });
}

const putSchema = z.object({
  name: z.string().trim().min(1, 'দোকানের নাম দিন।').max(80),
  nameEn: z.string().trim().max(80).optional().default(''),
  tagline: z.string().trim().max(200).optional().default(''),
  phone: z.string().trim().max(30).optional().default(''),
  address: z.string().trim().max(300).optional().default(''),
  logoUrl: z.union([z.literal(''), z.string().trim().url('লোগো URL সঠিক নয়।').max(500)]).optional().default(''),
  accent: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, 'রঙের মান #RRGGBB ফরম্যাটে দিন।'),
  currency: z.string().trim().min(1).max(8).optional().default('৳'),
  disclaimer: z.string().trim().max(1000).optional().default(''),
  maintenanceMode: z.boolean().optional().default(false),
});

export async function PUT(req: Request) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed.', 403);
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'settings:manage')) return jsonFail('Forbidden.', 403);

  const parsed = putSchema.safeParse(await readJson(req));
  if (!parsed.success) {
    return jsonFail(parsed.error.issues[0]?.message ?? 'Invalid input', 400, { code: 'invalid_input' });
  }
  const body = parsed.data;
  const entries: [string, string][] = [
    ['shop_name', body.name],
    ['shop_name_en', body.nameEn],
    ['shop_tagline', body.tagline],
    ['shop_phone', body.phone],
    ['shop_address', body.address],
    ['shop_logo_url', body.logoUrl],
    ['theme_accent', body.accent],
    ['currency', body.currency],
    ['legal_disclaimer', body.disclaimer],
    ['maintenance_mode', body.maintenanceMode ? '1' : '0'],
  ];
  db.transaction(() => {
    for (const [key, value] of entries) setSetting(db, key, value, auth.user.id);
  })();

  logAudit(db, getRequestContext(req), {
    actorUserId: auth.user.id,
    actorLabel: auth.user.username,
    action: 'settings.update',
    entityType: 'shop_settings',
    entityId: 'shop',
    meta: { keys: entries.map(([key]) => key), maintenanceMode: body.maintenanceMode },
  });

  return jsonOk({ ok: true, settings: getShopSettings(db) });
}
