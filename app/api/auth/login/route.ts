import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logAudit } from '@/lib/audit';
import { createSession, setSessionCookie, verifyCsrf } from '@/lib/auth';
import { getDb, nowIso } from '@/lib/db';
import { lookupGeo } from '@/lib/geo';
import { jsonFail, readJson } from '@/lib/http';
import { evaluateSecurity, getRequestContext } from '@/lib/security';

export const dynamic = 'force-dynamic';

const schema = z.object({
  identifier: z.string().trim().min(1, 'Username or email is required').max(200),
  password: z.string().min(1, 'Password is required').max(200),
});

const FAILURE_LIMIT_PER_ACCOUNT = 8;
const FAILURE_LIMIT_PER_IP = 20;
const WINDOW_MINUTES = 15;

// Dummy hash to equalize timing for unknown accounts.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 10);

export async function POST(req: Request) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed. Reload the page and try again.', 403);

  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) return jsonFail(parsed.error.issues[0]?.message ?? 'Invalid input', 400);
  const { identifier, password } = parsed.data;

  const db = getDb();
  const ctx = getRequestContext(req);

  const decision = evaluateSecurity(db, ctx);
  if (decision.blocked) {
    const geo = await lookupGeo(ctx.ip);
    logAudit(db, ctx, {
      actorLabel: identifier,
      action: 'login.blocked',
      geo,
      meta: { kind: decision.kind, ruleId: decision.ruleId, reason: decision.reason },
    });
    return jsonFail('Access blocked by security rules.', 403, { code: 'blocked' });
  }

  const cutoff = new Date(Date.now() - WINDOW_MINUTES * 60 * 1000).toISOString();
  const accountFails = (
    db
      .prepare('SELECT COUNT(*) AS c FROM login_attempts WHERE success = 0 AND identifier = ? AND ip = ? AND created_at > ?')
      .get(identifier.toLowerCase(), ctx.ip, cutoff) as { c: number }
  ).c;
  const ipFails = (
    db.prepare('SELECT COUNT(*) AS c FROM login_attempts WHERE success = 0 AND ip = ? AND created_at > ?').get(ctx.ip, cutoff) as {
      c: number;
    }
  ).c;

  if (accountFails >= FAILURE_LIMIT_PER_ACCOUNT || ipFails >= FAILURE_LIMIT_PER_IP) {
    logAudit(db, ctx, { actorLabel: identifier, action: 'login.rate_limited', meta: { accountFails, ipFails } });
    return jsonFail('Too many failed attempts. Try again in 15 minutes.', 429, { code: 'rate_limited' });
  }

  const recordFailure = (reason: string) => {
    db.prepare('INSERT INTO login_attempts (identifier, ip, success, reason) VALUES (?, ?, 0, ?)').run(
      identifier.toLowerCase(),
      ctx.ip,
      reason
    );
  };

  type UserRow = {
    id: number;
    username: string;
    email: string | null;
    password_hash: string;
    role: string;
    is_active: number;
    must_change_password: number;
    auth_provider: string;
  };
  const user = db
    .prepare(
      `SELECT id, username, email, password_hash, role, is_active, must_change_password, auth_provider
       FROM users WHERE username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE LIMIT 1`
    )
    .get(identifier, identifier) as UserRow | undefined;

  if (!user) {
    bcrypt.compareSync(password, DUMMY_HASH);
    recordFailure('unknown_user');
    logAudit(db, ctx, { actorLabel: identifier, action: 'login.failure', meta: { reason: 'unknown_user' } });
    return jsonFail('Invalid username or password.', 401, { code: 'invalid_credentials' });
  }

  if (user.is_active !== 1) {
    recordFailure('account_disabled');
    logAudit(db, ctx, { actorUserId: user.id, actorLabel: user.username, action: 'login.failure', meta: { reason: 'account_disabled' } });
    return jsonFail('This account is disabled. Contact an administrator.', 403, { code: 'account_disabled' });
  }

  const hashOk = user.password_hash ? bcrypt.compareSync(password, user.password_hash) : bcrypt.compareSync(password, DUMMY_HASH);
  if (!hashOk) {
    db.prepare('UPDATE users SET failed_attempts = failed_attempts + 1, updated_at = ? WHERE id = ?').run(nowIso(), user.id);
    recordFailure('bad_password');
    logAudit(db, ctx, { actorUserId: user.id, actorLabel: user.username, action: 'login.failure', meta: { reason: 'bad_password' } });
    return jsonFail('Invalid username or password.', 401, { code: 'invalid_credentials' });
  }

  // Success: reset counters, create session
  db.prepare('UPDATE users SET failed_attempts = 0, last_login_at = ?, last_login_ip = ?, updated_at = ? WHERE id = ?').run(
    nowIso(),
    ctx.ip,
    nowIso(),
    user.id
  );
  db.prepare('INSERT INTO login_attempts (identifier, ip, success, reason) VALUES (?, ?, 1, ?)').run(
    identifier.toLowerCase(),
    ctx.ip,
    'password'
  );
  const token = createSession(db, user.id, ctx);
  const geo = await lookupGeo(ctx.ip);
  logAudit(db, ctx, { actorUserId: user.id, actorLabel: user.username, action: 'login.success', geo, meta: { provider: 'local' } });

  const mustChange = user.must_change_password === 1;
  const redirectTo = mustChange ? '/account/password?required=1' : user.role === 'CUSTOMER' ? '/' : '/admin';
  const res = NextResponse.json({
    ok: true,
    mustChangePassword: mustChange,
    role: user.role,
    redirect: redirectTo,
  });
  setSessionCookie(res, token);
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

export async function GET() {
  return jsonFail('Method not allowed', 405);
}
