import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getGoogleConfig } from '@/lib/settings';
import { googleConfigUsable } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

/** Public list of enabled login providers (never returns secrets). */
export async function GET() {
  const db = getDb();
  const g = getGoogleConfig(db);
  return NextResponse.json({ ok: true, googleEnabled: googleConfigUsable(g) }, { headers: { 'Cache-Control': 'no-store' } });
}
