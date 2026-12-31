# কম্পিউটার শপ — cPanel Deployment Guide

Target URL: `https://computershop.smartprozen.com`
Repository: `https://github.com/smartprozen/computer-shop` (branch `main`)
Last updated: 2026-12-31

The app is one Next.js process plus one SQLite file. There is no MySQL/PostgreSQL and no external
service that the app needs to run. Google login is configured later from the Admin Panel.

## 1. What you need

- cPanel login with **Setup Node.js App** (CloudLinux Node.js Selector / Passenger), **Git Version Control**
  or File Manager, **Terminal/SSH** (optional but recommended for `npm ci`), and **Cron Jobs**.
- A cPanel **API token**: cPanel → Security → Manage API Tokens → Create API Token. Save it as a secret,
  never in a file or commit.
- A 32-byte `ENCRYPTION_KEY` (base64 or hex). Generate once and keep a safe copy:
  `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
- DNS: `computershop.smartprozen.com` must point to the cPanel server (same A record as `smartprozen.com`,
  currently `103.112.62.103`). The subdomain creation in step 3 normally creates this record automatically
  when DNS is managed by the hosting provider. Current check on 2026-12-29: the subdomain is live
  and points to `103.112.62.103`.

## 2. Provisioning script (subdomain + AutoSSL)

`scripts/cpanel-provision.mjs` uses the cPanel UAPI (server-side only). It needs these **project secrets**:

| Secret | Example | Notes |
|---|---|---|
| `CPANEL_HOST` | `smartprozen.com` | cPanel hostname, no `https://` |
| `CPANEL_USER` | `smartprozen` | cPanel username |
| `CPANEL_TOKEN` | (token from step 1) | **Required**; `CPANEL_AUTH` is accepted as a fallback |
| `CPANEL_PORT` | `2083` (default) | optional |
| `CPANEL_SUBDOMAIN` | `computershop` (default) | optional |
| `CPANEL_ROOT_DOMAIN` | `smartprozen.com` (default) | optional |

Run from the project folder:

```bash
node scripts/cpanel-provision.mjs --check     # read-only: show subdomain / DNS state
node scripts/cpanel-provision.mjs             # create subdomain + trigger AutoSSL + print next steps
node scripts/cpanel-provision.mjs --verify    # same, then poll /api/health for 60s
```

What it does:

1. `SubDomain::listsubdomains` — if `computershop.smartprozen.com` is missing, calls
   `SubDomain::addsubdomain` (`domain=computershop`, `rootdomain=smartprozen.com`).
2. `SSL::run_autossl_check` — best effort; if the host does not allow it, enable AutoSSL in
   cPanel → SSL/TLS Status for the subdomain. The certificate is issued after DNS resolves to the server.
3. Prints the Node.js app setup steps if the site is not live yet.
4. `--verify` polls `https://computershop.smartprozen.com/api/health` until it returns `{ ok: true }`.

**Node.js app creation:** cPanel's Node.js Selector (CloudLinux) has no standard UAPI module on every
host. Do this in cPanel UI, or on the server with `cloudlinux-selector` (if available):

```bash
cloudlinux-selector create --json \
  --interpreter nodejs --version 20 \
  --app-root computershop \
  --app-uri computershop.smartprozen.com \
  --app-mode production \
  --startup-file server.js
```

In the cPanel UI: **Setup Node.js App → Create Application**:

| Field | Value |
|---|---|
| Node.js version | 20.x (or newest LTS available) |
| Application mode | Production |
| Application root | `computershop` → `/home/<user>/computershop` |
| Application URL | `computershop.smartprozen.com` |
| Startup file | `server.js` |

`server.js` is a small Passenger wrapper: it starts Next.js on the port/socket that Passenger passes in
`PORT`. Build the app first (step 4) before starting it.

## 3. Upload the code

Option A — cPanel Git Version Control (recommended):

