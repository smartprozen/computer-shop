import { z } from 'zod';
import { logAudit } from '@/lib/audit';
import { can, getAuthFromRequest, verifyCsrf } from '@/lib/auth';
import { LINK_CATEGORIES, linkState, normalizeExpiry, normalizeLinkUrl, type VaultLinkRow } from '@/lib/crm';
import { getDb } from '@/lib/db';
import { jsonFail, jsonOk, readJson } from '@/lib/http';
import { getRequestContext } from '@/lib/security';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

function parseId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

const patchSchema = z.object({
  label: z.string().trim().min(1).max(150).optional(),
  url: z.string().trim().min(1).max(2000).optional(),
  category: z.enum(LINK_CATEGORIES).optional(),
  mimeTag: z.string().trim().max(40).optional(),
  notes: z.string().trim().max(1000).optional(),
  expiresAt: z.union([z.string().max(40), z.null()]).optional(),
  isFolder: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(req: Request, { params }: Params) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed.', 403);
  const { id: rawId } = await params;
  const id = parseId(rawId);
  if (!id) return jsonFail('Invalid link id.', 400);
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'files:manage')) return jsonFail('Forbidden.', 403);

  const link = db.prepare('SELECT * FROM vault_links WHERE id = ?').get(id) as VaultLinkRow | undefined;
  if (!link) return jsonFail('লিংক পাওয়া যায়নি। / Link not found.', 404);

  const parsed = patchSchema.safeParse(await readJson(req));
  if (!parsed.success) {
    return jsonFail(parsed.error.issues[0]?.message ?? 'Invalid input', 400, { code: 'invalid_input' });
  }
  const body = parsed.data;

  let url: string | undefined;
  if (body.url !== undefined) {
    const norm = normalizeLinkUrl(body.url);
    if (!norm) {
      return jsonFail('শুধু http:// বা https:// লিংক অনুমোদিত। / Only http or https links are allowed.', 400, {
        code: 'invalid_url',
      });
    }
    url = norm;
  }

  let expiresAt: string | null | undefined;
  if (body.expiresAt !== undefined) {
    const expiry = normalizeExpiry(body.expiresAt);
    if (!expiry.ok) return jsonFail('মেয়াদ শেষের তারিখ সঠিক নয়। / Invalid expiry date.', 400, { code: 'invalid_expiry' });
    expiresAt = expiry.value;
  }

  const sets: string[] = [];
  const values: unknown[] = [];
  const changed: string[] = [];
  const push = (col: string, val: unknown, key: string) => {
    sets.push(`${col} = ?`);
    values.push(val);
    changed.push(key);
  };
  if (body.label !== undefined) push('label', body.label, 'label');
  if (url !== undefined) push('url', url, 'url');
  if (body.category !== undefined) push('category', body.category, 'category');
  if (body.mimeTag !== undefined) push('mime_tag', body.mimeTag, 'mimeTag');
  if (body.notes !== undefined) push('notes', body.notes, 'notes');
  if (expiresAt !== undefined) push('expires_at', expiresAt, 'expiresAt');
  if (body.isFolder !== undefined) push('is_folder', body.isFolder ? 1 : 0, 'isFolder');
  if (body.isActive !== undefined) push('is_active', body.isActive ? 1 : 0, 'isActive');
  if (sets.length === 0) return jsonFail('No changes sent.', 400, { code: 'no_changes' });

  db.prepare(`UPDATE vault_links SET ${sets.join(', ')} WHERE id = ?`).run(...values, id);

  logAudit(db, getRequestContext(req), {
    actorUserId: auth.user.id,
    actorLabel: auth.user.username,
    action: 'vault.link.update',
    entityType: 'vault_link',
    entityId: id,
    meta: { customerId: link.customer_id, changed },
  });

  const updated = db.prepare('SELECT * FROM vault_links WHERE id = ?').get(id) as VaultLinkRow;
  return jsonOk({ ok: true, link: { ...updated, state: linkState(updated) } });
}

export async function DELETE(req: Request, { params }: Params) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed.', 403);
  const { id: rawId } = await params;
  const id = parseId(rawId);
  if (!id) return jsonFail('Invalid link id.', 400);
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'files:manage')) return jsonFail('Forbidden.', 403);

  const link = db.prepare('SELECT * FROM vault_links WHERE id = ?').get(id) as VaultLinkRow | undefined;
  if (!link) return jsonFail('লিংক পাওয়া যায়নি। / Link not found.', 404);

  db.prepare('DELETE FROM vault_links WHERE id = ?').run(id);
  logAudit(db, getRequestContext(req), {
    actorUserId: auth.user.id,
    actorLabel: auth.user.username,
    action: 'vault.link.delete',
    entityType: 'vault_link',
    entityId: id,
    meta: { customerId: link.customer_id, label: link.label },
  });
  return jsonOk({ ok: true });
}
