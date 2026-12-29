import { NextResponse } from 'next/server';
import { getAuthFromRequest } from '@/lib/auth';
import { permissionsFor } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = getAuthFromRequest(req);
  if (!auth) {
    return NextResponse.json({ ok: false, authenticated: false }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }
  return NextResponse.json(
    {
      ok: true,
      authenticated: true,
      user: {
        id: auth.user.id,
        username: auth.user.username,
        email: auth.user.email,
        fullName: auth.user.full_name,
        role: auth.user.role,
        mustChangePassword: auth.user.must_change_password === 1,
        authProvider: auth.user.auth_provider,
      },
      permissions: permissionsFor(auth.user.role),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
