'use client';

import { Check, Flag, Gauge, Mountain, Trophy, Users, X } from 'lucide-react';
import {
  GAME_MODES, TEAMS, calibration, modeInfo, rankPlayers, summitSteps, teamStandings,
  type GameMode,
} from '@/lib/quiz/live-modes';

export type StandingPlayer = {
  id: string;
  nickname: string;
  score: number;
  correct_answers: number;
  total_response_time_ms: number;
  team?: number | null;
  streak?: number | null;
};

const ICONS: Record<GameMode, typeof Trophy> = { classic: Trophy, teams: Users, confidence: Gauge, climb: Mountain };
const fmtTime = (ms: number) => (ms > 0 ? `${(ms / 1000).toFixed(1)}s` : '—');

export function ModeIcon({ mode, className = 'size-4' }: { mode: string; className?: string }) {
  const Icon = ICONS[modeInfo(mode).id];
  return <Icon className={className} />;
}

export function ModeBadge({ mode, className = '' }: { mode: string; className?: string }) {
  const info = modeInfo(mode);
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary ${className}`}>
      <ModeIcon mode={info.id} className="size-3.5" />
      {info.name}
    </span>
  );
}

export function ModeRules({ mode, className = '' }: { mode: string; className?: string }) {
  const info = modeInfo(mode);
  return (
    <div className={`rounded-2xl border bg-card/80 p-4 text-left text-sm ${className}`}>
      <p className="flex items-center gap-2 font-bold"><ModeIcon mode={info.id} />{info.name}</p>
      <p className="mt-1 text-muted-foreground">{info.tagline}</p>
      <ul className="mt-2 space-y-1">
        {info.rules.map((rule) => (
          <li key={rule} className="flex gap-2"><Check className="mt-0.5 size-3.5 shrink-0 text-primary" /><span>{rule}</span></li>
        ))}
      </ul>
    </div>
  );
}

export function TeamBadge({ team }: { team?: number | null }) {
  if (team === null || team === undefined || !TEAMS[team]) return null;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black text-white" style={{ background: TEAMS[team].color }}>
      <Users className="size-3.5" />Team {TEAMS[team].name}
    </span>
  );
}

/** Teacher's choice of game mode (and team count for Team Clash). */
export function ModePicker({ mode, teamCount, onMode, onTeamCount }: { mode: GameMode; teamCount: number; onMode: (m: GameMode) => void; onTeamCount: (n: number) => void }) {
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        {GAME_MODES.map((m) => {
          const on = m.id === mode;
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={on}
              onClick={() => onMode(m.id)}
              className={`edu-lift rounded-2xl border p-3 text-left ${on ? 'border-primary bg-primary/[0.06] ring-2 ring-primary/30' : 'hover:border-primary/30'}`}
            >
              <span className="flex items-center gap-2 font-bold">
                <span className={`flex size-8 items-center justify-center rounded-xl ${on ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}><ModeIcon mode={m.id} /></span>
                {m.name}
              </span>
              <span className="mt-1.5 block text-xs leading-5 text-muted-foreground">{m.tagline}</span>
            </button>
          );
        })}
      </div>
      {mode === 'teams' && (
        <div className="edu-enter flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold">Number of teams:</span>
          {[2, 3, 4].map((n) => (
            <button key={n} type="button" onClick={() => onTeamCount(n)} aria-pressed={teamCount === n}
              className={`h-9 rounded-xl border px-3 font-bold transition-colors ${teamCount === n ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted'}`}>
              {n}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Mode-aware standings for the host screen, player screens and the final results. */
export function ModeStandings({
  mode, players, teamCount = 2, totalQuestions = 10, meId, limit = 6,
}: { mode: string; players: StandingPlayer[]; teamCount?: number; totalQuestions?: number; meId?: string; limit?: number }) {
  const info = modeInfo(mode);
  const ranked = rankPlayers(info.id, players);
  if (!players.length) return <p className="rounded-xl bg-muted/40 p-4 text-center text-xs font-semibold text-muted-foreground">Waiting for players…</p>;

  if (info.id === 'teams') {
    const teams = teamStandings(players, teamCount);
    const top = Math.max(1, ...teams.map((t) => t.average));
    return (
      <div className="space-y-2.5">
        {teams.map((t, i) => (
          <div key={t.team} className="rounded-xl border bg-card p-3">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="flex items-center gap-2 font-black"><span className="text-muted-foreground">{i + 1}</span><span className="size-3 rounded-full" style={{ background: t.color }} />{t.name}</span>
              <span className="text-xs text-muted-foreground"><b className="text-base font-black text-foreground tabular-nums">{t.average}</b> avg · {t.members} {t.members === 1 ? 'player' : 'players'}</span>
            </div>
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${(t.average / top) * 100}%`, background: t.color }} />
            </div>
          </div>
        ))}
        <p className="pt-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Team MVPs</p>
        {ranked.slice(0, 3).map((p) => (
          <div key={p.id} className={`flex items-center gap-2 rounded-lg px-2 py-1 text-sm ${p.id === meId ? 'bg-primary/10 font-bold' : ''}`}>
            <span className="size-2.5 rounded-full" style={{ background: p.team !== null && p.team !== undefined ? TEAMS[p.team]?.color : '#999' }} />
            <span className="min-w-0 flex-1 truncate">{p.nickname}</span><span className="font-black tabular-nums">{p.score}</span>
          </div>
        ))}
      </div>
    );
  }

  if (info.id === 'climb') {
    const summit = summitSteps(totalQuestions);
    return (
      <div className="space-y-2">
        {ranked.slice(0, limit).map((p, i) => {
          const pct = Math.min(100, (p.score / summit) * 100);
          return (
            <div key={p.id} className={`rounded-xl border p-2.5 ${p.id === meId ? 'border-primary/40 bg-primary/[0.05]' : 'bg-card'}`}>
              <div className="flex items-center gap-2 text-sm">
                <span className="w-5 text-xs font-black text-muted-foreground">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate font-bold">{p.nickname}</span>
                {(p.streak || 0) >= 3 && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-black text-amber-700 dark:text-amber-300">{p.streak} streak</span>}
                <span className="text-xs font-black tabular-nums">{p.score * 10} m</span>
              </div>
              <div className="relative mt-1.5 h-2.5 rounded-full bg-gradient-to-r from-emerald-200 via-amber-200 to-slate-300 dark:from-emerald-900 dark:via-amber-900 dark:to-slate-700">
                <Mountain className="absolute -top-1.5 size-5 -translate-x-1/2 text-foreground transition-[left] duration-700 ease-out" style={{ left: `${Math.max(3, pct)}%` }} />
                <Flag className="absolute -top-2 right-0 size-4 text-red-500" />
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {ranked.slice(0, limit).map((p, i) => (
        <div key={p.id} className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${p.id === meId ? 'border-primary/40 bg-primary/[0.06]' : 'bg-card'}`}>
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-black">{i + 1}</span>
          <span className="min-w-0 flex-1 truncate text-sm font-bold">{p.nickname}</span>
          {info.id === 'confidence'
            ? <span className="shrink-0 text-xs font-black tabular-nums">{p.score} pts</span>
            : <><span className="shrink-0 text-xs font-black">{p.correct_answers} ✓</span><span className="shrink-0 text-[10px] font-semibold text-muted-foreground">{fmtTime(p.total_response_time_ms)}</span></>}
        </div>
      ))}
    </div>
  );
}

/** Confidence Bet: the player's bet before answering. */
export function WagerPicker({ value, onChange, disabled }: { value: number; onChange: (n: 1 | 2 | 3) => void; disabled?: boolean }) {
  const labels: Record<1 | 2 | 3, string> = { 1: 'Not sure', 2: 'Fairly sure', 3: 'Certain' };
  return (
    <div className="rounded-2xl border bg-card p-3">
      <p className="mb-2 flex items-center gap-2 text-sm font-bold"><Gauge className="size-4 text-primary" />How sure are you? Pick your bet first.</p>
      <div className="grid grid-cols-3 gap-2">
        {([1, 2, 3] as const).map((n) => (
          <button key={n} type="button" disabled={disabled} onClick={() => onChange(n)} aria-pressed={value === n}
            className={`rounded-xl border px-2 py-2.5 text-center transition-[background-color,border-color,transform] active:scale-95 ${value === n ? 'edu-pop border-primary bg-primary text-primary-foreground' : 'hover:bg-muted'}`}>
            <span className="block text-lg font-black">{n}×</span>
            <span className="block text-[11px] font-semibold opacity-80">{labels[n]}</span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Right: +{100 * value} · Wrong: {value === 1 ? 'no loss' : `−${50 * (value - 1)}`}</p>
    </div>
  );
}

type ReviewRow = {
  id: string; question_order: number; question: string;
  option_a: string; option_b: string; option_c: string; option_d: string;
  correct_answer: string; explanation?: string | null;
  my_answer?: { answer: string; correct: boolean; points_earned?: number | null; wager?: number | null } | null;
};

/** End of game: what to learn from. Wrong and missed questions first. */
export function AnswerReview({ rows, mode, confidence }: { rows: ReviewRow[]; mode: string; confidence?: ReturnType<typeof calibration> | null }) {
  if (!rows.length) return null;
  const sorted = [...rows].sort((a, b) => Number(Boolean(a.my_answer?.correct)) - Number(Boolean(b.my_answer?.correct)) || a.question_order - b.question_order);
  const option = (row: ReviewRow, letter?: string | null) => (letter ? `${letter}. ${row[`option_${letter.toLowerCase()}` as 'option_a'] || ''}` : 'No answer');
  return (
    <div className="mt-8 space-y-3 text-left">
      {mode === 'confidence' && confidence && (
        <div className="rounded-2xl border bg-muted/30 p-4">
          <p className="flex items-center gap-2 font-bold"><Gauge className="size-4 text-primary" />How well your confidence matched</p>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            {confidence.map((c) => (
              <div key={c.wager} className="rounded-xl bg-card p-3">
                <p className="text-xs font-semibold text-muted-foreground">Bet {c.wager}×</p>
                <p className="text-xl font-black tabular-nums">{c.answered ? `${Math.round((c.correct / c.answered) * 100)}%` : '—'}</p>
                <p className="text-[11px] text-muted-foreground">{c.answered ? `${c.correct}/${c.answered} right` : 'No answers yet'}</p>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Compare your accuracy at each level. Revisit any question you felt certain about but missed.</p>
        </div>
      )}
      <h2 className="text-lg font-black">Review your answers</h2>
      {sorted.map((row) => {
        const ok = Boolean(row.my_answer?.correct);
        return (
          <div key={row.id} className={`rounded-2xl border p-4 ${ok ? 'border-emerald-500/30 bg-emerald-500/[0.04]' : 'border-red-500/30 bg-red-500/[0.04]'}`}>
            <p className="flex items-start gap-2 font-bold">
              {ok ? <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <X className="mt-0.5 size-4 shrink-0 text-red-600" />}
              <span>{row.question_order + 1}. {row.question}</span>
            </p>
            {!ok && <p className="mt-2 text-sm text-muted-foreground">Your answer: <span className="font-semibold text-foreground">{option(row, row.my_answer?.answer)}</span></p>}
            <p className="mt-1 text-sm text-muted-foreground">Correct answer: <span className="font-semibold text-emerald-700 dark:text-emerald-400">{option(row, row.correct_answer)}</span></p>
            {row.explanation && <p className="mt-2 rounded-xl bg-card p-3 text-sm leading-6">{row.explanation}</p>}
          </div>
        );
      })}
    </div>
  );
}
