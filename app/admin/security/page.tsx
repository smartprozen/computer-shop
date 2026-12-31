import { headers as nextHeaders } from 'next/headers';
import { requirePageAuth } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { contextFromHeaders, evaluateSecurity } from '@/lib/security';
import SecurityManager, { type DeviceBlockItem, type IpRuleItem } from './SecurityManager';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'নিরাপত্তা — অ্যাডমিন' };

export default async function SecurityPage() {
  const auth = await requirePageAuth('security:manage', { nextPath: '/admin/security' });
  const db = getDb();
  const now = new Date().toISOString();

  const rules = db
    .prepare(
      `SELECT r.*, u.username AS created_by_username,
              CASE WHEN r.is_active = 0 THEN 'inactive'
                   WHEN r.expires_at IS NOT NULL AND r.expires_at <= ? THEN 'expired'
                   ELSE 'active' END AS state
       FROM ip_rules r LEFT JOIN users u ON u.id = r.created_by
       ORDER BY r.id DESC LIMIT 500`
    )
    .all(now) as IpRuleItem[];
  const blocks = db
    .prepare(
      `SELECT b.*, u.username AS created_by_username,
              CASE WHEN b.is_active = 0 THEN 'inactive'
                   WHEN b.expires_at IS NOT NULL AND b.expires_at <= ? THEN 'expired'
                   ELSE 'active' END AS state
       FROM device_blocks b LEFT JOIN users u ON u.id = b.created_by
       ORDER BY b.id DESC LIMIT 500`
    )
    .all(now) as DeviceBlockItem[];

  const c = (sql: string, ...params: unknown[]) => (db.prepare(sql).get(...params) as { c: number }).c;
  const stats = {
    activeIpBlocks: c("SELECT COUNT(*) AS c FROM ip_rules WHERE type = 'BLOCK' AND is_active = 1 AND (expires_at IS NULL OR expires_at > ?)", now),
    activeWhitelists: c("SELECT COUNT(*) AS c FROM ip_rules WHERE type = 'WHITELIST' AND is_active = 1 AND (expires_at IS NULL OR expires_at > ?)", now),
    activeDeviceBlocks: c('SELECT COUNT(*) AS c FROM device_blocks WHERE is_active = 1 AND (expires_at IS NULL OR expires_at > ?)', now),
    activeSessions: c('SELECT COUNT(*) AS c FROM sessions WHERE revoked_at IS NULL AND expires_at > ?', now),
    disabledUsers: c('SELECT COUNT(*) AS c FROM users WHERE is_active = 0'),
    failedLogins24h: c('SELECT COUNT(*) AS c FROM login_attempts WHERE success = 0 AND created_at > ?', new Date(Date.now() - 86400000).toISOString()),
  };
  const blockedEvents = db
    .prepare(
      `SELECT id, actor_label, action, ip, geo, meta_json, created_at FROM audit_logs
       WHERE action IN ('login.blocked', 'request.blocked', 'login.rate_limited') ORDER BY id DESC LIMIT 15`
    )
    .all() as { id: number; actor_label: string; action: string; ip: string; geo: string; meta_json: string; created_at: string }[];

  const live = await nextHeaders();
  const headerCopy = new Headers();
  live.forEach((value, key) => headerCopy.set(key, value));
  const ctx = contextFromHeaders(headerCopy);
  const requestIp = ctx.ip;
  const current = evaluateSecurity(db, ctx);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-base-content">নিরাপত্তা ইঞ্জিন / Security</h1>
        <p className="mt-1 text-sm text-base-content/60">
          IP হোয়াইটলিস্ট ও ব্লক, ডিভাইস ব্লক, লাইভ পরিসংখ্যান। হোয়াইটলিস্ট থাকলে সেই IP ব্লক নিয়ম এড়িয়ে যাবে। 127.0.0.1 সর্বদা অনুমোদিত।
        </p>
      </div>
      <SecurityManager
        initialRules={rules}
        initialBlocks={blocks}
        stats={stats}
        currentIp={requestIp}
        currentTrusted={current.trusted}
        blockedEvents={blockedEvents}
      />
    </div>
  );
}
