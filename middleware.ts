import { NextResponse, type NextRequest } from 'next/server';

const SESSION_COOKIE = 'shop_session';

function addSecurityHeaders(res: NextResponse): void {
  const csp = [
    "default-src 'self'",
    // Next.js inline bootstrap scripts require 'unsafe-inline'; dev mode also needs 'unsafe-eval'.
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    'font-src \'self\' https://fonts.gstatic.com data:',
    "img-src 'self' data: blob: https:",
    "connect-src 'self' https://accounts.google.com https://oauth2.googleapis.com",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');

  res.headers.set('Content-Security-Policy', csp);
  res.headers.set('X-Frame-Options', 'DENY');
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Admin pages need a session cookie. Real authorization happens in server components and APIs.
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    const token = req.cookies.get(SESSION_COOKIE)?.value;
    if (!token) {
      const base = process.env.APP_URL || req.nextUrl.origin;
      const url = new URL(`/login?next=${encodeURIComponent(pathname)}`, base);
      const redirectRes = NextResponse.redirect(url);
      addSecurityHeaders(redirectRes);
      return redirectRes;
    }
  }

  const res = NextResponse.next();
  addSecurityHeaders(res);
  return res;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
