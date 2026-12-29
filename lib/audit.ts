import type Database from 'better-sqlite3';
import type { RequestContext } from './security';

export type AuditEntry = {
  actorUserId?: number | null;
  actorLabel?: string;
  action: string;
  entityType?: string;
  entityId?: string | number;
  meta?: Record<string, unknown>;
  geo?: string;
};

/** Append one audit row. Never pass secrets in meta. */
export function logAudit(db: Database.Database, ctx: RequestContext | null, entry: AuditEntry): void {
  try {
    db.prepare(
      `INSERT INTO audit_logs (actor_user_id, actor_label, action, entity_type, entity_id, ip, device_hash, user_agent, geo, meta_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      entry.actorUserId ?? null,
      entry.actorLabel ?? '',
      entry.action,
      entry.entityType ?? '',
      entry.entityId === undefined ? '' : String(entry.entityId),
      ctx?.ip ?? '',
      ctx?.deviceHash ?? '',
      ctx?.userAgent ?? '',
      entry.geo ?? '',
      JSON.stringify(entry.meta ?? {})
    );
  } catch (err) {
    console.error('[audit] failed to write audit log', err);
  }
}
