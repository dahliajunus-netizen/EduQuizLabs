import { NextRequest, NextResponse } from 'next/server';
import { requireTeacher } from '@/lib/server/auth';
import { supabaseDb } from '@/lib/server/supabase';
import { QUIZ_FIELDS, liveQuizQuestions, ownedLiveQuiz } from '@/lib/server/live-quiz';
import { isGameMode } from '@/lib/quiz/live-modes';

const q = (value: string) => encodeURIComponent(value);

/**
 * Everything the teacher's host and analytics screens show for one quiz:
 * the quiz, its questions with answers, players, and every submitted answer.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const teacher = await requireTeacher(request);
  if (!teacher) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  const { id } = await params;

  try {
    const quiz = await ownedLiveQuiz(teacher.id, String(id || ''));
    if (!quiz) return NextResponse.json({ error: 'Live quiz not found.' }, { status: 404 });

    // The host already has its questions from launch. Analytics still gets the full history.
    const round = request.nextUrl.searchParams.get('round');
    const [questions, players, answers] = await Promise.all([
      round ? [] : liveQuizQuestions(quiz.id),
      supabaseDb(
        `live_quiz_players?quiz_id=eq.${q(quiz.id)}&select=id,nickname,score,total_response_time_ms,correct_answers,team,streak&order=created_at.asc`,
      ),
      round === 'none'
        ? []
        : round
          ? supabaseDb(
              `live_quiz_answers?quiz_id=eq.${q(quiz.id)}&question_id=eq.${q(round)}&select=question_id,answer,correct,wager`,
            )
          : supabaseDb(
              `live_quiz_answers?quiz_id=eq.${q(quiz.id)}&select=player_id,question_id,answer,correct,response_time_ms,points_earned,wager,answered_at&order=answered_at.asc`,
            ),
    ]);
    return NextResponse.json(
      {
        quiz,
        questions,
        players: Array.isArray(players) ? players : [],
        answers: Array.isArray(answers) ? answers : [],
        server_now: new Date().toISOString(),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error('[Teacher Live Quiz API] GET by id failed:', error);
    return NextResponse.json({ error: 'Could not load live quiz.' }, { status: 500 });
  }
}

/**
 * PATCH: template settings. Share to (or remove from) the template library,
 * set its description, subject and grade, and its default game mode.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const teacher = await requireTeacher(request);
  if (!teacher) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  const { id } = await params;
  try {
    const quiz = await ownedLiveQuiz(teacher.id, String(id || ''));
    if (!quiz || !quiz.is_template)
      return NextResponse.json({ error: 'Template not found.' }, { status: 404 });
    if (String(quiz.teacher_id || '') !== teacher.id)
      return NextResponse.json(
        { error: 'Only the teacher who made this template can change it.' },
        { status: 403 },
      );
    const body = await request.json().catch(() => ({}));
    const patch: Record<string, unknown> = {};
    const text = (value: unknown, max: number) =>
      String(value ?? '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, max) || null;
    if ('title' in body) {
      const title = text(body.title, 120);
      if (!title) return NextResponse.json({ error: 'Title is required.' }, { status: 400 });
      patch.title = title;
    }
    if ('description' in body)
      patch.description =
        String(body.description ?? '')
          .trim()
          .slice(0, 500) || null;
    if ('subject' in body) patch.subject = text(body.subject, 60);
    if ('grade_level' in body) patch.grade_level = text(body.grade_level, 40);
    if ('game_mode' in body) {
      if (!isGameMode(body.game_mode))
        return NextResponse.json({ error: 'Unknown game mode.' }, { status: 400 });
      patch.game_mode = body.game_mode;
    }
    if ('team_count' in body)
      patch.team_count = Math.min(4, Math.max(2, Math.trunc(Number(body.team_count)) || 2));
    if (typeof body.is_public === 'boolean') {
      if (body.is_public) {
        const questions = await liveQuizQuestions(quiz.id);
        if (questions.length < 3)
          return NextResponse.json(
            { error: 'Add at least 3 questions before sharing a template.' },
            { status: 400 },
          );
        const subject = 'subject' in patch ? patch.subject : quiz.subject;
        if (!subject)
          return NextResponse.json(
            { error: 'Choose a subject so other teachers can find it.' },
            { status: 400 },
          );
      }
      patch.is_public = body.is_public;
      patch.published_at = body.is_public ? quiz.published_at || new Date().toISOString() : null;
    }
    if (!Object.keys(patch).length)
      return NextResponse.json({ error: 'Nothing to update.' }, { status: 400 });
    const rows = await supabaseDb(`live_quizzes?id=eq.${q(quiz.id)}&select=${QUIZ_FIELDS}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify(patch),
    });
    return NextResponse.json(Array.isArray(rows) ? rows[0] : rows);
  } catch (error) {
    console.error('[Teacher Live Quiz API] PATCH failed:', error);
    return NextResponse.json({ error: 'Could not update template.' }, { status: 500 });
  }
}
