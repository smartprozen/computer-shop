# কম্পিউটার শপ (Computer Shop)

Live site: <https://computershop.smartprozen.com>

কম্পিউটার শপ is a web app for a computer shop and e-service centre in Bangladesh.
It has two parts: a public service site and a private admin panel.
People use the public site to find a service, check the document list and send a request.
Staff use the admin panel to manage customers, service requests, file links, users and security.
The screens use Bengali and English.

The app is one code base with one database file.
A copy of the code and the data folder is a full copy of the site.
The shop name, phone, address and other branding are settings in the admin panel, not code.

## Contents

- [Main parts](#main-parts)
- [Features](#features)
- [Roles and permissions](#roles-and-permissions)
- [Login and account safety](#login-and-account-safety)
- [Security engine](#security-engine)
- [Data model](#data-model)
- [API](#api)
- [Tech stack](#tech-stack)
- [Setup on your computer](#setup-on-your-computer)
- [Hosting notes (cPanel)](#hosting-notes-cpanel)
- [Scripts](#scripts)
- [Project files](#project-files)
- [Known limits](#known-limits)

## Main parts

**Public site**

- **Home page (`/`)**: shop name, service list and search.
  Each service card shows the fee note and the document list.
  A maintenance mode can replace the public pages with a notice.
- **Service page (`/services/[slug]`)**: full details for one service.
  It shows the description, the official portal button, the fee note with a check badge, the processing note and the checklist (documents, steps, notes).
  There are 20 services and 76 checklist items.
- **Request page (`/request`)**: a short form.
  A visitor sends name, phone, service and message.
  The form is rate-limited.
  The visitor gets a tracking token.
- **Track page (`/track`)**: the visitor enters the tracking token and sees the request status: New, Contacted, Converted or Closed.
- **Login page (`/login`)**: sign in with username or email and password, or with Google.
- **Password page (`/account/password`)**: a signed-in user changes their own password.
  A user with `must_change_password` must change it before using the app.

**Admin panel (`/admin`, staff only)**

- **Dashboard**: counts and a quick view of customers, requests and recent activity.
- **Customers**: list and search, filter by status, service, staff member and date.
  Create, edit and delete customers.
  Each customer has a code (for example `CS-2026-0001`), contact data, ID reference, service, status (Pending → Processing → Completed → Delivered), priority, fee charged, assigned staff, notes, an activity history and file links.
- **Vault**: file and folder links for each customer.
  Each link has a label, URL, category (Drive, OneDrive, Dropbox, local, cloud, other), file tag, notes, optional expiry date and folder flag.
  A search covers all links.
  Opening a link goes through the app, so every open is logged.
  Only `https://` links are accepted, with `http://` for local and cloud links.
- **Requests**: list of public requests with status changes.
  A request can be converted into a customer.
- **Users**: list of accounts.
  Create a user, change role, enable or disable an account, and revoke all sessions of a user.
- **Security**: live overview, IP rules (whitelist or block, exact IP or CIDR range, with expiry) and blocked devices.
  Local addresses `127.0.0.1` and `::1` are always allowed.
- **Audit log**: an append-only record of actions (login, user changes, IP and device rules, settings changes, customer changes, vault access, backup, and more).
  It has filters (action, actor, IP, date) and CSV export.
- **Shop settings**: shop name, tagline, phone, address, logo URL, accent colour, currency, legal disclaimer and maintenance mode.
- **Google login settings**: turn Google login on or off, set the Client ID, Client Secret (write-only, stored encrypted), redirect URL with a copy button, and a "Test connection" button that saves the last test time and result.
- **Backup**: download a full SQLite snapshot, export and import settings as JSON.

## Features

- 20 seeded services for a computer shop and e-service centre.
  Each service has a Bengali and English name, description, fee note, processing note and checklist.
  A fee note is marked as verified, "check on the official portal" or "shop price".
- Public request form with a tracking token and a status page.
- Customer records with a status pipeline, activity history and link vault.
- Audited file and folder links (no file uploads).
- Staff accounts with five roles and server-side permission checks.
- Password login and Google login (OAuth 2.0 with state and PKCE).
- Session control: revoke one user's sessions at once.
- Security rules for IP addresses, IP ranges and devices.
- Append-only audit log with filters and CSV export.
- Shop settings, maintenance mode and white-label branding.
- Database snapshot backup, settings export and import.
- Health check endpoint (`/api/health`) and smoke test scripts.

## Roles and permissions

There are five fixed roles:

| Permission | Super Admin | Manager | Operator | Viewer | Customer |
|---|:---:|:---:|:---:|:---:|:---:|
| Read services | ✓ | ✓ | ✓ | ✓ | ✓ |
| Change services | ✓ | ✓ | – | – | – |
| Read customers | ✓ | ✓ | ✓ | ✓ | own only |
| Change customers | ✓ | ✓ | ✓ | – | – |
| Vault links | ✓ | ✓ | ✓ | – | – |
| Read requests | ✓ | ✓ | ✓ | ✓ | own only |
| Change requests | ✓ | ✓ | ✓ | – | – |
| Manage users | ✓ | – | – | – | – |
| Shop and Google settings | ✓ | – | – | – | – |
| Security rules | ✓ | ✓ (not for Super Admin) | – | – | – |
| Audit log | ✓ | ✓ | – | – | – |
| Backup | ✓ | – | – | – | – |

Each route handler and each admin page checks the role on the server.
At least one active Super Admin must always exist.
A Google sign-in always creates a Customer account.
It can never make a staff account.

## Login and account safety

- **Password login**: username or email plus password.
  Passwords are hashed with bcrypt.
  After 8 failed tries in 15 minutes, login is blocked for that name and IP address.
- **Sessions**: a random token is stored in an HttpOnly cookie.
  The database keeps only a hash of the token.
  A session can be revoked at once.
  Sessions expire after 7 days.
- **CSRF**: each change request from the browser must carry a matching CSRF token (double-submit cookie check).
- **Google login**: the app uses the OAuth 2.0 authorization code flow with state and PKCE.
  The Client ID and Secret are read from the database, so an admin can change them at runtime.
  The Secret is encrypted with AES-256-GCM.
  A new Google user is matched by Google ID or by a verified email.
- **First login**: the first admin account must change its password before it can open admin pages.
- **Headers**: the app sends security headers (CSP, frame options, referrer policy, content type options, permissions policy).

## Security engine

- **IP**: read from forwarded headers only in the trusted proxy mode, otherwise from the connection.
- **Device marker**: a hash of browser headers and network class, plus a browser fingerprint value.
  It is used for blocking and analysis, not as a strong identity.
- **Location**: optional lookup of country, city and provider, cached for 24 hours.
- **Rule order**:
  1. A whitelisted IP skips block rules and is still logged.
  2. A blocked IP or CIDR range gets "blocked".
  3. A blocked device gets "blocked".
  4. A disabled user cannot log in, and all old sessions stop.
  5. Maintenance mode hides the public site.
     Staff can still use `/login` and `/admin`.
- **Safety**: the acting Super Admin's own IP is added to the whitelist when a new block covers it.
  Very large blocks show a warning.

## Data model

The app uses one SQLite file in write-ahead log mode, with foreign keys on.
There are 16 tables:

- `users`, `sessions`, `oauth_states`
- `shop_settings`
- `services`, `service_items`
- `customers`, `activity_log`
- `vault_links`
- `service_requests`
- `ip_rules`, `device_blocks`
- `audit_logs`, `login_attempts`, `rate_limits`

All times are stored in UTC.
The full schema is in [`lib/schema.sql`](lib/schema.sql).
More design notes are in [`docs/architecture.md`](docs/architecture.md).

## API

There are 44 route handlers under `/api`:

- **Auth**: csrf, login, logout, session, password, providers, Google start, Google callback.
- **Customers**: list and create, one customer, customer links.
- **Requests**: list and create, one request.
- **Vault**: list and create links, open link (logs and redirects).
- **Users**: list and create, one user, revoke sessions.
- **Security**: overview, IP rules, device blocks.
- **Settings**: shop settings, Google settings, Google test.
- **Other**: audit log, backup export, backup import, health.

Every handler checks the permission on the server.
Public write handlers also check rate limits and block rules.

## Tech stack

- **Framework**: Next.js 15 (App Router), React 19, TypeScript (strict mode).
- **Styling**: Tailwind CSS 4 with three UI kits:
  daisyUI for the theme, cards, tables, badges and alerts;
  shadcn-style components in `components/ui/*`;
  HeroUI buttons through a shared `ActionButton`.
- **Database**: `better-sqlite3`, with a single schema file.
- **Validation**: Zod on every API input.
- **Other libraries**: `jose` (Google ID token checks), `bcryptjs`, `ipaddr.js`, `lucide-react` (icons).
- **Why these choices**: the app has one process, one database file and no outside services.
  It is easy to move and to back up.

## Setup on your computer

**What you need**

- Node.js 20 or newer.
- npm.
- A C compiler and build tools, so `better-sqlite3` can install its binary.
  On most systems Node 20 downloads a prebuilt binary, so no build is needed.

**Steps**

1. Clone the repo:

   ```bash
   git clone https://github.com/smartprozen/computer-shop.git
   cd computer-shop
   ```

2. Install dependencies from the lockfile:

   ```bash
   npm ci
   ```

3. Make your local env file and set the needed values:

   ```bash
   cp .env.example .env.local
   ```

   - `ENCRYPTION_KEY`: a 32-byte key in base64 or hex.
     Generate one with:

     ```bash
     node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
     ```

   - `DATA_DIR` (optional): the database folder. The default is `./data`.
   - `TRUST_PROXY=1`: trust forwarded headers.
   - `APP_URL`: the public base URL (default is the live site).

   Never commit real keys or secrets.

4. Fill the database:

   ```bash
   npm run seed
   ```

   This creates `data/app.sqlite` (or the file in `DATA_DIR`), 20 services, 76 checklist items and the first Super Admin account.
   The seed is safe to run again: it never overwrites existing rows.
   The first admin must change the password on first login.
   The default login details are in [`docs/architecture.md`](docs/architecture.md) §6.1.

5. Start the dev server:

   ```bash
   npm run dev
   ```

   Open <http://localhost:3000>.

6. Check the code with the type checker:

   ```bash
   npm run lint
   ```

**Other useful commands**

- `npm run build`: make a production build.
- `npm run start`: run the production build.
- `npm run verify:seed`: check the seeded data.
- `npm run smoke:auth`, `npm run smoke:storefront`, `npm run smoke:admin`: smoke tests for login, pages and admin rules.
  Run them against a local server; some need a test password set in the env (see the script headers).
- `npm run health -- https://computershop.smartprozen.com`: run 7 health checks on a site.

## Hosting notes (cPanel)

The full guide is in [`docs/deployment.md`](docs/deployment.md).
Short version:

- **Host**: cPanel on `smartprozen.com`, account `smartpr2`, Node.js 20.20.2.
  App folder `/home/smartpr2/computershop`.
  Data folder `/home/smartpr2/computershop-data` (outside the public site, so it survives updates).
- **Domain and TLS**: `computershop.smartprozen.com` (with `www`) points to `103.112.62.103`.
  A Let's Encrypt certificate is active.
- **Node app**: cPanel "Setup Node.js App" (Passenger) with startup file `server.js` and app mode `production`.
- **Process limits**: `.htaccess` starts Node through `node-limits.sh`, which limits Node to 1 CPU and 1 thread pool.
  Without it, the account hits its process limit and other sites return 503.
- **Environment variables**: `NODE_ENV`, `ENCRYPTION_KEY` (keep it the same across restarts), `DATA_DIR`, `TRUST_PROXY=1`, `APP_URL`, `COOKIE_SECURE=1`, `GOOGLE_REDIRECT_URI`.
  See [`docs/deployment.md`](docs/deployment.md) §4 for the full table.
- **Build note**: the server memory limit stops `npm ci` on the server.
  Build `node_modules` and `.next` on a computer with Node 20, upload them, and use the Node 20 prebuilt `better-sqlite3` binary (glibc 2.29, file `better-sqlite3-v12.4.1-node-v115-linux-x64`).
  Keep `typescript` installed, because `next.config.ts` needs it at startup.
- **Restart**: `touch tmp/restart.txt`, or run `cloudlinux-selector restart --json --interpreter nodejs --user smartpr2 --app-root computershop`.
- **Backups**: run `scripts/backup.sh` from a daily cron job and keep `BACKUP_KEEP` files (default 14).
  See [`scripts/cron.example`](scripts/cron.example).
- **Update**: copy the new code and build, restart the app, then run `node scripts/healthcheck.mjs`.
- **Health**: all 7 checks pass on the live site.
  `/`, `/login`, `/track` and `/request` return 200.
  `/admin` sends signed-out visitors to the login page.
- **Google login**: turned on in the live admin panel.
  The start and callback paths and error cases work.
  A full Google consent sign-in needs a person in a browser.

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Make a production build |
| `npm run start` | Run the production build |
| `npm run lint` | Type check with TypeScript |
| `npm run seed` | Fill the database (safe to run again) |
| `npm run verify:seed` | Check the seeded data |
| `npm run smoke:auth` | Smoke test for login and sessions |
| `npm run smoke:storefront` | Smoke test for the public pages |
| `npm run smoke:admin` | Smoke test for customer, vault and security rules |
| `npm run backup` | Make a backup file |
| `npm run health` | Run 7 health checks on a site |
| `npm run cpanel:provision` | Set up the subdomain and node app on cPanel |

`scripts/deploy.sh` runs install, build, seed and restart on the server.
`server.js` is the small entry file for cPanel's Node runner.
`middleware.ts` sets security headers and checks the login cookie for `/admin`.

## Project files

- `app/`: pages and API routes.
- `components/`: shared UI and site components.
- `lib/`: database, schema, auth, permissions, security, crypto, OAuth, settings, shop logic, seed data.
- `scripts/`: seed, backup, health check, smoke tests, provisioning.
- `docs/`: `architecture.md`, `deployment.md`, `services-rules.md`.
- Repo: <https://github.com/smartprozen/computer-shop>, branch `main`.

## Known limits

- The app does not store uploaded files.
  The vault holds links only.
- Service fees are shown as verified, "check on the official portal" or "shop price".
  The shop does not guarantee approval of any application.
- The live admin pages were not viewed in a browser yet, because the admin account must change its password first.
- A test button cannot prove Google login works.
  Only a real consent sign-in does.
