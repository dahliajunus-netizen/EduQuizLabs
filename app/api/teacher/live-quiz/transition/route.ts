import { signalRoom } from '@/lib/server/live-signal';
import { NextRequest, NextResponse } from 'next/server';
import { requireTeacher, requireTeacherClassOwnership } from '@/lib/server/auth';
import { supabaseDb } from '@/lib/server/supabase';
import { answersOpenAt } from '@/lib/quiz/live-timing';
import { clampScore, scoreAnswer } from '@/lib/quiz/live-modes';

const q = (value: string) => encodeURIComponent(value);

const transitions: Record<string, { status: string; allowed: string[] }> = {
  live_quiz_begin_answering: { status: 'answering', allowed: ['question_reveal'] },
  live_quiz_begin_results: { status: 'results', allowed: ['answering'] },
  live_quiz_begin_intermission: { status: 'intermission', allowed: ['results'] },
  live_quiz_finish_quiz: {
    status: 'finished',
    allowed: ['lobby', 'results', 'intermission', 'answering', 'question_reveal'],
  },
};

async function penalizeMissedClimb(quizId: string, questionIndex: number) {
  const questions = await supabaseDb(
    `live_quiz_questions?quiz_id=eq.${q(quizId)}&question_order=eq.${questionIndex}&select=id&limit=1`,
  );
  const questionId = Array.isArray(questions) ? questions[0]?.id : null;
  if (!questionId) return;
  const [players, answers] = await Promise.all([
    supabaseDb(`live_quiz_players?quiz_id=eq.${q(quizId)}&select=id,score,streak`),
    supabaseDb(
      `live_quiz_answers?quiz_id=eq.${q(quizId)}&question_id=eq.${q(String(questionId))}&select=player_id`,
    ),
  ]);
  const answered = new Set((Array.isArray(answers) ? answers : []).map((a: any) => String(a.player_id)));
  const missed = (Array.isArray(players) ? players : []).filter((p: any) => !answered.has(String(p.id)));
  const penalty = scoreAnswer('climb', { correct: false, elapsedMs: 0, limitMs: 1 }).points;
  await Promise.all(
    missed.map((p: any) =>
      supabaseDb(`live_quiz_players?id=eq.${q(String(p.id))}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ score: clampScore(Number(p.score || 0), penalty), streak: 0 }),
      }),
    ),
  );
}

export async function POST(request: NextRequest) {
  const teacher = await requireTeacher(request);
  if (!teacher) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const action = String(body?.action || '').trim();
  const quizId = String(body?.quiz_id || '').trim();
  const questionIndex = Number(body?.question_index);

  if (!action || !quizId) {
    return NextResponse.json({ error: 'Action and quiz ID are required.' }, { status: 400 });
  }

  try {
    const rows = await supabaseDb(`live_quizzes?id=eq.${q(quizId)}&select=*&limit=1`);
    const quiz = Array.isArray(rows) ? rows[0] : null;
    if (!quiz?.id) return NextResponse.json({ error: 'Live quiz not found.' }, { status: 404 });

    if (!(await requireTeacherClassOwnership(teacher.id, String(quiz.class_code || '')))) {
      return NextResponse.json({ error: 'You do not own this live quiz.' }, { status: 403 });
    }

    // A delayed tap must never advance a later question.
    if (
      body.expected_question !== undefined &&
      Number(body.expected_question) !== Number(quiz.current_question)
    ) {
      return NextResponse.json(quiz);
    }

    if (action === 'live_quiz_begin_reveal') {
      if (quiz.status === 'question_reveal' && questionIndex === Number(quiz.current_question)) {
        return NextResponse.json(quiz);
      }
      if (!Number.isInteger(questionIndex) || questionIndex < 0) {
        return NextResponse.json({ error: 'A valid question index is required.' }, { status: 400 });
      }

      const questions = await supabaseDb(
        `live_quiz_questions?quiz_id=eq.${q(quizId)}&question_order=eq.${questionIndex}&select=id&limit=1`,
      );
      if (!Array.isArray(questions) || !questions[0]?.id) {
        return NextResponse.json({ error: 'Question not found.' }, { status: 404 });
      }

      if (!['lobby', 'intermission', 'question_reveal'].includes(String(quiz.status))) {
        return NextResponse.json(
          { error: `Cannot reveal a question from status "${quiz.status}".` },
          { status: 409 },
        );
      }

      const updated = await supabaseDb(
        `live_quizzes?id=eq.${q(quizId)}&status=eq.${q(quiz.status)}&current_question=eq.${q(String(quiz.current_question))}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
          body: JSON.stringify({
            status: 'question_reveal',
            current_question: questionIndex,
            question_started_at: new Date().toISOString(),
          }),
        },
      );
      if (Array.isArray(updated) && !updated.length) {
        const latest = await supabaseDb(`live_quizzes?id=eq.${q(quizId)}&select=*&limit=1`);
        return NextResponse.json(latest?.[0] || null);
      }
      signalRoom(quizId, 'players');
      return NextResponse.json(Array.isArray(updated) ? updated[0] || null : updated);
    }

    const transition = transitions[action];
    if (!transition) return NextResponse.json({ error: 'Unknown live quiz transition.' }, { status: 400 });

    // The answer timer and the teacher's Reveal button can race. Treat an
    // already-applied results transition as successful instead of failing
    // with a results -> results state error.
    if (quiz.status === transition.status) {
      return NextResponse.json(quiz);
    }

    if (!transition.allowed.includes(String(quiz.status))) {
      return NextResponse.json(
        {
          error: `Cannot change live quiz from "${quiz.status}" to "${transition.status}".`,
        },
        { status: 409 },
      );
    }

    // Answers opened at the scheduled time players already counted down to,
    // not whenever the host's request happened to arrive.
    const scheduledOpen =
      transition.status === 'answering' ? answersOpenAt(String(quiz.status), quiz.question_started_at) : null;
    // Only move from the status we just checked, so two requests can't both apply it.
    const updated = await supabaseDb(
      `live_quizzes?id=eq.${q(quizId)}&status=eq.${q(String(quiz.status))}&current_question=eq.${q(String(quiz.current_question))}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify({
          status: transition.status,
          question_started_at:
            transition.status === 'finished' ||
            transition.status === 'results' ||
            transition.status === 'intermission'
              ? null
              : new Date(scheduledOpen ?? Date.now()).toISOString(),
        }),
      },
    );

    const row = Array.isArray(updated) ? updated[0] || null : updated;
    if (!row) {
      const latest = await supabaseDb(`live_quizzes?id=eq.${q(quizId)}&select=*&limit=1`);
      return NextResponse.json(Array.isArray(latest) ? latest[0] || null : latest);
    }
    // Summit Climb: players who did not answer slide down a step and lose their streak.
    if (transition.status === 'results' && quiz.game_mode === 'climb') {
      await penalizeMissedClimb(quizId, Number(quiz.current_question)).catch((error) =>
        console.error('[Live Quiz] climb penalty failed:', error),
      );
    }
    signalRoom(quizId, 'players');
    return NextResponse.json(row);
  } catch (error) {
    console.error('[Teacher Live Quiz Transition API] POST failed:', error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : 'Unable to transition live quiz.',
      },
      { status: 500 },
    );
  }
}
