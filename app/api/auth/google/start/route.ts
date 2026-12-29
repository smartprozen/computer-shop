import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { appBaseUrl, useSecureCookies } from '@/lib/http';
import { OAUTH_STATE_COOKIE, OAUTH_STATE_TTL_MINUTES, beginGoogleOAuth, googleConfigUsable, safeRedirectPath } from '@/lib/oauth';
import { getGoogleConfig } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const base = appBaseUrl(req);
  const url = new URL(req.url);
  const redirectTo = safeRedirectPath(url.searchParams.get('next'), '/');
  const db = getDb();
  const config = getGoogleConfig(db);

  if (!googleConfigUsable(config)) {
    return NextResponse.redirect(`${base}/login?error=google_unavailable`, { status: 302 });
  }

  try {
    const { url: authUrl, state } = beginGoogleOAuth(db, config, redirectTo);
    const res = NextResponse.redirect(authUrl, { status: 302 });
    res.cookies.set(OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: useSecureCookies(),
      path: '/api/auth/google',
      maxAge: OAUTH_STATE_TTL_MINUTES * 60,
    });
    res.headers.set('Cache-Control', 'no-store');
    return res;
  } catch (err) {
    console.error('[oauth] start failed', err);
    return NextResponse.redirect(`${base}/login?error=google_start_failed`, { status: 302 });
  }
}
