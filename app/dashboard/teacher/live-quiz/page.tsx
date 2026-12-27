'use client';

import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Check,
  ChevronRight,
  Clock3,
  Copy,
  Eye,
  Globe2,
  Lightbulb,
  Loader2,
  Pause,
  Play,
  Plus,
  Radio,
  SkipForward,
  Square,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import './host.css';
import { useRoomSync } from '@/components/live-quiz/use-room-sync';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Navbar } from '@/components/Navbar';
import {
  acceptsSnapshot,
  afterResults,
  LIVE_QUIZ_REVEAL_MS,
  createServerClock,
} from '@/lib/quiz/live-timing';
import { FinalPodium } from '@/components/live-quiz/final-podium';
import { ModeBoard, isArena, type Vote } from '@/components/live-quiz/arena-board';
import { ModeBadge, ModePicker, ModeRules, ModeStandings } from '@/components/live-quiz/modes';
import { TemplateLibrary, TemplateSettingsPanel } from '@/components/live-quiz/template-library';
import { isGameMode, modeInfo, rankPlayers, type GameMode } from '@/lib/quiz/live-modes';

type Q = {
  id: string;
  question_order: number;
  question: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_answer: string;
  time_limit_seconds: number;
  explanation?: string | null;
};
type Quiz = {
  id: string;
  title: string;
  class_code: string;
  game_code: string | null;
  status: string;
  current_question: number;
  is_template: boolean;
  question_started_at?: string | null;
  game_mode?: string | null;
  team_count?: number | null;
  is_public?: boolean;
  description?: string | null;
  subject?: string | null;
  grade_level?: string | null;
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
type Cls = { id?: string; class_name: string; school_name?: string | null; code: string };
type Opt = {
  letter: 'A' | 'B' | 'C' | 'D';
  key: 'option_a' | 'option_b' | 'option_c' | 'option_d';
  bg: string;
  fg: string;
  soft: string;
  shape: 'triangle' | 'diamond' | 'circle' | 'square';
};
// Yellow takes dark text so answers stay readable on a projector.
const options: Opt[] = [
  {
    letter: 'A',
    key: 'option_a',
    bg: 'bg-red-500',
    fg: 'text-white',
    soft: 'bg-red-500/10 border-red-500/25 text-red-600',
    shape: 'triangle',
  },
  {
    letter: 'B',
    key: 'option_b',
    bg: 'bg-blue-500',
    fg: 'text-white',
    soft: 'bg-blue-500/10 border-blue-500/25 text-blue-600',
    shape: 'diamond',
  },
  {
    letter: 'C',
    key: 'option_c',
    bg: 'bg-yellow-400',
    fg: 'text-yellow-950',
    soft: 'bg-yellow-500/10 border-yellow-500/25 text-yellow-700',
    shape: 'circle',
  },
  {
    letter: 'D',
    key: 'option_d',
    bg: 'bg-green-600',
    fg: 'text-white',
    soft: 'bg-green-500/10 border-green-500/25 text-green-600',
    shape: 'square',
  },
];
const RESULTS_MS = 4000;
const TIME_LIMITS = [10, 20, 30, 45, 60, 90, 120];
function currentUser() {
  try {
    return JSON.parse(localStorage.getItem('current_user') || '{}');
  } catch {
    return {};
  }
}
function teacherId() {
  const u = currentUser();
  return String(u.id ?? u.user_id ?? u.uid ?? '').trim() || null;
}
async function server(path: string, opts: RequestInit = {}) {
  const r = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    credentials: 'include',
    cache: 'no-store',
  });
  const text = await r.text();
  let data: any = null;
  try {
    data = text.trim() ? JSON.parse(text) : null;
  } catch {}
  if (!r.ok) throw new Error(data?.error || text || `Request failed (${r.status})`);
  return data;
}
function fmt(ms: number) {
  return ms > 0 ? `${(ms / 1000).toFixed(2)}s` : '—';
}
function Shape({
  opt,
  size = 'md',
  white = false,
}: {
  opt: Opt;
  size?: 'sm' | 'md' | 'lg';
  white?: boolean;
}) {
  const box = size === 'lg' ? 'size-24 sm:size-28' : size === 'sm' ? 'size-11' : 'size-16 sm:size-20';
  const base =
    size === 'lg'
      ? opt.shape === 'diamond'
        ? 'size-14 sm:size-20'
        : 'size-20 sm:size-24'
      : size === 'sm'
        ? 'size-9'
        : opt.shape === 'diamond'
          ? 'size-10 sm:size-12'
          : 'size-14 sm:size-16';
  const shape =
    opt.shape === 'triangle'
      ? '[clip-path:polygon(50%_0%,100%_100%,0%_100%)]'
      : opt.shape === 'diamond'
        ? 'rotate-45 rounded-[5px]'
        : opt.shape === 'circle'
          ? 'rounded-full'
          : 'rounded-[5px]';
  return (
    <span className={`inline-flex ${box} shrink-0 items-center justify-center`}>
      <span className={`${base} ${white ? 'bg-white' : opt.bg} ${shape} block shadow-sm`} />
    </span>
  );
}
function OptionIcon({ opt, white = false }: { opt: Opt; white?: boolean }) {
  return <Shape opt={opt} size="sm" white={white} />;
}

