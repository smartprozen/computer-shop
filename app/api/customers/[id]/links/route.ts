import { z } from 'zod';
import { logAudit } from '@/lib/audit';
import { can, getAuthFromRequest, verifyCsrf } from '@/lib/auth';
import { LINK_CATEGORIES, linkState, logActivity, normalizeExpiry, normalizeLinkUrl, type VaultLinkRow } from '@/lib/crm';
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

const linkSchema = z.object({
  label: z.string().trim().min(1, 'লেবেল দিন।').max(150, 'লেবেল অনেক বড়।'),
  url: z.string().trim().min(1, 'লিংক দিন।').max(2000),
  category: z.enum(LINK_CATEGORIES).optional().default('other'),
  mimeTag: z.string().trim().max(40).optional().default(''),
  notes: z.string().trim().max(1000).optional().default(''),
  expiresAt: z.union([z.string().max(40), z.null()]).optional(),
  isFolder: z.boolean().optional().default(false),
});

export async function GET(req: Request, { params }: Params) {
  const { id: rawId } = await params;
  const id = parseId(rawId);
  if (!id) return jsonFail('Invalid customer id.', 400);
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'files:manage')) return jsonFail('Forbidden.', 403);

  const customer = db.prepare('SELECT id FROM customers WHERE id = ?').get(id);
  if (!customer) return jsonFail('গ্রাহক পাওয়া যায়নি। / Customer not found.', 404);

  const links = (db.prepare('SELECT * FROM vault_links WHERE customer_id = ? ORDER BY id DESC').all(id) as VaultLinkRow[]).map(
    (l) => ({ ...l, state: linkState(l) })
  );
  return jsonOk({ ok: true, links });
}

export async function POST(req: Request, { params }: Params) {
  if (!verifyCsrf(req)) return jsonFail('CSRF check failed.', 403);
  const { id: rawId } = await params;
  const id = parseId(rawId);
  if (!id) return jsonFail('Invalid customer id.', 400);
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'files:manage')) return jsonFail('Forbidden.', 403);

  const customer = db.prepare('SELECT id, code FROM customers WHERE id = ?').get(id) as
    | { id: number; code: string }
    | undefined;
  if (!customer) return jsonFail('গ্রাহক পাওয়া যায়নি। / Customer not found.', 404);

  const parsed = linkSchema.safeParse(await readJson(req));
  if (!parsed.success) {
    return jsonFail(parsed.error.issues[0]?.message ?? 'Invalid input', 400, { code: 'invalid_input' });
  }
  const body = parsed.data;

  const url = normalizeLinkUrl(body.url);
  if (!url) {
    return jsonFail('শুধু http:// বা https:// লিংক অনুমোদিত। / Only http or https links are allowed.', 400, {
      code: 'invalid_url',
    });
  }
  const expiry = normalizeExpiry(body.expiresAt);
  if (!expiry.ok) return jsonFail('মেয়াদ শেষের তারিখ সঠিক নয়। / Invalid expiry date.', 400, { code: 'invalid_expiry' });

  const info = db
    .prepare(
      `INSERT INTO vault_links (customer_id, label, url, category, mime_tag, notes, expires_at, is_folder, is_active, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    )
    .run(id, body.label, url, body.category, body.mimeTag, body.notes, expiry.value, body.isFolder ? 1 : 0, auth.user.id);
  const linkId = Number(info.lastInsertRowid);

  logActivity(db, id, auth.user.id, 'link.add', `লিংক যোগ: ${body.label}`);
  logAudit(db, getRequestContext(req), {
    actorUserId: auth.user.id,
    actorLabel: auth.user.username,
    action: 'vault.link.create',
    entityType: 'vault_link',
    entityId: linkId,
    meta: { customerId: id, customerCode: customer.code, category: body.category, isFolder: body.isFolder },
  });

  const link = db.prepare('SELECT * FROM vault_links WHERE id = ?').get(linkId) as VaultLinkRow;
  return jsonOk({ ok: true, id: linkId, link: { ...link, state: linkState(link) } }, { status: 201 });
}
