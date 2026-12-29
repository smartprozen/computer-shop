#!/usr/bin/env node
/**
 * Deployment smoke check (no database access needed).
 * Usage: npm run health -- https://computershop.smartprozen.com
 *        or: HEALTH_URL=http://127.0.0.1:3003 node scripts/healthcheck.mjs
 *
 * Checks /api/health, storefront /, /login and that /admin redirects to login.
 */
import fs from 'node:fs';

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    if (process.env[m[1]] !== undefined) continue;
    let value = m[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[m[1]] = value;
  }
}
loadEnvFile('.env.local');

const rawBase = process.argv[2] || process.env.HEALTH_URL || `${process.env.APP_URL || 'http://127.0.0.1:3003'}`;
const base = rawBase.replace(/\/+$/, '');
let failed = 0;

function check(name, cond, detail = '') {
  if (cond) console.log(`PASS  ${name}`);
  else {
    failed += 1;
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function get(path, accept = 'application/json') {
  const res = await fetch(base + path, { redirect: 'manual', headers: { Accept: accept }, signal: AbortSignal.timeout(15000) });
  const text = await res.text();
  return { res, text };
}

async function main() {
  console.log(`Healthcheck base: ${base}`);

  const health = await get('/api/health');
  let json = null;
  try {
    json = JSON.parse(health.text);
  } catch {
    json = null;
  }
  check('/api/health returns 200 ok', health.res.status === 200 && json?.ok === true, `status=${health.res.status}`);
  check('/api/health reports WAL database', json?.db?.journal_mode === 'wal', JSON.stringify(json?.db));
  check('/api/health has 20 services', (json?.db?.services ?? 0) >= 20, String(json?.db?.services));

  const home = await get('/', 'text/html');
  check('storefront / returns 200', home.res.status === 200, `status=${home.res.status}`);
  check('storefront shows shop name', home.text.includes('কম্পিউটার শপ') || home.text.includes('রক্ষণাবেক্ষণ'));

  const login = await get('/login', 'text/html');
  check('/login returns 200', login.res.status === 200, `status=${login.res.status}`);

  const admin = await get('/admin', 'text/html');
  const loc = admin.res.headers.get('location') ?? '';
  check('/admin redirects to /login when signed out', [301, 302, 303, 307, 308].includes(admin.res.status) && loc.includes('/login'), `status=${admin.res.status} location=${loc}`);

  console.log(failed === 0 ? '\nDeployment healthcheck passed.' : `\n${failed} check(s) failed.`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Healthcheck failed to run:', err?.cause?.code || err.message || err);
  process.exit(1);
});
