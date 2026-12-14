import { NextRequest, NextResponse } from 'next/server';
import { requireTeacher } from '@/lib/server/auth';
import { supabaseDb } from '@/lib/server/supabase';

const q = (value: string) => encodeURIComponent(value);
const LIBRARY_FIELDS = 'id,title,description,subject,grade_level,game_mode,team_count,published_at,use_count,teacher_id';

/**
 * GET ?q=&subject=: templates other teachers have shared, newest first,
 * with question counts and author names. Answers are not included here.
 */
export async function GET(request: NextRequest) {
  const teacher = await requireTeacher(request);
  if (!teacher) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  try {
    const search = String(request.nextUrl.searchParams.get('q') || '').trim().slice(0, 60).replace(/[%*,()]/g, ' ');
    const subject = String(request.nextUrl.searchParams.get('subject') || '').trim().slice(0, 60);
    let filter = 'is_public=eq.true&is_template=eq.true';
    if (search) filter += `&or=(title.ilike.*${q(search)}*,description.ilike.*${q(search)}*,subject.ilike.*${q(search)}*)`;
    if (subject) filter += `&subject=eq.${q(subject)}`;
    const rows = await supabaseDb(`live_quizzes?${filter}&select=${LIBRARY_FIELDS}&order=published_at.desc&limit=60`);
    const list = Array.isArray(rows) ? rows : [];
    const ids = list.map((r: any) => String(r.id));
    const teacherIds = [...new Set(list.map((r: any) => String(r.teacher_id)).filter(Boolean))];
    const [questions, authors, subjects] = await Promise.all([
      ids.length ? supabaseDb(`live_quiz_questions?quiz_id=in.(${ids.map((x) => `"${x}"`).join(',')})&select=quiz_id`) : [],
      teacherIds.length ? supabaseDb(`users?id=in.(${teacherIds.map((x) => `"${x}"`).join(',')})&select=id,full_name`) : [],
      supabaseDb('live_quizzes?is_public=eq.true&is_template=eq.true&select=subject&limit=500'),
    ]);
    const counts = new Map<string, number>();
    for (const row of Array.isArray(questions) ? questions : []) counts.set(String(row.quiz_id), (counts.get(String(row.quiz_id)) || 0) + 1);
    const authorName = new Map<string, string>((Array.isArray(authors) ? authors : []).map((a: any) => [String(a.id), String(a.full_name || 'Teacher')]));
    return NextResponse.json({
      templates: list.map((r: any) => ({
        ...r,
        teacher_id: undefined,
        mine: String(r.teacher_id) === teacher.id,
        author: authorName.get(String(r.teacher_id)) || 'Teacher',
        question_count: counts.get(String(r.id)) || 0,
      })),
      subjects: [...new Set((Array.isArray(subjects) ? subjects : []).map((s: any) => String(s.subject || '')).filter(Boolean))].sort(),
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[Live Quiz Library API] GET failed:', error);
    return NextResponse.json({ error: 'Could not load the template library.' }, { status: 500 });
  }
}
