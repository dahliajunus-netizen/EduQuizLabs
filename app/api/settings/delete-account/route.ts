import { NextRequest, NextResponse } from 'next/server';
import { requireAuthenticatedUser, userRole } from '@/lib/server/auth';
import { csrfResponse } from '@/lib/server/csrf';
import { clearAuthCookies } from '@/lib/server/auth-cookies';
import { supabaseDb } from '@/lib/server/supabase';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '') || '';
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const q = (value: string) => encodeURIComponent(value);

/**
 * POST { password, confirm: 'DELETE' }: permanently deletes the signed-in account
 * and the personal data linked to it. Teachers must delete their classes first,
 * so students never lose a class without the teacher choosing to.
 */
export async function POST(request: NextRequest) {
  const blocked = csrfResponse(request);
  if (blocked) return blocked;
  const user = await requireAuthenticatedUser(request);
  if (!user) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  try {
    if (!supabaseUrl || !publishableKey || !serviceKey) return NextResponse.json({ error: 'Server auth configuration is missing.' }, { status: 500 });
    const body = await request.json().catch(() => ({}));
    if (body?.confirm !== 'DELETE') return NextResponse.json({ error: 'Type DELETE to confirm.' }, { status: 400 });
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!password) return NextResponse.json({ error: 'Enter your password.' }, { status: 400 });

    const verify = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: publishableKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: user.email, password }),
      cache: 'no-store',
    });
    if (!verify.ok) return NextResponse.json({ error: 'Password is incorrect.' }, { status: 400 });

    const role = await userRole(user.id);
    if (role === 'teacher') {
      const classes = await supabaseDb(`teacher_classes?teacher_id=eq.${q(user.id)}&select=code&limit=1`);
      if (Array.isArray(classes) && classes.length) {
        return NextResponse.json({ error: 'Delete your classes from the teacher dashboard first, then delete your account.' }, { status: 409 });
      }
    }

    // Personal data without cascading keys. Parent links, chat messages and
    // parent codes cascade from public.users; feedback keeps the text without the sender.
    const id = q(user.id);
    await supabaseDb(`test_attempts?student_id=eq.${id}`, { method: 'DELETE' });
    await supabaseDb(`test_submissions?student_id=eq.${id}`, { method: 'DELETE' });
    await supabaseDb(`assignment_submissions?student_id=eq.${id}`, { method: 'DELETE' });
    await supabaseDb(`student_classes?student_id=eq.${id}`, { method: 'DELETE' });
    await supabaseDb(`users?id=eq.${id}`, { method: 'DELETE' });

    const removed = await fetch(`${supabaseUrl}/auth/v1/admin/users/${q(user.id)}`, {
      method: 'DELETE',
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
      cache: 'no-store',
    });
    if (!removed.ok && removed.status !== 404) throw new Error(await removed.text());

    const response = NextResponse.json({ ok: true });
    clearAuthCookies(response);
    return response;
  } catch (error) {
    console.error('[Delete Account API] failed:', error);
    return NextResponse.json({ error: 'Could not delete the account. Nothing was signed out; please try again.' }, { status: 500 });
  }
}
