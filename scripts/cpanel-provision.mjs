#!/usr/bin/env node
/**
 * cPanel provisioning for computershop.smartprozen.com (server-side only; never import this in app code).
 *
 * Required environment variables (set as project secrets; never commit):
 *   CPANEL_HOST         cPanel hostname, e.g. smartprozen.com (no https:// or path)
 *   CPANEL_USER         cPanel username, e.g. smartprozen
 *   CPANEL_TOKEN        cPanel API token (API Tokens in cPanel → Security)
 *   CPANEL_AUTH         fallback if CPANEL_TOKEN is not set (some hosts use this name)
 *
 * Optional:
 *   CPANEL_PORT         default 2083
 *   CPANEL_SUBDOMAIN    default computershop
 *   CPANEL_ROOT_DOMAIN  default smartprozen.com
 *   CPANEL_NODE_VERSION default 20 (shown in next-step instructions)
 *
 * Usage:
 *   node scripts/cpanel-provision.mjs            # create subdomain + run AutoSSL + print next steps
 *   node scripts/cpanel-provision.mjs --check    # read-only: report subdomain, DNS and health
 *   node scripts/cpanel-provision.mjs --verify   # also poll https://<app>/api/health after provisioning
 *
 * cPanel UAPI is used for SubDomain and SSL. The Node.js (Passenger) application itself is a
 * CloudLinux Selector feature with no standard UAPI module on every host, so this script prints the
 * exact cPanel/CLI steps after the subdomain is ready. See docs/deployment.md.
 */
import fs from 'node:fs';
import dns from 'node:dns/promises';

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
loadEnvFile('.env.production');
loadEnvFile('.env');

const args = new Set(process.argv.slice(2));
const CHECK_ONLY = args.has('--check');
const VERIFY = args.has('--verify');

const host = (process.env.CPANEL_HOST || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '').trim();
const user = (process.env.CPANEL_USER || '').trim();
const token = (process.env.CPANEL_TOKEN || process.env.CPANEL_AUTH || '').trim();
const port = Number(process.env.CPANEL_PORT || 2083);
const subdomain = (process.env.CPANEL_SUBDOMAIN || 'computershop').trim();
const rootDomain = (process.env.CPANEL_ROOT_DOMAIN || 'smartprozen.com').trim();
const nodeVersion = (process.env.CPANEL_NODE_VERSION || '20').trim();
const appDomain = `${subdomain}.${rootDomain}`;
const appUrl = `https://${appDomain}`;

const missing = [];
if (!host) missing.push('CPANEL_HOST');
if (!user) missing.push('CPANEL_USER');
if (!token) missing.push('CPANEL_TOKEN (or CPANEL_AUTH)');

function nextSteps() {
  console.log('\nManual steps (cPanel UI or SSH terminal):');
  console.log('  1. Upload the app to /home/<user>/computershop (cPanel → Git Version Control can clone');
  console.log('     https://github.com/smartprozen/computer-shop into that folder, branch main).');
  console.log('  2. Run inside the app root:');
  console.log('       npm ci && npm run build && npm run seed');
  console.log('  3. cPanel → Setup Node.js App → Create Application:');
  console.log(`       Node.js version : ${nodeVersion}`);
  console.log('       Application mode: Production');
  console.log('       Application root: computershop');
  console.log(`       Application URL : ${appUrl}`);
  console.log('       Startup file    : server.js');
  console.log('     Environment variables: ENCRYPTION_KEY, DATA_DIR=/home/<user>/computershop-data,');
  console.log('       TRUST_PROXY=1, APP_URL=' + appUrl + ', GEOIP_ENDPOINT (optional),');
  console.log('       GOOGLE_CLIENT_ID/SECRET (optional fallback), API_TOKEN (optional).');
  console.log('  4. Restart the Node app (or: mkdir -p tmp && touch tmp/restart.txt).');
  console.log('  5. Verify: ' + appUrl + '/api/health and npm run health -- ' + appUrl);
  console.log('  Docs: docs/deployment.md');
}

async function dnsLookup(name) {
  try {
    const res = await dns.lookup(name, { all: true });
    return res.map((r) => r.address);
  } catch (err) {
    return { error: err?.code || String(err) };
  }
}

