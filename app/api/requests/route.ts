import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logAudit } from '@/lib/audit';
import { can, getAuthFromRequest, verifyCsrf } from '@/lib/auth';
import { likePattern } from '@/lib/crm';
import { getDb, randomToken } from '@/lib/db';
import { lookupGeo } from '@/lib/geo';
import { jsonFail, jsonOk, readJson } from '@/lib/http';
import { checkRateLimit, evaluateSecurity, getRequestContext } from '@/lib/security';

export const dynamic = 'force-dynamic';

const schema = z.object({
  name: z.string().trim().min(2, 'নাম কমপক্ষে ২ অক্ষরের হতে হবে।').max(100, 'নাম অনেক বড়।'),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{6,20}$/, 'সঠিক মোবাইল নম্বর দিন।'),
  email: z.union([z.literal(''), z.string().trim().email('সঠিক ইমেইল দিন।').max(120)]).optional().default(''),
  serviceSlug: z.string().trim().max(100).optional().default(''),
  message: z.string().trim().max(1000, 'বার্তা ১০০০ অক্ষরের মধ্যে হতে হবে।').optional().default(''),
});

const RATE_LIMIT = 5;
const RATE_WINDOW_SECONDS = 10 * 60;

/** Public request submission (rate-limited, CSRF-protected). */
export async function POST(req: Request) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed. Reload the page and try again.', 403);

  const db = getDb();
  const ctx = getRequestContext(req);

  const decision = evaluateSecurity(db, ctx);
  if (decision.blocked) {
    const geo = await lookupGeo(ctx.ip);
    logAudit(db, ctx, { action: 'request.blocked', geo, meta: { kind: decision.kind, ruleId: decision.ruleId } });
    return jsonFail('Access blocked by security rules.', 403, { code: 'blocked' });
  }

  const rl = checkRateLimit(db, `rl:req:${ctx.ip}`, RATE_LIMIT, RATE_WINDOW_SECONDS);
  if (!rl.allowed) {
    return jsonFail('অনেক বেশি আবেদন পাঠানো হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন। / Too many requests. Try again later.', 429, {
      code: 'rate_limited',
      retryAfterSeconds: rl.retryAfterSeconds,
    });
  }

  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) {
    return jsonFail(parsed.error.issues[0]?.message ?? 'Invalid input', 400, { code: 'invalid_input' });
  }
  const { name, phone, email, serviceSlug, message } = parsed.data;

  let serviceId: number | null = null;
  if (serviceSlug) {
    const svc = db.prepare('SELECT id FROM services WHERE slug = ? AND is_active = 1').get(serviceSlug) as { id: number } | undefined;
    if (!svc) return jsonFail('নির্বাচিত সেবা পাওয়া যায়নি। / Selected service was not found.', 400, { code: 'invalid_service' });
    serviceId = svc.id;
  }

  const token = randomToken(9);
  const info = db
    .prepare(
      `INSERT INTO service_requests (token, service_id, name, phone, email, message, status, ip, device_hash, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, 'NEW', ?, ?, ?)`
    )
    .run(token, serviceId, name, phone, email || '', message || '', ctx.ip, ctx.deviceHash, ctx.userAgent);

  logAudit(db, ctx, {
    action: 'request.create',
    entityType: 'service_request',
    entityId: Number(info.lastInsertRowid),
    meta: { serviceSlug: serviceSlug || null },
  });

  return NextResponse.json(
    { ok: true, token, trackUrl: `/track?token=${encodeURIComponent(token)}` },
    { status: 201, headers: { 'Cache-Control': 'no-store' } }
  );
}

/** Admin list of service requests. CUSTOMER role sees only requests that match their email. */
export async function GET(req: Request) {
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'requests:read')) return jsonFail('Forbidden.', 403);

  const url = new URL(req.url);
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
  const status = url.searchParams.get('status') ?? '';
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? 100) || 100, 1), 300);

  const where: string[] = [];
  const params: unknown[] = [];
  if (auth.user.role === 'CUSTOMER') {
    where.push('r.email = ? COLLATE NOCASE');
    params.push(auth.user.email ?? '');
  }
  if (q) {
    where.push(
      "(r.name LIKE ? ESCAPE '\\' OR r.phone LIKE ? ESCAPE '\\' OR r.token LIKE ? ESCAPE '\\' OR r.message LIKE ? ESCAPE '\\')"
    );
    const p = likePattern(q);
    params.push(p, p, p, p);
  }
  if (status && ['NEW', 'CONTACTED', 'CONVERTED', 'CLOSED'].includes(status)) {
    where.push('r.status = ?');
    params.push(status);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT r.*, s.name_bn AS service_bn, s.name_en AS service_en
       FROM service_requests r LEFT JOIN services s ON s.id = r.service_id
       ${whereSql}
       ORDER BY r.id DESC LIMIT ?`
    )
    .all(...params, limit);

  return jsonOk({ ok: true, requests: rows, count: rows.length });
}