1. cPanel → Git Version Control → Create.
2. Clone URL: `https://github.com/smartprozen/computer-shop` (public repo; private repo needs a deploy key).
3. Repository path: `/home/<user>/computershop`.
4. Branch: `main`.

Option B — SSH:

```bash
cd /home/<user>
git clone https://github.com/smartprozen/computer-shop.git computershop
cd computershop
git checkout main
```

## 4. Environment variables and persistent data

Create a data folder **outside** the app root, then set these in **Setup Node.js App → Environment
variables** (or `~/.bashrc`/export for the SSH session that runs builds):

| Variable | Value | Purpose |
|---|---|---|
| `NODE_ENV` | `production` | Next.js production mode |
| `ENCRYPTION_KEY` | your 32-byte key | Encrypts Google client secret in the DB. **Must stay the same** across restarts. |
| `DATA_DIR` | `/home/<user>/computershop-data` | SQLite database folder (outside app root; survives redeploys) |
| `TRUST_PROXY` | `1` | Trust `x-forwarded-for` from Passenger/our proxy for client IPs |
| `APP_URL` | `https://computershop.smartprozen.com` | Public base URL, secure cookies, OAuth defaults |
| `COOKIE_SECURE` | `1` | Force Secure cookies (default is already on for `https://` in production) |
| `GEOIP_ENDPOINT` | `https://ipwho.is/{ip}` (optional) | IP geolocation for audit logs; failures fall back to blank |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | optional | Fallback only; Admin Panel DB settings take priority |
| `GOOGLE_REDIRECT_URI` | `https://computershop.smartprozen.com/api/auth/google/callback` | optional default |
| `API_TOKEN` | optional random token | Reserved for scripts/health access |
| `BACKUP_DIR` | `/home/<user>/computershop-data/backups` | Backup destination (optional; default `<app>/backups`) |
| `BACKUP_KEEP` | `14` | Number of backups to keep |

Create the data folder before the first start:

```bash
mkdir -p /home/<user>/computershop-data
chmod 700 /home/<user>/computershop-data
```

## 5. Build and first start

On the server (cPanel → Terminal or SSH):

```bash
cd /home/<user>/computershop
npm ci
npm run build
npm run seed          # creates data/app.sqlite, 20 services and admin account (idempotent)
mkdir -p tmp && touch tmp/restart.txt
```

Notes:

- `better-sqlite3` is a native module. `npm ci` downloads a prebuilt binary for Node 20 on Linux; if the
  build fails on the host, run `npm ci` again with build tools enabled (CloudLinux `node` selector usually
  provides them) or use the "Run NPM Install" button in Setup Node.js App.
- `npm run seed` must run with the same `DATA_DIR` as the app. If the DB already exists, the seed never
  overwrites existing rows or the admin password.
- First login: `admin` / `Admin@123` (email `admin@computershop.smartprozen.com` also works). The panel
  forces a password change on first login.
- After changing `.env`/environment variables, restart the app: `touch tmp/restart.txt` or the Restart
  button in Setup Node.js App.

## 6. Verify

From the sandbox or any machine:

```bash
npm run health -- https://computershop.smartprozen.com
```

or manually:

```bash
curl -s https://computershop.smartprozen.com/api/health        # 200 {"ok":true,...}
curl -sI https://computershop.smartprozen.com/                 # 200
curl -sI https://computershop.smartprozen.com/login            # 200
curl -sI https://computershop.smartprozen.com/admin            # 307 → /login?next=%2Fadmin
```

Then in a browser:

1. Open `https://computershop.smartprozen.com/login` → sign in as `admin` → set a new password.
2. Admin → দোকান সেটিংস: confirm shop name, phone, address and accent colour.
3. Admin → গুগল লগইন: enter Google Client ID/Secret (or leave the ENV fallback) and copy the redirect URI
   `https://computershop.smartprozen.com/api/auth/google/callback` into Google Cloud Console →
   Credentials → OAuth 2.0 Client → Authorized redirect URIs. Enable it, then do one real Google sign-in.
