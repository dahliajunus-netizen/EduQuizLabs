import { NextRequest, NextResponse } from 'next/server';
import { requireTeacher, requireTeacherClassOwnership } from '@/lib/server/auth';
import { csrfResponse } from '@/lib/server/csrf';
import { serverConfigOk, supabaseDb } from '@/lib/server/supabase';
import { hashAssessmentPassword } from '@/lib/server/password';

/** GET ?testId=: the current settings for Test Maker. The password itself is hashed, so only whether one is set. */
export async function GET(request: NextRequest) {
  try {
    if (!serverConfigOk()) return NextResponse.json({ error: 'Server configuration is missing.' }, { status: 500 });
    const user = await requireTeacher(request);
    if (!user) return NextResponse.json({ error: 'Teacher authentication required.' }, { status: 401 });
    const testId = String(request.nextUrl.searchParams.get('testId') || '').trim();
    if (!testId) return NextResponse.json({ error: 'testId is required.' }, { status: 400 });
    const rows = await supabaseDb(`tests?id=eq.${encodeURIComponent(testId)}&select=id,class_code,test_password,max_attempts,allow_review,time_limit_minutes,cbt_enabled&limit=1`);
    const test = Array.isArray(rows) ? rows[0] : null;
    if (!test) return NextResponse.json({ error: 'Test not found.' }, { status: 404 });
    if (!(await requireTeacherClassOwnership(user.id, String(test.class_code || '')))) return NextResponse.json({ error: 'You are not authorized to view this test.' }, { status: 403 });
    return NextResponse.json({
      has_password: Boolean(String(test.test_password || '').trim()),
      max_attempts: test.max_attempts,
      allow_review: test.allow_review,
      time_limit_minutes: test.time_limit_minutes,
      cbt_enabled: test.cbt_enabled === true,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Failed to load test settings.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const blocked = csrfResponse(request);
  if (blocked) return blocked;
  try {
    if (!serverConfigOk()) return NextResponse.json({ error: 'Server configuration is missing.' }, { status: 500 });
    const user = await requireTeacher(request);
    if (!user) return NextResponse.json({ error: 'Teacher authentication required.' }, { status: 401 });

    const body = await request.json().catch(() => ({}));
    const { testId, title, description, dueDate, testPassword, keepPassword, maxAttempts, allowReview, timeLimitMinutes, cbtEnabled } = body || {};
    if (!testId) return NextResponse.json({ error: 'Test ID is required.' }, { status: 400 });

    const tests = await supabaseDb(`tests?id=eq.${encodeURIComponent(String(testId))}&select=id,class_code&limit=1`);
    const test = Array.isArray(tests) ? tests[0] : null;
    if (!test) return NextResponse.json({ error: 'Test not found.' }, { status: 404 });

    const classCode = String(test.class_code || '').trim();
    if (!classCode) return NextResponse.json({ error: 'This test is not linked to a class.' }, { status: 400 });
    if (!(await requireTeacherClassOwnership(user.id, classCode))) {
      return NextResponse.json({ error: 'You are not authorized to edit this test.' }, { status: 403 });
    }

    const cleanTitle = String(title ?? '').trim();
    if (!cleanTitle) return NextResponse.json({ error: 'Test title is required.' }, { status: 400 });
    const attempts = Number(maxAttempts);
    if (!Number.isInteger(attempts) || attempts < 1 || attempts > 100) return NextResponse.json({ error: 'Maximum attempts must be a whole number from 1 to 100.' }, { status: 400 });

    const hasTimeLimit = timeLimitMinutes !== null && timeLimitMinutes !== undefined && timeLimitMinutes !== '';
    const limit = hasTimeLimit ? Number(timeLimitMinutes) : null;
    if (limit !== null && (!Number.isInteger(limit) || limit < 1 || limit > 1440)) return NextResponse.json({ error: 'Time limit must be a whole number of minutes from 1 to 1440, or empty for no limit.' }, { status: 400 });

    const cleanPassword = String(testPassword ?? '').trim();
    // keepPassword: leave the stored (hashed) password as it is.
    const update: Record<string, unknown> = {
      title: cleanTitle,
      description: String(description ?? '').trim() || null,
      due_date: dueDate ? String(dueDate) : null,
      ...(keepPassword === true && !cleanPassword ? {} : { test_password: cleanPassword ? await hashAssessmentPassword(cleanPassword) : null }),
      max_attempts: attempts,
      allow_review: allowReview !== false,
      time_limit_minutes: limit,
      cbt_enabled: cbtEnabled === true,
    };
    await supabaseDb(`tests?id=eq.${encodeURIComponent(String(testId))}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(update),
    });
    const passwordSet = keepPassword === true && !cleanPassword ? undefined : Boolean(cleanPassword);
    return NextResponse.json({ ok: true, test: { id: String(testId), ...update, test_password: undefined, ...(passwordSet === undefined ? {} : { requires_password: passwordSet }) } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Failed to update test.' }, { status: 500 });
  }
}
