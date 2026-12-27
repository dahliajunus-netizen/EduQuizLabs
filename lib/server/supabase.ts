import { NextRequest } from 'next/server';
import { createHash } from 'crypto';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
// Use the privileged server key for server-side PostgREST requests. Keep the legacy secret-key fallback for compatibility.
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';

export function serverConfigOk() {
  return Boolean(supabaseUrl && publishableKey && serviceKey);
}

// Every API call used to ask Supabase Auth who the user is. Pages fire several
// calls at once, so remember a verified token briefly (per server instance).
// Logout clears the cookie, so a cached entry is never used after sign-out.
const USER_CACHE_MS = 30_000;
const USER_CACHE_MAX = 1000;
const userCache = new Map<string, { user: any; expires: number }>();

export async function authenticatedUser(request: NextRequest) {
  if (!supabaseUrl || !publishableKey) return null;

  const accessToken = request.cookies.get('eduquiz_access_token')?.value || '';
  if (!accessToken) return null;

  const cacheKey = createHash('sha256').update(accessToken).digest('hex');
  const cached = userCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) return cached.user;
  if (cached) userCache.delete(cacheKey);

  const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: publishableKey, Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  });
  if (response.ok) {
    const user = await response.json();
    if (userCache.size >= USER_CACHE_MAX) userCache.delete(userCache.keys().next().value as string);
    if (user?.id) userCache.set(cacheKey, { user, expires: Date.now() + USER_CACHE_MS });
    return user;
  }

  // Expired access tokens are refreshed once per request in middleware.ts, which
  // also stores the rotated tokens. Refreshing here as well would use up the
  // single-use refresh token without saving its replacement.
  return null;
}

async function databaseRequest(path: string, init: RequestInit) {
  if (!supabaseUrl || !serviceKey) throw new Error('Server database configuration is missing.');
  const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      ...(init.headers || {}),
    },
    cache: 'no-store',
  });
  const text = await response.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!response.ok) throw new Error(text || `Supabase request failed (${response.status}).`);
  return { data, range: response.headers.get('content-range') };
}

export async function supabaseDb(path: string, init: RequestInit = {}) {
  const { data } = await databaseRequest(path, init);
  return data;
}

// Exact counts let batched class reads detect project-specific PostgREST row caps.
export async function classRows(path: string) {
  const { data, range } = await databaseRequest(path, { headers: { Prefer: 'count=exact' } });
  const rows = Array.isArray(data) ? data : [];
  const count = range?.match(/\/(\d+)$/)?.[1];
  return { rows, total: count === undefined ? null : Number(count) };
}

export async function supabaseRpc(name: string, args: Record<string, unknown>) {
  return supabaseDb(`rpc/${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
}