4. Admin → ব্যবহারকারী: create staff accounts (Manager, Operator, Viewer).
5. Admin → নিরাপত্তা: check the live IP and add whitelist/block rules as needed.

## 7. Updates

```bash
cd /home/<user>/computershop
git pull origin main
bash scripts/deploy.sh        # npm ci + build + seed + Passenger restart
```

`DATA_DIR` is outside the app root, so customer data, vault links and settings survive updates.
Check `npm run health -- https://computershop.smartprozen.com` after each deploy.

## 8. Backups

Manual (from the server or the Admin Panel):

- Admin → ব্যাকআপ → SQLite snapshot download, or JSON config export.
- Server: `npm run backup` / `scripts/backup.sh` → writes `VACUUM INTO` snapshot to `BACKUP_DIR`,
  rotates to the newest `BACKUP_KEEP` files.

Cron (cPanel → Cron Jobs), see `scripts/cron.example`:

```cron
30 2 * * * /home/<user>/computershop/scripts/backup.sh >> /home/<user>/computershop-data/backup.log 2>&1
```

To restore: stop the Node app, replace `/home/<user>/computershop-data/app.sqlite` with the backup file
(delete leftover `-wal`/`-shm` files in that folder), then start the app.

## 9. Troubleshooting

| Symptom | Check |
|---|---|
| 503 from Passenger | Application root/startup file (`server.js`), `npm run build` finished, Node version 20+, restart Passenger (`touch tmp/restart.txt`). |
| `Could not locate the bindings file` (better-sqlite3) | Run `npm ci` on the server with the same Node version as the Node.js App, or use "Run NPM Install" in Setup Node.js App. |
| `ENCRYPTION_KEY is not set` in Admin → Google login | Add `ENCRYPTION_KEY` to the Node.js App environment and restart. Keep the key stable or saved Google secrets cannot be decrypted. |
| Google redirect `redirect_uri_mismatch` | The URI in Google Cloud Console must exactly match `https://computershop.smartprozen.com/api/auth/google/callback`. |
| Admin login OK but cookie not kept | `APP_URL` must be `https://computershop.smartprozen.com` (or set `COOKIE_SECURE=0` only for HTTP testing). |
| Everyone looks like IP `127.0.0.1` | Set `TRUST_PROXY=1` so `x-forwarded-for` from the proxy is used. |
| Subdomain NXDOMAIN | DNS record missing: create `computershop` A → `103.112.62.103` (or the cPanel server IP) in the `smartprozen.com` DNS zone, then rerun AutoSSL. |
| Cron backup cannot find DB | Set `DATA_DIR` (and `BACKUP_DIR`) in the cron line, e.g. `DATA_DIR=/home/<user>/computershop-data BACKUP_DIR=/home/<user>/computershop-data/backups /home/<user>/computershop/scripts/backup.sh`. |

## 10. Current deployment status (2026-12-31)

- Provisioning script, server entry, build/backup/healthcheck scripts and this guide are in the repo.
- **Done — cPanel credentials:** `CPANEL_HOST`, `CPANEL_USER` and `CPANEL_TOKEN` are set as project
  secrets. The API login works as cPanel user `smartpr2` on `smartprozen.com`.
- **Done — subdomain and DNS:** `computershop.smartprozen.com` exists in cPanel with application
  root `/home/smartpr2/computershop`. The A record points to `103.112.62.103` (also covered by the
  `www` alias) and public resolvers return it.
- **Done — TLS:** a Let's Encrypt certificate covers `computershop.smartprozen.com` and
  `www.computershop.smartprozen.com` (valid until 2027-03-29). HTTPS works on the live site. The
  `SSL::run_autossl_check` API call is not available on this host; AutoSSL issued the certificate
  on its own.
