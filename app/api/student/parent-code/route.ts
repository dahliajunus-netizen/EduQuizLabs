import { NextRequest, NextResponse } from 'next/server';
import { requireStudent } from '@/lib/server/auth';
import { csrfResponse } from '@/lib/server/csrf';
import { serverConfigOk, supabaseDb } from '@/lib/server/supabase';
import { getOrCreateParentCode } from '@/lib/server/parent';

/** GET: the student's parent link code and linked parents. */
export async function GET(request: NextRequest) {
  try {
    if (!serverConfigOk()) return NextResponse.json({ error: 'Server configuration is missing.' }, { status: 500 });
    const user = await requireStudent(request);
    if (!user) return NextResponse.json({ error: 'Only student accounts have a parent code.' }, { status: 401 });
    const code = await getOrCreateParentCode(user.id);
    const links = await supabaseDb(`parent_students?student_id=eq.${encodeURIComponent(user.id)}&select=parent_id,created_at`);
    const parentIds = (Array.isArray(links) ? links : []).map((l: any) => String(l.parent_id));
    const parents = parentIds.length
      ? await supabaseDb(`users?id=in.(${parentIds.map((id) => `"${id}"`).join(',')})&select=id,full_name`)
      : [];
    return NextResponse.json({ code, parents: Array.isArray(parents) ? parents : [] }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[Parent Code API] GET failed:', error);
    return NextResponse.json({ error: 'Could not load your parent code.' }, { status: 500 });
  }
}

/** POST { action: 'regenerate' } makes a new code; { action: 'unlink', parentId } removes a parent. */
export async function POST(request: NextRequest) {
  const blocked = csrfResponse(request);
  if (blocked) return blocked;
  try {
    if (!serverConfigOk()) return NextResponse.json({ error: 'Server configuration is missing.' }, { status: 500 });
    const user = await requireStudent(request);
    if (!user) return NextResponse.json({ error: 'Only student accounts have a parent code.' }, { status: 401 });
    const body = await request.json().catch(() => ({}));
    if (body?.action === 'regenerate') {
      const code = await getOrCreateParentCode(user.id, true);
      return NextResponse.json({ code });
    }
    if (body?.action === 'unlink') {
      const parentId = String(body?.parentId || '').trim();
      if (!parentId) return NextResponse.json({ error: 'parentId is required.' }, { status: 400 });
      await supabaseDb(`parent_students?student_id=eq.${encodeURIComponent(user.id)}&parent_id=eq.${encodeURIComponent(parentId)}`, { method: 'DELETE' });
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (error) {
    console.error('[Parent Code API] POST failed:', error);
    return NextResponse.json({ error: 'Could not update parent access.' }, { status: 500 });
  }
}
