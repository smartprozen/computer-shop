'use client';

/** Client-side helper: fetch the CSRF token (HttpOnly cookie is set by the API). */
export async function getCsrfToken(): Promise<string> {
  const res = await fetch('/api/auth/csrf', { credentials: 'same-origin', cache: 'no-store' });
  const data = (await res.json()) as { token?: string };
  return data.token ?? '';
}

export type ApiResult<T> = {
  ok: boolean;
  status: number;
  data: (T & { error?: string; code?: string; message?: string }) | null;
};

/** JSON fetch that adds the CSRF header for mutating requests. */
export async function apiFetch<T = unknown>(
  url: string,
  opts: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown } = {}
): Promise<ApiResult<T>> {
  const method = opts.method ?? 'GET';
  const headers: Record<string, string> = { Accept: 'application/json' };
  let body: string | undefined;
  if (method !== 'GET') {
    headers['Content-Type'] = 'application/json';
    headers['x-csrf-token'] = await getCsrfToken();
    body = JSON.stringify(opts.body ?? {});
  }
  try {
    const res = await fetch(url, { method, headers, body, credentials: 'same-origin', cache: 'no-store' });
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    return { ok: res.ok, status: res.status, data: data as ApiResult<T>['data'] };
  } catch {
    return { ok: false, status: 0, data: { error: 'Network error. Check your connection and try again.' } as ApiResult<T>['data'] };
  }
}
