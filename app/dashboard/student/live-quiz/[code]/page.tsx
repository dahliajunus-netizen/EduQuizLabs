'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams, useRouter } from 'next/navigation';
import { useRoomSync } from '@/components/live-quiz/use-room-sync';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  Check,
  Clock,
  Loader2,
  Trophy,
  Wifi,
  Zap,
  Sparkles,
  X,
  Users,
  ArrowLeft,
  Lightbulb,
} from 'lucide-react';
import { ArenaRound } from '@/components/live-quiz/arena-round';
import { isArena, MountainMap } from '@/components/live-quiz/arena-board';
import { LobbySnake } from '@/components/live-quiz/lobby-snake';
import { FinalPodium } from '@/components/live-quiz/final-podium';
import { acceptsSnapshot, answersOpenAt, createServerClock } from '@/lib/quiz/live-timing';
import { AnswerReview, ModeBadge, ModeRules, ModeStandings, TeamBadge } from '@/components/live-quiz/modes';
import { modeInfo, summitSteps, cleanWager, type calibration } from '@/lib/quiz/live-modes';

type Quiz = {
  id: string;
  title: string;
  status: string;
  current_question: number;
  question_started_at?: string | null;
  game_code?: string | null;
  game_mode?: string | null;
  team_count?: number | null;
};
type Q = {
  id: string;
  question_order: number;
  question: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  time_limit_seconds: number;
};
type Player = {
  id: string;
  nickname: string;
  score: number;
  total_response_time_ms: number;
  correct_answers: number;
  team?: number | null;
  streak?: number | null;
};
type ReviewRow = Parameters<typeof AnswerReview>[0]['rows'][number];
// Keep the host colours and shapes, with text for players away from the screen.
const shapes = [
  { letter: 'A', shape: 'triangle', className: 'bg-red-700 text-white' },
  { letter: 'B', shape: 'diamond', className: 'bg-blue-700 text-white' },
  { letter: 'C', shape: 'circle', className: 'bg-yellow-400 text-yellow-950' },
  { letter: 'D', shape: 'square', className: 'bg-green-700 text-white' },
] as const;
function fmt(ms: number | null | undefined) {
  return ms == null || ms < 0 ? '—' : `${(ms / 1000).toFixed(2)}s`;
}
function Shape({ type }: { type: string }) {
  const base = type === 'diamond' ? 'size-5 sm:size-8' : 'size-7 sm:size-10';
  return (
    <span className="flex size-9 items-center justify-center sm:size-14">
      <span
        className={`block ${base} ${type === 'triangle' ? '[clip-path:polygon(50%_0%,100%_100%,0%_100%)]' : type === 'diamond' ? 'rotate-45 rounded-[2px]' : type === 'circle' ? 'rounded-full' : 'rounded-[2px]'} bg-white shadow-md`}
      />
    </span>
  );
}
export default function LiveQuizGame() {
  const params = useParams<{ code: string }>(),
    search = useSearchParams(),
    router = useRouter();
  const code = String(params?.code || '').toUpperCase(),
    nickname = search.get('name') || 'Player';
  const source = search.get('from');
  const returnPath =
    source === 'dashboard'
      ? '/dashboard/student'
      : source === 'signup'
        ? '/sign-up'
        : source === 'signin'
          ? '/'
          : '/';
  const returnLabel =
    source === 'dashboard'
      ? 'Back to Dashboard'
      : source === 'signup'
        ? 'Back to Sign Up'
        : 'Back to Sign In';
  const [quiz, setQuiz] = useState<Quiz | null>(null),
    [questions, setQuestions] = useState<Q[]>([]),
    [totalQuestions, setTotalQuestions] = useState(0),
    [player, setPlayer] = useState<Player | null>(null),
    [answer, setAnswer] = useState(''),
    [answered, setAnswered] = useState(false),
    [result, setResult] = useState<boolean | null>(null),
    [responseTime, setResponseTime] = useState<number | null>(null),
    [error, setError] = useState(''),
    [joining, setJoining] = useState(false),
    [submitting, setSubmitting] = useState(false),
    [ranking, setRanking] = useState<Player[]>([]),
    [loadingTimedOut, setLoadingTimedOut] = useState(false),
    [submitError, setSubmitError] = useState(''),
    [now, setNow] = useState(() => Date.now());
  const [correctAnswer, setCorrectAnswer] = useState('');
  const [wager, setWager] = useState<1 | 2 | 3>(1),
    [explanation, setExplanation] = useState<string | null>(null),
    [pointsEarned, setPointsEarned] = useState<number | null>(null),
    [review, setReview] = useState<ReviewRow[]>([]),
    [confidence, setConfidence] = useState<ReturnType<typeof calibration> | null>(null);
  const [clock] = useState(createServerClock);
  const [joinError, setJoinError] = useState('');
  const lastQuiz = useRef<Quiz | null>(null),
    stateKey = useRef(''),
    answerLock = useRef(false),
    restore = useRef(true);
  const load = useRoomSync(quiz?.id, 'players', quiz?.status, async (signal) => {
    try {
      if (!code) throw new Error('No live quiz code was found in this link.');
      const r = await fetch(
        `/api/student/live-quiz/state?current=1&code=${encodeURIComponent(code)}${restore.current ? '&restore=1' : ''}`,
        { credentials: 'include', cache: 'no-store', signal },
      );
      const received = Date.now();
      const data = await r.json().catch(() => null);
      if (signal.aborted) return;
      if (!r.ok || !data?.quiz) throw new Error(data?.error || 'Game not found.');
      const next = data.quiz as Quiz;
      if (!acceptsSnapshot(lastQuiz.current, next)) return;
      clock.sync(data.server_now, received);
      if (
        lastQuiz.current?.status !== next.status ||
        lastQuiz.current?.current_question !== next.current_question
      )
        setNow(clock.now());
      const qs: Q[] = data.questions || [];
      const key = next.id + ':' + next.current_question + ':' + (qs[0]?.id || '');
      if (key !== stateKey.current) {
        stateKey.current = key;
        answerLock.current = false;
        setAnswer('');
        setAnswered(false);
        setResult(null);
        setResponseTime(null);
        setSubmitting(false);
        setSubmitError('');
        setWager(1);
        setPointsEarned(null);
      }
      lastQuiz.current = next;
      setQuiz(next);
      setTotalQuestions(Number(data.total_questions) || 0);
      setQuestions((prev) => (prev[0]?.id === qs[0]?.id ? prev : qs));
      if (data.player) setPlayer(data.player);
      restore.current = false;
      const ar = data.my_answer;
      setCorrectAnswer(data.correct_answer || '');
      if (next.status === 'results' && !ar) {
        setSubmitting(false);
        setAnswered(false);
        setResult(null);
        setPointsEarned(null);
      }
      if (ar) {
        answerLock.current = true;
        setWager(cleanWager(ar.wager));
        setAnswer(ar.answer || '');
        if (typeof ar.correct === 'boolean') setResult(ar.correct);
        setResponseTime(ar.response_time_ms ?? null);
        setAnswered(true);
        setSubmitError('');
        setSubmitting(false);
        if (ar.points_earned != null) setPointsEarned(Number(ar.points_earned));
      }
      if (
        next.status === 'finished' ||
        (isArena(next.game_mode) && ['results', 'intermission'].includes(next.status))
      )
        setRanking(data.ranking || []);
      setExplanation(data.explanation || null);
      if (data.review?.length) setReview(data.review);
      if (data.confidence) setConfidence(data.confidence);
      setLoadingTimedOut(false);
      setError('');
    } catch (e) {
      if (signal.aborted && !signal.reason?.name?.includes('Timeout')) return;
      setError(e instanceof Error ? e.message : 'Could not load quiz.');
    }
  });
  useEffect(() => {
    if (quiz) return;
    const timeout = window.setTimeout(() => setLoadingTimedOut(true), 12000);
    return () => window.clearTimeout(timeout);
  }, [quiz]);
  // Countdowns run on the server's clock, so every phone opens and closes answers together.
  useEffect(() => {
    if (quiz?.status !== 'question_reveal' && quiz?.status !== 'answering') return;
    const tick = () => setNow(clock.now());
    tick();
    const t = window.setInterval(tick, 100);
    return () => window.clearInterval(t);
  }, [quiz?.status, quiz?.question_started_at, clock]);
  const idx = quiz?.current_question ?? -1,
    q = questions[0],
    intermission = quiz?.status === 'intermission';
  const myRank = ranking.findIndex((p) => p.id === player?.id) + 1;
  const opensAt = quiz ? answersOpenAt(quiz.status, quiz.question_started_at) : null,
    limitMs = (q?.time_limit_seconds || 30) * 1000;
  const questionLive = quiz?.status === 'question_reveal' || quiz?.status === 'answering',
    open = questionLive && opensAt !== null && now >= opensAt;
  const remainingMs = opensAt === null ? limitMs : Math.max(0, Math.min(limitMs, opensAt + limitMs - now)),
    remaining = Math.ceil(remainingMs / 1000);
  const answering = Boolean(q) && open && remainingMs > 0;
  // Show the result as soon as time runs out here rather than waiting for the next poll to see the host's switch.
  const results = quiz?.status === 'results' || (open && remainingMs <= 0 && !submitting);
  async function join() {
    if (player || !quiz || joining) return;
    setJoining(true);
    setJoinError('');
    try {
      const r = await fetch('/api/student/live-quiz/join', {
        signal: AbortSignal.timeout(8000),
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ code, nickname }),
      });
      const data = await r.json().catch(() => null);
      if (!r.ok) throw new Error(data?.error || 'Could not join lobby.');
      setPlayer(data?.player || null);
    } catch (e) {
      setJoinError(e instanceof Error ? e.message : 'Could not join lobby.');
    } finally {
      setJoining(false);
    }
  }
  async function submit(v: string, level: 1 | 2 | 3 = 1, route: 'trail' | 'ridge' = 'trail') {
    if (!quiz || !player || !q || answered || submitting || answerLock.current || !answering) return;
    // Response time runs to the tap, so show it now and send the tap time; the server confirms it.
    const round = stateKey.current;
    const tappedAt = clock.now();
    answerLock.current = true;
    setWager(level);
    setAnswer(v);
    setAnswered(true);
    setSubmitting(true);
    setSubmitError('');
    if (opensAt !== null) setResponseTime(Math.max(0, tappedAt - opensAt));
    try {
      const r = await fetch('/api/student/live-quiz/answer', {
        signal: AbortSignal.timeout(6000),
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          quiz_id: quiz.id,
          question_id: q.id,
          player_id: player.id,
          answer: v,
          tapped_at: tappedAt,
          wager: level,
          route,
        }),
      });
      const data = await r.json().catch(() => null);
      if (
        round !== stateKey.current ||
        ['results', 'intermission', 'finished'].includes(lastQuiz.current?.status || '')
      )
        return;
      if (!r.ok || !data) throw new Error(data?.error || 'Could not submit answer.');
      const arow = typeof data?.answer === 'object' ? data.answer : data;
      setAnswer(arow?.answer || v);
      setWager(cleanWager(arow?.wager ?? level));
      const p = data?.player;
      setResponseTime(Number(arow?.response_time_ms ?? 0));
      setResult(Boolean(arow?.correct));
      if (arow?.points_earned !== undefined) setPointsEarned(Number(arow.points_earned));
      if (p && lastQuiz.current?.status !== 'results' && lastQuiz.current?.status !== 'intermission')
        setPlayer(p);
    } catch (e) {
      // Unlock so the player can try again instead of sitting on an answer that was never saved.
      if (
        round !== stateKey.current ||
        ['results', 'intermission', 'finished'].includes(lastQuiz.current?.status || '')
      )
        return;
      restore.current = true;
      load();
      answerLock.current = false;
      setAnswer('');
      setAnswered(false);
      setResponseTime(null);
      setSubmitError(e instanceof Error ? e.message : 'Could not submit answer.');
    } finally {
      if (round === stateKey.current) setSubmitting(false);
    }
  }
  if (error && !quiz)
    return (
      <main className="flex min-h-screen items-center justify-center bg-muted/30 p-5">
        <Card className="w-full max-w-md rounded-3xl">
          <CardContent className="p-8 text-center">
            <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-destructive/10">
              <X className="size-7 text-destructive" />
            </div>
            <h1 className="mt-5 text-2xl font-black">Unable to join game</h1>
            <p className="mt-2 text-sm text-muted-foreground">{error}</p>
            <Button className="mt-5 rounded-xl" onClick={() => router.push('/join')}>
              Back to Join
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  if (!quiz)
    return (
      <main className="flex min-h-screen items-center justify-center bg-muted/30">
        <div className="flex flex-col items-center gap-4 text-center">
          <Loader2 className="size-9 animate-spin text-primary" />
          <p className="text-sm font-semibold text-muted-foreground">Connecting to live quiz…</p>
          {loadingTimedOut && (
            <>
              <p className="max-w-xs text-xs text-muted-foreground">
                The connection is taking longer than expected.
              </p>
              <Button
                variant="outline"
                className="rounded-xl"
                onClick={() => {
                  setLoadingTimedOut(false);
                  void load();
                }}
              >
                Try again
              </Button>
            </>
          )}
        </div>
      </main>
    );
  if (error && !q && player && quiz.status !== 'lobby')
    return (
      <main className="flex min-h-screen items-center justify-center bg-muted/30 p-5">
        <Card className="w-full max-w-md rounded-3xl">
          <CardContent className="p-8 text-center">
            <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-destructive/10">
              <X className="size-7 text-destructive" />
            </div>
            <h1 className="mt-5 text-2xl font-black">Connection problem</h1>
            <p className="mt-2 text-sm text-muted-foreground">{error}</p>
            <Button
              className="mt-5 rounded-xl"
              onClick={() => {
                setError('');
                void load();
              }}
            >
              Try again
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  if (!player)
    return (
      <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-muted/30 px-5 py-8 sm:py-12">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,hsl(var(--primary)/.14),transparent_55%)]" />
        <Card className="relative w-full max-w-lg overflow-hidden rounded-[2rem] border-0 shadow-2xl">
          <div className="bg-primary px-7 py-9 text-center text-primary-foreground">
            <div className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-white/15">
              <Zap className="size-8" />
            </div>
            <p className="mt-5 text-[10px] font-black uppercase tracking-[.3em] opacity-80">
              EduQuizLabs Live
            </p>
            <h1 className="mt-2 text-3xl font-black">{quiz.title}</h1>
          </div>
          <CardContent className="space-y-5 p-7 sm:p-8">
            <div className="rounded-2xl bg-muted/60 p-4 text-center">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Playing as</p>
              <p className="mt-1 text-xl font-black">{nickname}</p>
            </div>
            <Button size="lg" className="h-12 w-full rounded-xl font-black" onClick={join} disabled={joining}>
              {joining ? 'Joining…' : 'Join game'}
              <Users className="ml-2 size-5" />
            </Button>
            {(joinError || error) && (
              <p role="alert" className="text-center text-sm font-medium text-destructive">
                {joinError || error}
              </p>
            )}
            <button
              onClick={() => router.push('/join')}
              className="mx-auto flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="size-4" />
              Change game code
            </button>
          </CardContent>
        </Card>
      </main>
    );
  if (quiz.status === 'lobby')
    return (
      <main className="relative min-h-screen bg-muted/30 px-4 py-6 sm:py-10">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,hsl(var(--primary)/.15),transparent_55%)]" />
        <div className="relative mx-auto w-full max-w-md text-center">
          <div className="mx-auto flex size-16 items-center justify-center rounded-3xl bg-primary text-primary-foreground shadow-xl sm:size-20">
            <Wifi className="size-8 sm:size-10" />
          </div>
          <p className="mt-5 text-[11px] font-black uppercase tracking-[.35em] text-primary">
            You&apos;re connected
          </p>
          <h1 className="mt-1 text-4xl font-black tracking-tight sm:text-6xl">You&apos;re in!</h1>
          <div className="mt-5 rounded-3xl border bg-card/80 p-5 shadow-lg backdrop-blur">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Playing as</p>
            <p className="mt-1 truncate text-2xl font-black">{player.nickname || nickname}</p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <ModeBadge mode={quiz.game_mode || 'classic'} />
              <TeamBadge team={player.team} />
            </div>
            <p className="mt-3 text-sm text-muted-foreground">
              Waiting for your teacher to start{' '}
              <span className="font-semibold text-foreground">{quiz.title}</span>
            </p>
            <div className="mt-4 flex items-center justify-center gap-2 text-sm font-bold">
              {error ? (
                <>
                  <span className="size-2 animate-pulse rounded-full bg-amber-500" />
                  Reconnecting…
                </>
              ) : (
                <>
                  <span className="size-2 animate-pulse rounded-full bg-green-500" />
                  Live connection
                </>
              )}
            </div>
          </div>
          {quiz.game_mode && quiz.game_mode !== 'classic' && (
            <ModeRules mode={quiz.game_mode} className="mt-4" />
          )}
          <LobbySnake className="mt-5" />
        </div>
      </main>
    );
  if (quiz.status === 'finished')
    return (
      <main className="min-h-screen bg-muted/30 px-4 py-8 sm:py-12">
        <div className="mx-auto max-w-2xl">
          <Card className="overflow-hidden rounded-[2rem] border-0 shadow-2xl">
            <div className="bg-primary px-6 py-10 text-center text-primary-foreground">
              <Trophy className="mx-auto size-14" />
              {quiz.game_mode === 'climb' && (
                <div className="mx-auto mt-4 max-w-sm">
                  <MountainMap score={player.score} goal={summitSteps(totalQuestions)} />
                </div>
              )}
              {isArena(quiz.game_mode) && (
                <p className="mt-4 text-3xl font-bold">
                  {quiz.game_mode === 'climb' ? player.score * 10 + ' m' : player.score + ' pts'}
                </p>
              )}
              <p className="mt-4 text-[11px] font-black uppercase tracking-[.3em] opacity-80">
                Final results
              </p>
              <h1 className="mt-2 text-4xl font-black">Quiz Finished!</h1>
              <div className="mx-auto mt-6 max-w-sm rounded-3xl bg-white/15 px-6 py-5 backdrop-blur">
                <p className="text-xs font-black uppercase tracking-[.25em] opacity-80">Your final place</p>
                <p className="mt-1 text-6xl font-black">{myRank > 0 ? `#${myRank}` : '—'}</p>
                <p className="mt-1 text-sm font-semibold opacity-90">
                  out of {ranking.length} {ranking.length === 1 ? 'player' : 'players'}
                </p>
              </div>
            </div>
            <CardContent className="p-5 pt-10 sm:p-7 sm:pt-12">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-muted/60 p-5 text-center">
                  <b className="text-3xl font-black">{player.correct_answers}</b>
                  <p className="mt-1 text-xs font-bold uppercase text-muted-foreground">Correct</p>
                </div>
                <div className="rounded-2xl bg-muted/60 p-5 text-center">
                  <b className="text-3xl font-black">{fmt(player.total_response_time_ms)}</b>
                  <p className="mt-1 text-xs font-bold uppercase text-muted-foreground">Total time</p>
                </div>
              </div>
              {quiz.game_mode && quiz.game_mode !== 'classic' && (
                <div className="mt-8 text-left">
                  <p className="mb-2 text-sm font-black">{modeInfo(quiz.game_mode).name} standings</p>
                  <ModeStandings
                    mode={quiz.game_mode}
                    players={ranking}
                    teamCount={quiz.team_count || 2}
                    totalQuestions={totalQuestions || questions.length}
                    meId={player.id}
                    limit={10}
                  />
                </div>
              )}
              <FinalPodium className="mt-10" players={ranking} meId={player.id} />
              <AnswerReview rows={review} mode={quiz.game_mode || 'classic'} confidence={confidence} />
              <Button className="mt-6 h-11 w-full rounded-xl" onClick={() => router.push(returnPath)}>
                {returnLabel}
              </Button>
            </CardContent>
          </Card>
        </div>
      </main>
    );
  // One screen for correct, wrong and out-of-time, keyed by question so it animates in once and doesn't replay when the host's switch arrives.
  if (isArena(quiz.game_mode) && q && (questionLive || quiz.status === 'results' || intermission)) {
    return (
      <ArenaRound
        key={q.id}
        mode={quiz.game_mode}
        player={player}
        question={q}
        index={idx}
        total={totalQuestions || questions.length}
        status={quiz.status}
        remainingMs={remainingMs}
        limitMs={limitMs}
        opensIn={Math.max(0, (opensAt ?? now) - now)}
        open={open}
        locked={answered}
        submitting={submitting}
        answer={answer}
        responseTime={responseTime}
        result={result}
        earned={pointsEarned}
        correctAnswer={correctAnswer}
        explanation={explanation}
        ranking={ranking}
        submitError={submitError}
        error={error}
        wager={wager}
        submit={submit}
      />
    );
  }
  if (results && !submitting) {
    const missed = result === null;
    return (
      <main
        key={`result-${q?.id || idx}`}
        className={`fixed inset-0 z-[100] flex min-h-screen items-center justify-center overflow-hidden px-5 text-white animate-in fade-in duration-200 ${missed ? 'bg-slate-700' : result ? 'bg-green-500' : 'bg-red-500'}`}
      >
        <div className="relative w-full max-w-3xl text-center">
          <div className="mx-auto flex size-36 items-center justify-center rounded-[2.5rem] bg-white/20 shadow-2xl animate-in zoom-in-50 fade-in duration-300 ease-out sm:size-48">
            {missed ? (
              <Clock className="size-24 sm:size-32" />
            ) : result ? (
              <Check className="size-24 sm:size-32" />
            ) : (
              <X className="size-24 sm:size-32" />
            )}
          </div>
          <div className="animate-in fade-in slide-in-from-bottom-4 delay-100 duration-300 fill-mode-both">
            <p className="mt-7 text-sm font-black uppercase tracking-[.4em]">
              {missed ? 'No answer this round' : result ? 'Correct answer' : 'Not this time'}
            </p>
            <h1 className="mt-2 text-6xl font-black sm:text-8xl">
              {missed ? 'TIME’S UP' : result ? 'CORRECT' : 'WRONG'}
            </h1>
            <div className="mx-auto mt-7 max-w-sm rounded-[2rem] bg-white/15 p-6 backdrop-blur">
              {missed ? (
                <p className="text-sm font-semibold opacity-90">Be quicker on the next one!</p>
              ) : (
                <>
                  <p className="text-xs font-black uppercase tracking-[.2em] opacity-80">Response time</p>
                  <p className="mt-2 text-5xl font-black tabular-nums">{fmt(responseTime)}</p>
                  <p className="mt-3 text-sm font-semibold opacity-90">Your answer: {answer}</p>
                </>
              )}
              {quiz.game_mode && quiz.game_mode !== 'classic' && pointsEarned !== null && (
                <p className="mt-3 text-3xl font-black tabular-nums">
                  {quiz.game_mode === 'climb'
                    ? `${pointsEarned > 0 ? '+' : ''}${pointsEarned * 10} m`
                    : `${pointsEarned > 0 ? '+' : ''}${pointsEarned} pts`}
                </p>
              )}
              <p className="mt-4 border-t border-white/20 pt-4 text-sm font-bold">
                {quiz.game_mode === 'climb'
                  ? `Height ${player.score * 10} m${(player.streak || 0) >= 3 ? ` · ${player.streak} in a row` : ''}`
                  : quiz.game_mode && quiz.game_mode !== 'classic'
                    ? `${player.score} points · ${player.correct_answers} of ${idx + 1} correct`
                    : `${player.correct_answers} of ${idx + 1} correct so far`}
              </p>
            </div>
            {explanation && (
              <div className="mx-auto mt-4 flex max-w-sm items-start gap-2 rounded-2xl bg-black/20 p-4 text-left text-sm font-semibold">
                <Lightbulb className="mt-0.5 size-4 shrink-0" />
                <span>{explanation}</span>
              </div>
            )}
            <p className="mt-7 text-sm font-bold opacity-75">
              {idx + 1 >= (totalQuestions || questions.length)
                ? 'Final results coming up…'
                : 'Next question coming up…'}
            </p>
          </div>
        </div>
      </main>
    );
  }
  const finalBreak = totalQuestions > 0 && idx + 1 >= totalQuestions;
  if (intermission)
    return (
      <main className="fixed inset-0 z-[100] flex min-h-screen items-center justify-center overflow-hidden bg-background px-6 text-center">
        <div className="animate-in fade-in zoom-in-95 duration-500">
          <div className="mx-auto flex size-24 items-center justify-center rounded-[2rem] bg-primary/10">
            <Sparkles className="size-12 animate-pulse text-primary" />
          </div>
          <p className="mt-7 text-[11px] font-black uppercase tracking-[.4em] text-primary">Intermission</p>
          <h1 className="mt-2 text-5xl font-black tracking-tight sm:text-7xl">
            {finalBreak ? 'Final results' : 'Get ready!'}
          </h1>
          <p className="mt-4 text-muted-foreground">
            {finalBreak ? 'Calculating final results…' : 'The next question is coming up.'}
          </p>
          {quiz.game_mode && quiz.game_mode !== 'classic' && ranking.length > 0 && (
            <div className="mx-auto mt-6 w-full max-w-md text-left">
              <ModeStandings
                mode={quiz.game_mode}
                players={ranking}
                teamCount={quiz.team_count || 2}
                totalQuestions={totalQuestions || questions.length}
                meId={player.id}
                limit={5}
              />
            </div>
          )}
        </div>
      </main>
    );
  if (questionLive && !open) {
    const secs = opensAt === null ? null : Math.max(1, Math.ceil((opensAt - now) / 1000));
    return (
      <main className="fixed inset-0 z-[100] flex min-h-screen items-center justify-center overflow-hidden bg-background px-6 text-center">
        <div className="animate-in fade-in zoom-in-95 duration-500">
          <p className="text-[11px] font-black uppercase tracking-[.4em] text-primary">
            Question {idx + 1} of {totalQuestions || questions.length}
          </p>
          <h1 className="mt-2 text-4xl font-black sm:text-6xl">Look at the screen!</h1>
          <div
            aria-live="polite"
            className="mx-auto mt-8 flex size-32 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xl sm:size-40"
          >
            {secs === null ? (
              <Zap className="size-14" />
            ) : (
              <span
                key={secs}
                className="text-7xl font-black tabular-nums animate-in zoom-in-50 fade-in duration-300 sm:text-8xl"
              >
                {secs}
              </span>
            )}
          </div>
          <p className="mt-6 text-muted-foreground">Answers open when the countdown ends.</p>
        </div>
      </main>
    );
  }
  if (!q)
    return (
      <main className="flex min-h-screen items-center justify-center bg-muted/30">
        <Loader2 className="size-8 animate-spin text-primary" />
      </main>
    );
  const pct = Math.max(0, Math.min(100, (remainingMs / limitMs) * 100));
  return (
    <main className="min-h-screen bg-muted/30 px-3 py-3 sm:px-6 sm:py-6">
      <div className="mx-auto flex min-h-[calc(100vh-1.5rem)] max-w-6xl flex-col gap-4 sm:gap-6">
        <header className="mb-1 flex items-center justify-between rounded-2xl border bg-card px-5 py-4 shadow-sm sm:px-7 sm:py-5">
          <div className="min-w-0">
            <p className="truncate text-[10px] font-black uppercase tracking-[.25em] text-primary">
              {quiz.title}
            </p>
            <p className="mt-0.5 text-sm font-black">
              Question {idx + 1}{' '}
              <span className="font-medium text-muted-foreground">
                of {totalQuestions || questions.length}
              </span>
            </p>
          </div>
          {error && (
            <span
              role="status"
              className="ml-auto mr-3 flex shrink-0 items-center gap-1.5 rounded-full bg-amber-500/10 px-3 py-1 text-xs font-bold text-amber-700 dark:text-amber-400"
            >
              <Loader2 className="size-3.5 animate-spin" />
              Reconnecting…
            </span>
          )}
          <div
            className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-lg font-black tabular-nums transition-colors duration-200 ${remaining <= 5 ? 'bg-red-500/10 text-red-600' : 'bg-primary/10 text-primary'}`}
          >
            <Clock className="size-5" />
            {remaining}s
          </div>
        </header>
        <Card
          key={q.id}
          className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[2rem] border-0 shadow-xl animate-in fade-in zoom-in-95 duration-200"
        >
          <CardHeader className="px-4 pb-2 pt-4 sm:px-10 sm:py-5">
            <h1 className="mb-2 text-center text-lg font-bold [overflow-wrap:anywhere] sm:text-2xl">
              {q.question}
            </h1>
            <div
              className={`mx-auto w-fit rounded-full px-4 py-1.5 text-[10px] font-black uppercase tracking-wider transition-colors duration-200 ${answered ? 'bg-green-500/10 text-green-600' : 'bg-primary/10 text-primary'}`}
            >
              {answered ? 'Answer locked in' : 'Choose one answer'}
            </div>
            <div className="mx-auto mt-2 h-2.5 w-full max-w-3xl overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full transition-[width] duration-100 ${remaining <= 5 ? 'bg-red-500' : 'bg-primary'}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </CardHeader>
          <CardContent className="grid min-h-0 flex-1 grid-cols-2 gap-2 p-3 sm:gap-6 sm:p-7">
            {shapes.map((s) => {
              const label = { A: q.option_a, B: q.option_b, C: q.option_c, D: q.option_d }[s.letter];
              const selected = answer === s.letter;
              const locked = answered || submitting || !answering;
              return (
                <button
                  key={s.letter}
                  aria-label={`Answer ${s.letter} (${s.shape}): ${label}`}
                  aria-pressed={selected}
                  disabled={locked}
                  onClick={() => submit(s.letter)}
                  className={`group relative flex min-h-28 min-w-0 flex-col items-center justify-center gap-1 p-3 rounded-[1.5rem] ${s.className} shadow-lg touch-manipulation motion-safe:transition-transform duration-100 hover:brightness-110 active:scale-[.98] disabled:cursor-default ${locked && !selected ? 'opacity-45 saturate-75' : ''} ${selected ? 'ring-4 ring-white/90 brightness-110 scale-[1.02] shadow-2xl' : ''}`}
                >
                  <Shape type={s.shape} />
                  <span className="max-w-full text-base font-bold [overflow-wrap:anywhere] sm:text-xl">
                    {s.letter}. {label}
                  </span>
                  {selected && (
                    <span className="mt-1 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-xl bg-black/15 px-2 py-2 text-xs font-black uppercase tracking-wider backdrop-blur-sm">
                      <span className="flex items-center gap-1.5">
                        <Check className="size-4" />
                        Locked
                      </span>
                      {responseTime != null && (
                        <span className="whitespace-nowrap normal-case tabular-nums opacity-80">
                          {fmt(responseTime)}
                        </span>
                      )}
                    </span>
                  )}
                </button>
              );
            })}
          </CardContent>
          <div className="px-5 pb-5 text-center text-xs font-medium text-muted-foreground sm:pb-6">
            {submitError ? (
              <span role="alert" className="font-semibold text-destructive">
                {submitError} Tap an answer to try again.
              </span>
            ) : answered ? (
              'Your answer is locked • Wait for the result'
            ) : (
              'Choose carefully — your first click is final'
            )}
          </div>
        </Card>
      </div>
    </main>
  );
}
