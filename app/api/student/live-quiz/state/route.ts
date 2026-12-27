import { NextRequest, NextResponse } from 'next/server';
import { authenticatedUser, supabaseDb } from '@/lib/server/supabase';
import { playerIdFromCookie } from '@/lib/server/live-quiz-player';
import { PLAYER_FIELDS } from '@/lib/server/live-quiz';
import { calibration, rankPlayers } from '@/lib/quiz/live-modes';

const q = (value: string) => encodeURIComponent(value);

/**
 * Everything a player's screen needs for a live quiz, read with the server key.
 * Questions never include correct_answer, and only questions the teacher has
 * already reached are returned, so the answer key cannot be read from the
 * browser before or during a question.
 */
export async function GET(request: NextRequest) {
  const code = String(request.nextUrl.searchParams.get('code') || '')
    .trim()
    .toUpperCase();
  if (!code || code.length > 32)
    return NextResponse.json({ error: 'No live quiz code was found in this link.' }, { status: 400 });

  try {
    const quizzes = await supabaseDb(
      `live_quizzes?game_code=eq.${q(code)}&select=id,title,status,current_question,question_started_at,game_code,game_mode,team_count&limit=1`,
    );
    const quiz = Array.isArray(quizzes) ? quizzes[0] : null;
    if (!quiz?.id || quiz.status === 'draft')
      return NextResponse.json({ error: 'Game not found.' }, { status: 404 });

    const currentOnly = request.nextUrl.searchParams.get('current') === '1';
    const [allQuestions, player] = await Promise.all([
      supabaseDb(
        `live_quiz_questions?quiz_id=eq.${q(quiz.id)}&select=id,question_order,question,option_a,option_b,option_c,option_d,time_limit_seconds&order=question_order.asc,id.asc`,
      ),
      findPlayer(request, quiz.id),
    ]);
    const questionRows = Array.isArray(allQuestions) ? allQuestions : [];
    const current = Number.isInteger(Number(quiz.current_question)) ? Number(quiz.current_question) : -1;
    const questions = quiz.status === 'lobby' ? [] : questionRows.slice(0, Math.max(0, current + 1));

    const currentQuestion = questions[current];
    const showResults = ['results', 'intermission'].includes(String(quiz.status));
    const showStandings = showResults || quiz.status === 'finished';
    // These reads are independent once we know the player and the current question.
    const restore =
      request.nextUrl.searchParams.get('restore') === '1' &&
      ['question_reveal', 'answering'].includes(quiz.status);
    const [answers, explanations, standings] = await Promise.all([
      player && currentQuestion && (showResults || restore)
        ? supabaseDb(
            `live_quiz_answers?quiz_id=eq.${q(quiz.id)}&question_id=eq.${q(String(currentQuestion.id))}&player_id=eq.${q(String(player.id))}&select=${showResults ? 'answer,correct,response_time_ms,points_earned,wager' : 'answer,response_time_ms,wager'}&limit=1`,
          )
        : [],
      currentQuestion && showResults
        ? supabaseDb(
            `live_quiz_questions?id=eq.${q(String(currentQuestion.id))}&select=explanation,correct_answer&limit=1`,
          )
        : [],
      showStandings ? supabaseDb(`live_quiz_players?quiz_id=eq.${q(quiz.id)}&select=${PLAYER_FIELDS}`) : [],
    ]);
    const myAnswer = Array.isArray(answers) ? answers[0] || null : null;
    const details = Array.isArray(explanations) ? explanations[0] : null;
    const explanation = details?.explanation || null;
    const correctAnswer = details?.correct_answer || null;
    const ranking = showStandings
      ? rankPlayers(String(quiz.game_mode || 'classic'), Array.isArray(standings) ? standings : [])
      : [];

    // At the end, each player reviews their own answers with the right ones and explanations.
    let review: any[] = [];
    let confidence: ReturnType<typeof calibration> | null = null;
    if (quiz.status === 'finished' && player) {
      const [full, mine] = await Promise.all([
        supabaseDb(
          `live_quiz_questions?quiz_id=eq.${q(quiz.id)}&select=id,question_order,question,option_a,option_b,option_c,option_d,correct_answer,explanation&order=question_order.asc`,
        ),
        supabaseDb(
          `live_quiz_answers?quiz_id=eq.${q(quiz.id)}&player_id=eq.${q(String(player.id))}&select=question_id,answer,correct,points_earned,wager`,
        ),
      ]);
      const byQuestion = new Map(
        (Array.isArray(mine) ? mine : []).map((a: any) => [String(a.question_id), a]),
      );
      review = (Array.isArray(full) ? full : [])
        .slice(0, current + 1)
        .map((row: any) => ({ ...row, my_answer: byQuestion.get(String(row.id)) || null }));
      if (quiz.game_mode === 'confidence')
        confidence = calibration(
          (Array.isArray(mine) ? mine : []).map((a: any) => ({
            wager: a.wager,
            correct: Boolean(a.correct),
          })),
        );
    }

    return NextResponse.json(
      {
        quiz,
        questions: currentOnly ? (currentQuestion ? [currentQuestion] : []) : questions,
        total_questions: questionRows.length,
        player,
        my_answer: myAnswer,
        explanation,
        correct_answer: correctAnswer,
        ranking,
        review,
        confidence,
        server_now: new Date().toISOString(),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error('[Student Live Quiz State API] GET failed:', error);
    return NextResponse.json({ error: 'Could not load quiz.' }, { status: 500 });
  }
}

async function findPlayer(request: NextRequest, quizId: string) {
  const user = await authenticatedUser(request).catch(() => null);
  const guestPlayerId = playerIdFromCookie(request, String(quizId));
  let player: any = null;
  if (user?.id) {
    const rows = await supabaseDb(
      `live_quiz_players?quiz_id=eq.${q(quizId)}&student_id=eq.${q(String(user.id))}&select=${PLAYER_FIELDS}&limit=1`,
    );
    player = Array.isArray(rows) ? rows[0] || null : null;
  }
  if (!player && guestPlayerId) {
    const rows = await supabaseDb(
      `live_quiz_players?id=eq.${q(guestPlayerId)}&quiz_id=eq.${q(quizId)}&select=${PLAYER_FIELDS}&limit=1`,
    );
    player = Array.isArray(rows) ? rows[0] || null : null;
  }
  return player;
}
