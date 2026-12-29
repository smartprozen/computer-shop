import { z } from 'zod';
import { logAudit } from '@/lib/audit';
import { can, getAuthFromRequest, verifyCsrf } from '@/lib/auth';
import { normalizeExpiry } from '@/lib/crm';
import { getDb } from '@/lib/db';
import { jsonFail, jsonOk, readJson } from '@/lib/http';
import { getRequestContext } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'security:manage')) return jsonFail('Forbidden.', 403);

  const now = new Date().toISOString();
  const blocks = db
    .prepare(
      `SELECT b.*, u.username AS created_by_username,
              CASE WHEN b.is_active = 0 THEN 'inactive'
                   WHEN b.expires_at IS NOT NULL AND b.expires_at <= ? THEN 'expired'
                   ELSE 'active' END AS state
       FROM device_blocks b LEFT JOIN users u ON u.id = b.created_by
       ORDER BY b.id DESC LIMIT 500`
    )
    .all(now);
  return jsonOk({ ok: true, blocks });
}

const createSchema = z.object({
  deviceHash: z
    .string()
    .trim()
    .regex(/^[a-fA-F0-9]{16,128}$/, 'ডিভাইস হ্যাশ ১৬–১২৮ অক্ষরের hex হতে হবে। / Device hash must be 16–128 hex characters.'),
  reason: z.string().trim().max(200).optional().default(''),
  expiresAt: z.union([z.string().max(40), z.null()]).optional(),
});

export async function POST(req: Request) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed.', 403);
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'security:manage')) return jsonFail('Forbidden.', 403);

  const parsed = createSchema.safeParse(await readJson(req));
  if (!parsed.success) {
    return jsonFail(parsed.error.issues[0]?.message ?? 'Invalid input', 400, { code: 'invalid_input' });
  }
  const body = parsed.data;
  const expiry = normalizeExpiry(body.expiresAt);
  if (!expiry.ok) return jsonFail('মেয়াদ শেষের তারিখ সঠিক নয়। / Invalid expiry date.', 400, { code: 'invalid_expiry' });

  const hash = body.deviceHash.toLowerCase();
  const info = db
    .prepare('INSERT INTO device_blocks (device_hash, reason, expires_at, created_by, is_active) VALUES (?, ?, ?, ?, 1)')
    .run(hash, body.reason, expiry.value, auth.user.id);
  const id = Number(info.lastInsertRowid);

  const ctx = getRequestContext(req);
  logAudit(db, ctx, {
    actorUserId: auth.user.id,
    actorLabel: auth.user.username,
    action: 'device.block.add',
    entityType: 'device_block',
    entityId: id,
    meta: { deviceHash: hash.slice(0, 16) + '…', reason: body.reason, expiresAt: expiry.value },
  });

  const block = db.prepare('SELECT * FROM device_blocks WHERE id = ?').get(id);
  return jsonOk({ ok: true, block }, { status: 201 });
}
