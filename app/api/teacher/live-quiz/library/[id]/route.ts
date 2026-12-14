import { NextRequest, NextResponse } from 'next/server';
import { requireTeacher, requireTeacherClassOwnership } from '@/lib/server/auth';
import { supabaseDb } from '@/lib/server/supabase';
import { QUESTION_FIELDS, QUIZ_FIELDS, insertLiveQuiz, liveQuizQuestions } from '@/lib/server/live-quiz';

const q = (value: string) => encodeURIComponent(value);

async function sharedTemplate(id: string) {
  if (!id) return null;
  const rows = await supabaseDb(`live_quizzes?id=eq.${q(id)}&is_public=eq.true&is_template=eq.true&select=${QUIZ_FIELDS}&limit=1`);
  return Array.isArray(rows) ? rows[0] || null : null;
}

/** GET: preview a shared template with its questions (teachers can see the answers). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const teacher = await requireTeacher(request);
  if (!teacher) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  try {
    const { id } = await params;
    const template = await sharedTemplate(String(id || ''));
    if (!template) return NextResponse.json({ error: 'Template not found.' }, { status: 404 });
    return NextResponse.json({ template: { ...template, teacher_id: undefined, class_code: undefined }, questions: await liveQuizQuestions(template.id) });
  } catch (error) {
    console.error('[Live Quiz Library API] preview failed:', error);
    return NextResponse.json({ error: 'Could not load template.' }, { status: 500 });
  }
}

/** POST { class_code }: copy a shared template into this teacher's own templates for one of their classes. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const teacher = await requireTeacher(request);
  if (!teacher) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  try {
    const { id } = await params;
    const template = await sharedTemplate(String(id || ''));
    if (!template) return NextResponse.json({ error: 'Template not found.' }, { status: 404 });
    const body = await request.json().catch(() => ({}));
    const classCode = String(body?.class_code || '').trim().toUpperCase();
    if (!classCode || !(await requireTeacherClassOwnership(teacher.id, classCode))) {
      return NextResponse.json({ error: 'Choose one of your classes.' }, { status: 403 });
    }
    const source = await liveQuizQuestions(template.id);
    if (!source.length) return NextResponse.json({ error: 'This template has no questions.' }, { status: 400 });

    const copy = await insertLiveQuiz({
      title: template.title, class_code: classCode, teacher_id: teacher.id, status: 'draft', current_question: -1, is_template: true,
      description: template.description, subject: template.subject, grade_level: template.grade_level,
      game_mode: template.game_mode, team_count: template.team_count, source_quiz_id: template.id,
    }, 'TEMPLATE-');
    try {
      await supabaseDb(`live_quiz_questions?select=${QUESTION_FIELDS}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify(source.map((row: any, index: number) => ({
          quiz_id: copy.id, question_order: index, question: row.question,
          option_a: row.option_a, option_b: row.option_b, option_c: row.option_c, option_d: row.option_d,
          correct_answer: row.correct_answer, time_limit_seconds: row.time_limit_seconds, explanation: row.explanation ?? null,
        }))),
      });
    } catch (error) {
      await supabaseDb(`live_quizzes?id=eq.${q(String(copy.id))}`, { method: 'DELETE' }).catch(() => null);
      throw error;
    }
    if (String(template.teacher_id) !== teacher.id) {
      await supabaseDb(`live_quizzes?id=eq.${q(template.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ use_count: Number(template.use_count || 0) + 1 }),
      }).catch(() => null);
    }
    return NextResponse.json(copy, { status: 201 });
  } catch (error) {
    console.error('[Live Quiz Library API] copy failed:', error);
    return NextResponse.json({ error: 'Could not copy template.' }, { status: 500 });
  }
}
