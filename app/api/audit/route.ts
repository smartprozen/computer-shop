import { NextResponse } from 'next/server';
import { logAudit } from '@/lib/audit';
import { can, getAuthFromRequest } from '@/lib/auth';
import { likePattern } from '@/lib/crm';
import { getDb } from '@/lib/db';
import { jsonFail, jsonOk } from '@/lib/http';
import { getRequestContext } from '@/lib/security';

export const dynamic = 'force-dynamic';

function csvCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(req: Request) {
  const db = getDb();
  const auth = getAuthFromRequest(req, db);
  if (!auth) return jsonFail('Not signed in.', 401);
  if (!can(auth, 'audit:read')) return jsonFail('Forbidden.', 403);

  const url = new URL(req.url);
  const action = (url.searchParams.get('action') ?? '').trim().slice(0, 100);
  const actor = (url.searchParams.get('actor') ?? '').trim().slice(0, 100);
  const ip = (url.searchParams.get('ip') ?? '').trim().slice(0, 80);
  const fromRaw = (url.searchParams.get('from') ?? '').trim();
  const toRaw = (url.searchParams.get('to') ?? '').trim();
  const format = url.searchParams.get('format') ?? '';
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? 100) || 100, 1), 1000);
  const offset = Math.max(Number(url.searchParams.get('offset') ?? 0) || 0, 0);

  const where: string[] = [];
  const params: unknown[] = [];
  if (action) {
    where.push("action LIKE ? ESCAPE '\\'");
    params.push(likePattern(action));
  }
  if (actor) {
    where.push("actor_label LIKE ? ESCAPE '\\'");
    params.push(likePattern(actor));
  }
  if (ip) {
    where.push('ip = ?');
    params.push(ip);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(fromRaw)) {
    where.push('created_at >= ?');
    params.push(`${fromRaw}T00:00:00.000Z`);
  } else if (fromRaw && !Number.isNaN(Date.parse(fromRaw))) {
    where.push('created_at >= ?');
    params.push(new Date(fromRaw).toISOString());
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(toRaw)) {
    where.push('created_at <= ?');
    params.push(`${toRaw}T23:59:59.999Z`);
  } else if (toRaw && !Number.isNaN(Date.parse(toRaw))) {
    where.push('created_at <= ?');
    params.push(new Date(toRaw).toISOString());
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  if (format === 'csv') {
    const rows = db
      .prepare(
        `SELECT id, created_at, actor_label, action, entity_type, entity_id, ip, device_hash, geo, user_agent, meta_json
         FROM audit_logs ${whereSql} ORDER BY id DESC LIMIT 5000`
      )
      .all(...params) as Record<string, unknown>[];
    logAudit(db, getRequestContext(req), {
      actorUserId: auth.user.id,
      actorLabel: auth.user.username,
      action: 'audit.export',
      entityType: 'audit_log',
      meta: { filters: { action, actor, ip, from: fromRaw, to: toRaw }, rows: rows.length },
    });
    const header = ['id', 'created_at', 'actor', 'action', 'entity_type', 'entity_id', 'ip', 'device_hash', 'geo', 'user_agent', 'meta_json'];
    const lines = [header.join(',')];
    for (const r of rows) {
      lines.push(
        [
          r.id,
          r.created_at,
          r.actor_label,
          r.action,
          r.entity_type,
          r.entity_id,
          r.ip,
          r.device_hash,
          r.geo,
          r.user_agent,
          r.meta_json,
        ]
          .map(csvCell)
          .join(',')
      );
    }
    return new NextResponse('\uFEFF' + lines.join('\r\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="audit-log-${new Date().toISOString().slice(0, 10)}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  const total = (db.prepare(`SELECT COUNT(*) AS c FROM audit_logs ${whereSql}`).get(...params) as { c: number }).c;
  const rows = db
    .prepare(`SELECT * FROM audit_logs ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, offset);
  return jsonOk({ ok: true, rows, total, limit, offset });
}
