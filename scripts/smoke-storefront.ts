/**
 * Phase 4 smoke test. Run against a running server:
 *   npx tsx scripts/smoke-storefront.ts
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

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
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

async function getText(path: string, headers: Record<string, string> = {}): Promise<{ status: number; text: string; res: Response }> {
  const res = await fetch(BASE + path, { headers: { Accept: 'text/html', ...headers }, redirect: 'manual' });
  const text = await res.text();
  return { status: res.status, text, res };
}

async function main() {
  const Database = (await import('better-sqlite3')).default;
  const { getDbPath } = await import('../lib/db');
  const db = new Database(getDbPath());

  const TEST_IP = '203.0.113.88';
  db.prepare("DELETE FROM service_requests WHERE name IN ('Smoke Tester', 'Smoke Tester 2')").run();
  db.prepare(`DELETE FROM rate_limits WHERE key = 'rl:req:${TEST_IP}'`).run();
  db.prepare("UPDATE shop_settings SET value = '0' WHERE key = 'maintenance_mode'").run();

  // 1. Home page
  const home = await getText('/');
  check('home returns 200', home.status === 200, `status=${home.status}`);
  check('home shows shop name', home.text.includes('কম্পিউটার শপ'));
  check('home has search box', home.text.includes('serviceSearch') && home.text.includes('সেবা খুঁজুন'));
  check('home lists all 20 service links', (home.text.match(/href="\/services\/[a-z0-9-]+"/g) ?? []).length >= 20);
  check('home shows disclaimer', home.text.includes('অনুমোদনের নিশ্চয়তা'));
  check('home shows request CTA', home.text.includes('href="/request"') && home.text.includes('href="/track"'));
  check('security headers present', /x-frame-options/i.test([...home.res.headers.keys()].join(',')) && /content-security-policy/i.test([...home.res.headers.keys()].join(',')));

  // 2. Every service detail page
  const services = db.prepare('SELECT * FROM services ORDER BY sort_order').all() as any[];
  check('database has 20 services', services.length === 20, String(services.length));
  let allOk = true;
  let detailProblem = '';
  for (const svc of services) {
    const page = await getText(`/services/${svc.slug}`);
    if (page.status !== 200 || !page.text.includes(esc(svc.name_bn))) {
      allOk = false;
      detailProblem = `${svc.slug} status=${page.status}`;
      break;
    }
    if (!page.text.includes('প্রয়োজনীয় কাগজপত্র ও চেকলিস্ট')) {
      allOk = false;
      detailProblem = `${svc.slug} missing checklist heading`;
      break;
    }
    if (svc.portal_url && !page.text.includes(svc.portal_url)) {
      allOk = false;
      detailProblem = `${svc.slug} missing portal link`;
      break;
    }
    if (svc.fee_verified === 'verify_on_portal' && !page.text.includes('পোর্টালে যাচাই করুন')) {
      allOk = false;
      detailProblem = `${svc.slug} missing verify badge`;
      break;
    }
    const firstDoc = db.prepare("SELECT text_bn FROM service_items WHERE service_id = ? AND kind = 'document' ORDER BY sort_order LIMIT 1").get(svc.id) as { text_bn: string } | undefined;
    if (firstDoc && !page.text.includes(esc(firstDoc.text_bn))) {
      allOk = false;
      detailProblem = `${svc.slug} missing first document text`;
      break;
    }
    if (!page.text.includes(`/request?service=${svc.slug}`)) {
      allOk = false;
      detailProblem = `${svc.slug} missing request CTA`;
      break;
    }
  }
  check('all 20 service pages render with checklist, portal link and badge', allOk, detailProblem);

  const notFound = await getText('/services/does-not-exist');
  check('unknown service returns 404', notFound.status === 404, `status=${notFound.status}`);

  const birth = await getText('/services/birth-registration');
  check('birth registration page shows verified fee note', birth.text.includes('৪৫ দিনের মধ্যে বিনামূল্যে'));
  check('birth registration page shows last checked date', birth.text.includes('2026-12-29'));

  // 3. Request page
  const reqPage = await getText('/request?service=epassport');
  check('request page returns 200', reqPage.status === 200, `status=${reqPage.status}`);
  check('request page preselects service', reqPage.text.includes('epassport'));
  check('request page has all service options', (reqPage.text.match(/<option value="/g) ?? []).length >= 20);

  // 4. Request API
  const jar = new Jar();
  const csrfRes = await fetch(BASE + '/api/auth/csrf');
  jar.absorb(csrfRes);
  const csrfToken = ((await csrfRes.json()) as { token: string }).token;

  async function postRequest(body: unknown, ip = TEST_IP, withCsrf = true): Promise<{ status: number; json: any }> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Forwarded-For': ip,
      Cookie: jar.header(),
    };
    if (withCsrf) headers['x-csrf-token'] = csrfToken;
    const res = await fetch(BASE + '/api/requests', { method: 'POST', headers, body: JSON.stringify(body) });
    let json: any = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    return { status: res.status, json };
  }

  const noCsrf = await postRequest({ name: 'Smoke Tester', phone: '01712345678' }, TEST_IP, false);
  check('request API requires CSRF', noCsrf.status === 403, `status=${noCsrf.status}`);

  const badPhone = await postRequest({ name: 'Smoke Tester', phone: 'abc' });
  check('request API validates phone', badPhone.status === 400, `status=${badPhone.status}`);

  const shortName = await postRequest({ name: 'A', phone: '01712345678' });
  check('request API validates name length', shortName.status === 400, `status=${shortName.status}`);

  const badService = await postRequest({ name: 'Smoke Tester', phone: '01712345678', serviceSlug: 'nope' });
  check('request API rejects unknown service', badService.status === 400 && badService.json?.code === 'invalid_service', `status=${badService.status}`);

  // Rate limit: 4 attempts so far from TEST_IP (all count), 5th allowed, 6th blocked.
  const ok1 = await postRequest({ name: 'Smoke Tester', phone: '01712345678', email: 'smoke@example.com', serviceSlug: 'epassport', message: 'Smoke test message' });
  check('request API creates request (201)', ok1.status === 201 && ok1.json?.ok === true, `status=${ok1.status} ${JSON.stringify(ok1.json)}`);
  const token: string = ok1.json?.token ?? '';
  check('request returns tracking token', token.length >= 8 && ok1.json?.trackUrl === `/track?token=${token}`, `${token} ${ok1.json?.trackUrl}`);

  const row = db.prepare('SELECT id, status, service_id, ip, device_hash, name FROM service_requests WHERE token = ?').get(token) as any;
  const epassport = services.find((s) => s.slug === 'epassport');
  check('request stored in DB with service and IP', row?.status === 'NEW' && row?.service_id === epassport?.id && row?.ip === TEST_IP && String(row?.device_hash).length === 64);
  const auditRow = db.prepare("SELECT COUNT(*) AS c FROM audit_logs WHERE action = 'request.create' AND entity_id = ?").get(String(row?.id ?? '')) as { c: number };
  check('request creation is audited', auditRow.c > 0);

  const ok2 = await postRequest({ name: 'Smoke Tester 2', phone: '+8801712345678', serviceSlug: '' });
  check('request without service works', ok2.status === 201, `status=${ok2.status}`);

  const limited = await postRequest({ name: 'Smoke Tester 3', phone: '01712345678' });
  check('6th request from same IP is rate limited (429)', limited.status === 429, `status=${limited.status}`);

  // 5. Track page
  const track = await getText(`/track?token=${encodeURIComponent(token)}`);
  check('track page returns 200', track.status === 200, `status=${track.status}`);
  check('track page shows request name', track.text.includes('Smoke Tester'));
  check('track page shows service name', track.text.includes('ই-পাসপোর্ট আবেদন'));
  check('track page shows status steps', track.text.includes('নতুন আবেদন') && track.text.includes('কাজ গৃহীত / চলমান'));
  check('track page masks phone number', track.text.includes('01712345678') === false && track.text.includes('678'));

  const trackBad = await getText('/track?token=doesnotexist123');
  check('track page shows not-found message for bad token', trackBad.status === 200 && trackBad.text.includes('কোনো আবেদন পাওয়া যায়নি'));

  const trackEmpty = await getText('/track');
  check('track page without token shows the form', trackEmpty.status === 200 && trackEmpty.text.includes('আবেদন ট্র্যাক করুন'));

  // 6. Maintenance mode
  db.prepare("UPDATE shop_settings SET value = '1' WHERE key = 'maintenance_mode'").run();
  const maintHome = await getText('/');
  check('maintenance mode shows notice on home', maintHome.status === 200 && maintHome.text.includes('রক্ষণাবেক্ষণ') && !maintHome.text.includes('serviceSearch'));
  const maintService = await getText('/services/epassport');
  check('maintenance mode shows notice on service page', maintService.status === 200 && maintService.text.includes('রক্ষণাবেক্ষণ'));
  const maintLogin = await getText('/login');
  check('login still reachable during maintenance', maintLogin.status === 200 && maintLogin.text.includes('লগইন'));
  db.prepare("UPDATE shop_settings SET value = '0' WHERE key = 'maintenance_mode'").run();
  const afterMaint = await getText('/');
  check('storefront returns after maintenance off', afterMaint.status === 200 && afterMaint.text.includes('serviceSearch'));

  // 7. Shop settings drive branding
  db.prepare("UPDATE shop_settings SET value = 'TEST SHOP NAME' WHERE key = 'shop_name'").run();
  const renamed = await getText('/');
  check('shop name comes from DB settings', renamed.text.includes('TEST SHOP NAME'));
  db.prepare("UPDATE shop_settings SET value = 'কম্পিউটার শপ' WHERE key = 'shop_name'").run();

  // Cleanup
  db.prepare("DELETE FROM service_requests WHERE name LIKE 'Smoke Tester%'").run();
  db.prepare(`DELETE FROM rate_limits WHERE key = 'rl:req:${TEST_IP}'`).run();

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
