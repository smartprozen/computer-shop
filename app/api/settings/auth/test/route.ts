import { logAudit } from '@/lib/audit';
import { can, getAuthFromRequest, verifyCsrf } from '@/lib/auth';
import { isEncryptionConfigured } from '@/lib/crypto';
import { getDb, nowIso, setSetting } from '@/lib/db';
import { jsonFail, jsonOk } from '@/lib/http';
import { getRequestContext } from '@/lib/security';
import { GOOGLE_SETTING_KEYS, getGoogleConfig } from '@/lib/settings';

export const dynamic = 'force-dynamic';

/**
 * "Test connection": checks configuration and Google OIDC discovery.
 * The client secret can only be fully verified during a real user sign-in.
 */
export async function POST(req: Request) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed.', 403);
  const db = getDb();
  const ctx = getRequestContext(req);
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'settings:manage')) return jsonFail('Forbidden.', 403);

  const config = getGoogleConfig(db);
  let ok = false;
  let message = '';
  const problems: string[] = [];

  if (!config.clientId) problems.push('Client ID is missing');
  if (!config.clientSecret) problems.push('Client Secret is missing');
  if (!config.redirectUri) problems.push('Redirect URI is missing');
  if (!isEncryptionConfigured()) problems.push('ENCRYPTION_KEY is not configured on the server');
  if (!config.enabled) problems.push('Google login is disabled');

  if (problems.length === 0) {
    try {
      const res = await fetch('https://accounts.google.com/.well-known/openid-configuration', {
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        ok = true;
        message = 'Configuration is complete and Google sign-in endpoint is reachable. The secret is verified on the first Google sign-in.';
      } else {
        message = `Google discovery endpoint returned HTTP ${res.status}. Try again later.`;
      }
    } catch {
      message = 'Could not reach Google. Check the server network and try again.';
    }
  } else {
    message = problems.join('; ');
  }

  setSetting(db, GOOGLE_SETTING_KEYS.lastTestAt, nowIso(), auth.user.id);
  setSetting(db, GOOGLE_SETTING_KEYS.lastTestOk, ok ? '1' : '0', auth.user.id);
  setSetting(db, GOOGLE_SETTING_KEYS.lastTestMessage, message.slice(0, 500), auth.user.id);

  logAudit(db, ctx, {
    actorUserId: auth.user.id,
    actorLabel: auth.user.username,
    action: 'oauth.settings.test',
    entityType: 'shop_settings',
    entityId: 'google',
    meta: { ok, message },
  });

  return jsonOk({ ok, message, testedAt: nowIso() });
}
