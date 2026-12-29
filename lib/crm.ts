import type Database from 'better-sqlite3';
import { nowIso } from './db';

export const CUSTOMER_STATUSES = ['PENDING', 'PROCESSING', 'COMPLETED', 'DELIVERED'] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

export const CUSTOMER_STATUS_LABELS: Record<CustomerStatus, string> = {
  PENDING: 'অপেক্ষমাণ / Pending',
  PROCESSING: 'চলমান / Processing',
  COMPLETED: 'সম্পন্ন / Completed',
  DELIVERED: 'ডেলিভারি হয়েছে / Delivered',
};

export const LINK_CATEGORIES = ['drive', 'onedrive', 'dropbox', 'local', 'cloud', 'other'] as const;
export type LinkCategory = (typeof LINK_CATEGORIES)[number];

export const LINK_CATEGORY_LABELS: Record<LinkCategory, string> = {
  drive: 'Google Drive',
  onedrive: 'OneDrive',
  dropbox: 'Dropbox',
  local: 'লোকাল / Local',
  cloud: 'ক্লাউড / Cloud',
  other: 'অন্যান্য / Other',
};

export const REQUEST_STATUSES = ['NEW', 'CONTACTED', 'CONVERTED', 'CLOSED'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  NEW: 'নতুন / New',
  CONTACTED: 'যোগাযোগ হয়েছে / Contacted',
  CONVERTED: 'কাজ গৃহীত / Converted',
  CLOSED: 'বন্ধ / Closed',
};

export type CustomerRow = {
  id: number;
  code: string;
  name: string;
  phone: string;
  alt_phone: string;
  id_ref_type: 'NID' | 'BRC' | 'PASSPORT' | 'NONE';
  id_ref_number: string;
  email: string;
  address: string;
  service_id: number | null;
  status: CustomerStatus;
  priority: 'normal' | 'urgent';
  fee_charged: number;
  notes: string;
  assigned_to: number | null;
  created_by: number | null;
  user_id: number | null;
  created_at: string;
  updated_at: string;
};

export type VaultLinkRow = {
  id: number;
  customer_id: number;
  label: string;
  url: string;
  category: LinkCategory;
  mime_tag: string;
  notes: string;
  expires_at: string | null;
  is_folder: number;
  is_active: number;
  created_by: number | null;
  created_at: string;
  last_accessed_at: string | null;
};

/** Generate the next human reference like CS-2026-0001. Call inside a transaction. */
export function nextCustomerCode(db: Database.Database): string {
  const year = new Date().getUTCFullYear();
  const prefix = `CS-${year}-`;
  const rows = db.prepare('SELECT code FROM customers WHERE code LIKE ?').all(`${prefix}%`) as { code: string }[];
  let max = 0;
  for (const row of rows) {
    const n = Number(row.code.slice(prefix.length));
    if (Number.isInteger(n) && n > max) max = n;
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

export function logActivity(
  db: Database.Database,
  customerId: number,
  actorUserId: number | null,
  action: string,
  detail = ''
): void {
  db.prepare('INSERT INTO activity_log (customer_id, actor_user_id, action, detail) VALUES (?, ?, ?, ?)').run(
    customerId,
    actorUserId,
    action,
    detail
  );
}

/** Normalize an optional expiry input (empty → null, date-only → 23:59:59 UTC). */
export function normalizeExpiry(input: unknown): { ok: boolean; value: string | null } {
  if (input === undefined || input === null) return { ok: true, value: null };
  if (typeof input !== 'string') return { ok: false, value: null };
  const raw = input.trim();
  if (!raw) return { ok: true, value: null };
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T23:59:59.000Z` : raw;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return { ok: false, value: null };
  return { ok: true, value: new Date(ms).toISOString() };
}

/** Allow only http(s) links. Blocks javascript:, data:, file: and other schemes. */
export function normalizeLinkUrl(input: string): string | null {
  const raw = input.trim();
  if (!raw || raw.length > 2000) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function isLinkExpired(link: Pick<VaultLinkRow, 'expires_at'>): boolean {
  return Boolean(link.expires_at && Date.parse(link.expires_at) <= Date.now());
}

export function linkState(link: Pick<VaultLinkRow, 'is_active' | 'expires_at'>): 'active' | 'expired' | 'inactive' {
  if (link.is_active !== 1) return 'inactive';
  if (isLinkExpired(link)) return 'expired';
  return 'active';
}

/** Escape a value for a LIKE pattern used with ESCAPE '\'. */
export function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, '\\$&')}%`;
}

export { nowIso };
