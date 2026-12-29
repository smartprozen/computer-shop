# কম্পিউটার শপ — Architecture (Phase 1)

Target: `https://computershop.smartprozen.com`
Default shop name: `কম্পিউটার শপ` (editable in Admin → Shop Settings)
Last updated: 2026-12-29

## 1. Goals

- A portable, single-tenant Next.js (App Router) app for a computer shop / e-service centre in Bangladesh.
- One SQLite database (WAL mode) in a configurable data path, so a copy of the app plus the DB folder is a full deployment.
- Full RBAC, admin panel, DB-configurable Google OAuth, customer vault of file/folder links, and a security engine (IP/device tracking, blocks, whitelists).
- Deploy on cPanel Node.js (Passenger) with API-assisted provisioning.

## 2. Technology choices

| Concern | Choice | Reason |
|---|---|---|
| Framework | Next.js 15 App Router + TypeScript (strict) | Route handlers for APIs, server components for pages, one process to deploy |
| Styling | Tailwind CSS 4 | Fast responsive UI, Bengali font support |
| DB | `better-sqlite3`, WAL mode, `foreign_keys=ON`, `busy_timeout=5000` | Single file, synchronous prepared statements, no SQL injection |
| Validation | `zod` on every API input | One schema per route, shared client/server types |
| Password hash | `bcryptjs` (cost 12) | Pure JS, no native build step on cPanel; Argon2id can be swapped later |
| Sessions | Opaque random token (32 bytes) in `sessions` table; cookie holds only the token; DB stores SHA-256 of token | Instant revocation, no JWT replay problem |
| Google OAuth | Hand-written authorization-code flow (state + PKCE), client ID/secret read from DB settings | Admin can enable/change it at runtime; env is only a fallback |
| Encryption | AES-256-GCM (`node:crypto`), key from `ENCRYPTION_KEY` (32 bytes, base64/hex) | Secrets encrypted at rest |
| Rate limit | DB-backed sliding window (`login_attempts`, `rate_limits`) | Survives restarts, no Redis needed |

Runtime target: Node.js 20+ (cPanel "Setup Node.js App" with Passenger). `better-sqlite3` needs a prebuilt binary or a local build; see §10.

## 3. Folder layout (planned)

```
app/
  (public)/                 storefront: /, /services/[slug], /track
  admin/                    protected: dashboard, customers, vault, services,
                            users, security, settings (shop, auth, backup)
  api/                      auth, customers, links, security, settings, health
  login/
components/                 UI (server + client)
lib/
  db.ts                     SQLite open, migrations, seed
  schema.sql                DDL
  auth.ts                   session create/verify, RBAC guard
  permissions.ts            role → permission matrix
  crypto.ts                 AES-256-GCM, token hash
  security.ts               IP extraction, geo, device hash, rules engine
  services-seed.ts          20 services with checklist/rules
  validation.ts             Zod schemas
middleware.ts               edge middleware: security headers, force login on /admin, block list cache
data/                       app.sqlite (+ -wal, -shm) — portable, not in git
docs/                       this folder
scripts/                    backup, healthcheck, cpanel provisioning
```

