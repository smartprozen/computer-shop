import { NextResponse } from 'next/server';
import { ensureCsrfToken, setCsrfCookie } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/** Issue (or return) the CSRF token. The token is returned in JSON and kept in an HttpOnly cookie. */
export async function GET(req: Request) {
  const { token, isNew } = ensureCsrfToken(req);
  const res = NextResponse.json({ ok: true, token });
  if (isNew) setCsrfCookie(res, token);
  res.headers.set('Cache-Control', 'no-store');
  return res;
}
