import crypto from 'node:crypto';
import net from 'node:net';
import ipaddr from 'ipaddr.js';
import type Database from 'better-sqlite3';

export type RequestContext = {
  ip: string;
  userAgent: string;
  deviceHash: string;
  headers: Headers;
};

export type SecurityDecision = {
  blocked: boolean;
  trusted: boolean;
  kind: 'ip' | 'device' | null;
  reason: string;
  ruleId: number | null;
};

export function isLoopback(ip: string): boolean {
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

export function normalizeIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let ip = raw.trim();
  if (!ip) return null;
  // Strip surrounding quotes
  if ((ip.startsWith('"') && ip.endsWith('"')) || (ip.startsWith("'") && ip.endsWith("'"))) {
    ip = ip.slice(1, -1).trim();
  }
  if (ip.startsWith('[')) {
    const end = ip.indexOf(']');
    if (end === -1) return null;
    ip = ip.slice(1, end);
  } else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ip)) {
    ip = ip.slice(0, ip.lastIndexOf(':'));
  }
  // Remove zone id (fe80::1%eth0)
  const zone = ip.indexOf('%');
  if (zone !== -1) ip = ip.slice(0, zone);
  const lower = ip.toLowerCase();
  if (lower.startsWith('::ffff:') && net.isIP(ip.slice(7)) === 4) {
    ip = ip.slice(7);
  }
  return net.isIP(ip) ? ip : null;
}

/**
 * Extract the client IP safely.
 * - TRUST_CF=1: use cf-connecting-ip (only behind Cloudflare).
 * - TRUST_PROXY=1: first valid x-forwarded-for entry is the client.
 * - Otherwise: right-most x-forwarded-for entry (our own proxy), then x-real-ip.
 * - Fallback 127.0.0.1 when no headers exist (direct local request).
 */
export function getClientIp(headers: Headers): string {
  if (process.env.TRUST_CF === '1') {
    const cf = normalizeIp(headers.get('cf-connecting-ip'));
    if (cf) return cf;
  }
  const xff = headers.get('x-forwarded-for');
  if (xff) {
    const parts = xff
      .split(',')
      .map((p) => normalizeIp(p))
      .filter((p): p is string => p !== null);
    if (parts.length > 0) {
      return process.env.TRUST_PROXY === '1' ? parts[0] : parts[parts.length - 1];
    }
  }
  const real = normalizeIp(headers.get('x-real-ip'));
  if (real) return real;
  return '127.0.0.1';
}

/** Coarse IP class used to make the device fingerprint stable within a local network. */
export function ipClass(ip: string): string {
  const norm = normalizeIp(ip);
  if (!norm) return 'unknown';
  if (net.isIP(norm) === 4) {
    const p = norm.split('.');
    return `${p[0]}.${p[1]}.${p[2]}.0/24`;
  }
  try {
    const parsed = ipaddr.parse(norm);
    const parts = parsed.toNormalizedString().split(':');
    return `${parts.slice(0, 4).join(':')}::/64`;
  } catch {
    return 'unknown';
  }
}

/**
 * Device fingerprint hash: stable browser traits + optional client fingerprint + IP class.
 * This is a signal for blocking/analytics, not an authentication factor.
 */
export function computeDeviceHash(headers: Headers, ip: string): string {
  const parts = [
    headers.get('user-agent') ?? '',
    headers.get('accept-language') ?? '',
    headers.get('accept-encoding') ?? '',
    headers.get('sec-ch-ua') ?? '',
    headers.get('sec-ch-ua-platform') ?? '',
    headers.get('sec-ch-ua-mobile') ?? '',
    headers.get('x-device-fp') ?? '',
    ipClass(ip),
  ];
  return crypto.createHash('sha256').update(parts.join('|')).digest('hex');
}

export function getRequestContext(req: Request): RequestContext {
  const headers = req.headers;
  const ip = getClientIp(headers);
  const userAgent = (headers.get('user-agent') ?? '').slice(0, 512);
  return { ip, userAgent, deviceHash: computeDeviceHash(headers, ip), headers };
}

export function contextFromHeaders(headers: Headers): RequestContext {
  const ip = getClientIp(headers);
  return {
    ip,
    userAgent: (headers.get('user-agent') ?? '').slice(0, 512),
    deviceHash: computeDeviceHash(headers, ip),
    headers,
  };
}

