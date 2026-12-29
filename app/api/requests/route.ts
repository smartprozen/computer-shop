import { z } from 'zod';
import { logAudit } from '@/lib/audit';
import { verifyCsrf } from '@/lib/auth';
import { getDb, randomToken } from '@/lib/db';
import { jsonFail, readJson } from '@/lib/http';
import { checkRateLimit, evaluateSecurity, getRequestContext } from '@/lib/security';
import { NextResponse } from 'next/server';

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

export async function POST(req: Request) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed. Reload the page and try again.', 403);

  const db = getDb();
  const ctx = getRequestContext(req);

  const decision = evaluateSecurity(db, ctx);
  if (decision.blocked) {
    logAudit(db, ctx, { action: 'request.blocked', meta: { kind: decision.kind, ruleId: decision.ruleId } });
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