- **Done — app code:** commit `8e9607aa` is deployed in `/home/smartpr2/computershop`. It is built on
  the earlier deployed commit `f613e1ac`, which includes the middleware redirect fix (`APP_URL` is
  used as the redirect base, so `/admin` redirects to the public domain) and the UI update: daisyUI
  theme, shadcn-style components in `components/ui` and HeroUI `ActionButton` across all public and
  admin screens. Commit `8e9607aa` adds `app/favicon.ico` (the live `/favicon.ico` now returns 200)
  and a page title for `/admin/settings/auth` (`গুগল লগইন — অ্যাডমিন`). The repo also has docs-only
  commits `1c55c3df` (deployment status) and `0772738b` (`README.md`) that were not uploaded.
- **Done — Node.js app:** a Node.js 20 app `computershop` is registered with `cloudlinux-selector`.
  Environment variables in `~/.cl.selector/node-selector.json`: `NODE_ENV=production`,
  `ENCRYPTION_KEY` (random 32-byte key), `DATA_DIR=/home/smartpr2/computershop-data`,
  `TRUST_PROXY=1`, `APP_URL=https://computershop.smartprozen.com`, `COOKIE_SECURE=1`,
  `GOOGLE_REDIRECT_URI=https://computershop.smartprozen.com/api/auth/google/callback`, plus
  `NODE_OPTIONS=--v8-pool-size=1` and `UV_THREADPOOL_SIZE=1`.
- **Done — data and seed:** `/home/smartpr2/computershop-data/app.sqlite` exists (permissions `700`
  folder, `600` file) with 20 services, 76 service items and 1 super admin (`admin`).
- **Done — routing and process limits:** `/home/smartpr2/computershop/.htaccess` enables Passenger for
  the subdomain and uses `PassengerNodejs /home/smartpr2/computershop/node-limits.sh`. That wrapper
  runs Node with `taskset -c 0`, `--v8-pool-size=1` and `UV_THREADPOOL_SIZE=1`. Without it the app
  used 32 threads and the account hit its process limit, so other PHP sites returned 503.
- **Done — verification (2026-12-31):** `npm run health -- https://computershop.smartprozen.com`
  passed all 7 checks. `/`, `/login`, `/track` and `/request` return 200. `/admin` and all admin
  pages return 307 to `https://computershop.smartprozen.com/login?next=%2Fadmin` when signed out.
  The live `/login` page uses `data-theme="shop"` with daisyUI `card` and `input` classes, and the
  CSS has the `shop` theme rules.
- **Done — Google login:** Client ID and Client Secret are saved in Admin → গুগল লগইন and the
  option is enabled. `/login` shows the Google button, `/api/auth/google/start` returns 302 to
  Google with the right redirect URI and PKCE values, a wrong or missing state goes to
  `?error=oauth_state`, a fake code goes to `?error=oauth_failed`, `error=access_denied` goes to
  `?error=google_denied`, and the Admin "Test connection" endpoint returns `ok:true`. A real
  consent sign-in still needs a person to finish it in a browser.
- **Build note:** on this host `npm ci` on the server is killed by the memory limit. Build
  `node_modules` and `.next` locally with Node 20, upload them, and rebuild `better-sqlite3` with the
  Node 20 prebuilt binary (or run the cPanel NPM Install with limits). Keep `typescript` installed
  because `next.config.ts` needs it at startup. The binary built in the workspace needs glibc 2.38,
  so use the prebuilt `better-sqlite3-v12.4.1-node-v115-linux-x64` binary (glibc 2.29) in
  `node_modules/better-sqlite3/build/Release/better_sqlite3.node`.
- **Admin account state (reset on 2026-12-31):** the live account `admin` is active (`is_active=1`),
  role `SUPER_ADMIN`, failed attempts `0`, not locked, and `must_change_password=0`. The password is
  the seed default `Admin@123` (see §6.1 of `docs/architecture.md`). All sessions, failed login
  attempts and the lock were cleared during the reset. Admin pages open directly after login.
- **Next operator steps:** sign in as `admin` in a browser with `Admin@123` and change the password
  now. The account does not force a change because `must_change_password=0`.
