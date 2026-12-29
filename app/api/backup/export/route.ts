import { NextResponse } from 'next/server';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { logAudit } from '@/lib/audit';
import { can, getAuthFromRequest } from '@/lib/auth';
import { backupDatabase, getDb } from '@/lib/db';
import { jsonFail } from '@/lib/http';
import { getRequestContext } from '@/lib/security';

export const dynamic = 'force-dynamic';

/**
 * Export a backup.
 * - ?format=sqlite (default): consistent SQLite snapshot (VACUUM INTO) as a download.
 * - ?format=json: non-secret settings + services catalog as JSON.
 */
export async function GET(req: Request) {
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'backup:manage')) return jsonFail('Forbidden.', 403);

  const url = new URL(req.url);
  const format = (url.searchParams.get('format') ?? 'sqlite').toLowerCase();
  const ctx = getRequestContext(req);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

  if (format === 'json') {
    const settings: Record<string, string> = {};
    for (const row of db.prepare('SELECT key, value FROM shop_settings WHERE is_secret = 0 ORDER BY key').all() as {
      key: string;
      value: string;
    }[]) {
      settings[row.key] = row.value;
    }
    const services = db.prepare('SELECT * FROM services ORDER BY sort_order, id').all() as Record<string, unknown>[];
    const itemsStmt = db.prepare('SELECT * FROM service_items WHERE service_id = ? ORDER BY sort_order, id');
    const data = {
      ok: true,
      exportedAt: new Date().toISOString(),
      version: 1,
      note: 'Secret settings are never exported. Import restores non-secret settings only.',
      settings,
      services: services.map((s) => ({ ...s, items: itemsStmt.all(s.id as number) })),
    };
    logAudit(db, ctx, {
      actorUserId: auth.user.id,
      actorLabel: auth.user.username,
      action: 'backup.export',
      entityType: 'backup',
      entityId: 'json',
      meta: { format: 'json', services: services.length, settings: Object.keys(settings).length },
    });
    return new NextResponse(JSON.stringify(data, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="computer-shop-config-${stamp}.json"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  if (format !== 'sqlite') {
    return jsonFail('সমর্থিত ফরম্যাট: sqlite বা json। / Supported formats: sqlite or json.', 400);
  }

  const tmp = path.join(os.tmpdir(), `computer-shop-backup-${Date.now()}-${Math.random().toString(36).slice(2)}.sqlite`);
  try {
    backupDatabase(db, tmp);
    const buf = fs.readFileSync(tmp);
    logAudit(db, ctx, {
      actorUserId: auth.user.id,
      actorLabel: auth.user.username,
      action: 'backup.export',
      entityType: 'backup',
      entityId: 'sqlite',
      meta: { format: 'sqlite', bytes: buf.length },
    });
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.sqlite3',
        'Content-Disposition': `attachment; filename="computer-shop-db-${stamp}.sqlite"`,
        'Content-Length': String(buf.length),
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('[backup] snapshot failed', err);
    return jsonFail('ব্যাকআপ তৈরি করা যায়নি। / Could not create the backup.', 500);
  } finally {
    try {
      if (fs.existsSync(tmp)) fs.rmSync(tmp);
    } catch {
      // ignore temp cleanup errors
    }
  }
}
