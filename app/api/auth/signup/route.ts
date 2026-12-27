import { NextRequest, NextResponse } from 'next/server';
import { authMailRequest } from '@/lib/server/account-mail';
import { csrfResponse } from '@/lib/server/csrf';
import { setAuthCookies } from '@/lib/server/auth-cookies';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const supabaseAdminKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

/** Date of the Privacy Policy version a new user agrees to. Update with app/privacy/page.tsx. */
const PRIVACY_POLICY_VERSION = '2026-12-14';

async function createSession(email: string, password: string) {
  const response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: supabaseAnonKey!, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
    cache: 'no-store',
  });
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

async function consumeRateLimit(key: string, limit: number, windowSeconds = 3600) {
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/consume_signup_rate_limit`, {
    method: 'POST',
    headers: { apikey: supabaseAdminKey!, Authorization: `Bearer ${supabaseAdminKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_key: key, p_limit: limit, p_window_seconds: windowSeconds }),
    cache: 'no-store',
  });
  if (!response.ok) return false;
  return (await response.json().catch(() => false)) === true;
}

function getClientIp(request: Request) {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim().slice(0, 100);
  return (request.headers.get('x-real-ip') || 'unknown').trim().slice(0, 100);
}

function calculateExactAge(birthday: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthday);
  if (!match) return null;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const birthDate = new Date(year, month - 1, day);
  if (!Number.isFinite(birthDate.getTime()) || birthDate.getFullYear() !== year || birthDate.getMonth() !== month - 1 || birthDate.getDate() !== day) return null;
  const today = new Date();
  let age = today.getFullYear() - year;
  if (today.getMonth() < month - 1 || (today.getMonth() === month - 1 && today.getDate() < day)) age--;
  if (age < 0 || age > 120) return null;
  return age;
}

export async function POST(request: NextRequest) {
  const blocked = csrfResponse(request);
  if (blocked) return blocked;
  try {
    if (!supabaseUrl || !supabaseAnonKey) return NextResponse.json({ error: 'Supabase public environment variables are missing.' }, { status: 500 });
    if (!supabaseAdminKey) return NextResponse.json({ error: 'Supabase admin key is missing.' }, { status: 500 });
    const contentLength = Number(request.headers.get('content-length') || 0);
    if (contentLength > 16_384) return NextResponse.json({ error: 'Request is too large.' }, { status: 413 });

    const clientIp = getClientIp(request);
    if (!(await consumeRateLimit(`ip:${clientIp || 'unknown'}`, 10))) return NextResponse.json({ error: 'Too many signup attempts. Please try again later.' }, { status: 429 });

    const body = await request.json();
    const email = String(body?.email ?? '').trim().toLowerCase();
    const password = String(body?.password ?? '');
    const fullName = String(body?.full_name ?? '').trim();
    const birthday = String(body?.birthday ?? '').trim();
    const country = String(body?.country ?? '').trim();
    const role = body?.role === 'teacher' ? 'teacher' : body?.role === 'parent' ? 'parent' : 'student';

    if (!email || !password || !fullName || !birthday || !country) return NextResponse.json({ error: 'Missing required signup information.' }, { status: 400 });
    if (email.length > 254 || fullName.length > 120 || country.length > 100) return NextResponse.json({ error: 'One or more signup fields are too long.' }, { status: 400 });
    if (password.length < 8 || password.length > 128) return NextResponse.json({ error: 'Password must be between 8 and 128 characters long.' }, { status: 400 });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
    if (!(await consumeRateLimit(`email:${email}`, 5))) return NextResponse.json({ error: 'Too many signup attempts for this email. Please try again later.' }, { status: 429 });

    const age = calculateExactAge(birthday);
    if (age === null) return NextResponse.json({ error: 'Please enter a valid birthday.' }, { status: 400 });
    if (role === 'teacher' && age < 21) return NextResponse.json({ error: 'Teachers must be at least 21 years old.' }, { status: 400 });
    if (role === 'parent' && age < 18) return NextResponse.json({ error: 'Parents must be at least 18 years old.' }, { status: 400 });
    if (age < 6) return NextResponse.json({ error: 'You must be at least 6 years old to use EduQuizLabs.' }, { status: 400 });
    // Explicit, recorded consent from everyone (UU PDP Pasal 20-22).
    if (body?.privacy_consent !== true) return NextResponse.json({ error: 'You must agree to the Terms and Privacy Policy to create an account.' }, { status: 400 });
    // Children's data: every student under 18 needs a parent or guardian's agreement (UU PDP Pasal 25).
    const guardianEmail = String(body?.guardian_email ?? '').trim().toLowerCase().slice(0, 254);
    const needsGuardian = role === 'student' && age < 18;
    if (needsGuardian && (body?.guardian_consent !== true || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guardianEmail))) {
      return NextResponse.json({ error: 'A parent or guardian must agree, with their email, before a student under 18 can sign up.' }, { status: 400 });
    }
    const consentAt = new Date().toISOString();
    if (needsGuardian && guardianEmail === email) return NextResponse.json({ error: "The guardian's email must be different from the student's email." }, { status: 400 });

    const verifyEmail = process.env.NEXT_PUBLIC_EMAIL_CODES === 'true';
    const createResponse = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
      method: 'POST',
      headers: { apikey: supabaseAdminKey, Authorization: `Bearer ${supabaseAdminKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, email_confirm: !verifyEmail, user_metadata: { full_name: fullName, age, birthday, country, role, privacy_consent_at: consentAt, privacy_policy_version: PRIVACY_POLICY_VERSION, ...(needsGuardian ? { guardian_email: guardianEmail, guardian_consent_at: consentAt } : {}) } }),
      cache: 'no-store',
    });
    const createData = await createResponse.json().catch(() => ({}));

    if (!createResponse.ok || !createData?.id) {
      const message = String(createData?.msg || createData?.message || createData?.error_description || '').trim();
      const lower = message.toLowerCase();
      if (createResponse.status === 422 || lower.includes('already') || lower.includes('registered') || lower.includes('exists')) return NextResponse.json({ error: 'An account with this email already exists. Please sign in instead.' }, { status: 409 });
      console.error('[Signup API] Auth user creation failed:', createResponse.status);
      return NextResponse.json({ error: message || 'Unable to create account.' }, { status: createResponse.status || 500 });
    }

    if (verifyEmail) {
      const sent = await authMailRequest('resend', { type: 'signup', email }).catch(() => null);
      return NextResponse.json({ requiresConfirmation: true, sent: Boolean(sent?.ok) });
    }
    const tokenSession = await createSession(email, password);
    if (!tokenSession.response.ok || !tokenSession.data?.access_token || !tokenSession.data?.user?.id) {
      console.error('[Signup API] User created but session creation failed:', tokenSession.response.status);
      return NextResponse.json({ error: 'Account was created, but automatic sign-in failed. Please sign in normally.' }, { status: 500 });
    }

    const response = NextResponse.json({
      access_token: 'cookie-managed',
      user: tokenSession.data.user,
    });
    setAuthCookies(response, String(tokenSession.data.access_token), String(tokenSession.data.refresh_token || ''));
    return response;
  } catch (error) {
    console.error('[Signup API] Unexpected error:', error);
    return NextResponse.json({ error: 'Unable to connect to the authentication service.' }, { status: 500 });
  }
}
