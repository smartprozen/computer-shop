import { getDb, getDbPath } from '@/lib/db';
import { jsonOk } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const db = getDb();
    const row = db.prepare('SELECT COUNT(*) AS c FROM services').get() as { c: number };
    const journal = db.pragma('journal_mode', { simple: true }) as string;
    return jsonOk({
      ok: true,
      service: 'computer-shop',
      db: { path: getDbPath(), journal_mode: journal, services: row.c },
      time: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[health] failed', err);
    return jsonOk({ ok: false, error: 'health check failed' }, { status: 500 });
  }
}
