import type Database from 'better-sqlite3';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { NextResponse } from 'next/server';
import { timingSafeEqualString, randomSecret, sha256Hex } from './crypto';
import { getDb, nowIso } from './db';
import { getCookie, useSecureCookies } from './http';
import { hasPermission, type Permission, type Role, isStaff } from './permissions';
import type { RequestContext } from './security';

export const SESSION_COOKIE = 'shop_session';
export const CSRF_COOKIE = 'csrf_token';
export const CSRF_HEADER = 'x-csrf-token';
export const SESSION_TTL_DAYS = 7;

export type SessionUser = {
  id: number;
  username: string;
  email: string | null;
  full_name: string;
  role: Role;
  is_active: number;
  must_change_password: number;
  auth_provider: string;
};

export type AuthContext = {
  user: SessionUser;
  sessionId: string;
};

type SessionRow = {
  id: string;
  user_id: number;
  expires_at: string;
  revoked_at: string | null;
  username: string;
  email: string | null;
  full_name: string;
  role: Role;
  is_active: number;
  must_change_password: number;
  auth_provider: string;
};

/** Create a session row and return the raw token (only the hash is stored). */
export function createSession(db: Database.Database, userId: number, ctx: RequestContext | null, ttlDays = SESSION_TTL_DAYS): string {
  const token = randomSecret(32);
  const id = sha256Hex(token);
  const expires = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO sessions (id, user_id, ip, user_agent, device_hash, expires_at) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, userId, ctx?.ip ?? '', ctx?.userAgent ?? '', ctx?.deviceHash ?? '', expires);
  return token;
}

export function resolveSessionByToken(db: Database.Database, token: string | null | undefined): AuthContext | null {
  if (!token || token.length < 20) return null;
  const id = sha256Hex(token);
  const row = db
    .prepare(
      `SELECT s.id, s.user_id, s.expires_at, s.revoked_at,
              u.username, u.email, u.full_name, u.role, u.is_active, u.must_change_password, u.auth_provider
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.id = ?`
    )
    .get(id) as SessionRow | undefined;
  if (!row) return null;
  if (row.revoked_at) return null;
  if (Date.parse(row.expires_at) <= Date.now()) return null;
  if (row.is_active !== 1) return null;
  return {
    sessionId: row.id,
    user: {
      id: row.user_id,
      username: row.username,
      email: row.email,
      full_name: row.full_name,
      role: row.role,
      is_active: row.is_active,
      must_change_password: row.must_change_password,
      auth_provider: row.auth_provider,
    },
  };
}

export function getAuthFromRequest(req: Request, db: Database.Database = getDb()): AuthContext | null {
  return resolveSessionByToken(db, getCookie(req, SESSION_COOKIE));
}

/** For server components: read session from Next cookies(). */
export async function getAuthFromCookies(): Promise<AuthContext | null> {
  const store = await cookies();
  return resolveSessionByToken(getDb(), store.get(SESSION_COOKIE)?.value);
}

export function revokeSession(db: Database.Database, sessionId: string): void {
  db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').run(nowIso(), sessionId);
}

export function revokeAllUserSessions(db: Database.Database, userId: number, exceptSessionId?: string): number {
  if (exceptSessionId) {
    return db
      .prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id != ? AND revoked_at IS NULL')
      .run(nowIso(), userId, exceptSessionId).changes;
  }
  return db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(nowIso(), userId).changes;
}

export function can(auth: AuthContext | null, permission: Permission): boolean {
  return Boolean(auth && hasPermission(auth.user.role, permission));
}

/**
 * Server-component guard.
 * - No session → /login
 * - must_change_password → /account/password (unless allowPasswordPage)
 * - Missing permission → /admin?error=forbidden (staff) or / (customer)
 */
export async function requirePageAuth(
  permission?: Permission,
  opts: { allowPasswordPage?: boolean; nextPath?: string } = {}
): Promise<AuthContext> {
  const auth = await getAuthFromCookies();
  if (!auth) {
    const next = opts.nextPath ? `?next=${encodeURIComponent(opts.nextPath)}` : '';
    redirect(`/login${next}`);
  }
  if (auth.user.role === 'CUSTOMER' && permission !== undefined && !hasPermission(auth.user.role, permission)) {
    redirect('/');
  }
  if (auth.user.must_change_password === 1 && !opts.allowPasswordPage) {
    redirect('/account/password?required=1');
  }
  if (permission && !hasPermission(auth.user.role, permission)) {
    redirect(isStaff(auth.user.role) ? '/admin?error=forbidden' : '/');
  }
  return auth;
}

export function setSessionCookie(res: NextResponse, token: string, maxAgeSeconds = SESSION_TTL_DAYS * 24 * 60 * 60): void {
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: useSecureCookies(),
    path: '/',
    maxAge: maxAgeSeconds,
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: useSecureCookies(),
    path: '/',
    maxAge: 0,
  });
}

/** Get the CSRF token from the request cookie, creating a new one when missing. */
export function ensureCsrfToken(req: Request): { token: string; isNew: boolean } {
  const existing = getCookie(req, CSRF_COOKIE);
  if (existing && existing.length >= 32) return { token: existing, isNew: false };
  return { token: randomSecret(24), isNew: true };
}

export function setCsrfCookie(res: NextResponse, token: string): void {
  res.cookies.set(CSRF_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: useSecureCookies(),
    path: '/',
    maxAge: SESSION_TTL_DAYS * 24 * 60 * 60,
  });
}

/** Double-submit cookie check: header x-csrf-token must equal the csrf_token cookie. */
export function verifyCsrf(req: Request): boolean {
  const cookieToken = getCookie(req, CSRF_COOKIE);
  const headerToken = req.headers.get(CSRF_HEADER);
  if (!cookieToken || !headerToken) return false;
  return timingSafeEqualString(cookieToken, headerToken);
}

export function clientIpFromRequest(req: Request): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '127.0.0.1';
}
