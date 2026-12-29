import { NextResponse } from 'next/server';
import { logAudit } from '@/lib/audit';
import { createSession, setSessionCookie } from '@/lib/auth';
import { timingSafeEqualString } from '@/lib/crypto';
import { getDb, nowIso } from '@/lib/db';
import { appBaseUrl, getCookie, useSecureCookies } from '@/lib/http';
import { OAUTH_STATE_COOKIE, exchangeGoogleCode, googleConfigUsable, safeRedirectPath, takeOAuthState } from '@/lib/oauth';
import { isStaff } from '@/lib/permissions';
import { evaluateSecurity, getRequestContext } from '@/lib/security';
import { getGoogleConfig } from '@/lib/settings';

export const dynamic = 'force-dynamic';

function loginError(base: string, code: string) {
  const res = NextResponse.redirect(`${base}/login?error=${encodeURIComponent(code)}`, { status: 302 });
  res.cookies.set(OAUTH_STATE_COOKIE, '', { path: '/api/auth/google', maxAge: 0 });
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

export async function GET(req: Request) {
  const base = appBaseUrl(req);
  const db = getDb();
  const ctx = getRequestContext(req);
  const url = new URL(req.url);
  const code = url.searchParams.get('code') ?? '';
  const state = url.searchParams.get('state') ?? '';

  if (url.searchParams.get('error')) return loginError(base, 'google_denied');

  const config = getGoogleConfig(db);
  if (!googleConfigUsable(config)) return loginError(base, 'google_unavailable');

  const cookieState = getCookie(req, OAUTH_STATE_COOKIE) ?? '';
  if (!state || !cookieState || !timingSafeEqualString(state, cookieState)) {
    return loginError(base, 'oauth_state');
  }

  const stored = takeOAuthState(db, state);
  if (!stored) return loginError(base, 'oauth_state');
  if (!code) return loginError(base, 'oauth_code');

  const decision = evaluateSecurity(db, ctx);
  if (decision.blocked) {
    logAudit(db, ctx, { action: 'login.blocked', meta: { provider: 'google', kind: decision.kind, ruleId: decision.ruleId } });
    return loginError(base, 'blocked');
  }

  let claims;
  try {
    claims = await exchangeGoogleCode(config, code, stored.codeVerifier);
  } catch (err) {
    console.error('[oauth] callback failed', err instanceof Error ? err.message : err);
    return loginError(base, 'oauth_failed');
  }

  type UserRow = { id: number; username: string; role: string; is_active: number; must_change_password: number; google_sub: string | null };
  const findBySub = db.prepare('SELECT id, username, role, is_active, must_change_password, google_sub FROM users WHERE google_sub = ?');
  const findByEmail = db.prepare(
    'SELECT id, username, role, is_active, must_change_password, google_sub FROM users WHERE email = ? COLLATE NOCASE LIMIT 1'
  );

  let user = findBySub.get(claims.sub) as UserRow | undefined;
  let created = false;

  if (!user) {
    if (claims.emailVerified) {
      const byEmail = findByEmail.get(claims.email) as UserRow | undefined;
      if (byEmail) {
        // Google verified this email, so linking is safe. Never escalate the role.
        if (byEmail.is_active !== 1) {
          logAudit(db, ctx, { actorUserId: byEmail.id, actorLabel: byEmail.username, action: 'login.failure', meta: { provider: 'google', reason: 'account_disabled' } });
          return loginError(base, 'account_disabled');
        }
        db.prepare('UPDATE users SET google_sub = ?, updated_at = ? WHERE id = ?').run(claims.sub, nowIso(), byEmail.id);
        user = { ...byEmail, google_sub: claims.sub };
      }
    }
    if (!user) {
      // New Google user → CUSTOMER only.
      const baseName =
        claims.email
          .split('@')[0]
          .toLowerCase()
          .replace(/[^a-z0-9._-]/g, '')
          .slice(0, 20) || 'user';
      let username = baseName;
      let attempts = 0;
      while (db.prepare('SELECT 1 FROM users WHERE username = ? COLLATE NOCASE').get(username)) {
        attempts += 1;
        username = `${baseName}-${Math.floor(1000 + Math.random() * 9000)}`;
        if (attempts > 10) username = `user-${Date.now().toString(36)}`;
      }
      try {
        const info = db
          .prepare(
            `INSERT INTO users (username, email, full_name, password_hash, role, is_active, must_change_password, google_sub, auth_provider, last_login_at, last_login_ip)
             VALUES (?, ?, ?, '', 'CUSTOMER', 1, 0, ?, 'google', ?, ?)`
          )
          .run(username, claims.email.toLowerCase(), claims.name.slice(0, 120), claims.sub, nowIso(), ctx.ip);
        user = { id: Number(info.lastInsertRowid), username, role: 'CUSTOMER', is_active: 1, must_change_password: 0, google_sub: claims.sub };
        created = true;
      } catch (err) {
        console.error('[oauth] user create failed', err);
        return loginError(base, 'oauth_failed');
      }
    }
  }

  if (user.is_active !== 1) {
    logAudit(db, ctx, { actorUserId: user.id, actorLabel: user.username, action: 'login.failure', meta: { provider: 'google', reason: 'account_disabled' } });
    return loginError(base, 'account_disabled');
  }

  const token = createSession(db, user.id, ctx);
  db.prepare('UPDATE users SET last_login_at = ?, last_login_ip = ?, updated_at = ? WHERE id = ?').run(nowIso(), ctx.ip, nowIso(), user.id);
  db.prepare('INSERT INTO login_attempts (identifier, ip, success, reason) VALUES (?, ?, 1, ?)').run(
    claims.email.toLowerCase(),
    ctx.ip,
    'google'
  );
  logAudit(db, ctx, {
    actorUserId: user.id,
    actorLabel: user.username,
    action: 'oauth.login',
    meta: { provider: 'google', createdUser: created, role: user.role },
  });

  const isStaffUser = isStaff(user.role as never);
  const fallback = user.must_change_password === 1 ? '/account/password?required=1' : isStaffUser ? '/admin' : '/';
  const target = stored.redirectTo === '/' ? fallback : safeRedirectPath(stored.redirectTo, fallback);

  const res = NextResponse.redirect(`${base}${target}`, { status: 302 });
  setSessionCookie(res, token);
  res.cookies.set(OAUTH_STATE_COOKIE, '', { httpOnly: true, sameSite: 'lax', secure: useSecureCookies(), path: '/api/auth/google', maxAge: 0 });
  res.headers.set('Cache-Control', 'no-store');
  return res;
}
