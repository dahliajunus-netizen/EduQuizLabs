import { signalRoom } from '@/lib/server/live-signal';
import { NextRequest, NextResponse } from 'next/server';
import { authenticatedUser } from '@/lib/server/supabase';
import { supabaseDb } from '@/lib/server/supabase';
import { playerIdFromCookie } from '@/lib/server/live-quiz-player';
import { answersOpenAt } from '@/lib/quiz/live-timing';
import { clampScore, cleanWager, isGameMode, scoreAnswer } from '@/lib/quiz/live-modes';

const q = (value: string) => encodeURIComponent(value);
const ANSWER_GRACE_MS = 1500;
// Phones sync their clocks to within a few hundred ms; don't reject a tap that lands just before the open.
const OPEN_TOLERANCE_MS = 300;
// Response time counts from the player's tap (sent on their server-synced
// clock), not from when the request got here. A claimed tap time is only
// trusted this far before arrival, which covers slow networks and cold starts
// while limiting how much time a tampered request could shave off.
const MAX_TAP_LATENCY_MS = 2000;

export async function POST(request: NextRequest) {
  const receivedAt = Date.now();
  const body = await request.json().catch(() => null);
  const quizId = String(body?.quiz_id || '').trim();
  const questionId = String(body?.question_id || '').trim();
  const playerId = String(body?.player_id || '').trim();
  const answer = String(body?.answer || '')
    .trim()
    .toUpperCase();
  if (!quizId || !questionId || !playerId || !['A', 'B', 'C', 'D'].includes(answer))
    return NextResponse.json({ error: 'Quiz, question, player and answer are required.' }, { status: 400 });

  const claimedTap = Number(body?.tapped_at);
  const tappedAt = Number.isFinite(claimedTap)
    ? Math.min(receivedAt, Math.max(receivedAt - MAX_TAP_LATENCY_MS, claimedTap))
    : receivedAt;

  try {
    // Independent reads go out together; one after another they made answering feel slow.
    const readAnswer = () =>
      supabaseDb(
        `live_quiz_answers?quiz_id=eq.${q(quizId)}&question_id=eq.${q(questionId)}&player_id=eq.${q(playerId)}&select=answer,correct,response_time_ms,points_earned,wager&limit=1`,
      );
    const [student, players, quizzes, questions, existing] = await Promise.all([
      authenticatedUser(request),
      supabaseDb(
        `live_quiz_players?id=eq.${q(playerId)}&quiz_id=eq.${q(quizId)}&select=id,student_id,nickname,score,correct_answers,total_response_time_ms,team,streak&limit=1`,
      ),
      supabaseDb(
        `live_quizzes?id=eq.${q(quizId)}&select=id,status,current_question,question_started_at,game_mode&limit=1`,
      ),
      supabaseDb(
        `live_quiz_questions?id=eq.${q(questionId)}&quiz_id=eq.${q(quizId)}&select=id,question_order,correct_answer,time_limit_seconds&limit=1`,
      ),
      readAnswer(),
    ]);
    const player = Array.isArray(players) ? players[0] : null;
    if (!player) return NextResponse.json({ error: 'Player session not found.' }, { status: 404 });
    // Account players must be signed in as that account; guest players must hold
    // the signed cookie issued when they joined. Knowing a player_id is not enough.
    const ownsPlayer = player.student_id
      ? Boolean(student?.id) && String(player.student_id) === String(student.id)
      : playerIdFromCookie(request, quizId) === String(player.id);
    if (!ownsPlayer)
      return NextResponse.json(
        { error: 'Player session does not belong to you. Rejoin the game to answer.' },
        { status: 403 },
      );

    const quiz = Array.isArray(quizzes) ? quizzes[0] : null;
    if (!quiz) return NextResponse.json({ error: 'Live quiz not found.' }, { status: 404 });
    // A previous response may have been lost. Only the owner can recover the
    // stored answer. Never re-score it or apply a second wager.
    if (Array.isArray(existing) && existing[0]) return NextResponse.json({ answer: existing[0], player });
    // Answers open at a scheduled time, which can come just before the host's
    // switch to "answering" reaches the server; accept those too.
    const opensAt = answersOpenAt(String(quiz.status), quiz.question_started_at);
    if (opensAt === null || tappedAt < opensAt - OPEN_TOLERANCE_MS)
      return NextResponse.json({ error: 'Answers are closed.' }, { status: 409 });

    const question = Array.isArray(questions) ? questions[0] : null;
    if (!question || Number(question.question_order) !== Number(quiz.current_question))
      return NextResponse.json({ error: 'This question is no longer active.' }, { status: 409 });

    const started = opensAt;
    const limit = Math.max(1, Number(question.time_limit_seconds) || 30) * 1000;
    // Allow a little clock error, but not taps after the timer has run out.
    if (tappedAt - started > limit + ANSWER_GRACE_MS)
      return NextResponse.json({ error: 'Time is up for this question.' }, { status: 409 });
    const elapsed = Math.min(limit, Math.max(0, tappedAt - started));
    const correct =
      answer ===
      String(question.correct_answer || '')
        .trim()
        .toUpperCase();
    // Points depend on the game mode (see lib/quiz/live-modes.ts).
    const mode = isGameMode(quiz.game_mode) ? quiz.game_mode : 'classic';
    const wager = mode === 'confidence' ? cleanWager(body?.wager) : null;
    const route = mode === 'climb' && body?.route === 'ridge' ? 'ridge' : 'trail';
    const scored = scoreAnswer(mode, {
      correct,
      elapsedMs: elapsed,
      limitMs: limit,
      wager,
      route,
      streak: Number(player.streak || 0),
    });
    const nextScore = clampScore(Number(player.score || 0), scored.points);
    const points = nextScore - Number(player.score || 0);

    let inserted;
    try {
      inserted = await supabaseDb('live_quiz_answers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify({
          quiz_id: quizId,
          question_id: questionId,
          player_id: playerId,
          answer,
          correct,
          response_time_ms: elapsed,
          points_earned: points,
          wager,
        }),
      });
    } catch (error) {
      // A retry may have passed the first read before the original insert committed.
      if (error instanceof Error && error.message.includes('23505')) {
        const saved = await readAnswer();
        if (saved?.[0]) return NextResponse.json({ answer: saved[0], player });
      }
      throw error;
    }
    const nextCorrect = Number(player.correct_answers || 0) + (correct ? 1 : 0);
    const nextTime = Number(player.total_response_time_ms || 0) + elapsed;
    const updated = await supabaseDb(`live_quiz_players?id=eq.${q(playerId)}&quiz_id=eq.${q(quizId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify({
        correct_answers: nextCorrect,
        total_response_time_ms: nextTime,
        score: nextScore,
        streak: scored.streak,
      }),
    });
    signalRoom(quizId, 'host');
    return NextResponse.json({
      answer: inserted?.[0] || inserted,
      player: updated?.[0] || {
        ...player,
        correct_answers: nextCorrect,
        total_response_time_ms: nextTime,
        score: nextScore,
        streak: scored.streak,
      },
    });
  } catch (error) {
    console.error('[Student Live Quiz Answer API] POST failed:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to submit answer.' },
      { status: 500 },
    );
  }
}
