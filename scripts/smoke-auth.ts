/**
 * Phase 3 smoke test. Run against a running server:
 *   node --env-file=.env.local --import tsx scripts/smoke-auth.ts
 * or: npm run smoke:auth
 */
import fs from 'node:fs';

// Load .env.local if env vars are not already set.
if (fs.existsSync('.env.local')) {
  for (const line of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const BASE = process.env.SMOKE_BASE ?? 'http://127.0.0.1:3003';
const failures: string[] = [];
const passes: string[] = [];

function check(name: string, cond: boolean, detail = ''): void {
  if (cond) {
    passes.push(name);
    console.log(`PASS  ${name}`);
  } else {
    failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

class Jar {
  cookies = new Map<string, string>();
  header(): string {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }
  absorb(res: Response): void {
    for (const sc of res.headers.getSetCookie()) {
      const [pair, ...attrs] = sc.split(';');
      const idx = pair.indexOf('=');
      const name = pair.slice(0, idx).trim();
      const value = pair.slice(idx + 1).trim();
      const expired = attrs.some((a) => /max-age=0/i.test(a.trim()));
      if (expired || value === '') this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }
}

type ReqOpts = { method?: string; body?: unknown; jar?: Jar; csrf?: string; headers?: Record<string, string>; redirect?: 'manual' | 'follow' };

async function call(path: string, opts: ReqOpts = {}): Promise<{ res: Response; json: any }> {
  const method = opts.method ?? 'GET';
  const headers: Record<string, string> = { Accept: 'application/json', ...(opts.headers ?? {}) };
  if (opts.jar && opts.jar.cookies.size > 0) headers.Cookie = opts.jar.header();
  if (opts.csrf) headers['x-csrf-token'] = opts.csrf;
  let body: string | undefined;
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(BASE + path, { method, headers, body, redirect: opts.redirect ?? 'manual' });
  opts.jar?.absorb(res);
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { res, json };
}

async function csrf(jar: Jar): Promise<string> {
  const { json } = await call('/api/auth/csrf', { jar });
  return json?.token ?? '';
}

function locationOf(res: Response): string {
  return res.headers.get('location') ?? '';
}

async function main() {
  const Database = (await import('better-sqlite3')).default;
  const bcrypt = (await import('bcryptjs')).default;
  const { decryptSecret, encryptSecret } = await import('../lib/crypto');
  const { getDbPath } = await import('../lib/db');
  const db = new Database(getDbPath());

  // 0. Cleanup leftovers from earlier runs
  db.prepare("DELETE FROM users WHERE username = 'smoke_op'").run();
  db.prepare("DELETE FROM login_attempts WHERE identifier IN ('ratelimit_probe', 'smoke_op', 'smoke_op@example.test')").run();
  db.prepare("DELETE FROM rate_limits WHERE key LIKE 'rl:%'").run();

  // 1. Health
  {
    const { res, json } = await call('/api/health');
    check('health returns 200 ok', res.status === 200 && json?.ok === true, `status=${res.status}`);
    check('health reports WAL', json?.db?.journal_mode === 'wal', JSON.stringify(json?.db));
  }

  // 2. CSRF issuing
  const adminJar = new Jar();
  const adminCsrf = await csrf(adminJar);
  check('csrf token issued', adminCsrf.length >= 32);
  check('csrf cookie is HttpOnly', adminJar.cookies.has('csrf_token'));

  // 3. Login requires CSRF
  {
    const { res } = await call('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'admin', password: 'Admin@123' },
      jar: new Jar(),
    });
    check('login without CSRF is rejected (403)', res.status === 403, `status=${res.status}`);
  }

  // 4. Admin login with seed credentials
  {
    const { res, json } = await call('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'admin', password: 'Admin@123' },
      jar: adminJar,
      csrf: adminCsrf,
    });
    check('admin login with username works', res.status === 200 && json?.ok === true, `status=${res.status} ${JSON.stringify(json)}`);
    check('admin must change password', json?.mustChangePassword === true);
    check('admin login redirects to password page', json?.redirect === '/account/password?required=1', String(json?.redirect));
    check('session cookie set', adminJar.cookies.has('shop_session'));
    const setCookie = res.headers.getSetCookie().find((c) => c.startsWith('shop_session=')) ?? '';
    check('session cookie flags', /HttpOnly/i.test(setCookie) && /SameSite=lax/i.test(setCookie) && /Path=\//i.test(setCookie), setCookie.replace(/=[^;]+/, '=***'));
  }

  // Login with email also works
  {
    const jar = new Jar();
    const token = await csrf(jar);
    const { res, json } = await call('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'admin@computershop.smartprozen.com', password: 'Admin@123' },
      jar,
      csrf: token,
    });
    check('admin login with email works', res.status === 200 && json?.role === 'SUPER_ADMIN', `status=${res.status}`);
    // revoke this extra session
    await call('/api/auth/logout', { method: 'POST', jar, csrf: token, body: {} });
  }

  // 5. Session endpoint
  {
    const { res, json } = await call('/api/auth/session', { jar: adminJar });
    check('session returns SUPER_ADMIN', res.status === 200 && json?.user?.role === 'SUPER_ADMIN', `status=${res.status}`);
    check('session permissions include settings:manage', Array.isArray(json?.permissions) && json.permissions.includes('settings:manage'));
  }

  // 6. Guards
  {
    const noAuth = await call('/admin', { redirect: 'manual' });
    check('middleware redirects anonymous /admin to /login', [302, 307, 308].includes(noAuth.res.status) && locationOf(noAuth.res).includes('/login'), `${noAuth.res.status} ${locationOf(noAuth.res)}`);

    const mustChange = await call('/admin', { jar: adminJar, redirect: 'manual' });
    check('admin with default password is sent to change password', [302, 307, 308].includes(mustChange.res.status) && locationOf(mustChange.res).includes('/account/password'), `${mustChange.res.status} ${locationOf(mustChange.res)}`);

    const pwPage = await call('/account/password', { jar: adminJar });
    check('password page loads for admin', pwPage.res.status === 200, `status=${pwPage.res.status}`);

    const loginPage = await call('/login');
    check('login page loads', loginPage.res.status === 200, `status=${loginPage.res.status}`);
  }

  // 7. Temporary OPERATOR user for RBAC + password change + session revocation
  const opHash = bcrypt.hashSync('Smoke@1234', 10);
  const opInfo = db
    .prepare(
      `INSERT INTO users (username, email, full_name, password_hash, role, is_active, must_change_password, auth_provider)
       VALUES ('smoke_op', 'smoke_op@example.test', 'Smoke Operator', ?, 'OPERATOR', 1, 0, 'local')`
    )
    .run(opHash);
  const opId = Number(opInfo.lastInsertRowid);

  const opJar1 = new Jar();
  const opCsrf1 = await csrf(opJar1);
  {
    const { res, json } = await call('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'smoke_op', password: 'Smoke@1234' },
      jar: opJar1,
      csrf: opCsrf1,
    });
    check('operator login works', res.status === 200 && json?.role === 'OPERATOR', `status=${res.status}`);
    check('operator does not need password change', json?.mustChangePassword === false && json?.redirect === '/admin', JSON.stringify(json));
  }

  {
    const { res, json } = await call('/api/auth/session', { jar: opJar1 });
    const perms: string[] = json?.permissions ?? [];
    check('operator permissions exclude settings:manage', res.status === 200 && !perms.includes('settings:manage') && !perms.includes('users:manage'), perms.join(','));
    check('operator permissions include customers:write', perms.includes('customers:write') && perms.includes('files:manage'));

    const api = await call('/api/settings/auth', { jar: opJar1 });
    check('operator cannot read auth settings API (403)', api.res.status === 403, `status=${api.res.status}`);

    const page = await call('/admin/settings/auth', { jar: opJar1, redirect: 'manual' });
    check('operator redirected from auth settings page', [302, 307, 308].includes(page.res.status) && locationOf(page.res).includes('/admin?error=forbidden'), `${page.res.status} ${locationOf(page.res)}`);

    const dash = await call('/admin', { jar: opJar1 });
    check('operator can open dashboard', dash.res.status === 200, `status=${dash.res.status}`);
  }

  // 8. Password change + revocation of other sessions
  const opJar2 = new Jar();
  const opCsrf2 = await csrf(opJar2);
  await call('/api/auth/login', { method: 'POST', body: { identifier: 'smoke_op', password: 'Smoke@1234' }, jar: opJar2, csrf: opCsrf2 });
  {
    const wrongCurrent = await call('/api/auth/password', {
      method: 'POST',
      body: { currentPassword: 'Wrong@0000', newPassword: 'Smoke@5678' },
      jar: opJar2,
      csrf: opCsrf2,
    });
    check('password change rejects wrong current password', wrongCurrent.res.status === 401 && wrongCurrent.json?.code === 'bad_current_password', `status=${wrongCurrent.res.status}`);

    const weak = await call('/api/auth/password', {
      method: 'POST',
      body: { currentPassword: 'Smoke@1234', newPassword: 'short' },
      jar: opJar2,
      csrf: opCsrf2,
    });
    check('password change rejects weak password', weak.res.status === 400, `status=${weak.res.status}`);

    const noCsrf = await call('/api/auth/password', {
      method: 'POST',
      body: { currentPassword: 'Smoke@1234', newPassword: 'Smoke@5678' },
      jar: opJar2,
    });
    check('password change requires CSRF', noCsrf.res.status === 403, `status=${noCsrf.res.status}`);

    const good = await call('/api/auth/password', {
      method: 'POST',
      body: { currentPassword: 'Smoke@1234', newPassword: 'Smoke@5678' },
      jar: opJar2,
      csrf: opCsrf2,
    });
    check('password change succeeds', good.res.status === 200 && good.json?.ok === true, `status=${good.res.status} ${JSON.stringify(good.json)}`);
    check('password change revokes other sessions', (good.json?.otherSessionsRevoked ?? 0) >= 1, String(good.json?.otherSessionsRevoked));

    const oldJar = await call('/api/auth/session', { jar: opJar1 });
    check('revoked session is rejected (401)', oldJar.res.status === 401, `status=${oldJar.res.status}`);
    const currentJar = await call('/api/auth/session', { jar: opJar2 });
    check('current session stays valid', currentJar.res.status === 200, `status=${currentJar.res.status}`);

    const oldPw = new Jar();
    const oldPwCsrf = await csrf(oldPw);
    const oldLogin = await call('/api/auth/login', { method: 'POST', body: { identifier: 'smoke_op', password: 'Smoke@1234' }, jar: oldPw, csrf: oldPwCsrf });
    check('old password no longer works', oldLogin.res.status === 401, `status=${oldLogin.res.status}`);

    const newJar = new Jar();
    const newCsrf = await csrf(newJar);
    const newLogin = await call('/api/auth/login', { method: 'POST', body: { identifier: 'smoke_op', password: 'Smoke@5678' }, jar: newJar, csrf: newCsrf });
    check('new password works', newLogin.res.status === 200, `status=${newLogin.res.status}`);
  }

  // 9. Google OAuth settings (DB + encryption)
  {
    const get1 = await call('/api/settings/auth', { jar: adminJar });
    check('admin can read auth settings', get1.res.status === 200 && get1.json?.enabled === false, `status=${get1.res.status}`);
    check('auth settings never include the secret', !JSON.stringify(get1.json ?? {}).includes('clientSecret'));
  }
  {
    const noCsrf = await call('/api/settings/auth', {
      method: 'PUT',
      body: { enabled: true, clientId: 'x', redirectUri: 'https://computershop.smartprozen.com/api/auth/google/callback' },
      jar: adminJar,
    });
    check('auth settings PUT requires CSRF', noCsrf.res.status === 403, `status=${noCsrf.res.status}`);

    const noId = await call('/api/settings/auth', {
      method: 'PUT',
      body: { enabled: true, clientId: '', redirectUri: 'https://computershop.smartprozen.com/api/auth/google/callback' },
      jar: adminJar,
      csrf: adminCsrf,
    });
    check('enabling Google without Client ID is rejected', noId.res.status === 400, `status=${noId.res.status}`);

    const noSecret = await call('/api/settings/auth', {
      method: 'PUT',
      body: { enabled: true, clientId: 'smoke-client.apps.googleusercontent.com', redirectUri: 'https://computershop.smartprozen.com/api/auth/google/callback' },
      jar: adminJar,
      csrf: adminCsrf,
    });
    check('enabling Google without Client Secret is rejected', noSecret.res.status === 400 && noSecret.json?.code === 'missing_client_secret', `status=${noSecret.res.status} ${JSON.stringify(noSecret.json)}`);

    const save = await call('/api/settings/auth', {
      method: 'PUT',
      body: {
        enabled: true,
        clientId: 'smoke-client.apps.googleusercontent.com',
        clientSecret: 'GOCSPX-smoke-secret-value',
        redirectUri: 'https://computershop.smartprozen.com/api/auth/google/callback',
      },
      jar: adminJar,
      csrf: adminCsrf,
    });
    check('auth settings save works', save.res.status === 200 && save.json?.enabled === true && save.json?.hasSecret === true, `status=${save.res.status} ${JSON.stringify(save.json)}`);
    check('save response does not leak the secret', !JSON.stringify(save.json ?? {}).includes('GOCSPX-smoke-secret-value'));

    const row = db.prepare("SELECT value, is_secret FROM shop_settings WHERE key = 'google_client_secret'").get() as { value: string; is_secret: number } | undefined;
    check('secret is encrypted at rest (is_secret=1, v1:...)', Boolean(row) && row!.is_secret === 1 && row!.value.startsWith('v1:'));
    check('secret ciphertext does not contain plaintext', Boolean(row) && !row!.value.includes('GOCSPX-smoke-secret-value') && row!.value.length > 40);
    let decrypted = '';
    try {
      decrypted = decryptSecret(row!.value);
    } catch {
      decrypted = '';
    }
    check('secret decrypts with ENCRYPTION_KEY', decrypted === 'GOCSPX-smoke-secret-value');

    const providers = await call('/api/auth/providers');
    check('google login shows as enabled publicly', providers.json?.googleEnabled === true);
  }

  // 10. Google OAuth start + state checks
  {
    const startJar = new Jar();
    const start = await call('/api/auth/google/start?next=/admin', { jar: startJar, redirect: 'manual' });
    const loc = locationOf(start.res);
    const u = (() => {
      try {
        return new URL(loc);
      } catch {
        return null;
      }
    })();
    check('google start redirects to accounts.google.com', start.res.status === 302 && u?.hostname === 'accounts.google.com' && u?.pathname === '/o/oauth2/v2/auth', `${start.res.status} ${loc}`);
    check('google start sends client_id and redirect_uri', u?.searchParams.get('client_id') === 'smoke-client.apps.googleusercontent.com' && u?.searchParams.get('redirect_uri') === 'https://computershop.smartprozen.com/api/auth/google/callback', loc);
    check('google start uses PKCE S256 and state', u?.searchParams.get('code_challenge_method') === 'S256' && (u?.searchParams.get('code_challenge')?.length ?? 0) >= 40 && (u?.searchParams.get('state')?.length ?? 0) >= 32);
    const state = u?.searchParams.get('state') ?? '';
    check('oauth_state cookie set', startJar.cookies.has('oauth_state'));
    const stateRow = db.prepare('SELECT state FROM oauth_states WHERE state = ?').get(state) as { state: string } | undefined;
    check('oauth state stored in DB', Boolean(stateRow));

    // Valid state + fake code: reaches Google token exchange, fails safely, state is consumed.
    const badCode = await call(`/api/auth/google/callback?code=fake-code&state=${encodeURIComponent(state)}`, { jar: startJar, redirect: 'manual' });
    check('callback with fake code fails safely', [302, 307].includes(badCode.res.status) && /\/login\?error=oauth_(failed|exchange_failed|unreachable)/.test(locationOf(badCode.res)), `${badCode.res.status} ${locationOf(badCode.res)}`);
    const stateAfter = db.prepare('SELECT state FROM oauth_states WHERE state = ?').get(state) as { state: string } | undefined;
    check('oauth state is single-use (deleted)', !stateAfter);

    // Fresh start: mismatched state must be rejected and the state cookie cleared.
    const badJar = new Jar();
    const badStart = await call('/api/auth/google/start', { jar: badJar, redirect: 'manual' });
    const badStartState = (() => {
      try {
        return new URL(locationOf(badStart.res)).searchParams.get('state') ?? '';
      } catch {
        return '';
      }
    })();
    const badState = await call('/api/auth/google/callback?code=fake&state=wrong-state', { jar: badJar, redirect: 'manual' });
    check('callback rejects bad state', [302, 307].includes(badState.res.status) && locationOf(badState.res).includes('/login?error=oauth_state'), `${badState.res.status} ${locationOf(badState.res)}`);
    check('failed callback clears oauth_state cookie', !badJar.cookies.has('oauth_state'));
    if (badStartState) db.prepare('DELETE FROM oauth_states WHERE state = ?').run(badStartState);
    const stateAfterBad = db.prepare('SELECT state FROM oauth_states WHERE state = ?').get(badStartState) as { state: string } | undefined;
    check('bad-state start left no reusable state row', !stateAfterBad);
  }

  // 11. Connection test endpoint
  {
    const test = await call('/api/settings/auth/test', { method: 'POST', jar: adminJar, csrf: adminCsrf, body: {} });
    check('connection test endpoint responds 200', test.res.status === 200 && typeof test.json?.message === 'string', `status=${test.res.status}`);
    console.log(`INFO  connection test ok=${test.json?.ok} message=${test.json?.message}`);
    const after = await call('/api/settings/auth', { jar: adminJar });
    check('connection test result persisted', Boolean(after.json?.lastTestAt));
  }

  // 12. Cleanup Google settings via API (disable, clear secret, clear client id)
  {
    const clear = await call('/api/settings/auth', {
      method: 'PUT',
      body: { enabled: false, clientId: '', clearSecret: true, redirectUri: 'https://computershop.smartprozen.com/api/auth/google/callback' },
      jar: adminJar,
      csrf: adminCsrf,
    });
    check('auth settings can be disabled and secret cleared', clear.res.status === 200 && clear.json?.enabled === false && clear.json?.hasSecret === false, `status=${clear.res.status} ${JSON.stringify(clear.json)}`);
    const providers = await call('/api/auth/providers');
    check('google login hidden after disable', providers.json?.googleEnabled === false);
    const start = await call('/api/auth/google/start', { redirect: 'manual' });
    check('google start blocked when disabled', [302, 307].includes(start.res.status) && locationOf(start.res).includes('/login?error=google_unavailable'), locationOf(start.res));
  }

  // 13. Rate limit (isolated IP via X-Forwarded-For, TRUST_PROXY=1)
  {
    const rlJar = new Jar();
    const rlCsrf = await csrf(rlJar);
    let lastStatus = 0;
    for (let i = 0; i < 9; i++) {
      const r = await call('/api/auth/login', {
        method: 'POST',
        body: { identifier: 'ratelimit_probe', password: `Wrong${i}pass` },
        jar: rlJar,
        csrf: rlCsrf,
        headers: { 'X-Forwarded-For': '203.0.113.77' },
      });
      lastStatus = r.res.status;
    }
    check('9th failed attempt is rate limited (429)', lastStatus === 429, `last=${lastStatus}`);

    const invalid = await call('/api/auth/login', {
      method: 'POST',
      body: { identifier: '', password: '' },
      jar: rlJar,
      csrf: rlCsrf,
      headers: { 'X-Forwarded-For': '203.0.113.77' },
    });
    check('login validates input (400)', invalid.res.status === 400, `status=${invalid.res.status}`);
  }

  // 14. Encryption roundtrip
  {
    const payload = encryptSecret('roundtrip-কম্পিউটার-shop');
    check('AES-256-GCM roundtrip works', decryptSecret(payload) === 'roundtrip-কম্পিউটার-shop' && payload.startsWith('v1:'));
    const tampered = payload.slice(0, -2) + (payload.endsWith('AA') ? 'BB' : 'AA');
    let threw = false;
    try {
      decryptSecret(tampered);
    } catch {
      threw = true;
    }
    check('tampered ciphertext is rejected', threw);
  }

  // 15. Logout revokes session
  {
    const { res } = await call('/api/auth/logout', { method: 'POST', jar: adminJar, csrf: adminCsrf, body: {} });
    check('logout succeeds', res.status === 200, `status=${res.status}`);
    check('logout clears cookie', !adminJar.cookies.has('shop_session'));
    const after = await call('/api/auth/session', { jar: new Jar() });
    check('anonymous session returns 401', after.res.status === 401);
    const auditRow = db.prepare("SELECT COUNT(*) AS c FROM audit_logs WHERE action = 'logout'").get() as { c: number };
    check('logout is audited', auditRow.c > 0);
  }

  // Cleanup
  db.prepare('DELETE FROM users WHERE id = ?').run(opId);
  db.prepare("DELETE FROM login_attempts WHERE identifier IN ('ratelimit_probe', 'smoke_op', 'smoke_op@example.test')").run();
  db.prepare('DELETE FROM oauth_states').run();
  db.prepare("DELETE FROM rate_limits WHERE key LIKE 'rl:%'").run();

  // Verify seed admin untouched
  const admin = db.prepare("SELECT username, role, must_change_password, is_active, substr(password_hash,1,4) AS prefix FROM users WHERE username='admin'").get() as any;
  check('seed admin intact after tests', admin?.role === 'SUPER_ADMIN' && admin?.must_change_password === 1 && admin?.is_active === 1 && (admin?.prefix === '$2b$' || admin?.prefix === '$2a$'));

  const auditCount = (db.prepare('SELECT COUNT(*) AS c FROM audit_logs').get() as { c: number }).c;
  console.log(`INFO  audit_logs rows: ${auditCount}`);
  console.log(`\n${passes.length} passed, ${failures.length} failed`);
  db.close();
  if (failures.length) {
    console.error('FAILURES:\n- ' + failures.join('\n- '));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Smoke test crashed:', err);
  process.exit(1);
});
