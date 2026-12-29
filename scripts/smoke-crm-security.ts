/**
 * Phase 5 + Phase 6 smoke test (CRM, vault, requests, security, users, audit, shop settings, backup).
 * Run against a running server on port 3003:  npx tsx scripts/smoke-crm-security.ts
 */
import fs from 'node:fs';

if (fs.existsSync('.env.local')) {
  for (const line of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const BASE = process.env.SMOKE_BASE ?? 'http://127.0.0.1:3003';
const failures: string[] = [];
let passed = 0;

function check(name: string, cond: boolean, detail = ''): void {
  if (cond) {
    passed += 1;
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
      if (attrs.some((a) => /max-age=0/i.test(a.trim())) || value === '') this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }
}

type ReqOpts = {
  method?: string;
  body?: unknown;
  jar?: Jar;
  csrf?: string;
  headers?: Record<string, string>;
  accept?: string;
};

async function call(path: string, opts: ReqOpts = {}) {
  const method = opts.method ?? 'GET';
  const headers: Record<string, string> = { Accept: opts.accept ?? 'application/json', ...(opts.headers ?? {}) };
  if (opts.jar && opts.jar.cookies.size > 0) headers.Cookie = opts.jar.header();
  if (opts.csrf) headers['x-csrf-token'] = opts.csrf;
  let body: string | undefined;
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(BASE + path, { method, headers, body, redirect: 'manual' });
  opts.jar?.absorb(res);
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { res, json, text };
}

async function csrf(jar: Jar): Promise<string> {
  const { json } = await call('/api/auth/csrf', { jar });
  return json?.token ?? '';
}

async function login(identifier: string, password: string, headers: Record<string, string> = {}) {
  const jar = new Jar();
  const token = await csrf(jar);
  const out = await call('/api/auth/login', { method: 'POST', body: { identifier, password }, jar, csrf: token, headers });
  return { jar, token, ...out };
}

async function main() {
  const Database = (await import('better-sqlite3')).default;
  const bcrypt = (await import('bcryptjs')).default;
  const { getDbPath } = await import('../lib/db');
  const db = new Database(getDbPath());

  const TEST_PASS = 'SmokePass@123';
  const IP_BLOCK_RANGE = '203.0.113.0/24';
  const IP_BLOCKED = '203.0.113.55';
  const IP_WHITELISTED = '203.0.113.56';
  const IP_REQ = '203.0.113.200';
  const IP_SAFETY = '198.51.100.10';
  const IP_DEVICE = '203.0.113.150';

  function cleanup() {
    db.prepare("DELETE FROM customers WHERE name LIKE 'Smoke %'").run();
    db.prepare("DELETE FROM service_requests WHERE name LIKE 'Smoke %'").run();
    db.prepare("DELETE FROM users WHERE username LIKE 'smoke_%'").run();
    db.prepare("DELETE FROM ip_rules WHERE reason LIKE 'smoke%' OR ip_or_cidr IN (?, ?, ?)").run(IP_SAFETY, IP_BLOCKED, IP_WHITELISTED);
    db.prepare("DELETE FROM device_blocks WHERE reason LIKE 'smoke%'").run();
    db.prepare("DELETE FROM login_attempts WHERE identifier LIKE 'smoke_%' OR ip IN (?, ?, ?, ?, ?)").run(IP_BLOCKED, IP_WHITELISTED, IP_REQ, IP_SAFETY, IP_DEVICE);
    db.prepare("DELETE FROM rate_limits WHERE key LIKE 'rl:%'").run();
  }

  cleanup();
  db.prepare("UPDATE shop_settings SET value = '0' WHERE key = 'maintenance_mode'").run();

  // Temporary super admin without forced password change (so admin pages open).
  const hash = bcrypt.hashSync(TEST_PASS, 4);
  db.prepare(
    `INSERT INTO users (username, email, full_name, password_hash, role, is_active, must_change_password, auth_provider)
     VALUES ('smoke_admin', 'smoke_admin@example.test', 'Smoke Admin', ?, 'SUPER_ADMIN', 1, 0, 'local')`
  ).run(hash);
  const staffId = (db.prepare("SELECT id FROM users WHERE username = 'smoke_admin'").get() as { id: number }).id;

  let adminJar: Jar | null = null;
  let adminCsrf = '';
  let originalSettings: any = null;
  let seedAdminWasDisabled = false;

  try {
    // ---------- Login ----------
    const adminLogin = await login('smoke_admin', TEST_PASS);
    adminJar = adminLogin.jar;
    adminCsrf = adminLogin.token;
    check('temp super admin can sign in', adminLogin.res.status === 200 && adminLogin.json?.ok === true, `status=${adminLogin.res.status}`);
    check('temp super admin has session cookie', adminJar.cookies.has('shop_session'));
    // Device blocks are evaluated for non-loopback IPs only (127.0.0.1 is implicitly trusted), so
    // create a session from a test IP and use its device hash for the device-block checks.
    const devSessionLogin = await login('smoke_admin', TEST_PASS, { 'X-Forwarded-For': IP_DEVICE });
    const deviceHash =
      (db.prepare('SELECT device_hash FROM sessions WHERE user_id = ? AND ip = ? ORDER BY created_at DESC LIMIT 1').get(staffId, IP_DEVICE) as
        | { device_hash: string }
        | undefined)?.device_hash ?? '';
    check('session stores a device hash', devSessionLogin.res.status === 200 && /^[a-f0-9]{64}$/.test(deviceHash));

    // ---------- Phase 5: Customers ----------
    {
      const anon = await call('/api/customers');
      check('customers list requires auth (401)', anon.res.status === 401, `status=${anon.res.status}`);

      const badPhone = await call('/api/customers', {
        method: 'POST',
        jar: adminJar,
        csrf: adminCsrf,
        body: { name: 'Smoke Bad', phone: 'abc' },
      });
      check('customer create validates phone (400)', badPhone.res.status === 400, `status=${badPhone.res.status} ${badPhone.text}`);

      const noCsrf = await call('/api/customers', { method: 'POST', jar: adminJar, body: { name: 'Smoke Bad', phone: '01712345678' } });
      check('customer create requires CSRF (403)', noCsrf.res.status === 403, `status=${noCsrf.res.status}`);
    }

    const create1 = await call('/api/customers', {
      method: 'POST',
      jar: adminJar,
      csrf: adminCsrf,
      body: {
        name: 'Smoke Customer One',
        phone: '01712345678',
        email: 'smoke.customer@example.test',
        address: 'Dhaka',
        priority: 'urgent',
        feeCharged: 250,
        notes: 'smoke note',
      },
    });
    const customerId: number = create1.json?.id;
    check('customer create works (201)', create1.res.status === 201 && create1.json?.ok === true && customerId > 0, `status=${create1.res.status} ${create1.text}`);
    check('customer code format CS-YYYY-NNNN', /^CS-\d{4}-\d{4}$/.test(String(create1.json?.code ?? '')), String(create1.json?.code));

    {
      const row = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId) as any;
      check('customer stored with PENDING status and audit', row?.status === 'PENDING' && row?.created_by === staffId && row?.fee_charged === 250);
      const act = db.prepare("SELECT COUNT(*) AS c FROM activity_log WHERE customer_id = ? AND action = 'created'").get(customerId) as { c: number };
      check('customer creation logged in activity_log', act.c === 1);
      const auditRow = db.prepare("SELECT COUNT(*) AS c FROM audit_logs WHERE action = 'customer.create' AND entity_id = ?").get(String(customerId)) as { c: number };
      check('customer creation audited', auditRow.c === 1);
    }

    {
      const list = await call('/api/customers?q=' + encodeURIComponent('Smoke Customer One'), { jar: adminJar });
      const found = (list.json?.customers ?? []).find((c: any) => c.id === customerId);
      check('customer search finds the record', list.res.status === 200 && Boolean(found) && found.code === create1.json?.code, list.text.slice(0, 200));

      const statusList = await call('/api/customers?status=PENDING', { jar: adminJar });
      check('customer status filter works', statusList.res.status === 400 ? false : Array.isArray(statusList.json?.customers));
    }

    {
      const patch = await call(`/api/customers/${customerId}`, {
        method: 'PATCH',
        jar: adminJar,
        csrf: adminCsrf,
        body: { status: 'PROCESSING', notes: 'updated note' },
      });
      check('customer status update works', patch.res.status === 200 && patch.json?.customer?.status === 'PROCESSING', `status=${patch.res.status} ${patch.text.slice(0, 200)}`);
      const act = db.prepare("SELECT detail FROM activity_log WHERE customer_id = ? AND action = 'status' ORDER BY id DESC LIMIT 1").get(customerId) as { detail: string } | undefined;
      check('status change logged as PENDING → PROCESSING', act?.detail === 'PENDING → PROCESSING', String(act?.detail));
      const auditRow = db.prepare("SELECT COUNT(*) AS c FROM audit_logs WHERE action = 'customer.status' AND entity_id = ?").get(String(customerId)) as { c: number };
      check('status change audited', auditRow.c === 1);
    }

    // ---------- Phase 5: Vault links ----------
    {
      const badScheme = await call(`/api/customers/${customerId}/links`, {
        method: 'POST',
        jar: adminJar,
        csrf: adminCsrf,
        body: { label: 'Bad', url: 'javascript:alert(1)' },
      });
      check('vault link rejects javascript: scheme (400)', badScheme.res.status === 400 && badScheme.json?.code === 'invalid_url', `status=${badScheme.res.status}`);

      const badFile = await call(`/api/customers/${customerId}/links`, {
        method: 'POST',
        jar: adminJar,
        csrf: adminCsrf,
        body: { label: 'Bad', url: 'file:///etc/passwd' },
      });
      check('vault link rejects file: scheme (400)', badFile.res.status === 400 && badFile.json?.code === 'invalid_url', `status=${badFile.res.status}`);

      const badExpiry = await call(`/api/customers/${customerId}/links`, {
        method: 'POST',
        jar: adminJar,
        csrf: adminCsrf,
        body: { label: 'Bad', url: 'https://example.com/a', expiresAt: 'not-a-date' },
      });
      check('vault link rejects bad expiry (400)', badExpiry.res.status === 400 && badExpiry.json?.code === 'invalid_expiry', `status=${badExpiry.res.status}`);
    }

    const link1 = await call(`/api/customers/${customerId}/links`, {
      method: 'POST',
      jar: adminJar,
      csrf: adminCsrf,
      body: {
        label: 'Smoke NID PDF',
        url: 'https://drive.google.com/file/d/smoke-test/view',
        category: 'drive',
        mimeTag: 'pdf',
        notes: 'smoke link',
        isFolder: false,
      },
    });
    const linkId: number = link1.json?.id;
    check('vault link create works (201)', link1.res.status === 201 && linkId > 0 && link1.json?.link?.state === 'active', `status=${link1.res.status} ${link1.text.slice(0, 200)}`);

    const linkFolder = await call(`/api/customers/${customerId}/links`, {
      method: 'POST',
      jar: adminJar,
      csrf: adminCsrf,
      body: { label: 'Smoke Folder', url: 'https://drive.google.com/drive/folders/smoke', category: 'drive', isFolder: true },
    });
    check('folder link create works', linkFolder.res.status === 201 && linkFolder.json?.link?.is_folder === 1);

    const linkExpired = await call(`/api/customers/${customerId}/links`, {
      method: 'POST',
      jar: adminJar,
      csrf: adminCsrf,
      body: { label: 'Smoke Expired', url: 'https://example.com/old', category: 'other', expiresAt: '2020-01-01' },
    });
    const expiredId: number = linkExpired.json?.id;
    check('expired link is stored as expired', linkExpired.res.status === 201 && linkExpired.json?.link?.state === 'expired', JSON.stringify(linkExpired.json?.link));

    {
      const detail = await call(`/api/customers/${customerId}`, { jar: adminJar });
      check('customer detail returns links and activity', detail.res.status === 200 && (detail.json?.links ?? []).length === 3 && (detail.json?.activity ?? []).length >= 3);

      const linksList = await call(`/api/customers/${customerId}/links`, { jar: adminJar });
      check('customer links list works', linksList.res.status === 200 && linksList.json?.links?.length === 3);

      const search = await call('/api/vault/links?q=' + encodeURIComponent('Smoke NID') + '&category=drive&state=active', { jar: adminJar });
      const hit = (search.json?.links ?? []).find((l: any) => l.id === linkId);
      check('global vault search finds the link with customer', search.res.status === 200 && Boolean(hit) && hit.customer_code === create1.json?.code, search.text.slice(0, 200));

      const expiredSearch = await call('/api/vault/links?state=expired', { jar: adminJar });
      check('global vault filter finds expired links', (expiredSearch.json?.links ?? []).some((l: any) => l.id === expiredId));
    }

    {
      const open = await call(`/api/vault/links/${linkId}/open`, { jar: adminJar });
      const loc = open.res.headers.get('location') ?? '';
      check('audited open redirects 302 to the link URL', open.res.status === 302 && loc === 'https://drive.google.com/file/d/smoke-test/view', `status=${open.res.status} loc=${loc}`);
      const row = db.prepare('SELECT last_accessed_at FROM vault_links WHERE id = ?').get(linkId) as { last_accessed_at: string | null };
      check('link last_accessed_at updated', Boolean(row?.last_accessed_at));
      const auditRow = db.prepare("SELECT COUNT(*) AS c FROM audit_logs WHERE action = 'vault.link.access' AND entity_id = ?").get(String(linkId)) as { c: number };
      check('link open is audited', auditRow.c >= 1);

      const openExpired = await call(`/api/vault/links/${expiredId}/open`, { jar: adminJar });
      check('expired link open returns 410', openExpired.res.status === 410 && openExpired.json?.code === 'expired', `status=${openExpired.res.status}`);

      const openAnon = await call(`/api/vault/links/${linkId}/open`);
      check('link open requires auth (401)', openAnon.res.status === 401, `status=${openAnon.res.status}`);

      const patchLink = await call(`/api/links/${linkId}`, {
        method: 'PATCH',
        jar: adminJar,
        csrf: adminCsrf,
        body: { label: 'Smoke NID PDF (updated)', isActive: false },
      });
      check('link update works', patchLink.res.status === 200 && patchLink.json?.link?.label === 'Smoke NID PDF (updated)' && patchLink.json?.link?.state === 'inactive', patchLink.text.slice(0, 200));
      const openInactive = await call(`/api/vault/links/${linkId}/open`, { jar: adminJar });
      check('inactive link open returns 410', openInactive.res.status === 410, `status=${openInactive.res.status}`);
      await call(`/api/links/${linkId}`, { method: 'PATCH', jar: adminJar, csrf: adminCsrf, body: { isActive: true } });

      const delLink = await call(`/api/links/${linkFolder.json?.id}`, { method: 'DELETE', jar: adminJar, csrf: adminCsrf });
      check('link delete works', delLink.res.status === 200, `status=${delLink.res.status}`);
      const auditDel = db.prepare("SELECT COUNT(*) AS c FROM audit_logs WHERE action = 'vault.link.delete'").get() as { c: number };
      check('link delete audited', auditDel.c >= 1);
    }

    // ---------- Phase 5: Requests ----------
    {
      const pubJar = new Jar();
      const pubCsrf = await csrf(pubJar);
      const createReq = await call('/api/requests', {
        method: 'POST',
        jar: pubJar,
        csrf: pubCsrf,
        headers: { 'X-Forwarded-For': IP_REQ },
        body: { name: 'Smoke Request One', phone: '01812345678', email: 'smoke.req@example.test', message: 'Need help', serviceSlug: 'epassport' },
      });
      const token: string = createReq.json?.token ?? '';
      check('public request create still works (201)', createReq.res.status === 201 && Boolean(token), `status=${createReq.res.status} ${createReq.text.slice(0, 200)}`);

      const list = await call('/api/requests?q=' + encodeURIComponent('Smoke Request One'), { jar: adminJar });
      const reqRow = (list.json?.requests ?? []).find((r: any) => r.token === token);
      check('admin requests list finds the request', list.res.status === 200 && Boolean(reqRow), list.text.slice(0, 200));
      const reqId: number = reqRow?.id;

      const contacted = await call(`/api/requests/${reqId}`, {
        method: 'PATCH',
        jar: adminJar,
        csrf: adminCsrf,
        body: { status: 'CONTACTED' },
      });
      check('request status update works', contacted.res.status === 200 && contacted.json?.request?.status === 'CONTACTED', `status=${contacted.res.status}`);

      const converted = await call(`/api/requests/${reqId}`, {
        method: 'PATCH',
        jar: adminJar,
        csrf: adminCsrf,
        body: { createCustomer: true, status: 'CONVERTED' },
      });
      const newCode = converted.json?.createdCustomerCode;
      check('request converts to a customer', converted.res.status === 200 && /^CS-\d{4}-\d{4}$/.test(String(newCode ?? '')) && converted.json?.request?.customer_id > 0, converted.text.slice(0, 200));
      const convCustomerId: number = converted.json?.request?.customer_id;
      const act = db.prepare("SELECT COUNT(*) AS c FROM activity_log WHERE customer_id = ? AND action = 'created'").get(convCustomerId) as { c: number };
      check('converted customer has activity log', act.c === 1);
      const auditUpd = db.prepare("SELECT COUNT(*) AS c FROM audit_logs WHERE action = 'request.update' AND entity_id = ?").get(String(reqId)) as { c: number };
      check('request update audited', auditUpd.c >= 2);

      const delCustomer = await call(`/api/customers/${convCustomerId}`, { method: 'DELETE', jar: adminJar, csrf: adminCsrf });
      check('customer delete works', delCustomer.res.status === 200, `status=${delCustomer.res.status}`);
      const afterDel = await call(`/api/customers/${convCustomerId}`, { jar: adminJar });
      check('deleted customer is 404', afterDel.res.status === 404, `status=${afterDel.res.status}`);
      const auditCustDel = db.prepare("SELECT COUNT(*) AS c FROM audit_logs WHERE action = 'customer.delete' AND entity_id = ?").get(String(convCustomerId)) as { c: number };
      check('customer delete audited', auditCustDel.c === 1);
    }

    // ---------- Phase 5: Admin pages ----------
    if (adminJar && adminCsrf) {
      const pageChecks: [string, string][] = [
        ['/admin/customers', 'গ্রাহক / Customers'],
        ['/admin/customers/new', 'নতুন গ্রাহক'],
        [`/admin/customers/${customerId}`, 'ফাইল ও ফোল্ডার ভল্ট'],
        ['/admin/vault', 'ফাইল ও ফোল্ডার ভল্ট / Link vault'],
        ['/admin/requests', 'ওয়েবসাইট আবেদন'],
      ];
      for (const [path, marker] of pageChecks) {
        const page = await call(path, { jar: adminJar, accept: 'text/html' });
        check(`page ${path} renders (200)`, page.res.status === 200 && page.text.includes(marker), `status=${page.res.status}`);
      }
      const anonAdmin = await call('/admin/customers', { accept: 'text/html' });
      check('anonymous /admin/customers redirects to login', [302, 303, 307, 308].includes(anonAdmin.res.status), `status=${anonAdmin.res.status}`);
    }

    // ---------- Phase 6: Security ----------
    {
      const overview = await call('/api/security/overview', { jar: adminJar });
      check('security overview works', overview.res.status === 200 && typeof overview.json?.stats?.activeIpBlocks === 'number' && Boolean(overview.json?.current?.ip), overview.text.slice(0, 200));

      const badIp = await call('/api/security/ip-rules', { method: 'POST', jar: adminJar, csrf: adminCsrf, body: { type: 'BLOCK', ipOrCidr: 'not-an-ip' } });
      check('ip rule rejects invalid IP (400)', badIp.res.status === 400 && badIp.json?.code === 'invalid_ip', `status=${badIp.res.status}`);

      const wide = await call('/api/security/ip-rules', { method: 'POST', jar: adminJar, csrf: adminCsrf, body: { type: 'BLOCK', ipOrCidr: '128.0.0.0/4' } });
      check('ip rule rejects overly wide CIDR (400)', wide.res.status === 400 && wide.json?.code === 'range_too_wide', `status=${wide.res.status} ${wide.text.slice(0, 120)}`);

      const createBlock = await call('/api/security/ip-rules', {
        method: 'POST',
        jar: adminJar,
        csrf: adminCsrf,
        body: { type: 'BLOCK', ipOrCidr: IP_BLOCK_RANGE, reason: 'smoke block range' },
      });
      const blockRuleId: number = createBlock.json?.rule?.id;
      check('ip block rule added (201)', createBlock.res.status === 201 && blockRuleId > 0, `status=${createBlock.res.status} ${createBlock.text.slice(0, 200)}`);

      const createWhite = await call('/api/security/ip-rules', {
        method: 'POST',
        jar: adminJar,
        csrf: adminCsrf,
        body: { type: 'WHITELIST', ipOrCidr: IP_WHITELISTED, reason: 'smoke whitelist' },
      });
      const whiteRuleId: number = createWhite.json?.rule?.id;
      check('ip whitelist rule added (201)', createWhite.res.status === 201 && whiteRuleId > 0);

      // Blocked IP cannot log in.
      const blockedLogin = await login('smoke_admin', TEST_PASS, { 'X-Forwarded-For': IP_BLOCKED });
      check('blocked IP login refused (403 blocked)', blockedLogin.res.status === 403 && blockedLogin.json?.code === 'blocked', `status=${blockedLogin.res.status} ${blockedLogin.text.slice(0, 120)}`);

      // Whitelisted IP bypasses the /24 block.
      const whiteLogin = await login('smoke_admin', 'WrongPassword1', { 'X-Forwarded-For': IP_WHITELISTED });
      check('whitelisted IP bypasses the block (401 invalid_credentials, not blocked)', whiteLogin.res.status === 401 && whiteLogin.json?.code === 'invalid_credentials', `status=${whiteLogin.res.status} ${whiteLogin.text.slice(0, 120)}`);

      const blockedAudit = db.prepare("SELECT COUNT(*) AS c FROM audit_logs WHERE action = 'login.blocked' AND ip = ?").get(IP_BLOCKED) as { c: number };
      check('blocked login audited with IP', blockedAudit.c >= 1);

      // Whitelist applies to public request endpoint too (remove whitelist, then .56 is blocked by the /24).
      await call(`/api/security/ip-rules/${whiteRuleId}`, { method: 'DELETE', jar: adminJar, csrf: adminCsrf });
      const reqJar = new Jar();
      const reqCsrf = await csrf(reqJar);
      const blockedReq = await call('/api/requests', {
        method: 'POST',
        jar: reqJar,
        csrf: reqCsrf,
        headers: { 'X-Forwarded-For': IP_WHITELISTED },
        body: { name: 'Smoke Blocked', phone: '01712345678' },
      });
      check('blocked IP request refused (403 blocked)', blockedReq.res.status === 403 && blockedReq.json?.code === 'blocked', `status=${blockedReq.res.status}`);

      const list = await call('/api/security/ip-rules', { jar: adminJar });
      check('ip rules list returns rules with state', list.res.status === 200 && (list.json?.rules ?? []).some((r: any) => r.id === blockRuleId && r.state === 'active'));

      // Safety lock: blocking own IP adds it to the whitelist.
      const safety = await call('/api/security/ip-rules', {
        method: 'POST',
        jar: adminJar,
        csrf: adminCsrf,
        headers: { 'X-Forwarded-For': IP_SAFETY },
        body: { type: 'BLOCK', ipOrCidr: '198.51.100.0/24', reason: 'smoke safety lock' },
      });
      check('blocking own IP auto-whitelists the admin IP', safety.res.status === 201 && safety.json?.autoWhitelisted === true, safety.text.slice(0, 200));
      const safetyWhite = db
        .prepare("SELECT COUNT(*) AS c FROM ip_rules WHERE type = 'WHITELIST' AND ip_or_cidr = ? AND is_active = 1")
        .get(IP_SAFETY) as { c: number };
      check('safety whitelist row exists', safetyWhite.c === 1);

      // Cleanup rules through the API (also tests delete).
      const safetyBlockId: number = safety.json?.rule?.id;
      const delBlock = await call(`/api/security/ip-rules/${blockRuleId}`, { method: 'DELETE', jar: adminJar, csrf: adminCsrf });
      check('ip block rule deactivated', delBlock.res.status === 200, `status=${delBlock.res.status}`);
      await call(`/api/security/ip-rules/${safetyBlockId}`, { method: 'DELETE', jar: adminJar, csrf: adminCsrf });
      const safetyWhiteId = (db.prepare("SELECT id FROM ip_rules WHERE type = 'WHITELIST' AND ip_or_cidr = ?").get(IP_SAFETY) as { id: number } | undefined)?.id;
      if (safetyWhiteId) await call(`/api/security/ip-rules/${safetyWhiteId}`, { method: 'DELETE', jar: adminJar, csrf: adminCsrf });

      // After removing the block, the IP can reach login again (bad creds → 401).
      const afterUnblock = await login('smoke_admin', 'WrongPassword1', { 'X-Forwarded-For': IP_BLOCKED });
      check('unblocked IP can reach login again (401)', afterUnblock.res.status === 401, `status=${afterUnblock.res.status}`);
      const auditRemove = db.prepare("SELECT COUNT(*) AS c FROM audit_logs WHERE action = 'ip.block.remove'").get() as { c: number };
      check('ip block removal audited', auditRemove.c >= 1);
    }

    // Device block
    {
      const badHash = await call('/api/security/device-blocks', { method: 'POST', jar: adminJar, csrf: adminCsrf, body: { deviceHash: 'zz' } });
      check('device block validates hash (400)', badHash.res.status === 400, `status=${badHash.res.status}`);

      const addDev = await call('/api/security/device-blocks', {
        method: 'POST',
        jar: adminJar,
        csrf: adminCsrf,
        body: { deviceHash, reason: 'smoke device block' },
      });
      const devBlockId: number = addDev.json?.block?.id;
      check('device block added (201)', addDev.res.status === 201 && devBlockId > 0, `status=${addDev.res.status} ${addDev.text.slice(0, 200)}`);

      const blockedLogin = await login('smoke_admin', TEST_PASS, { 'X-Forwarded-For': IP_DEVICE });
      check('blocked device login refused (403 blocked)', blockedLogin.res.status === 403 && blockedLogin.json?.code === 'blocked', `status=${blockedLogin.res.status} ${blockedLogin.text.slice(0, 120)}`);

      const list = await call('/api/security/device-blocks', { jar: adminJar });
      check('device blocks list works', list.res.status === 200 && (list.json?.blocks ?? []).some((b: any) => b.id === devBlockId && b.state === 'active'));

      const delDev = await call(`/api/security/device-blocks/${devBlockId}`, { method: 'DELETE', jar: adminJar, csrf: adminCsrf });
      check('device block deactivated', delDev.res.status === 200, `status=${delDev.res.status}`);
      const afterDev = await login('smoke_admin', 'WrongPassword1', { 'X-Forwarded-For': IP_DEVICE });
      check('unblocked device reaches login again (401)', afterDev.res.status === 401, `status=${afterDev.res.status}`);
      const auditDev = db.prepare("SELECT COUNT(*) AS c FROM audit_logs WHERE action = 'device.block.add'").get() as { c: number };
      check('device block audited', auditDev.c >= 1);
    }

    // ---------- Phase 6: Users ----------
    {
      const createViewer = await call('/api/users', {
        method: 'POST',
        jar: adminJar,
        csrf: adminCsrf,
        body: {
          username: 'smoke_viewer',
          fullName: 'Smoke Viewer',
          email: 'smoke_viewer@example.test',
          role: 'VIEWER',
          password: 'ViewerPass@123',
          mustChangePassword: true,
        },
      });
      const viewerId: number = createViewer.json?.id;
      check('user create works (201)', createViewer.res.status === 201 && viewerId > 0 && createViewer.json?.user?.role === 'VIEWER', `status=${createViewer.res.status} ${createViewer.text.slice(0, 200)}`);

      const dup = await call('/api/users', {
        method: 'POST',
        jar: adminJar,
        csrf: adminCsrf,
        body: { username: 'smoke_viewer', role: 'VIEWER', password: 'ViewerPass@123' },
      });
      check('duplicate username rejected (409)', dup.res.status === 409 && dup.json?.code === 'username_taken', `status=${dup.res.status}`);

      const weak = await call('/api/users', {
        method: 'POST',
        jar: adminJar,
        csrf: adminCsrf,
        body: { username: 'smoke_weak', role: 'VIEWER', password: 'short' },
      });
      check('weak password rejected (400)', weak.res.status === 400, `status=${weak.res.status}`);

      const viewerLogin = await login('smoke_viewer', 'ViewerPass@123');
      check('new viewer can sign in and is forced to change password', viewerLogin.res.status === 200 && viewerLogin.json?.mustChangePassword === true && viewerLogin.json?.role === 'VIEWER', `status=${viewerLogin.res.status}`);
      const vJar = viewerLogin.jar;
      const vCsrf = viewerLogin.token;

      const vRead = await call('/api/customers', { jar: vJar });
      check('viewer can read customers', vRead.res.status === 200, `status=${vRead.res.status}`);
      const vWrite = await call('/api/customers', { method: 'POST', jar: vJar, csrf: vCsrf, body: { name: 'Smoke Viewer Customer', phone: '01712345678' } });
      check('viewer cannot write customers (403)', vWrite.res.status === 403, `status=${vWrite.res.status}`);
      const vUsers = await call('/api/users', { jar: vJar });
      check('viewer cannot list users (403)', vUsers.res.status === 403, `status=${vUsers.res.status}`);
      const vSecurity = await call('/api/security/overview', { jar: vJar });
      check('viewer cannot view security (403)', vSecurity.res.status === 403, `status=${vSecurity.res.status}`);
      const vAudit = await call('/api/audit', { jar: vJar });
      check('viewer cannot read audit log (403)', vAudit.res.status === 403, `status=${vAudit.res.status}`);
      const vBackup = await call('/api/backup/export?format=json', { jar: vJar });
      check('viewer cannot export backup (403)', vBackup.res.status === 403, `status=${vBackup.res.status}`);

      const roleChange = await call(`/api/users/${viewerId}`, { method: 'PATCH', jar: adminJar, csrf: adminCsrf, body: { role: 'OPERATOR' } });
      check('role change works', roleChange.res.status === 200 && roleChange.json?.user?.role === 'OPERATOR', `status=${roleChange.res.status}`);
      const auditRole = db.prepare("SELECT COUNT(*) AS c FROM audit_logs WHERE action = 'role.change' AND entity_id = ?").get(String(viewerId)) as { c: number };
      check('role change audited', auditRole.c === 1);

      const revoke = await call(`/api/users/${viewerId}/revoke`, { method: 'POST', jar: adminJar, csrf: adminCsrf, body: {} });
      check('session revoke works', revoke.res.status === 200 && revoke.json?.revoked >= 1, `status=${revoke.res.status} ${revoke.text.slice(0, 120)}`);
      const vSessionAfter = await call('/api/auth/session', { jar: vJar });
      check('revoked user session is invalid (401)', vSessionAfter.res.status === 401, `status=${vSessionAfter.res.status}`);

      // Disable viewer → login refused.
      const disable = await call(`/api/users/${viewerId}`, { method: 'PATCH', jar: adminJar, csrf: adminCsrf, body: { isActive: false } });
      check('user disable works', disable.res.status === 200 && disable.json?.user?.is_active === 0, `status=${disable.res.status}`);
      const disabledLogin = await login('smoke_viewer', 'ViewerPass@123');
      check('disabled user login refused (403 account_disabled)', disabledLogin.res.status === 403 && disabledLogin.json?.code === 'account_disabled', `status=${disabledLogin.res.status}`);

      // Re-enable, reset password, login with new password.
      await call(`/api/users/${viewerId}`, { method: 'PATCH', jar: adminJar, csrf: adminCsrf, body: { isActive: true } });
      const reset = await call(`/api/users/${viewerId}`, { method: 'PATCH', jar: adminJar, csrf: adminCsrf, body: { password: 'ViewerNew@456' } });
      check('password reset works', reset.res.status === 200 && reset.json?.user?.must_change_password === 1, `status=${reset.res.status}`);
      const newLogin = await login('smoke_viewer', 'ViewerNew@456');
      check('login with reset password works', newLogin.res.status === 200, `status=${newLogin.res.status}`);
      const oldLogin = await login('smoke_viewer', 'ViewerPass@123');
      check('old password no longer works', oldLogin.res.status === 401, `status=${oldLogin.res.status}`);

      // Safety: cannot disable own account.
      const selfDisable = await call(`/api/users/${staffId}`, { method: 'PATCH', jar: adminJar, csrf: adminCsrf, body: { isActive: false } });
      check('cannot disable own account (409)', selfDisable.res.status === 409, `status=${selfDisable.res.status}`);

      // Safety: last active SUPER_ADMIN guard (temporarily disable seed admin).
      db.prepare("UPDATE users SET is_active = 0 WHERE username = 'admin'").run();
      seedAdminWasDisabled = true;
      const lastSuper = await call(`/api/users/${staffId}`, { method: 'PATCH', jar: adminJar, csrf: adminCsrf, body: { role: 'VIEWER' } });
      check('last active Super Admin cannot be demoted (409)', lastSuper.res.status === 409 && lastSuper.json?.code === 'last_super_admin', `status=${lastSuper.res.status}`);
      db.prepare("UPDATE users SET is_active = 1 WHERE username = 'admin'").run();
      seedAdminWasDisabled = false;

      const delUser = await call(`/api/users/${viewerId}`, { method: 'DELETE', jar: adminJar, csrf: adminCsrf });
      check('user delete works', delUser.res.status === 200, `status=${delUser.res.status}`);
    }

    // ---------- Phase 6: Audit ----------
    {
      const list = await call('/api/audit?action=customer.create', { jar: adminJar });
      check('audit list filters by action', list.res.status === 200 && (list.json?.rows ?? []).length >= 1 && list.json.rows.every((r: any) => r.action.includes('customer.create')), list.text.slice(0, 160));

      const ipFilter = await call('/api/audit?ip=' + encodeURIComponent(IP_BLOCKED), { jar: adminJar });
      check('audit list filters by IP', ipFilter.res.status === 200 && (ipFilter.json?.rows ?? []).length >= 1 && ipFilter.json.rows.every((r: any) => r.ip === IP_BLOCKED));

      const csv = await call('/api/audit?action=login&format=csv', { jar: adminJar, accept: 'text/csv' });
      check('audit CSV export works', csv.res.status === 200 && /text\/csv/.test(csv.res.headers.get('content-type') ?? '') && csv.text.includes('id,created_at,actor,action'), `status=${csv.res.status} ct=${csv.res.headers.get('content-type')}`);
      check('audit CSV has rows', csv.text.split(/\r?\n/).length > 2);
    }

    // ---------- Phase 6: Shop settings ----------
    {
      const before = await call('/api/settings/shop', { jar: adminJar });
      originalSettings = before.json?.settings;
      check('shop settings GET works', before.res.status === 200 && originalSettings?.name === 'কম্পিউটার শপ', before.text.slice(0, 200));

      const badAccent = await call('/api/settings/shop', {
        method: 'PUT',
        jar: adminJar,
        csrf: adminCsrf,
        body: { ...originalSettings, accent: 'red' },
      });
      check('shop settings validates accent colour (400)', badAccent.res.status === 400, `status=${badAccent.res.status}`);

      const put = await call('/api/settings/shop', {
        method: 'PUT',
        jar: adminJar,
        csrf: adminCsrf,
        body: { ...originalSettings, name: 'স্মোক শপ', maintenanceMode: true, accent: '#123456' },
      });
      check('shop settings update works', put.res.status === 200 && put.json?.settings?.name === 'স্মোক শপ' && put.json?.settings?.maintenanceMode === true && put.json?.settings?.accent === '#123456', `status=${put.res.status} ${put.text.slice(0, 200)}`);

      const home = await call('/', { accept: 'text/html' });
      check('maintenance mode shows notice on storefront', home.text.includes('রক্ষণাবেক্ষণ') && !home.text.includes('serviceSearch'));
      const auditSettings = db.prepare("SELECT COUNT(*) AS c FROM audit_logs WHERE action = 'settings.update' AND entity_id = 'shop'").get() as { c: number };
      check('shop settings update audited', auditSettings.c >= 1);

      // Restore original settings, then confirm the storefront is back with the new name.
      const restore = await call('/api/settings/shop', { method: 'PUT', jar: adminJar, csrf: adminCsrf, body: originalSettings });
      check('shop settings restore works', restore.res.status === 200 && restore.json?.settings?.maintenanceMode === false, `status=${restore.res.status}`);
      const home2 = await call('/', { accept: 'text/html' });
      check('storefront returns after maintenance off', home2.text.includes('serviceSearch') && home2.text.includes('কম্পিউটার শপ'));
    }

    // ---------- Phase 6: Backup export/import ----------
    {
      const jsonExport = await call('/api/backup/export?format=json', { jar: adminJar });
      const data = jsonExport.json;
      check('backup JSON export works', jsonExport.res.status === 200 && Boolean(data) && (data.services ?? []).length === 20 && typeof data.settings === 'object', `status=${jsonExport.res.status} ${jsonExport.text.slice(0, 160)}`);
      check('backup JSON excludes secrets', data && !('google_client_secret' in data.settings) && Object.values(data.settings).every((v) => typeof v === 'string'));
      check('backup JSON includes service checklists', (data?.services?.[0]?.items ?? []).length > 0);

      const sqlRes = await fetch(BASE + '/api/backup/export?format=sqlite', { headers: { Cookie: adminJar!.header() } });
      const buf = Buffer.from(await sqlRes.arrayBuffer());
      check('backup SQLite export works', sqlRes.status === 200 && /sqlite/.test(sqlRes.headers.get('content-type') ?? '') && buf.subarray(0, 15).toString() === 'SQLite format 3', `status=${sqlRes.status} ct=${sqlRes.headers.get('content-type')} bytes=${buf.length}`);
      check('backup SQLite file has data', buf.length > 20000);

      const auditExport = db.prepare("SELECT COUNT(*) AS c FROM audit_logs WHERE action = 'backup.export'").get() as { c: number };
      check('backup export audited', auditExport.c >= 2);

      const imp = await call('/api/backup/import', {
        method: 'POST',
        jar: adminJar,
        csrf: adminCsrf,
        body: { settings: { shop_name: 'ইমপোর্ট শপ', bogus_key: 'x', maintenance_mode: '0' } },
      });
      check('backup import applies allowed settings only', imp.res.status === 200 && imp.json?.imported?.includes('shop_name') && !imp.json?.imported?.includes('bogus_key'), `status=${imp.res.status} ${imp.text.slice(0, 200)}`);
      const home3 = await call('/', { accept: 'text/html' });
      check('imported shop name appears on storefront', home3.text.includes('ইমপোর্ট শপ'));
      const bogusRow = db.prepare("SELECT COUNT(*) AS c FROM shop_settings WHERE key = 'bogus_key'").get() as { c: number };
      check('unknown settings keys are ignored', bogusRow.c === 0);

      const impBad = await call('/api/backup/import', {
        method: 'POST',
        jar: adminJar,
        csrf: adminCsrf,
        body: { settings: { theme_accent: 'blue' } },
      });
      check('backup import validates accent (400)', impBad.res.status === 400 && impBad.json?.code === 'invalid_setting', `status=${impBad.res.status}`);
      const impAudit = db.prepare("SELECT COUNT(*) AS c FROM audit_logs WHERE action = 'backup.import'").get() as { c: number };
      check('backup import audited', impAudit.c >= 1);

      // Restore the original settings.
      await call('/api/settings/shop', { method: 'PUT', jar: adminJar, csrf: adminCsrf, body: originalSettings });
      const restored = await call('/', { accept: 'text/html' });
      check('original shop name restored', restored.text.includes('কম্পিউটার শপ'));
    }

    // ---------- Phase 6: Admin pages ----------
    if (adminJar && adminCsrf) {
      const pageChecks: [string, string][] = [
        ['/admin/security', 'নিরাপত্তা ইঞ্জিন / Security'],
        ['/admin/users', 'ব্যবহারকারী ও ভূমিকা'],
        ['/admin/audit', 'অডিট লগ / Audit log'],
        ['/admin/settings/shop', 'দোকানের সেটিংস / Shop settings'],
        ['/admin/settings/backup', 'ব্যাকআপ ও পুনরুদ্ধার'],
      ];
      for (const [path, marker] of pageChecks) {
        const page = await call(path, { jar: adminJar, accept: 'text/html' });
        check(`page ${path} renders (200)`, page.res.status === 200 && page.text.includes(marker), `status=${page.res.status}`);
      }
    }
  } finally {
    if (seedAdminWasDisabled) db.prepare("UPDATE users SET is_active = 1 WHERE username = 'admin'").run();
    db.prepare("UPDATE shop_settings SET value = '0' WHERE key = 'maintenance_mode'").run();
    if (originalSettings) {
      const entries: [string, string][] = [
        ['shop_name', originalSettings.name],
        ['shop_name_en', originalSettings.nameEn],
        ['shop_tagline', originalSettings.tagline],
        ['shop_phone', originalSettings.phone],
        ['shop_address', originalSettings.address],
        ['shop_logo_url', originalSettings.logoUrl],
        ['theme_accent', originalSettings.accent],
        ['currency', originalSettings.currency],
        ['legal_disclaimer', originalSettings.disclaimer],
        ['maintenance_mode', '0'],
      ];
      for (const [key, value] of entries) {
        db.prepare('UPDATE shop_settings SET value = ? WHERE key = ?').run(String(value ?? ''), key);
      }
    }
    cleanup();
  }

  const admin = db.prepare("SELECT username, role, must_change_password, is_active FROM users WHERE username='admin'").get() as any;
  check('seed admin intact after tests', admin?.role === 'SUPER_ADMIN' && admin?.must_change_password === 1 && admin?.is_active === 1);
  const shopName = (db.prepare("SELECT value FROM shop_settings WHERE key = 'shop_name'").get() as { value: string })?.value;
  check('shop name restored to original', shopName === 'কম্পিউটার শপ', String(shopName));

  console.log(`\n${passed} passed, ${failures.length} failed`);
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
