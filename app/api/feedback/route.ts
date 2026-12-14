import { NextRequest, NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/server/auth';
import { csrfResponse } from '@/lib/server/csrf';
import { serverConfigOk, supabaseDb } from '@/lib/server/supabase';
import { linkedStudentIds } from '@/lib/server/parent';

const q = (value: string) => encodeURIComponent(value);
const CATEGORIES = new Set(['suggestion', 'bug', 'praise', 'other']);
const MAX_PER_HOUR = 5;
const FIELDS = 'id,sender_name,sender_role,recipient,class_code,category,rating,message,status,created_at';

async function profile(userId: string) {
  const rows = await supabaseDb(`users?id=eq.${q(userId)}&select=id,full_name,role&limit=1`);
  const row = Array.isArray(rows) ? rows[0] : null;
  return row ? { id: String(row.id), name: String(row.full_name || ''), role: String(row.role || '').toLowerCase() } : null;
}

/** Classes whose teacher this user may send feedback to, with the teacher's name. */
async function teacherOptions(userId: string, role: string) {
  let studentIds: string[] = [];
  if (role === 'student') studentIds = [userId];
  else if (role === 'parent') studentIds = await linkedStudentIds(userId);
  if (!studentIds.length) return [];
  const enrolled = await supabaseDb(`student_classes?student_id=in.(${studentIds.map((id) => `"${id}"`).join(',')})&select=code,class_name`);
  const codes = [...new Set((Array.isArray(enrolled) ? enrolled : []).map((r: any) => String(r.code || '').trim().toUpperCase()).filter(Boolean))];
  if (!codes.length) return [];
  const classes = await supabaseDb(`teacher_classes?code=in.(${codes.map((c) => `"${c}"`).join(',')})&select=code,class_name,teacher_id`);
  const list = Array.isArray(classes) ? classes : [];
  const teacherIds = [...new Set(list.map((c: any) => String(c.teacher_id)).filter(Boolean))];
  const teachers = teacherIds.length ? await supabaseDb(`users?id=in.(${teacherIds.map((id) => `"${id}"`).join(',')})&select=id,full_name`) : [];
  const teacherName = new Map<string, string>((Array.isArray(teachers) ? teachers : []).map((t: any) => [String(t.id), String(t.full_name || 'Teacher')]));
  return list.map((c: any) => ({ code: String(c.code), class_name: String(c.class_name || c.code), teacher_id: String(c.teacher_id), teacher_name: teacherName.get(String(c.teacher_id)) || 'Teacher' }));
}

/**
 * GET ?box=sent     my own feedback
 * GET ?box=inbox    feedback sent to me (teachers) or to the platform (admins)
 * GET ?box=options  the classes whose teacher I can write to
 */
export async function GET(request: NextRequest) {
  try {
    if (!serverConfigOk()) return NextResponse.json({ error: 'Server configuration is missing.' }, { status: 500 });
    const user = await requireAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    const me = await profile(user.id);
    if (!me) return NextResponse.json({ error: 'User profile not found.' }, { status: 403 });
    const box = request.nextUrl.searchParams.get('box') || 'sent';

    if (box === 'options') {
      return NextResponse.json({ role: me.role, canReadInbox: me.role === 'teacher' || me.role === 'admin', classes: await teacherOptions(me.id, me.role) });
    }
    if (box === 'inbox') {
      if (me.role === 'teacher') {
        const rows = await supabaseDb(`feedback?recipient=eq.teacher&teacher_id=eq.${q(me.id)}&select=${FIELDS}&order=created_at.desc&limit=200`);
        return NextResponse.json({ items: Array.isArray(rows) ? rows : [] });
      }
      if (me.role === 'admin') {
        const rows = await supabaseDb(`feedback?recipient=eq.platform&select=${FIELDS}&order=created_at.desc&limit=200`);
        return NextResponse.json({ items: Array.isArray(rows) ? rows : [] });
      }
      return NextResponse.json({ error: 'Only teachers and the EduQuizLabs team have an inbox.' }, { status: 403 });
    }
    const rows = await supabaseDb(`feedback?user_id=eq.${q(me.id)}&select=${FIELDS}&order=created_at.desc&limit=50`);
    return NextResponse.json({ items: Array.isArray(rows) ? rows : [] });
  } catch (error) {
    console.error('[Feedback API] GET failed:', error);
    return NextResponse.json({ error: 'Could not load feedback.' }, { status: 500 });
  }
}

/** POST { recipient: 'platform' | 'teacher', classCode?, category, rating?, message } */
export async function POST(request: NextRequest) {
  const blocked = csrfResponse(request);
  if (blocked) return blocked;
  try {
    if (!serverConfigOk()) return NextResponse.json({ error: 'Server configuration is missing.' }, { status: 500 });
    const user = await requireAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    const me = await profile(user.id);
    if (!me || !['student', 'teacher', 'parent', 'admin'].includes(me.role)) return NextResponse.json({ error: 'This account cannot send feedback.' }, { status: 403 });

    const body = await request.json().catch(() => ({}));
    const message = String(body?.message ?? '').normalize('NFKC').replace(/[​-‍﻿]/g, '').trim();
    if (message.length < 3) return NextResponse.json({ error: 'Please write at least a few words.' }, { status: 400 });
    if (message.length > 2000) return NextResponse.json({ error: 'Feedback must be 2000 characters or fewer.' }, { status: 400 });
    const category = CATEGORIES.has(String(body?.category)) ? String(body.category) : 'suggestion';
    const ratingNumber = Number(body?.rating);
    const rating = Number.isInteger(ratingNumber) && ratingNumber >= 1 && ratingNumber <= 5 ? ratingNumber : null;
    const recipient = body?.recipient === 'teacher' ? 'teacher' : 'platform';

    const since = new Date(Date.now() - 3600_000).toISOString();
    const recent = await supabaseDb(`feedback?user_id=eq.${q(me.id)}&created_at=gte.${q(since)}&select=id`);
    if (Array.isArray(recent) && recent.length >= MAX_PER_HOUR) {
      return NextResponse.json({ error: `You can send up to ${MAX_PER_HOUR} messages per hour. Please try again later.` }, { status: 429 });
    }

    let teacherId: string | null = null;
    let classCode: string | null = null;
    if (recipient === 'teacher') {
      classCode = String(body?.classCode || '').trim().toUpperCase();
      const option = (await teacherOptions(me.id, me.role)).find((o) => o.code.toUpperCase() === classCode);
      if (!option) return NextResponse.json({ error: 'You can only send feedback to a teacher of your own class.' }, { status: 403 });
      teacherId = option.teacher_id;
    }

    await supabaseDb('feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({
        user_id: me.id,
        sender_name: me.name.slice(0, 120),
        sender_role: me.role,
        recipient,
        teacher_id: teacherId,
        class_code: classCode,
        category,
        rating,
        message,
      }),
    });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    console.error('[Feedback API] POST failed:', error);
    return NextResponse.json({ error: 'Could not send feedback.' }, { status: 500 });
  }
}

/** PATCH { id }: mark an inbox item as read. */
export async function PATCH(request: NextRequest) {
  const blocked = csrfResponse(request);
  if (blocked) return blocked;
  try {
    if (!serverConfigOk()) return NextResponse.json({ error: 'Server configuration is missing.' }, { status: 500 });
    const user = await requireAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    const me = await profile(user.id);
    const body = await request.json().catch(() => ({}));
    const id = String(body?.id || '').trim();
    if (!id) return NextResponse.json({ error: 'id is required.' }, { status: 400 });
    const scope = me?.role === 'teacher' ? `&recipient=eq.teacher&teacher_id=eq.${q(me.id)}` : me?.role === 'admin' ? '&recipient=eq.platform' : null;
    if (!scope) return NextResponse.json({ error: 'Not allowed.' }, { status: 403 });
    await supabaseDb(`feedback?id=eq.${q(id)}${scope}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'read' }) });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[Feedback API] PATCH failed:', error);
    return NextResponse.json({ error: 'Could not update feedback.' }, { status: 500 });
  }
}
