import net from 'node:net';
import { normalizeIp } from './security';

type GeoCacheEntry = { at: number; value: string };
type GlobalWithGeo = typeof globalThis & { __shopGeoCache?: Map<string, GeoCacheEntry> };
const g = globalThis as GlobalWithGeo;

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 1500;

function cache(): Map<string, GeoCacheEntry> {
  if (!g.__shopGeoCache) g.__shopGeoCache = new Map();
  return g.__shopGeoCache;
}

function isPrivateIp(ip: string): boolean {
  const norm = normalizeIp(ip);
  if (!norm) return true;
  if (norm === '127.0.0.1' || norm === '::1' || norm === '0.0.0.0') return true;
  const family = net.isIP(norm);
  if (family === 4) {
    const [a, b] = norm.split('.').map(Number);
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  const lower = norm.toLowerCase();
  if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) return true;
  return false;
}

const REGION_NAMES: Record<string, string> = {
  BD: 'Bangladesh',
  IN: 'India',
  US: 'United States',
  GB: 'United Kingdom',
  SG: 'Singapore',
  AE: 'United Arab Emirates',
  MY: 'Malaysia',
  SA: 'Saudi Arabia',
  CA: 'Canada',
  AU: 'Australia',
};

function extractGeo(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const d = data as Record<string, any>;
  // ipwho.is shape
  if (d.success === false || d.status === 'fail') return '';
  const countryCode = String(d.country_code ?? d.countryCode ?? '').toUpperCase();
  const country = String(d.country ?? '').trim() || REGION_NAMES[countryCode] || '';
  const region = String(d.region ?? d.regionName ?? '').trim();
  const city = String(d.city ?? '').trim();
  const parts = [city, region, country].filter(Boolean);
  // Avoid repeating the same value (e.g. city == region).
  const unique: string[] = [];
  for (const p of parts) if (!unique.includes(p)) unique.push(p);
  return unique.join(', ').slice(0, 120);
}

/**
 * Look up coarse geolocation for an IP using GEOIP_ENDPOINT (with {ip} placeholder).
 * Returns '' when not configured, for private IPs, or on any failure.
 * Results (including failures) are cached in memory for 24 hours.
 */
export async function lookupGeo(ip: string): Promise<string> {
  const endpoint = (process.env.GEOIP_ENDPOINT ?? '').trim();
  if (!endpoint) return '';
  const norm = normalizeIp(ip);
  if (!norm || isPrivateIp(norm)) return '';

  const store = cache();
  const hit = store.get(norm);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;

  let value = '';
  try {
    const url = endpoint.includes('{ip}') ? endpoint.replace('{ip}', encodeURIComponent(norm)) : `${endpoint}${encodeURIComponent(norm)}`;
    const res = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { Accept: 'application/json', 'User-Agent': 'computer-shop/1.0' },
    });
    if (res.ok) {
      const text = await res.text();
      try {
        value = extractGeo(JSON.parse(text));
      } catch {
        value = '';
      }
    }
  } catch {
    value = '';
  }

  // Keep the cache bounded.
  if (store.size > 500) {
    const first = store.keys().next().value;
    if (first !== undefined) store.delete(first);
  }
  store.set(norm, { at: Date.now(), value });
  return value;
}