export default function TeacherLiveQuiz() {
  const router = useRouter();
  const [resumeId, setResumeId] = useState('');
  const rememberRoom = useCallback((id: string) => {
    try {
      const key = 'live-host:' + teacherId();
      if (id) sessionStorage.setItem(key, id);
      else sessionStorage.removeItem(key);
    } catch {
      /* Hosting also works without session storage. */
    }
  }, []);
  const [votes, setVotes] = useState<Vote[]>([]);
  const [templates, setTemplates] = useState<Quiz[]>([]),
    [selected, setSelected] = useState<Quiz | null>(null),
    [quiz, setQuiz] = useState<Quiz | null>(null),
    [questions, setQuestions] = useState<Q[]>([]),
    [players, setPlayers] = useState<Player[]>([]),
    [classes, setClasses] = useState<Cls[]>([]);
  const [explanation, setExplanation] = useState(''),
    [launchMode, setLaunchMode] = useState<GameMode>('classic'),
    [launchTeams, setLaunchTeams] = useState(2),
    [showLibrary, setShowLibrary] = useState(false);
  const [title, setTitle] = useState('My Live Quiz'),
    [classCode, setClassCode] = useState(''),
    [qText, setQText] = useState(''),
    [a, setA] = useState(''),
    [b, setB] = useState(''),
    [c, setC] = useState(''),
    [d, setD] = useState(''),
    [correct, setCorrect] = useState('A'),
    [timeLimit, setTimeLimit] = useState(30);
  const [error, setError] = useState(''),
    [loading, setLoading] = useState(false),
    [remaining, setRemaining] = useState(30),
    [answerCounts, setAnswerCounts] = useState<Record<string, number>>({ A: 0, B: 0, C: 0, D: 0 }),
    [copied, setCopied] = useState(false),
    [revealed, setRevealed] = useState(0),
    [autoAdvance, setAutoAdvance] = useState(true),
    [advanceIn, setAdvanceIn] = useState(0);
  const [clock] = useState(createServerClock);
  const revision = useRef(0);
  const [moving, setMoving] = useState(false);
  const [offline, setOffline] = useState(false);
  const [retryMove, setRetryMove] = useState<null | (() => void)>(null);
  const transitioning = useRef(false);
  const current = quiz?.current_question ?? -1;
  const currentQ = questions[current];
  const totalVotes = Object.values(answerCounts).reduce((s, n) => s + n, 0);
  const joinUrl =
    typeof window !== 'undefined' && quiz?.game_code
      ? `${window.location.origin}/join?code=${encodeURIComponent(quiz.game_code)}`
      : '';
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogFailed, setCatalogFailed] = useState(false);
  const loadClasses = useCallback(async () => {
    try {
      const id = teacherId();
      if (!id) return;
      setClasses((await server('/api/teacher/classes')) || []);
    } catch (e) {
      setCatalogFailed(true);
      setError(e instanceof Error ? e.message : 'Could not load classes.');
    }
  }, []);
  const loadTemplates = useCallback(async () => {
    try {
      const id = teacherId();
      if (!id) return;
      setTemplates((await server('/api/teacher/live-quiz')) || []);
    } catch {
      setCatalogFailed(true);
      setError('Could not load saved quizzes.');
    }
  }, []);
  const loadCatalog = useCallback(async () => {
    setCatalogFailed(false);
    setCatalogLoading(true);
    setError('');
    try {
      await Promise.all([loadClasses(), loadTemplates()]);
    } finally {
      setCatalogLoading(false);
    }
  }, [loadClasses, loadTemplates]);
  useEffect(() => {
    let closed = false;
    void Promise.all([loadClasses(), loadTemplates()]).finally(() => {
      if (closed) return;
      setCatalogLoading(false);
      try {
        const id = sessionStorage.getItem('live-host:' + teacherId());
        if (id) setResumeId(id);
      } catch {
        /* Storage disabled. */
      }
    });
    return () => { closed = true; };
  }, [loadClasses, loadTemplates]);
  useEffect(() => {
    if (quiz?.id) rememberRoom(quiz.status === 'finished' ? '' : quiz.id);
  }, [quiz?.id, quiz?.status, rememberRoom]);
  async function resume() {
    if (!resumeId || loading) return;
    setLoading(true);
    setError('');
    try {
      const data = await server('/api/teacher/live-quiz/' + encodeURIComponent(resumeId), {
        signal: AbortSignal.timeout(8000),
      });
      if (!data.quiz || data.quiz.is_template || data.quiz.status === 'finished') {
        rememberRoom('');
        setResumeId('');
        setError('The previous game has ended.');
        return;
      }
      clock.sync(data.server_now);
      setQuestions(data.questions);
      setPlayers(data.players);
      setQuiz(data.quiz);
    } catch {
      setError('Could not reconnect to the game. Try resuming again.');
    } finally {
      setLoading(false);
    }
  }
  async function createTemplate() {
    if (!title.trim() || !classCode) {
      setError('Choose a class and enter a title.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const created = await server('/api/teacher/live-quiz', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), class_code: classCode }),
      });
      if (!created?.id) throw new Error('Quiz was not created.');
      setSelected(created);
      setQuestions([]);
      await loadTemplates();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create quiz.');
    } finally {
      setLoading(false);
    }
  }
  async function openTemplate(t: Quiz) {
    setSelected(t);
    setLaunchMode(isGameMode(t.game_mode) ? t.game_mode : 'classic');
    setLaunchTeams(Number(t.team_count) || 2);
    setError('');
    try {
      const data = await server(`/api/teacher/live-quiz/${encodeURIComponent(t.id)}`);
      setQuestions(data?.questions || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load quiz.');
    }
  }
  async function addQuestion() {
    if (!selected || ![qText, a, b, c, d].every((x) => x.trim())) {
      setError('Fill the question and all four answers.');
      return;
    }
    try {
      const row = await server(`/api/teacher/live-quiz/${encodeURIComponent(selected.id)}/questions`, {
        method: 'POST',
        body: JSON.stringify({
          question: qText.trim(),
          option_a: a.trim(),
          option_b: b.trim(),
          option_c: c.trim(),
          option_d: d.trim(),
          correct_answer: correct,
          time_limit_seconds: timeLimit,
          explanation: explanation.trim(),
        }),
      });
      if (row?.id) setQuestions((x) => [...x, row]);
      setQText('');
      setExplanation('');
      setA('');
      setB('');
      setC('');
      setD('');
      setCorrect('A');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add question.');
    }
  }
  async function delQuestion(item: Q) {
    if (!selected || !window.confirm(`Delete question ${questions.indexOf(item) + 1}?`)) return;
    try {
      const rest = await server(
        `/api/teacher/live-quiz/${encodeURIComponent(selected.id)}/questions?question_id=${encodeURIComponent(item.id)}`,
        { method: 'DELETE' },
      );
      setQuestions(Array.isArray(rest) ? rest : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete question.');
    }
  }
  async function launch() {
    if (!selected || !questions.length) {
      setError('Add at least one question first.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await server(`/api/teacher/live-quiz/${encodeURIComponent(selected.id)}/launch`, {
        method: 'POST',
        body: JSON.stringify({ game_mode: launchMode, team_count: launchTeams }),
      });
      const live = data?.quiz as Quiz;
      if (!live) throw new Error('Could not create live session.');
      setQuiz(live);
      setQuestions(Array.isArray(data.questions) ? data.questions : []);
      setSelected(null);
      setPlayers([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not launch quiz.');
    } finally {
      setLoading(false);
    }
  }
  async function move(actions: string[], target?: number) {
    if (!quiz || transitioning.current) return;
    transitioning.current = true;
    revision.current++;
    setMoving(true);
    setRetryMove(null);
    setError('');
    try {
      let currentState = quiz;
      for (const action of actions) {
        const data = await server('/api/teacher/live-quiz/transition', {
          method: 'POST',
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({
            action: 'live_quiz_' + action,
            quiz_id: quiz.id,
            expected_question: quiz.current_question,
            question_index: target,
          }),
        });
        const nextState: Quiz = Array.isArray(data) ? data[0] : data;
        if (!nextState?.id) throw new Error('No round was returned. Please retry.');
        currentState = nextState;
        if (nextState.current_question !== quiz.current_question) break;
      }
      if (currentState.current_question !== quiz.current_question) {
        setRevealed(0);
        setVotes([]);
        setAnswerCounts({ A: 0, B: 0, C: 0, D: 0 });
      }
      setQuiz(currentState);
      refreshHost();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change the round.');
      setRetryMove(() => () => void move(actions, target));
    } finally {
      transitioning.current = false;
      setMoving(false);
    }
  }
  const showResults = () => move(['begin_results']);
  const intermission = () => move(['begin_intermission']);
  const endQuiz = () => move(['finish_quiz']);
  function next() {
    if (current + 1 >= questions.length) return endQuiz();
    return move(['begin_reveal'], current + 1);
  }
  function skipQuestion() {
    if (current + 1 >= questions.length) return endQuiz();
    return quiz?.status === 'answering'
      ? move(['begin_results', 'begin_intermission', 'begin_reveal'], current + 1)
      : next();
  }
  const beginAnswering = useEffectEvent(() => move(['begin_answering']));
  const revealOnTimer = useEffectEvent(() => move(['begin_results']));
  const nextOnTimer = useEffectEvent(() => next());
  const advanceOnTimer = useEffectEvent(() =>
    quiz && afterResults(quiz.current_question, questions.length) === 'finished' ? endQuiz() : intermission(),
  );
  const refreshHost = useRoomSync(quiz?.id, 'host', quiz?.status, async (signal) => {
    if (!quiz || transitioning.current) return;
    const version = revision.current;
    try {
      const round =
        currentQ && ['answering', 'results', 'intermission'].includes(quiz.status) ? currentQ.id : 'none';
      const data = await server(
        `/api/teacher/live-quiz/${encodeURIComponent(quiz.id)}?round=${encodeURIComponent(round)}`,
        { signal },
      );
      if (signal.aborted || transitioning.current || revision.current !== version) return;
      const live = data.quiz as Quiz;
      if (!live || !acceptsSnapshot(quiz, live)) return;
      setOffline(false);
      clock.sync(data?.server_now);
      setPlayers(Array.isArray(data?.players) ? data.players : []);
      if (live.status !== quiz.status || live.current_question !== quiz.current_question) {
        setError('');
        setRetryMove(null);
        setQuiz(live);
        if (live.current_question !== quiz.current_question) {
          setVotes([]);
          setAnswerCounts({ A: 0, B: 0, C: 0, D: 0 });
          return;
        }
      }
      if (round === 'none') return;
      const rows = (Array.isArray(data?.answers) ? data.answers : []).filter(
        (x: { question_id: string }) => x.question_id === round,
      );
      if (live.game_mode === 'confidence') setVotes(rows);
      const counts = { A: 0, B: 0, C: 0, D: 0 };
      for (const row of rows)
        if (Object.hasOwn(counts, row.answer)) counts[row.answer as keyof typeof counts]++;
      setAnswerCounts(counts);
    } catch {
      if (!signal.aborted || signal.reason?.name === 'TimeoutError') {
        setOffline(true);
        return false;
      }
    }
  });
  useEffect(() => {
    if (quiz?.status !== 'question_reveal' || !currentQ) return;
    const start = Date.parse(quiz.question_started_at || '') || clock.now();
    const elapsed = Math.max(0, clock.now() - start);
    const timers = options.map((_, i) =>
      window.setTimeout(() => setRevealed(i + 1), Math.max(0, 350 + i * 1000 - elapsed)),
    );
    const done = window.setTimeout(() => void beginAnswering(), Math.max(0, LIVE_QUIZ_REVEAL_MS - elapsed));
    return () => {
      timers.forEach(clearTimeout);
      clearTimeout(done);
    };
  }, [quiz?.id, quiz?.status, quiz?.current_question, quiz?.question_started_at, currentQ, clock]);
  // The server sets the official start (when players' answers opened), so follow it on the server's clock.
  useEffect(() => {
    if (quiz?.status !== 'answering' || !currentQ) return;
    const start = quiz.question_started_at ? new Date(quiz.question_started_at).getTime() : clock.now();
    const end = start + (currentQ.time_limit_seconds || 30) * 1000;
    const tick = () => setRemaining(Math.max(0, Math.ceil((end - clock.now()) / 1000)));
    tick();
    const t = window.setInterval(tick, 100);
    const timeout = window.setTimeout(() => void revealOnTimer(), Math.max(0, end - clock.now()) + 100);
    return () => {
      clearInterval(t);
      clearTimeout(timeout);
    };
  }, [quiz?.id, quiz?.status, quiz?.current_question, quiz?.question_started_at, currentQ, clock]);
  // Results move on by themselves unless the teacher paused to talk through the answer.
  useEffect(() => {
    if (quiz?.status !== 'results' || !autoAdvance) return;
    const end = Date.now() + RESULTS_MS;
    const tick = () => setAdvanceIn(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    tick();
    const t = window.setInterval(tick, 200);
    const done = window.setTimeout(() => void advanceOnTimer(), RESULTS_MS);
    return () => {
      clearInterval(t);
      clearTimeout(done);
    };
  }, [quiz?.id, quiz?.status, quiz?.current_question, autoAdvance, questions.length]);
  // Close the question as soon as everyone has answered rather than waiting out the timer.
  useEffect(() => {
    if (quiz?.status === 'answering' && players.length > 0 && totalVotes >= players.length)
      void revealOnTimer();
  }, [quiz?.status, totalVotes, players.length]);
  useEffect(() => {
    if (quiz?.status === 'intermission') {
      const t = window.setTimeout(() => void nextOnTimer(), isArena(quiz.game_mode) ? 2800 : 5000);
      return () => clearTimeout(t);
    }
  }, [quiz?.status, quiz?.current_question, quiz?.game_mode]);
  if (!quiz && !selected && (catalogLoading || catalogFailed))
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <main className="edu-page">
          {catalogLoading ? (
            <p role="status">Loading classes and quizzes…</p>
          ) : (
            <div role="alert">
              {error} <Button onClick={() => void loadCatalog()}>Try again</Button>
            </div>
          )}
        </main>
      </div>
    );
  if (!quiz)
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <main className="edu-page space-y-8">
          {resumeId && !selected && (
            <Button disabled={loading} onClick={() => void resume()}>
              <Play className="mr-2 size-4" />
              Resume previous game
            </Button>
          )}
          <section className="edu-enter relative overflow-hidden rounded-3xl border border-border/80 bg-card p-6 shadow-sm sm:p-9">
            <div className="relative">
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary/15 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                <Radio className="size-3.5" />
                Live Quiz
              </div>
              <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl lg:text-5xl">
                Host a live quiz
              </h1>
              <p className="mt-3 max-w-2xl text-sm font-medium text-muted-foreground sm:text-base">
                Build a quiz, launch it, and students join from their phones with a game code.
              </p>
            </div>
          </section>
          {error && (
            <div
              role="alert"
              className="rounded-2xl border border-destructive/20 bg-destructive/5 p-4 text-sm font-medium text-destructive"
            >
              {error}
            </div>
          )}
          <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <Card className="edu-card overflow-hidden">
              <CardHeader className="border-b border-border/70 bg-muted/30 px-5 py-5 sm:px-6">
                <CardTitle className="flex items-center gap-2 text-xl">
                  <Radio className="size-5 text-primary" />
                  Create a live quiz
                </CardTitle>
                <p className="mt-1 text-sm text-muted-foreground">
                  Name it and pick a class. You&apos;ll add questions next.
                </p>
              </CardHeader>
              <CardContent className="space-y-4 px-5 py-6 sm:px-6">
                <div className="space-y-2">
                  <label htmlFor="live-quiz-title" className="text-sm font-semibold">
                    Quiz title
                  </label>
                  <Input
                    id="live-quiz-title"
                    className="h-11 rounded-xl px-3"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Chapter 3 review"
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="live-quiz-class" className="text-sm font-semibold">
                    Class
                  </label>
                  <select
                    id="live-quiz-class"
                    value={classCode}
                    onChange={(e) => setClassCode(e.target.value)}
                    className="h-11 w-full rounded-xl border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30 [&>option]:bg-background"
                  >
                    <option value="">Choose a class</option>
                    {classes.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.class_name}
                        {c.school_name ? ` — ${c.school_name}` : ''}
                      </option>
                    ))}
                  </select>
                  {!classes.length && (
                    <p className="text-xs text-muted-foreground">
                      You need a class first.{' '}
                      <Link href="/dashboard/teacher" className="font-semibold text-primary hover:underline">
                        Create one on your dashboard
                      </Link>
                      .
                    </p>
                  )}
                </div>
                <Button onClick={createTemplate} disabled={loading} className="w-full rounded-xl">
                  {loading ? (
                    <Loader2 className="mr-2 size-4 animate-spin" />
                  ) : (
                    <Plus className="mr-2 size-4" />
                  )}
                  Create quiz
                </Button>
              </CardContent>
            </Card>
            <Card className="edu-card overflow-hidden">
              <CardHeader className="border-b border-border/70 bg-muted/30 px-5 py-5 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-xl">
                      <Radio className="size-5 text-primary" />
                      Your saved quizzes
                    </CardTitle>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Open a quiz to add questions or launch it.
                    </p>
                  </div>
                  <span className="flex shrink-0 items-center gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => setShowLibrary(true)}>
                      <Globe2 className="size-4" />
                      Template library
                    </Button>
                    <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
                      {templates.length} {templates.length === 1 ? 'quiz' : 'quizzes'}
                    </span>
                  </span>
                </div>
              </CardHeader>
              <CardContent className="px-4 pb-4 pt-6 sm:px-6 sm:pb-6">
                {templates.length ? (
                  <div className="space-y-2">
                    {templates.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => void openTemplate(t)}
                        className={`edu-interactive flex w-full items-center justify-between gap-4 rounded-2xl border p-4 text-left hover:border-primary/30 hover:bg-primary/[0.025] ${selected?.id === t.id ? 'border-primary/40 bg-primary/[0.04]' : 'border-border/80'}`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-bold">{t.title}</span>
                          <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                            Class {t.class_code}
                            <ModeBadge mode={t.game_mode || 'classic'} />
                            {t.is_public && (
                              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                                <Globe2 className="size-3" />
                                Shared
                              </span>
                            )}
                          </span>
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-border p-8 text-center">
                    <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                      <Radio className="size-6" />
                    </div>
                    <h3 className="mt-4 font-bold">No saved quizzes yet</h3>
                    <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
                      Quizzes you create appear here, ready to edit and launch.
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
          {showLibrary && (
            <TemplateLibrary
              classes={classes}
              onClose={() => setShowLibrary(false)}
              onCopied={(t) => {
                setShowLibrary(false);
                void loadTemplates();
                void openTemplate(t as Quiz);
              }}
            />
          )}
          {selected && (
            <Card className="edu-card">
              <CardContent className="space-y-5 p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-black uppercase tracking-wider text-primary">Editing</p>
                    <h2 className="text-2xl font-black">{selected.title}</h2>
                  </div>
                  <Button variant="outline" onClick={() => setSelected(null)}>
                    Close
                  </Button>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className="mb-2 block text-sm font-bold">Question</label>
                    <Input
                      value={qText}
                      onChange={(e) => setQText(e.target.value)}
                      placeholder="Type your question"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-red-600">Answer A</label>
                      <Input value={a} onChange={(e) => setA(e.target.value)} placeholder="Answer A" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-blue-600">Answer B</label>
                      <Input value={b} onChange={(e) => setB(e.target.value)} placeholder="Answer B" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-yellow-700">Answer C</label>
                      <Input value={c} onChange={(e) => setC(e.target.value)} placeholder="Answer C" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-green-600">Answer D</label>
                      <Input value={d} onChange={(e) => setD(e.target.value)} placeholder="Answer D" />
                    </div>
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="live-quiz-explanation"
                    className="mb-1 flex items-center gap-1.5 text-sm font-bold"
                  >
                    <Lightbulb className="size-4 text-amber-500" />
                    Why is it correct?{' '}
                    <span className="font-normal text-muted-foreground">
                      (optional, shown after the question)
                    </span>
                  </label>
                  <Input
                    id="live-quiz-explanation"
                    value={explanation}
                    onChange={(e) => setExplanation(e.target.value.slice(0, 500))}
                    placeholder="e.g. Plants make food from sunlight, so…"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label htmlFor="live-quiz-correct" className="text-sm font-bold">
                    Correct answer:
                  </label>
                  <select
                    id="live-quiz-correct"
                    value={correct}
                    onChange={(e) => setCorrect(e.target.value)}
                    className="h-10 rounded-xl border bg-background px-3 text-sm"
                  >
                    <option>A</option>
                    <option>B</option>
                    <option>C</option>
                    <option>D</option>
                  </select>
                  <label htmlFor="live-quiz-limit" className="text-sm font-bold">
                    Time limit:
                  </label>
                  <select
                    id="live-quiz-limit"
                    value={timeLimit}
                    onChange={(e) => setTimeLimit(Number(e.target.value))}
                    className="h-10 rounded-xl border bg-background px-3 text-sm"
                  >
                    {TIME_LIMITS.map((s) => (
                      <option key={s} value={s}>
                        {s} seconds
                      </option>
                    ))}
                  </select>
                  <Button onClick={addQuestion} className="rounded-xl">
                    <Plus className="mr-2 size-4" />
                    Add question
                  </Button>
                  <Button
                    onClick={() => void launch()}
                    disabled={!questions.length || loading}
                    className="rounded-xl"
                  >
                    <Play className="mr-2 size-4" />
                    Launch as {modeInfo(launchMode).name}
                  </Button>
                </div>
                <div className="rounded-2xl border p-4">
                  <p className="mb-3 text-sm font-bold">Game mode</p>
                  <ModePicker
                    mode={launchMode}
                    teamCount={launchTeams}
                    onMode={setLaunchMode}
                    onTeamCount={setLaunchTeams}
                  />
                </div>
                <TemplateSettingsPanel
                  key={selected.id}
                  template={selected}
                  questionCount={questions.length}
                  mode={launchMode}
                  teamCount={launchTeams}
                  onSaved={(t) => {
                    setSelected((s) => (s ? { ...s, ...t } : s));
                    void loadTemplates();
                  }}
                />
                <div className="space-y-3">
                  {questions.map((item, i) => (
                    <div key={item.id} className="rounded-2xl border p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-black">
                            Question {i + 1}{' '}
                            <span className="ml-1 text-xs font-semibold text-muted-foreground">
                              {item.time_limit_seconds || 30}s
                            </span>
                          </p>
                          <p className="mt-1 text-base font-semibold">{item.question}</p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete question ${i + 1}`}
                          onClick={() => void delQuestion(item)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                      <div className="mt-4 grid gap-2 sm:grid-cols-2">
                        {options.map((o) => (
                          <div
                            key={o.letter}
                            className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${item.correct_answer === o.letter ? o.soft : 'bg-muted/20'}`}
                          >
                            <OptionIcon opt={o} />
                            <div className="min-w-0 flex-1">
                              <span className="text-[10px] font-black uppercase text-muted-foreground">
                                Answer {o.letter}
                                {item.correct_answer === o.letter ? ' · Correct' : ''}
                              </span>
                              <p className="truncate text-sm font-bold">{item[o.key] || '—'}</p>
                            </div>
                            {item.correct_answer === o.letter && <Check className="size-4 shrink-0" />}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </main>
      </div>
    );
  if (quiz.status === 'finished')
    return (
      <main className="min-h-screen bg-muted/30 px-4 py-8 sm:py-12">
        <div className="mx-auto max-w-5xl">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-black uppercase tracking-[.3em] text-primary">Live quiz complete</p>
              <h1 className="mt-1 text-4xl font-black">{quiz.title}</h1>
            </div>
            <Button onClick={() => router.push('/dashboard/teacher')} className="rounded-xl">
              Back to Dashboard
            </Button>
          </div>
          <Card className="mt-7 rounded-3xl">
            <CardContent className="p-6 sm:p-8">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-2xl bg-primary/10 p-5">
                  <Radio className="size-5 text-primary" />
                  <p className="mt-3 text-2xl font-black">{players.length}</p>
                  <p className="text-xs font-bold uppercase text-muted-foreground">Players</p>
                </div>
                <div className="rounded-2xl bg-primary/10 p-5">
                  <Trophy className="size-5 text-primary" />
                  <p className="mt-3 text-2xl font-black">
                    {players.reduce((m, p) => Math.max(m, p.correct_answers), 0)}
                  </p>
                  <p className="text-xs font-bold uppercase text-muted-foreground">Best correct</p>
                </div>
                <div className="rounded-2xl bg-primary/10 p-5">
                  <Clock3 className="size-5 text-primary" />
                  <p className="mt-3 text-2xl font-black">
                    {players.length ? fmt(Math.min(...players.map((p) => p.total_response_time_ms))) : '—'}
                  </p>
                  <p className="text-xs font-bold uppercase text-muted-foreground">Fastest total</p>
                </div>
              </div>
              {quiz?.game_mode && quiz.game_mode !== 'classic' && (
                <div className="mx-auto mt-8 max-w-xl text-left">
                  <p className="mb-2 text-sm font-black">{modeInfo(quiz.game_mode).name} standings</p>
                  <ModeStandings
                    mode={quiz.game_mode}
                    players={players}
                    teamCount={quiz.team_count || 2}
                    totalQuestions={questions.length}
                    limit={10}
                  />
                </div>
              )}
              <FinalPodium className="mt-10" players={rankPlayers(quiz?.game_mode || 'classic', players)} />
            </CardContent>
          </Card>
        </div>
      </main>
    );
  const isLobby = quiz.status === 'lobby',
    isIntermission = quiz.status === 'intermission',
    isReveal = quiz.status === 'question_reveal',
    isAnswering = quiz.status === 'answering',
    isResults = quiz.status === 'results',
    isLast = current + 1 >= questions.length;
  return (
    <main className="min-h-screen bg-muted/30 px-3 py-5 sm:px-6 sm:py-7" data-live-host>
      {(moving || offline) && (
        <p
          role="status"
          className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-foreground px-4 py-2 text-sm text-background"
        >
          <Loader2 className="size-4 animate-spin" />
          {moving ? 'Updating round…' : 'Reconnecting…'}
        </p>
      )}
      <div className="mx-auto max-w-screen-2xl">
        {error && (
          <div className="mb-5 flex items-center justify-between rounded-2xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm font-medium text-destructive">
            <span>{error}</span>
            {retryMove && (
              <Button onClick={retryMove} disabled={moving}>
                Retry
              </Button>
            )}
            <button aria-label="Dismiss error" onClick={() => setError('')}>
              <X className="size-4" />
            </button>
          </div>
        )}
        {isLobby && (
          <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
            <Card className="overflow-hidden rounded-[2rem] border-0 shadow-sm">
              <CardContent className="relative flex min-h-[540px] flex-col items-center justify-center p-6 pt-14 text-center sm:p-10 sm:pt-16">
                <div className="mx-auto mb-5 flex size-16 items-center justify-center rounded-3xl bg-primary text-primary-foreground shadow-lg">
                  <Users className="size-8" />
                </div>
                <p className="text-xs font-black uppercase tracking-[.25em] text-primary">Waiting room</p>
                <h1 className="mt-3 text-4xl font-black sm:text-6xl">Join the game</h1>
                <ModeBadge mode={quiz?.game_mode || 'classic'} className="mt-3" />
                {quiz?.game_mode && quiz.game_mode !== 'classic' && (
                  <ModeRules mode={quiz.game_mode} className="mx-auto mt-4 max-w-md" />
                )}
                <p className="mx-auto mt-3 max-w-md text-sm text-muted-foreground">
                  Students can scan the QR code or use the game code below.
                </p>
                <div className="mx-auto mt-7 flex flex-col items-center gap-5">
                  <div className="flex flex-col items-center gap-5 sm:flex-row">
                    <div className="rounded-3xl border bg-white p-4 shadow-lg">
                      <QRCodeSVG
                        value={joinUrl || 'https://eduquizlabs.vercel.app/join'}
                        size={210}
                        bgColor="#ffffff"
                        fgColor="#111827"
                        level="H"
                        includeMargin
                      />
                    </div>
                    <div className="flex size-[242px] shrink-0 flex-col items-center justify-center rounded-3xl border bg-background px-5 py-4 text-center shadow-lg">
                      <p className="text-[10px] font-black uppercase tracking-[.3em] text-muted-foreground">
                        Game code
                      </p>
                      <p className="mt-1 font-mono text-4xl font-black tracking-[.22em]">{quiz.game_code}</p>
                      <Button
                        variant="outline"
                        onClick={() => {
                          void navigator.clipboard?.writeText(quiz.game_code || '');
                          setCopied(true);
                          window.setTimeout(() => setCopied(false), 1400);
                        }}
                        className="mt-4 rounded-xl font-bold"
                      >
                        {copied ? <Check className="mr-2 size-4" /> : <Copy className="mr-2 size-4" />}
                        {copied ? 'Copied' : 'Copy code'}
                      </Button>
                    </div>
                  </div>
                  <a
                    href="/join"
                    className="mt-1 text-lg font-black tracking-tight text-primary hover:underline sm:text-xl"
                  >
                    {typeof window !== 'undefined' ? window.location.host : 'eduquizlabs.vercel.app'}/join
                  </a>
                </div>
                <Button
                  onClick={() => void next()}
                  disabled={!players.length || moving}
                  className="mt-7 h-12 rounded-xl px-7 font-black"
                >
                  <Play className="mr-2 size-4 fill-current" />
                  Start quiz
                </Button>
                {!players.length && (
                  <p className="mt-3 text-xs font-semibold text-muted-foreground">
                    Waiting for the first player…
                  </p>
                )}
              </CardContent>
            </Card>
            <Card className="rounded-[2rem] border-0 shadow-sm">
              <CardContent className="p-5">
                <div className="mb-5 flex items-center justify-between">
                  <div>
                    <h2 className="font-black">Players</h2>
                    <p className="text-xs text-muted-foreground">{players.length} joined</p>
                  </div>
                  <Users className="size-5 text-primary" />
                </div>
                {players.length ? (
                  <div className="max-h-[430px] space-y-2 overflow-auto">
                    {players.map((p, i) => (
                      <div key={p.id} className="flex items-center gap-3 rounded-2xl border p-3">
                        <div className="flex size-9 items-center justify-center rounded-xl bg-muted text-xs font-black">
                          {i + 1}
                        </div>
                        <span className="min-w-0 flex-1 truncate font-bold">{p.nickname}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex min-h-72 items-center justify-center rounded-2xl bg-muted/40 text-center">
                    <div>
                      <Users className="mx-auto mb-3 size-7 text-muted-foreground/40" />
                      <p className="font-bold">Nobody yet</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Keep this screen open while students join.
                      </p>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}
        {isIntermission && isArena(quiz.game_mode) && (
          <section className="mx-auto max-w-5xl py-10">
            <ModeBoard
              mode={quiz.game_mode}
              players={players}
              total={questions.length}
              votes={votes}
              wide
              reveal
            />
            <p className="mt-6 text-center font-bold">Get ready for the next question</p>
          </section>
        )}
        {isIntermission && !isArena(quiz.game_mode) && (
          <div className="flex min-h-[78vh] items-center justify-center">
            <div className="text-center">
              <div className="mx-auto flex size-28 animate-pulse items-center justify-center rounded-full bg-primary text-primary-foreground shadow-2xl">
                <ChevronRight className="size-14" />
              </div>
              <p className="mt-8 text-xs font-black uppercase tracking-[.3em] text-primary">Intermission</p>
              <h1 className="mt-2 text-5xl font-black sm:text-7xl">{isLast ? 'Final results' : 'Next up'}</h1>
              <p className="mt-3 text-muted-foreground">
                {isLast ? 'Calculating final results…' : 'Get ready for the next question.'}
              </p>
            </div>
          </div>
        )}
        {(isReveal || isAnswering || isResults) && currentQ && (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
            <section>
              <header className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-black uppercase tracking-[.3em] text-primary">{quiz.title}</p>
                  <h1 className="mt-1 text-2xl font-black sm:text-3xl">
                    Question {current + 1} <span className="text-muted-foreground">/ {questions.length}</span>
                  </h1>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {isAnswering && (
                    <span className="flex items-center gap-2 rounded-2xl border bg-card px-4 py-2.5 text-sm font-black tabular-nums">
                      <Users className="size-4 text-primary" />
                      {totalVotes}/{players.length} answered
                    </span>
                  )}
                  {isAnswering && (
                    <span
                      className={`rounded-2xl border px-5 py-2.5 text-xl font-black tabular-nums transition-colors ${remaining <= 5 ? 'border-red-500/40 bg-red-500/10 text-red-600 timer-danger' : 'bg-card'}`}
                    >
                      {remaining}s
                    </span>
                  )}
                  {isAnswering && (
                    <Button variant="outline" disabled={moving} onClick={() => void showResults()}>
                      <Eye className="mr-2 size-4" />
                      Reveal
                    </Button>
                  )}
                  {isResults ? (
                    <Button disabled={moving} onClick={() => void (isLast ? endQuiz() : intermission())}>
                      {isLast ? <Trophy className="mr-2 size-4" /> : <SkipForward className="mr-2 size-4" />}
                      {isLast ? 'Final results' : 'Next question'}
                    </Button>
                  ) : (
                    <Button variant="outline" disabled={moving} onClick={() => void skipQuestion()}>
                      <SkipForward className="mr-2 size-4" />
                      Skip
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    aria-pressed={!autoAdvance}
                    title={
                      autoAdvance
                        ? 'Stay on the results until you press Next'
                        : 'Move on from results automatically'
                    }
                    onClick={() => setAutoAdvance((v) => !v)}
                  >
                    {autoAdvance ? <Pause className="mr-2 size-4" /> : <Play className="mr-2 size-4" />}
                    {autoAdvance ? 'Pause' : 'Resume'}
                  </Button>
                  <Button
                    variant="destructive"
                    disabled={moving}
                    onClick={() => {
                      if (
                        window.confirm(
                          'End the quiz for everyone now? Players go straight to the final results.',
                        )
                      )
                        void endQuiz();
                    }}
                  >
                    <Square className="mr-2 size-4" />
                    End quiz
                  </Button>
                </div>
              </header>
              <Card className="mt-5 overflow-hidden rounded-[1.75rem] border-0 shadow-xl">
                <CardContent className="p-5 sm:p-7">
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-primary/10 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-primary">
                      {isReveal ? 'Question reveal' : isAnswering ? 'Answering now' : 'Results'}
                    </span>
                    {isAnswering && (
                      <span className="text-xs font-bold text-muted-foreground">
                        {quiz.game_mode === 'confidence'
                          ? 'Pick an answer, then lock a multiplier'
                          : 'Choose once · locked after selection'}
                      </span>
                    )}
                  </div>
                  <h2
                    key={currentQ.id}
                    className="mt-4 text-center text-2xl font-black leading-tight sm:text-4xl animate-in fade-in zoom-in-95 slide-in-from-bottom-3 duration-500"
                  >
                    {currentQ.question}
                  </h2>
                  {isAnswering && (
                    <div className="mx-auto mt-6 h-2 w-full max-w-3xl overflow-hidden rounded-full bg-muted">
                      <div
                        className={`h-full rounded-full transition-[width] duration-100 ${remaining <= 5 ? 'bg-red-500' : 'bg-primary'}`}
                        style={{
                          width: `${Math.max(0, Math.min(100, (remaining / Math.max(1, currentQ.time_limit_seconds || 30)) * 100))}%`,
                        }}
                      />
                    </div>
                  )}
                </CardContent>
              </Card>
              <div className="mt-5 grid min-h-[60vh] grid-cols-1 gap-4 sm:grid-cols-2 sm:grid-rows-2 sm:gap-5">
                {options.map((o, i) => {
                  const visible = isAnswering || isResults || i < revealed;
                  const count = answerCounts[o.letter] || 0;
                  const pct = totalVotes ? Math.round((count / totalVotes) * 100) : 0;
                  const correctAnswer = currentQ.correct_answer === o.letter;
                  if (!visible)
                    return (
                      <div
                        key={`${o.letter}-hidden`}
                        className="min-h-56 rounded-[1.75rem] border border-dashed bg-muted/20 sm:min-h-0"
                      />
                    );
                  return (
                    <div
                      key={`${o.letter}-shown`}
                      className={`relative flex min-h-44 items-center overflow-hidden rounded-[1.5rem] border border-white/10 p-6 shadow-lg transition-all duration-300 sm:min-h-0 sm:p-8 answer-pop ${o.bg} ${o.fg} ${isResults && correctAnswer ? 'ring-4 ring-white ring-offset-2 ring-offset-background scale-[1.01] result-correct' : ''} ${isResults && !correctAnswer ? 'opacity-40 saturate-50' : ''}`}
                    >
                      <OptionIcon opt={o} white />
                      <div className="ml-5 min-w-0">
                        <p className="text-xs font-black uppercase tracking-wider opacity-80">
                          Answer {o.letter}
                        </p>
                        <p className="mt-2 text-xl font-black leading-snug sm:text-3xl lg:text-4xl">
                          {currentQ[o.key]}
                        </p>
                      </div>
                      {isResults && (
                        <div className="absolute right-6 top-6 flex items-center gap-2 text-base font-black">
                          {correctAnswer && (
                            <span className="flex items-center gap-1 rounded-full bg-white/25 px-2.5 py-1 text-xs uppercase tracking-wider">
                              <Check className="size-3.5" />
                              Correct
                            </span>
                          )}
                          {count} · {pct}%
                        </div>
                      )}
                      {isResults && (
                        <div className="absolute inset-x-0 bottom-0 h-2 bg-black/15">
                          <div
                            className="h-full bg-white/80 transition-[width] duration-700"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {isReveal && (
                <p className="mt-4 text-center text-sm font-bold text-muted-foreground">
                  Answers are being revealed one by one…
                </p>
              )}
              {isResults && currentQ?.explanation && (
                <div className="edu-pop-in mx-auto mt-5 flex max-w-3xl items-start gap-3 rounded-2xl border border-amber-300/60 bg-amber-50 p-4 text-left dark:border-amber-900/60 dark:bg-amber-950/30">
                  <Lightbulb className="mt-0.5 size-5 shrink-0 text-amber-500" />
                  <div>
                    <p className="text-xs font-black uppercase tracking-wider text-amber-700 dark:text-amber-300">
                      Why
                    </p>
                    <p className="mt-1 text-base font-semibold sm:text-lg">{currentQ.explanation}</p>
                  </div>
                </div>
              )}
              {isResults && (
                <p
                  className={`mt-4 text-center text-xs font-bold uppercase tracking-[.2em] text-muted-foreground ${autoAdvance ? 'animate-pulse' : ''}`}
                >
                  {autoAdvance
                    ? `${isLast ? 'Final results' : 'Next question'} in ${advanceIn}s`
                    : `Paused · press ${isLast ? 'Final results' : 'Next question'} when you’re ready`}
                </p>
              )}
            </section>
            <aside className="lg:self-start lg:mt-0 lg:pt-[calc(2.5rem+36px)]">
              {isArena(quiz.game_mode) ? (
                <ModeBoard
                  mode={quiz.game_mode}
                  players={players}
                  total={questions.length}
                  votes={votes}
                  reveal={isResults}
                />
              ) : (
                <Card className="rounded-[1.5rem] border-0 shadow-xl">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-black uppercase tracking-[.2em] text-primary">
                          Live leaderboard
                        </p>
                        <h2 className="mt-1 text-lg font-black">
                          {quiz?.game_mode === 'teams'
                            ? 'Team race'
                            : quiz?.game_mode === 'climb'
                              ? 'Summit race'
                              : 'Top players'}
                        </h2>
                      </div>
                      <Trophy className="size-5 text-primary" />
                    </div>
                    <div className="mt-3 max-h-[min(420px,calc(100vh-18rem))] space-y-1.5 overflow-y-auto pr-1">
                      <ModeStandings
                        mode={quiz?.game_mode || 'classic'}
                        players={players}
                        teamCount={quiz?.team_count || 2}
                        totalQuestions={questions.length}
                      />
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t pt-2.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      <span>
                        {players.length} {players.length === 1 ? 'player' : 'players'}
                      </span>
                      <span>Updates live</span>
                    </div>
                  </CardContent>
                </Card>
              )}
            </aside>
          </div>
        )}
      </div>
    </main>
  );
}
