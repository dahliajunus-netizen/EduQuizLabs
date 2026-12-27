import { NextRequest, NextResponse } from 'next/server';
import { csrfResponse } from '@/lib/server/csrf';
import { supabaseRpc } from '@/lib/server/supabase';
import { authMailRequest } from '@/lib/server/account-mail';

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(request: NextRequest) {
  const blocked = csrfResponse(request);
  if (blocked) return blocked;
  if (process.env.NEXT_PUBLIC_EMAIL_CODES !== 'true') return fail('Contact support for account help.', 503);
  if (Number(request.headers.get('content-length')) > 4096) return fail('Request too large.', 413);

  const body = await request.json().catch(() => null);
  const email = String(body?.email ?? '')
    .trim()
    .toLowerCase();
  const type = body?.type;
  if (type !== 'recovery' && type !== 'signup') return fail('Choose an account action.');
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return fail('Enter a valid email address.');
  const verifying = body.action === 'verify';
  if (!verifying && body.action !== 'send') return fail('Choose an account action.');
  const code = String(body.code ?? '').trim();
  const password = String(body.password ?? '');
  if (verifying && !/^\d{6,10}$/.test(code)) return fail('Enter the code from your email.');
  if (verifying && type === 'recovery' && (password.length < 8 || password.length > 128)) {
    return fail('Use a password with 8 to 128 characters.');
  }

  try {
    const ip = (request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown')
      .split(',')[0]
      .trim()
      .slice(0, 100);
    const allowed = async (target: string, limit: number) =>
      (await supabaseRpc('consume_signup_rate_limit', {
        p_key: 'account-help:' + body.action + ':' + target,
        p_limit: limit,
        p_window_seconds: 900,
      })) === true;
    if (!(await allowed('ip:' + ip, 20)) || !(await allowed('email:' + email, verifying ? 6 : 3))) {
      return fail('Too many requests. Please wait 15 minutes.', 429);
    }
    if (!verifying) {
      const sent =
        type === 'recovery'
          ? await authMailRequest('recover', { email })
          : await authMailRequest('resend', { email, type });
      if (sent.status >= 500) return fail('Email delivery is unavailable. Try again later.', 503);
      // Do not reveal whether the account exists or is already confirmed.
      return NextResponse.json({ ok: true });
    }

    const result = await authMailRequest('verify', { email, token: code, type });
    const data = await result.json().catch(() => null);
    if (!result.ok || !data?.access_token || data.user?.email?.toLowerCase() !== email) {
      return fail('That code is invalid or expired. Request a new code.');
    }
    if (type === 'recovery') {
      const changed = await authMailRequest('user', { password }, data.access_token);
      if (!changed.ok)
        return fail('Could not set that password. Request a fresh code and choose a different password.');
      await authMailRequest('logout', {}, data.access_token).catch(() => {});
    }
    return NextResponse.json({ ok: true });
  } catch {
    return fail('Account help is temporarily unavailable. Try again later.', 503);
  }
}