/** Validate an exact IP or CIDR entry for ip_rules. Returns normalized value or null. */
export function normalizeIpRule(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  if (value.includes('/')) {
    const [ipPart, bitsPart] = value.split('/');
    if (bitsPart === undefined || !/^\d{1,3}$/.test(bitsPart)) return null;
    const ip = normalizeIp(ipPart);
    if (!ip) return null;
    const kind = net.isIP(ip) === 4 ? 'ipv4' : 'ipv6';
    const max = kind === 'ipv4' ? 32 : 128;
    const bits = Number(bitsPart);
    if (bits < 0 || bits > max) return null;
    try {
      const [addr, b] = ipaddr.parseCIDR(`${ip}/${bits}`);
      return `${addr.toNormalizedString()}/${b}`;
    } catch {
      return null;
    }
  }
  return normalizeIp(value);
}

export function matchIp(ip: string, rule: string): boolean {
  const normIp = normalizeIp(ip);
  if (!normIp) return false;
  const r = rule.trim();
  if (r.includes('/')) {
    try {
      const [addr, bits] = ipaddr.parseCIDR(r);
      const parsed = ipaddr.parse(normIp);
      if (parsed.kind() !== addr.kind()) return false;
      return parsed.match(addr, bits);
    } catch {
      return false;
    }
  }
  const normRule = normalizeIp(r);
  return normRule !== null && normRule === normIp;
}

type IpRuleRow = { id: number; type: 'WHITELIST' | 'BLOCK'; ip_or_cidr: string; reason: string; expires_at: string | null };
type DeviceBlockRow = { id: number; reason: string };

/**
 * Evaluate IP whitelist, IP block and device block rules.
 * Order: whitelist (bypass IP blocks) → IP block → device block.
 */
export function evaluateSecurity(db: Database.Database, ctx: RequestContext): SecurityDecision {
  const now = new Date().toISOString();
  const allow: SecurityDecision = { blocked: false, trusted: false, kind: null, reason: '', ruleId: null };

  if (isLoopback(ctx.ip)) {
    return { ...allow, trusted: true };
  }

  const activeRules = db
    .prepare("SELECT id, type, ip_or_cidr, reason, expires_at FROM ip_rules WHERE is_active = 1 AND (expires_at IS NULL OR expires_at > ?)")
    .all(now) as IpRuleRow[];

  for (const rule of activeRules) {
    if (rule.type === 'WHITELIST' && matchIp(ctx.ip, rule.ip_or_cidr)) {
      return { ...allow, trusted: true, reason: rule.reason };
    }
  }

  for (const rule of activeRules) {
    if (rule.type === 'BLOCK' && matchIp(ctx.ip, rule.ip_or_cidr)) {
      return {
        blocked: true,
        trusted: false,
        kind: 'ip',
        reason: rule.reason || 'IP is blocked',
        ruleId: rule.id,
      };
    }
  }

  const deviceBlock = db
    .prepare(
      "SELECT id, reason FROM device_blocks WHERE device_hash = ? AND is_active = 1 AND (expires_at IS NULL OR expires_at > ?) ORDER BY id DESC LIMIT 1"
    )
    .get(ctx.deviceHash, now) as DeviceBlockRow | undefined;

  if (deviceBlock) {
    return {
      blocked: true,
      trusted: false,
      kind: 'device',
      reason: deviceBlock.reason || 'Device is blocked',
      ruleId: deviceBlock.id,
    };
  }

  return allow;
}

/** Fixed-window rate limiter backed by SQLite. */
export function checkRateLimit(
  db: Database.Database,
  key: string,
  limit: number,
  windowSeconds: number
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const now = Date.now();
  const row = db.prepare('SELECT count, window_start FROM rate_limits WHERE key = ?').get(key) as
    | { count: number; window_start: string }
    | undefined;
  if (!row) {
    db.prepare('INSERT INTO rate_limits (key, count, window_start) VALUES (?, 1, ?)').run(key, new Date(now).toISOString());
    return { allowed: true, remaining: limit - 1, retryAfterSeconds: 0 };
  }
  const start = Date.parse(row.window_start);
  const elapsed = now - start;
  if (Number.isNaN(start) || elapsed >= windowSeconds * 1000) {
    db.prepare('UPDATE rate_limits SET count = 1, window_start = ? WHERE key = ?').run(new Date(now).toISOString(), key);
    return { allowed: true, remaining: limit - 1, retryAfterSeconds: 0 };
  }
  if (row.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((windowSeconds * 1000 - elapsed) / 1000)),
    };
  }
  db.prepare('UPDATE rate_limits SET count = count + 1 WHERE key = ?').run(key);
  return { allowed: true, remaining: limit - row.count - 1, retryAfterSeconds: 0 };
}