async function uapi(module, fn, params = {}) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  }
  const url = `https://${host}:${port}/execute/${module}/${fn}${qs.toString() ? `?${qs}` : ''}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `cpanel ${user}:${token}`,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  if (!res.ok) {
    const detail = data?.errors?.join('; ') || data?.metadata?.result || text.slice(0, 200);
    throw new Error(`UAPI ${module}::${fn} failed (HTTP ${res.status}): ${detail}`);
  }
  if (data && data.status === 0) {
    const detail = Array.isArray(data.errors) ? data.errors.join('; ') : data.errors || 'unknown error';
    throw new Error(`UAPI ${module}::${fn} returned status 0: ${detail}`);
  }
  return data?.data;
}

async function main() {
  console.log(`Target: ${appUrl} · cPanel ${host || '<missing>'}:${port} · user ${user || '<missing>'}`);

  const addresses = await dnsLookup(appDomain);
  if (Array.isArray(addresses)) {
    console.log(`DNS: ${appDomain} → ${addresses.join(', ')}`);
  } else {
    console.log(`DNS: ${appDomain} not found yet (${addresses.error})`);
  }

  if (missing.length > 0) {
    console.error(`\nMissing cPanel configuration: ${missing.join(', ')}.`);
    console.error('Save these as project secrets (never commit them): CPANEL_HOST, CPANEL_USER, CPANEL_TOKEN.');
    console.error('How to get a token: cPanel → Security → Manage API Tokens → Create API Token.');
    if (host) {
      try {
        await uapi('SubDomain', 'listsubdomains');
      } catch {
        // no valid credentials; expected without user/token
      }
    }
    process.exit(1);
  }

  // 1. Subdomain
  const subdomains = await uapi('SubDomain', 'listsubdomains');
  const list = Array.isArray(subdomains) ? subdomains : subdomains?.sub_domains ?? [];
  const existing = list.find((s) => {
    const fqdn = s.domain || (s.rootdomain ? `${s.subdomain ?? s.domain}.${s.rootdomain}` : '');
    return fqdn === appDomain || (s.subdomain === subdomain && s.rootdomain === rootDomain);
  });
  if (existing) {
    console.log(`Subdomain: ${appDomain} already exists.`);
    if (existing.documentroot || existing.docroot) console.log(`Document root: ${existing.documentroot || existing.docroot}`);
  } else if (CHECK_ONLY) {
    console.log(`Subdomain: ${appDomain} is NOT configured yet.`);
  } else {
    console.log(`Subdomain: creating ${appDomain} …`);
    const created = await uapi('SubDomain', 'addsubdomain', {
      domain: subdomain,
      rootdomain: rootDomain,
      hasinfotext: 0,
    });
    console.log(`Subdomain created: ${JSON.stringify(created)}`);
  }

  // 2. AutoSSL (best effort; function availability varies by cPanel build)
  if (!CHECK_ONLY) {
    try {
      await uapi('SSL', 'run_autossl_check');
      console.log('AutoSSL: check triggered. The certificate can take a few minutes after DNS points to this server.');
    } catch (err) {
      console.log(`AutoSSL: could not trigger automatically (${err.message}). Enable AutoSSL for ${appDomain} in cPanel → SSL/TLS Status.`);
    }
  }

  // 3. Live health check
  let healthOk = false;
  try {
    const res = await fetch(`${appUrl}/api/health`, { signal: AbortSignal.timeout(10000), headers: { Accept: 'application/json' } });
    const json = await res.json().catch(() => null);
    healthOk = res.ok && json?.ok === true;
    console.log(`Health: ${appUrl}/api/health → HTTP ${res.status}${json?.ok ? ' ok' : ''}`);
  } catch (err) {
    console.log(`Health: ${appUrl}/api/health not reachable yet (${err?.cause?.code || err?.name || 'error'}).`);
  }

  if (healthOk) {
    console.log('\nThe site is live. Next: set Google OAuth redirect URI in Admin → Google login, and add the backup cron job (scripts/cron.example).');
    return;
  }

  nextSteps();

  if (VERIFY) {
    console.log('\nWaiting up to 60s for the site to come up (after you deploy the app)…');
    for (let i = 0; i < 12; i++) {
      await new Promise((r) => setTimeout(r, 5000));
      try {
        const res = await fetch(`${appUrl}/api/health`, { signal: AbortSignal.timeout(8000) });
        const json = await res.json().catch(() => null);
        if (res.ok && json?.ok === true) {
          console.log('Health check passed: site is live.');
          return;
        }
      } catch {
        // keep polling
      }
    }
    console.error('Health check did not pass within 60s.');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`Provisioning failed: ${err.message}`);
  process.exit(1);
});
