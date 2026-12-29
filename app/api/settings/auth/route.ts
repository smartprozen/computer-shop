import { z } from 'zod';
import { logAudit } from '@/lib/audit';
import { can, getAuthFromRequest, verifyCsrf } from '@/lib/auth';
import { isEncryptionConfigured } from '@/lib/crypto';
import { getDb, getSetting, setSetting } from '@/lib/db';
import { jsonFail, jsonOk, readJson } from '@/lib/http';
import { getRequestContext } from '@/lib/security';
import { GOOGLE_SETTING_KEYS, deleteSetting, getGoogleConfig, setSecretSetting } from '@/lib/settings';

export const dynamic = 'force-dynamic';

function publicView(db: ReturnType<typeof getDb>) {
  const g = getGoogleConfig(db);
  return {
    ok: true,
    enabled: g.enabled,
    clientId: getSetting(db, GOOGLE_SETTING_KEYS.clientId) ?? '',
    hasSecret: Boolean(db.prepare("SELECT value FROM shop_settings WHERE key = 'google_client_secret' AND value != ''").get()),
    redirectUri: g.redirectUri,
    source: g.source,
    encryptionConfigured: isEncryptionConfigured(),
    lastTestAt: getSetting(db, GOOGLE_SETTING_KEYS.lastTestAt) ?? '',
    lastTestOk: getSetting(db, GOOGLE_SETTING_KEYS.lastTestOk) ?? '',
    lastTestMessage: getSetting(db, GOOGLE_SETTING_KEYS.lastTestMessage) ?? '',
  };
}

export async function GET(req: Request) {
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'settings:manage')) return jsonFail('Forbidden.', 403);
  return jsonOk(publicView(db));
}

const putSchema = z.object({
  enabled: z.boolean(),
  clientId: z.string().trim().max(300).optional().default(''),
  clientSecret: z.string().max(500).optional(),
  clearSecret: z.boolean().optional().default(false),
  redirectUri: z.string().trim().url('Redirect URI must be a valid URL').max(500),
});

export async function PUT(req: Request) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed.', 403);
  const db = getDb();
  const ctx = getRequestContext(req);
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'settings:manage')) return jsonFail('Forbidden.', 403);

  const parsed = putSchema.safeParse(await readJson(req));
  if (!parsed.success) return jsonFail(parsed.error.issues[0]?.message ?? 'Invalid input', 400, { code: 'invalid_input' });
  const body = parsed.data;

  if (body.enabled && !body.clientId) {
    return jsonFail('Client ID is required to enable Google login.', 400, { code: 'missing_client_id' });
  }

  const wantsSecret = typeof body.clientSecret === 'string' && body.clientSecret.trim().length > 0;
  if (wantsSecret && !isEncryptionConfigured()) {
    return jsonFail('ENCRYPTION_KEY is not set on the server. Cannot store the client secret safely.', 500, {
      code: 'encryption_not_configured',
    });
  }
  if (body.enabled) {
    const hasExistingSecret = Boolean(
      db.prepare("SELECT value FROM shop_settings WHERE key = 'google_client_secret' AND value != ''").get()
    );
    const envSecret = Boolean(process.env.GOOGLE_CLIENT_SECRET);
    if (body.clearSecret || (!hasExistingSecret && !wantsSecret && !envSecret)) {
      return jsonFail('Client Secret is required to enable Google login.', 400, { code: 'missing_client_secret' });
    }
  }

  setSetting(db, GOOGLE_SETTING_KEYS.enabled, body.enabled ? '1' : '0', auth.user.id);
  setSetting(db, GOOGLE_SETTING_KEYS.clientId, body.clientId, auth.user.id);
  setSetting(db, GOOGLE_SETTING_KEYS.redirectUri, body.redirectUri, auth.user.id);

  let secretAction = 'unchanged';
  if (body.clearSecret) {
    deleteSetting(db, GOOGLE_SETTING_KEYS.clientSecret);
    secretAction = 'cleared';
  } else if (wantsSecret) {
    setSecretSetting(db, GOOGLE_SETTING_KEYS.clientSecret, body.clientSecret!.trim(), auth.user.id);
    secretAction = 'updated';
  }

  // Config changed → clear old test result.
  deleteSetting(db, GOOGLE_SETTING_KEYS.lastTestAt);
  deleteSetting(db, GOOGLE_SETTING_KEYS.lastTestOk);
  deleteSetting(db, GOOGLE_SETTING_KEYS.lastTestMessage);

  logAudit(db, ctx, {
    actorUserId: auth.user.id,
    actorLabel: auth.user.username,
    action: 'oauth.settings.update',
    entityType: 'shop_settings',
    entityId: 'google',
    meta: { enabled: body.enabled, clientIdSet: Boolean(body.clientId), secretAction, redirectUri: body.redirectUri },
  });

  return jsonOk(publicView(db));
}