## 4. Data model (ERD)

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : "has"
  USERS ||--o{ AUDIT_LOGS : "acts"
  USERS ||--o{ CUSTOMERS : "assigned_operator"
  SERVICES ||--o{ SERVICE_ITEMS : "checklist/docs"
  SERVICES ||--o{ CUSTOMERS : "service_type"
  CUSTOMERS ||--o{ VAULT_LINKS : "owns"
  CUSTOMERS ||--o{ SERVICE_REQUESTS : "requests"
  CUSTOMERS ||--o{ ACTIVITY_LOG : "history"
  IP_RULES }o--|| USERS : "created_by"
  DEVICE_BLOCKS }o--|| USERS : "created_by"

  USERS {
    int id PK
    text username UK
    text email UK
    text password_hash
    text full_name
    text role "SUPER_ADMIN|MANAGER|OPERATOR|VIEWER|CUSTOMER"
    bool is_active
    bool must_change_password
    text google_sub UK "nullable"
    text auth_provider "local|google"
    int failed_attempts
    text last_login_at
    text last_login_ip
    text created_at
    text updated_at
  }
  SESSIONS {
    text id PK "sha256(token)"
    int user_id FK
    text ip
    text user_agent
    text device_hash
    text expires_at
    text revoked_at
    text created_at
  }
  SHOP_SETTINGS {
    text key PK
    text value
    bool is_secret "value encrypted"
    text updated_at
    int updated_by FK
  }
  SERVICES {
    int id PK
    text slug UK
    text name_bn
    text name_en
    text description_bn
    text description_en
    text portal_url
    text fee_note
    text fee_verified "verified|verify_on_portal|shop_set"
    text processing_note
    text last_checked_at
    bool is_active
    int sort_order
    text icon
  }
  SERVICE_ITEMS {
    int id PK
    int service_id FK
    text kind "document|step|note"
    text text_bn
    text text_en
    bool required
    int sort_order
  }
  CUSTOMERS {
    int id PK
    text code UK "auto CUS-0001"
    text name
    text phone
    text alt_phone
    text id_ref_type "NID|BRC|PASSPORT|NONE"
    text id_ref_number
    text email
    text address
    int service_id FK
    text status "PENDING|PROCESSING|COMPLETED|DELIVERED"
    text priority "normal|urgent"
    real fee_charged
    text notes
    int assigned_to FK
    int created_by FK
    text created_at
    text updated_at
  }
  VAULT_LINKS {
    int id PK
    int customer_id FK
    text label
    text url
    text category "drive|onedrive|dropbox|local|cloud|other"
    text mime_tag
    text notes
    text expires_at
    bool is_folder
    bool is_active
    int created_by FK
    text created_at
    text last_accessed_at
  }
  SERVICE_REQUESTS {
    int id PK
    text token UK "public tracking token"
    int customer_id FK "nullable"
    int service_id FK
    text name
    text phone
    text message
    text status "NEW|CONTACTED|CONVERTED|CLOSED"
    text ip
    text device_hash
    text created_at
  }
  IP_RULES {
    int id PK
    text type "WHITELIST|BLOCK"
    text ip_or_cidr
    text reason
    text expires_at "null = permanent"
    int created_by FK
    bool is_active
    text created_at
  }
  DEVICE_BLOCKS {
    int id PK
    text device_hash
    text reason
    text expires_at
    int created_by FK
    bool is_active
    text created_at
  }
  AUDIT_LOGS {
    int id PK
    int actor_user_id FK "nullable"
    text actor_label
    text action "login.success|ip.block|settings.update|..."
    text entity_type
    text entity_id
    text ip
    text device_hash
    text user_agent
    text geo
    text meta_json
    text created_at
  }
  LOGIN_ATTEMPTS {
    int id PK
    text identifier
    text ip
    bool success
    text reason
    text created_at
  }
  RATE_LIMITS {
    text key PK
    int count
    text window_start
  }
```

Notes:
- `SHOP_SETTINGS` is a key/value store. Non-secret values are plain text (shop name, phone, theme, maintenance mode, Google enabled, Google client ID, redirect URI). Secret values (`google_client_secret`) are AES-256-GCM ciphertext with `is_secret=1`.
- Google OAuth falls back to env (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`) only when the DB row is missing.
- `CUSTOMERS.code` is a human reference like `CS-2026-0001`; `SERVICE_REQUESTS.token` is a random 12-char token for public status tracking.
- Timestamps are ISO-8601 UTC text.

## 5. RBAC matrix

Roles are fixed. Permissions are checked server-side in every route handler and server action (`requirePermission`).

| Permission | SUPER_ADMIN | MANAGER | OPERATOR | VIEWER | CUSTOMER |
|---|:---:|:---:|:---:|:---:|:---:|
| `services:read` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `services:write` | ✓ | ✓ | – | – | – |
| `customers:read` | ✓ | ✓ | ✓ | ✓ | own only |
| `customers:write` | ✓ | ✓ | ✓ | – | – |
| `files:manage` (vault links) | ✓ | ✓ | ✓ | – | – |
| `requests:read` | ✓ | ✓ | ✓ | ✓ | own only |
| `requests:write` | ✓ | ✓ | ✓ | – | – |
| `users:manage` | ✓ | – | – | – | – |
| `settings:manage` (shop) | ✓ | – | – | – | – |
| `security:manage` (IP/device rules, user block) | ✓ | ✓ (except SUPER_ADMIN targets) | – | – | – |
| `audit:read` | ✓ | ✓ | – | – | – |
| `backup:manage` | ✓ | – | – | – | – |

Rules:
- Super Admin cannot be blocked, suspended, or demoted by anyone (including another Super Admin) if it would leave zero active Super Admins.
- At least one active `SUPER_ADMIN` must always exist (DB guard in the user update transaction).
- `CUSTOMER` role (Google login) sees only its own linked customer record and requests. It has no admin access.
- Google-login users are created as `CUSTOMER` only; they can never self-assign a staff role.

## 6. Authentication design

### 6.1 Credentials login
1. `POST /api/auth/login` with `{ identifier, password }` (identifier = username or email).
2. Look up user (case-insensitive). If inactive → `account_disabled` (audit log).
3. Check IP/device rules first (see §7). Blocked → 403 with reason, audit log.
4. Rate limit: max 8 failed attempts per identifier+IP in 15 minutes → 429.
5. `bcrypt.compare`. On failure increment `failed_attempts`, write `login_attempts`, generic error.
6. On success reset counters, create session, set cookie `shop_session`:
   `HttpOnly; Secure (in production); SameSite=Lax; Path=/; Max-Age=7d`.
7. If `must_change_password=1` (seeded `admin`), redirect to `/account/password` until changed. UI shows a persistent warning banner.
8. Seed account: `admin` / `Admin@123`, email `admin@computershop.smartprozen.com`; both `admin` and that email work for login.

### 6.2 Google OAuth (DB-configurable)
- Settings (DB): `google_enabled`, `google_client_id`, `google_client_secret` (encrypted), `google_redirect_uri` (default `https://computershop.smartprozen.com/api/auth/google/callback`).
- `GET /api/auth/google/start`: if disabled → 404. Create `state` (random 32 bytes) + PKCE `code_verifier`, store in `oauth_states` (10 min TTL, bound to an HttpOnly cookie), redirect to `https://accounts.google.com/o/oauth2/v2/auth?client_id=...&redirect_uri=...&response_type=code&scope=openid email profile&state=...&code_challenge=...&code_challenge_method=S256`.
- `GET /api/auth/google/callback`: validate state cookie + DB row, exchange code at `https://oauth2.googleapis.com/token`, read ID token claims from the token response (verify `aud`, `iss`, `exp`; use `jose` JWKS verification), find or create user.
  - Existing user matched by `google_sub` or verified email (only if `email_verified=true`) → link `google_sub`, require `is_active=1`.
  - New user → create `CUSTOMER` role. No self-elevation.
  - Apply IP/device rules and audit log as with credentials login.
- Admin page `/admin/settings/auth`: toggle, client ID, client secret (write-only, shows "•••• saved"), redirect URI with copy button, "Test connection" button which calls Google's `https://oauth2.googleapis.com/token` with an intentionally invalid grant? No — test only checks that client ID/secret are present and performs a discovery fetch of `https://accounts.google.com/.well-known/openid-configuration` plus a client-credentials-free check: report "configured / not verified with Google". A real verification requires a user consent round trip; the test marks `last_test_at` and `last_test_ok`.

### 6.3 CSRF
- Every state-changing request (`POST/PUT/PATCH/DELETE`) from the browser must send header `x-csrf-token` equal to a random token stored in a non-HttpOnly cookie `csrf_token` (double-submit). Server compares with `crypto.timingSafeEqual`. Login endpoint also requires it (token issued on `GET /api/auth/csrf` or embedded in page).
- Server-to-server calls (backup script) use `Authorization: Bearer <API_TOKEN>` only for `/api/health` (read-only).

## 7. Security engine

### 7.1 Request context capture
`lib/security.ts` builds `RequestContext` for every request that reaches a route handler:
- **IP**: first value of `x-forwarded-for` only when `TRUST_PROXY=1`; else take the right-most public IP from `x-forwarded-for` (added by our own reverse proxy), fallback `x-real-ip`, fallback socket address. Reject malformed IPs. Never trust `cf-connecting-ip` unless `TRUST_CF=1`.
- **User-Agent**: raw string, truncated to 512 chars.
- **Device hash**: `sha256(ua + "|" + accept-language + "|" + accept-encoding + "|" + client-hint headers + "|" + ip_class)` where `ip_class` is the /24 (IPv4) or /64 (IPv6). Client also sends a `device_fp` value derived from stable browser traits; both are stored. Not a strong identity factor, used for blocking/analytics only.
- **Geo**: if `GEOIP_ENDPOINT` is set (e.g. `https://ipwho.is/{ip}` or `http://ip-api.com/json/{ip}`), fetch with 1.2 s timeout, cache in memory for 24 h, store `{country, region, city, isp}` JSON. On any failure store `null` and continue. Private IPs skip lookup. Geo lookup runs only on auth actions, block events, and audit-worthy writes — never on every page view.

### 7.2 Rule evaluation (order)
1. If client IP matches an active `WHITELIST` entry → mark `trusted`; skip BLOCK rules for that IP (enforcement bypass), still log.
2. Else if IP matches active `BLOCK` entry (exact or CIDR, not expired) → 403 `blocked`.
3. Else if `device_hash` matches active `DEVICE_BLOCKS` → 403 `blocked`.
4. User-level block: `users.is_active=0` → login refused, all sessions revoked, `/api/auth/session` returns 401.
5. Maintenance mode: storefront shows maintenance page; `/admin` and `/login` remain reachable for staff.

Safety locks:
- Whitelist supports `127.0.0.1`, `::1`; an admin cannot block their own current IP if it would be the only way they have access? Simpler rule: the request IP of the acting SUPER_ADMIN is auto-added to the whitelist when they create an IP block that covers their own IP; UI warns.
- `127.0.0.1` and `::1` are implicitly whitelisted (local health checks).
- CIDR parsing: IPv4 and IPv6 via `ipaddr.js`. Max prefix block `/8` (IPv4) to avoid accidental global lockout; UI warns for blocks larger than /16.

### 7.3 Enforcement points
- `middleware.ts` (edge): security headers (CSP, X-Frame-Options, Referrer-Policy, X-Content-Type-Options, Permissions-Policy), auth cookie presence check for `/admin` and redirect to `/login?next=...`. Full rule checks happen in Node route handlers and `layout.tsx` server guards because `better-sqlite3` cannot run on edge. The middleware never makes authorization decisions beyond "has cookie".
- Every admin page's server component calls `requireSession()` + `requirePermission()`.
- Every API handler calls `withAuth(permission, handler)`.
- Public write endpoints (`/api/requests`, login, google start) run rule checks + rate limits.

### 7.4 Audit log
Events written with actor, IP, device hash, geo, User-Agent, meta JSON:
`login.success`, `login.failure`, `login.blocked`, `logout`, `password.change`, `user.create/update/disable/enable`, `role.change`, `session.revoke`, `ip.whitelist.add/remove`, `ip.block.add/remove`, `device.block.add/remove`, `settings.update`, `oauth.settings.update`, `oauth.login`, `customer.create/update/delete`, `vault.link.create/update/delete/access`, `service.update`, `backup.export/import`, `request.create/update`.
Audit log is append-only (no update/delete API). Admin UI has filters (action, actor, IP, date) and CSV export.

## 8. Customer CRM & file/folder link vault

- Customer status pipeline: `PENDING → PROCESSING → COMPLETED → DELIVERED` (free transitions, logged in `activity_log`).
- Vault links: URL validated with Zod (`https://` only, or `http://` for local/cloud links; block `javascript:`, `data:`, `file:`). Optional expiry date; expired links show as "expired" but stay for history. Copy-link and open-in-new-tab in the UI. Every open is logged as `vault.link.access` (server redirect endpoint `/api/vault/links/[id]/open` logs then 302s, so clicks are auditable without exposing the DB).
- Category tags: `drive`, `onedrive`, `dropbox`, `local`, `cloud`, `other`. `is_folder` flag. `mime_tag` free text (e.g. `pdf`, `jpg`, `folder`).
- Global vault search and customer filters by status, service, assignee, date.
- No raw binary uploads to SQLite. Optional later: link reachability check (HEAD request, 3 s timeout) — not in v1.

## 9. Portability & white-label

- All branding in `SHOP_SETTINGS`: `shop_name`, `shop_tagline`, `shop_phone`, `shop_address`, `shop_logo_url`, `theme_accent`, `currency`, `legal_disclaimer`, `maintenance_mode`.
- DB path: `DATA_DIR` env (default `./data`), file `app.sqlite`. `DB_PATH` overrides.
- Backup: `/admin/settings/backup` → download consistent SQLite snapshot (`VACUUM INTO`), export JSON settings/services, import JSON settings. Script `scripts/backup.sh` for cron.
- No shop-specific code constants outside the seed defaults.

## 10. cPanel deployment design

- **Subdomain**: `computershop.smartprozen.com`, document root e.g. `/home/<user>/computershop.smartprozen.com` (Passenger app root can be `/home/<user>/apps/computershop`).
- **Node app**: cPanel "Setup Node.js App" (Passenger) → Application root, Application URL `https://computershop.smartprozen.com`, startup file `server.js` (tiny wrapper that starts Next with `PORT` from Passenger), Node 20+.
- **Persistent data**: `DATA_DIR=/home/<user>/computershop-data` outside the app root (not web-reachable, survives redeploys).
- **Env vars** (cPanel UI or `.env` not in git): `ENCRYPTION_KEY`, `AUTH_SECRET` (optional extra pepper), `DATA_DIR`, `TRUST_PROXY=1`, `GEOIP_ENDPOINT`, `GOOGLE_CLIENT_ID/SECRET` (fallback), `API_TOKEN`, `CPANEL_HOST`, `CPANEL_USER`, `CPANEL_TOKEN` (or `CPANEL_AUTH`).
- **Provisioning script** `scripts/cpanel-provision.sh` uses cPanel UAPI (server-side only):
  - `SubDomain::addsubdomain` (domain, rootdir, dirprefix) — idempotent (check `SubDomain::listsubdomains` first).
  - `SSL::install_ssl` not needed if AutoSSL: `SSL::is_autossl_check_enabled` / `SSL::run_autossl_check`.
  - `Nodejs::`-related modules vary by cPanel build; fallback to `.htaccess` Passenger directives + `cloudlinux-selector` (if available) documented in the deployment guide.
  - `Mysql`/`Postgres` not needed (SQLite).
- **Smoke tests**: `GET /api/health` → 200 JSON `{ ok, db, version }`; `GET /` → 200 with shop name; `GET /login` → 200; `GET /admin` → 307 to `/login`.
- **Blocker noted in Phase 1**: env has `CPANEL_AUTH` (32-char token) only. `CPANEL_HOST` and `CPANEL_USER` must be confirmed before Phase 7 (assumed host `smartprozen.com` port 2083, user `smartprozen` — verify).

## 11. API surface (planned)

| Method & path | Permission | Purpose |
|---|---|---|
| `GET /api/health` | public | healthcheck |
| `GET /api/auth/csrf` | public | issue CSRF cookie |
| `POST /api/auth/login` | public | credentials login |
| `POST /api/auth/logout` | session | revoke session |
| `GET /api/auth/session` | session | current user + permissions |
| `POST /api/auth/password` | session | change own password |
| `GET /api/auth/google/start` | public | start OAuth |
| `GET /api/auth/google/callback` | public | OAuth callback |
| `GET/POST /api/services`, `PATCH /api/services/[id]` | read / `services:write` | catalog admin |
| `GET /api/services/public` | public | storefront search |
| `POST /api/requests` | public (rate-limited) | inquiry / token request |
| `GET/POST /api/customers`, `GET/PATCH/DELETE /api/customers/[id]` | `customers:*` | CRM |
| `GET/POST /api/customers/[id]/links`, `PATCH/DELETE /api/links/[id]` | `files:manage` | vault |
| `GET /api/vault/links/[id]/open` | `files:manage` | audited redirect |
| `GET /api/security/overview` | `security:manage` | live stats |
| `GET/POST /api/security/ip-rules`, `DELETE /api/security/ip-rules/[id]` | `security:manage` | whitelist/block |
| `GET/POST /api/security/device-blocks`, `DELETE .../[id]` | `security:manage` | device blocks |
| `GET/POST /api/users`, `PATCH /api/users/[id]`, `POST /api/users/[id]/revoke` | `users:manage` | users, user block |
| `GET /api/audit` | `audit:read` | audit log (filters + CSV) |
| `GET/PUT /api/settings/shop` | `settings:manage` | shop settings |
| `GET/PUT /api/settings/auth` | `settings:manage` | Google OAuth settings |
| `GET /api/backup/export`, `POST /api/backup/import` | `backup:manage` | backup |

## 12. Phase map

| Phase | Deliverable | Verification |
|---|---|---|
| 1 | This doc + service rules research | docs exist, links checked |
| 2 | Next.js scaffold, schema, seed | `npm run build`, seed idempotency check, 20 services + admin in DB |
| 3 | Auth, Google OAuth DB config, RBAC | login/logout, RBAC guard checks, OAuth config save/encrypt |
| 4 | Storefront | build + preview, search, checklist, request form |
| 5 | CRM + vault | CRUD checks, link create/open log |
| 6 | Security engine | block/whitelist behavior checks |
| 7 | cPanel provisioning + smoke tests | healthcheck, live HTTP status, deployment guide |

## 13. Service rules source

See `docs/services-rules.md` for the 20 services, official portals, checklists, and fee verification flags gathered on 2026-12-29. Every fee not explicitly confirmed is stored with `fee_verified = verify_on_portal` and shown in the UI as "অফিসিয়াল পোর্টালে যাচাই করুন".
