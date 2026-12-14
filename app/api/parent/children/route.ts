import { NextRequest, NextResponse } from 'next/server';
import { requireParent } from '@/lib/server/auth';
import { csrfResponse } from '@/lib/server/csrf';
import { serverConfigOk, supabaseDb, supabaseRpc } from '@/lib/server/supabase';
import { childOverview, cleanParentCode, linkedStudentIds } from '@/lib/server/parent';

const MAX_CHILDREN = 10;

/** GET: overview (classes and scores) for every child linked to this parent. */
export async function GET(request: NextRequest) {
  try {
    if (!serverConfigOk()) return NextResponse.json({ error: 'Server configuration is missing.' }, { status: 500 });
    const user = await requireParent(request);
    if (!user) return NextResponse.json({ error: 'This needs a parent account, but this browser is signed in to a different account. Sign out and sign in as the parent (use a private window to stay signed in as the student too).' }, { status: 401 });
    const ids = await linkedStudentIds(user.id);
    const children = await Promise.all(ids.map((id) => childOverview(id)));
    return NextResponse.json({ children }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[Parent API] GET failed:', error);
    return NextResponse.json({ error: 'Could not load your children.' }, { status: 500 });
  }
}

/** POST { code }: link a child using the code from the child's Settings page. */
export async function POST(request: NextRequest) {
  const blocked = csrfResponse(request);
  if (blocked) return blocked;
  try {
    if (!serverConfigOk()) return NextResponse.json({ error: 'Server configuration is missing.' }, { status: 500 });
    const user = await requireParent(request);
    if (!user) return NextResponse.json({ error: 'This needs a parent account, but this browser is signed in to a different account. Sign out and sign in as the parent (use a private window to stay signed in as the student too).' }, { status: 401 });

    // Reuse the password limiter so codes cannot be guessed by brute force.
    let limited = false;
    try {
      limited = Boolean(await supabaseRpc('check_assessment_password_rate_limit', { p_rate_key: `parent-link:${user.id}`, p_max_attempts: 10, p_window_seconds: 600 }));
    } catch (error) {
      console.error('[Parent API] Rate limiter failed closed:', error);
      return NextResponse.json({ error: 'Linking is temporarily unavailable. Please try again shortly.' }, { status: 503 });
    }
    if (limited) return NextResponse.json({ error: 'Too many attempts. Please wait 10 minutes and try again.' }, { status: 429 });

    const body = await request.json().catch(() => ({}));
    const code = cleanParentCode(body?.code);
    if (code.length !== 8) return NextResponse.json({ error: 'Enter the 8-character code from your child\'s Settings page.' }, { status: 400 });

    const rows = await supabaseDb(`parent_link_codes?code=eq.${encodeURIComponent(code)}&select=student_id&limit=1`);
    const studentId = Array.isArray(rows) ? String(rows[0]?.student_id || '') : '';
    if (!studentId) return NextResponse.json({ error: 'That code was not found. Check it with your child.' }, { status: 404 });

    const existing = await linkedStudentIds(user.id);
    if (existing.includes(studentId)) return NextResponse.json({ error: 'This child is already linked to your account.' }, { status: 409 });
    if (existing.length >= MAX_CHILDREN) return NextResponse.json({ error: `You can link up to ${MAX_CHILDREN} children.` }, { status: 409 });

    await supabaseDb('parent_students', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ parent_id: user.id, student_id: studentId }),
    });
    return NextResponse.json({ ok: true, child: await childOverview(studentId) }, { status: 201 });
  } catch (error) {
    console.error('[Parent API] POST failed:', error);
    return NextResponse.json({ error: 'Could not link this child.' }, { status: 500 });
  }
}

/** DELETE ?studentId=...: unlink a child. */
export async function DELETE(request: NextRequest) {
  const blocked = csrfResponse(request);
  if (blocked) return blocked;
  try {
    if (!serverConfigOk()) return NextResponse.json({ error: 'Server configuration is missing.' }, { status: 500 });
    const user = await requireParent(request);
    if (!user) return NextResponse.json({ error: 'This needs a parent account, but this browser is signed in to a different account. Sign out and sign in as the parent (use a private window to stay signed in as the student too).' }, { status: 401 });
    const studentId = String(request.nextUrl.searchParams.get('studentId') || '').trim();
    if (!studentId) return NextResponse.json({ error: 'studentId is required.' }, { status: 400 });
    await supabaseDb(`parent_students?parent_id=eq.${encodeURIComponent(user.id)}&student_id=eq.${encodeURIComponent(studentId)}`, { method: 'DELETE' });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[Parent API] DELETE failed:', error);
    return NextResponse.json({ error: 'Could not unlink this child.' }, { status: 500 });
  }
}
