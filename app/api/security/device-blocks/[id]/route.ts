import { z } from 'zod';
import { logAudit } from '@/lib/audit';
import { can, getAuthFromRequest, verifyCsrf } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { jsonFail, jsonOk, readJson } from '@/lib/http';
import { getRequestContext } from '@/lib/security';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

const patchSchema = z.object({ isActive: z.boolean() });

export async function PATCH(req: Request, { params }: Params) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed.', 403);
  const { id: rawId } = await params;
  if (!/^\d+$/.test(rawId)) return jsonFail('Invalid block id.', 400);
  const id = Number(rawId);
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'security:manage')) return jsonFail('Forbidden.', 403);

  const block = db.prepare('SELECT * FROM device_blocks WHERE id = ?').get(id) as
    | { id: number; device_hash: string; is_active: number }
    | undefined;
  if (!block) return jsonFail('ডিভাইস ব্লক পাওয়া যায়নি। / Device block not found.', 404);

  const parsed = patchSchema.safeParse(await readJson(req));
  if (!parsed.success) return jsonFail('Invalid input', 400, { code: 'invalid_input' });

  db.prepare('UPDATE device_blocks SET is_active = ? WHERE id = ?').run(parsed.data.isActive ? 1 : 0, id);
  logAudit(db, getRequestContext(req), {
    actorUserId: auth.user.id,
    actorLabel: auth.user.username,
    action: parsed.data.isActive ? 'device.block.add' : 'device.block.remove',
    entityType: 'device_block',
    entityId: id,
    meta: { reactivated: parsed.data.isActive },
  });
  return jsonOk({ ok: true });
}

export async function DELETE(req: Request, { params }: Params) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed.', 403);
  const { id: rawId } = await params;
  if (!/^\d+$/.test(rawId)) return jsonFail('Invalid block id.', 400);
  const id = Number(rawId);
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'security:manage')) return jsonFail('Forbidden.', 403);

  const block = db.prepare('SELECT * FROM device_blocks WHERE id = ?').get(id) as
    | { id: number; device_hash: string; is_active: number }
    | undefined;
  if (!block) return jsonFail('ডিভাইস ব্লক পাওয়া যায়নি। / Device block not found.', 404);
  if (block.is_active !== 1) return jsonOk({ ok: true, alreadyInactive: true });

  db.prepare('UPDATE device_blocks SET is_active = 0 WHERE id = ?').run(id);
  logAudit(db, getRequestContext(req), {
    actorUserId: auth.user.id,
    actorLabel: auth.user.username,
    action: 'device.block.remove',
    entityType: 'device_block',
    entityId: id,
    meta: { deviceHash: block.device_hash.slice(0, 16) + '…' },
  });
  return jsonOk({ ok: true });
}
