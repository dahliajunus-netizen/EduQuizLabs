import { NextRequest, NextResponse } from 'next/server';
import { signalRoom } from '@/lib/server/live-signal';
import { authenticatedUser, supabaseRpc } from '@/lib/server/supabase';
import { playerIdFromCookie } from '@/lib/server/live-quiz-player';
import { LIVE_QUIZ_REVEAL_MS } from '@/lib/quiz/live-timing';
import { cleanWager } from '@/lib/quiz/live-modes';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const MAX_TAP_LATENCY_MS = 2000;

export async function POST(request: NextRequest) {
  const receivedAt = Date.now();
  const body = await request.json().catch(() => null);
  const quizId = String(body?.quiz_id || '')
    .trim()
    .toLowerCase();
  const questionId = String(body?.question_id || '').trim();
  const playerId = String(body?.player_id || '')
    .trim()
    .toLowerCase();
  const answer = String(body?.answer || '')
    .trim()
    .toUpperCase();
  if (
    ![quizId, questionId, playerId].every((id) => UUID.test(id)) ||
    !['A', 'B', 'C', 'D'].includes(answer)
  ) {
    return NextResponse.json({ error: 'Quiz, question, player and answer are required.' }, { status: 400 });
  }

  // Bound the client tap time at arrival, before any network calls.
  const claimedTap = Number(body?.tapped_at);
  const tappedAt = Number.isFinite(claimedTap)
    ? Math.trunc(Math.min(receivedAt, Math.max(receivedAt - MAX_TAP_LATENCY_MS, claimedTap)))
    : receivedAt;

  try {
    const student = await authenticatedUser(request);
    const guest = playerIdFromCookie(request, quizId);
    if (!student?.id && guest !== playerId) {
      return NextResponse.json({ error: 'Rejoin the game to answer.' }, { status: 403 });
    }

    // Only the server supplies verified identities. The transaction verifies
    // ownership, checks the active round and commits the pick and score together.
    const started = performance.now();
    const result = await supabaseRpc('submit_live_answer_v1', {
      p_quiz: quizId,
      p_question: questionId,
      p_player: playerId,
      p_user: student?.id ?? null,
      p_guest: guest,
      p_answer: answer,
      p_wager: cleanWager(body?.wager),
      p_ridge: body?.route === 'ridge',
      p_tap_ms: tappedAt,
      p_reveal_ms: LIVE_QUIZ_REVEAL_MS,
    });
    const duration = Math.round(performance.now() - started);
    if (result?.error) return NextResponse.json({ error: result.error }, { status: result.status });
    if (!result?.answer || !result?.player) throw new Error('Empty answer result.');
    if (result.saved) signalRoom(quizId, 'host');
    return NextResponse.json(
      { answer: result.answer, player: result.player },
      { headers: { 'Server-Timing': `answer_rpc;dur=${duration}`, 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error('[Student Live Quiz Answer API] POST failed:', error);
    return NextResponse.json({ error: 'Unable to submit answer. Please retry.' }, { status: 500 });
  }
}
