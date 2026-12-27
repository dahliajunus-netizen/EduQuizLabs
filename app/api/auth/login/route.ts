import { NextRequest, NextResponse } from 'next/server';
import { csrfResponse } from '@/lib/server/csrf';
import { setAuthCookies } from '@/lib/server/auth-cookies';
import { supabaseDb } from '@/lib/server/supabase';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

const supabaseAdminKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

/** Shared key/window counter (same RPC as signup). Fails open so a limiter outage never locks everyone out. */
async function withinLimit(key: string, limit: number, windowSeconds: number) {
  if (!supabaseUrl || !supabaseAdminKey) return true;
  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/consume_signup_rate_limit`, {
      method: 'POST',
      headers: { apikey: supabaseAdminKey, Authorization: `Bearer ${supabaseAdminKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_key: key, p_limit: limit, p_window_seconds: windowSeconds }),
      cache: 'no-store',
    });
    if (!response.ok) return true;
    return (await response.json().catch(() => true)) !== false;
  } catch {
    return true;
  }
}

function clientIp(request: NextRequest) {
  const forwarded = request.headers.get('x-forwarded-for');
  return (forwarded ? forwarded.split(',')[0] : request.headers.get('x-real-ip') || 'unknown').trim().slice(0, 100);
}

export async function POST(request: NextRequest) {
  const blocked = csrfResponse(request);
  if (blocked) return blocked;
  try {
    if (!supabaseUrl || !supabaseAnonKey) {
      return NextResponse.json({ error: 'Supabase configuration is missing.' }, { status: 500 });
    }

    const contentLength = Number(request.headers.get('content-length') || 0);
    if (contentLength > 8_192) {
      return NextResponse.json({ error: 'Request is too large.' }, { status: 413 });
    }

    const body = await request.json();
    const email = String(body?.email ?? '').trim().toLowerCase();
    const password = String(body?.password ?? '');

    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password are required.' }, { status: 400 });
    }
    if (email.length > 254 || password.length > 128) {
      return NextResponse.json({ error: 'Invalid login information.' }, { status: 400 });
    }

    // Slow down password guessing: per network address and per account.
    if (!(await withinLimit(`login-ip:${clientIp(request)}`, 30, 900)) || !(await withinLimit(`login-email:${email}`, 10, 900))) {
      return NextResponse.json({ error: 'Too many sign-in attempts. Please wait 15 minutes and try again.' }, { status: 429 });
    }

    const authResponse = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: supabaseAnonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
      cache: 'no-store',
    });
    const authData = await authResponse.json().catch(() => ({}));

    if (!authResponse.ok || !authData?.access_token || !authData?.user?.id) {
      if (authResponse.status === 429) return NextResponse.json({ error: 'Too many attempts. Please wait before signing in again.' }, { status: 429 });
      if (authResponse.status >= 500) return NextResponse.json({ error: 'Sign-in is temporarily unavailable. Please try again later.' }, { status: 503 });
      const message = String(authData?.error_description || authData?.message || authData?.msg || '').trim();
      const lower = message.toLowerCase();
      if (lower.includes('email not confirmed') || lower.includes('confirm your email')) {
        return NextResponse.json({ error: 'Please confirm your email before signing in.' }, { status: 401 });
      }
      return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
    }

    const userId = String(authData.user.id);
    // Read the profile with the server key: signed-in users get no direct table access.
    const rows = await supabaseDb(`users?id=eq.${encodeURIComponent(userId)}&select=id,full_name,email,role&limit=1`).catch(() => []);
    const profile = Array.isArray(rows) ? rows[0] : null;

    if (!profile) {
      console.error('[Login API] Auth succeeded but public.users profile was not found.');
      return NextResponse.json({ error: 'Your profile could not be loaded. Please try again.' }, { status: 500 });
    }

    const role = String(profile.role || 'student').trim().toLowerCase();
    const validRole = role === 'teacher' || role === 'student' || role === 'parent' ? role : 'student';

    const response = NextResponse.json({
      user: {
        id: userId,
        user_id: userId,
        student_id: validRole === 'student' ? userId : undefined,
        fullName: profile.full_name || authData.user.user_metadata?.full_name || 'User',
        email: profile.email || authData.user.email || email,
        role: validRole,
      },
    });

    setAuthCookies(response, String(authData.access_token), String(authData.refresh_token || ''));
    return response;
  } catch (error) {
    console.error('[Login API] Unexpected error:', error);
    return NextResponse.json({ error: 'Unable to connect to the authentication service.' }, { status: 500 });
  }
}
