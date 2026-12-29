import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { randomSecret } from './crypto';
import { nowIso } from './db';
import { getGoogleConfig, type GoogleConfig } from './settings';

export const OAUTH_STATE_COOKIE = 'oauth_state';
export const OAUTH_STATE_TTL_MINUTES = 10;

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_ISSUER = ['https://accounts.google.com', 'accounts.google.com'];

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
function getJwks() {
  if (!jwks) jwks = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
  return jwks;
}

export type GoogleIdClaims = {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
  picture: string;
};

export class OAuthError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/** Store a single-use OAuth state + PKCE verifier and build the Google consent URL. */
export function beginGoogleOAuth(db: Database.Database, config: GoogleConfig, redirectTo: string): { url: string; state: string } {
  const state = randomSecret(32);
  const codeVerifier = randomSecret(48);
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  const expiresAt = new Date(Date.now() + OAUTH_STATE_TTL_MINUTES * 60 * 1000).toISOString();
  db.prepare('DELETE FROM oauth_states WHERE expires_at <= ?').run(nowIso());
  db.prepare('INSERT INTO oauth_states (state, code_verifier, redirect_to, expires_at) VALUES (?, ?, ?, ?)').run(
    state,
    codeVerifier,
    redirectTo,
    expiresAt
  );

  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });
  return { url: `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`, state };
}

export function takeOAuthState(
  db: Database.Database,
  state: string
): { codeVerifier: string; redirectTo: string } | null {
  const row = db.prepare('SELECT state, code_verifier, redirect_to, expires_at FROM oauth_states WHERE state = ?').get(state) as
    | { state: string; code_verifier: string; redirect_to: string; expires_at: string }
    | undefined;
  if (!row) return null;
  db.prepare('DELETE FROM oauth_states WHERE state = ?').run(state);
  if (Date.parse(row.expires_at) <= Date.now()) return null;
  return { codeVerifier: row.code_verifier, redirectTo: row.redirect_to };
}

/** Exchange the authorization code and verify the Google ID token. */
export async function exchangeGoogleCode(config: GoogleConfig, code: string, codeVerifier: string): Promise<GoogleIdClaims> {
  const body = new URLSearchParams({
    code,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
    grant_type: 'authorization_code',
    code_verifier: codeVerifier,
  });

  let tokenRes: Response;
  try {
    tokenRes = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: body.toString(),
      signal: AbortSignal.timeout(10000),
      cache: 'no-store',
    });
  } catch {
    throw new OAuthError('oauth_unreachable', 'Could not reach Google token endpoint');
  }
  if (!tokenRes.ok) {
    throw new OAuthError('oauth_exchange_failed', 'Google rejected the authorization code');
  }
  const data = (await tokenRes.json()) as { id_token?: string };
  if (!data.id_token) throw new OAuthError('oauth_no_id_token', 'No ID token returned by Google');

  try {
    const { payload } = await jwtVerify(data.id_token, getJwks(), {
      issuer: GOOGLE_ISSUER,
      audience: config.clientId,
    });
    const email = typeof payload.email === 'string' ? payload.email : '';
    if (!payload.sub || !email) throw new OAuthError('oauth_invalid_claims', 'Google ID token is missing sub or email');
    return {
      sub: String(payload.sub),
      email,
      emailVerified: payload.email_verified === true,
      name: typeof payload.name === 'string' ? payload.name : '',
      picture: typeof payload.picture === 'string' ? payload.picture : '',
    };
  } catch (err) {
    if (err instanceof OAuthError) throw err;
    throw new OAuthError('oauth_invalid_token', 'Could not verify the Google ID token');
  }
}

/** Only allow local paths as post-login redirect targets. */
export function safeRedirectPath(value: string | null | undefined, fallback = '/'): string {
  if (!value) return fallback;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
  return value;
}

export function googleConfigUsable(config: GoogleConfig): boolean {
  return config.enabled && Boolean(config.clientId) && Boolean(config.clientSecret);
}
