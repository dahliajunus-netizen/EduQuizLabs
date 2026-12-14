'use client';

import { useMemo, useState } from 'react';
import { BarChart3, Table2 } from 'lucide-react';

export type ScoreItem = {
  name: string;
  /** 0-100 */
  score: number;
  date?: string | null;
  kind?: 'test' | 'assignment';
};

export type ScoreStats = {
  count: number;
  average: number | null;
  median: number | null;
  best: number | null;
  lowest: number | null;
  passRate: number | null;
};

const round = (n: number) => Math.round(n * 100) / 100;

export function scoreStats(scores: number[], passMark = 75): ScoreStats {
  const valid = scores.filter((n) => Number.isFinite(n));
  if (!valid.length) return { count: 0, average: null, median: null, best: null, lowest: null, passRate: null };
  const sorted = [...valid].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return {
    count: valid.length,
    average: round(valid.reduce((s, n) => s + n, 0) / valid.length),
    median: round(median),
    best: round(sorted[sorted.length - 1]),
    lowest: round(sorted[0]),
    passRate: Math.round((valid.filter((n) => n >= passMark).length / valid.length) * 100),
  };
}

export function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border bg-muted/20 p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-black tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

const fmt = (n: number | null, suffix = '') => (n === null ? '—' : `${Number.isInteger(n) ? n : n.toFixed(1)}${suffix}`);

/**
 * Single-series bar chart of scores over time, with a pass-mark line,
 * hover details and a table view. Used on the student and parent dashboards.
 */
export function ScoreAnalytics({
  items,
  title = 'Score analytics',
  passMark = 75,
  emptyText = 'No graded tests or assignments yet.',
}: {
  items: ScoreItem[];
  title?: string;
  passMark?: number;
  emptyText?: string;
}) {
  const [showTable, setShowTable] = useState(false);
  const [hover, setHover] = useState<number | null>(null);

  const ordered = useMemo(
    () =>
      [...items]
        .filter((i) => Number.isFinite(i.score))
        .sort((a, b) => (a.date ? new Date(a.date).getTime() : 0) - (b.date ? new Date(b.date).getTime() : 0)),
    [items],
  );
  const stats = useMemo(() => scoreStats(ordered.map((i) => i.score), passMark), [ordered, passMark]);
  const recent = ordered.slice(-20);
  const trend = useMemo(() => {
    if (ordered.length < 4) return null;
    const half = Math.floor(ordered.length / 2);
    const avg = (xs: ScoreItem[]) => xs.reduce((s, i) => s + i.score, 0) / xs.length;
    return round(avg(ordered.slice(half)) - avg(ordered.slice(0, half)));
  }, [ordered]);

  return (
    <section className="edu-enter rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <BarChart3 className="size-5 text-primary" />
          {title}
        </h2>
        {ordered.length > 0 && (
          <button
            type="button"
            onClick={() => setShowTable((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-muted"
          >
            {showTable ? <BarChart3 className="size-3.5" /> : <Table2 className="size-3.5" />}
            {showTable ? 'Show chart' : 'Show table'}
          </button>
        )}
      </div>

      {ordered.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <>
          <div className="edu-stagger grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatTile label="Average" value={fmt(stats.average)} hint={`${stats.count} graded`} />
            <StatTile label="Best" value={fmt(stats.best)} />
            <StatTile label="Lowest" value={fmt(stats.lowest)} />
            <StatTile
              label={`Passed (≥${passMark})`}
              value={fmt(stats.passRate, '%')}
              hint={trend === null ? undefined : trend >= 0 ? `Trend: +${trend} pts` : `Trend: ${trend} pts`}
            />
          </div>

          {showTable ? (
            <div className="mt-5 overflow-x-auto rounded-xl border">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-left">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Item</th>
                    <th className="px-3 py-2 font-semibold">Type</th>
                    <th className="px-3 py-2 text-right font-semibold">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {[...ordered].reverse().map((item, i) => (
                    <tr key={`${item.name}-${i}`}>
                      <td className="px-3 py-2">{item.name}</td>
                      <td className="px-3 py-2 capitalize text-muted-foreground">{item.kind || 'test'}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">{item.score.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="mt-5">
              <p className="mb-2 text-xs text-muted-foreground">
                Last {recent.length} scores, oldest to newest. Dashed line: pass mark ({passMark}).
              </p>
              <div className="relative h-44 rounded-xl border-b border-l border-border/70 pl-1" onMouseLeave={() => setHover(null)}>
                <div
                  className="pointer-events-none absolute inset-x-0 border-t border-dashed border-muted-foreground/50"
                  style={{ bottom: `${passMark}%` }}
                />
                <div className="flex h-full items-end gap-[2px]">
                  {recent.map((item, i) => (
                    <button
                      key={`${item.name}-${i}`}
                      type="button"
                      className="group relative flex h-full flex-1 items-end focus:outline-none"
                      onMouseEnter={() => setHover(i)}
                      onFocus={() => setHover(i)}
                      aria-label={`${item.name}: ${item.score.toFixed(1)}`}
                    >
                      <span
                        className={`edu-bar-y block w-full max-w-10 rounded-t-[4px] mx-auto transition-colors ${hover === i ? 'bg-primary' : 'bg-primary/70'}`}
                        style={{ height: `${Math.max(1.5, Math.min(100, item.score))}%` }}
                      />
                    </button>
                  ))}
                </div>
                {hover !== null && recent[hover] && (
                  <div className="pointer-events-none absolute -top-2 left-1/2 z-10 -translate-x-1/2 -translate-y-full rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                    <p className="font-semibold text-foreground">{recent[hover].name}</p>
                    <p className="text-muted-foreground">
                      {recent[hover].score.toFixed(1)} · {recent[hover].kind || 'test'}
                      {recent[hover].date ? ` · ${new Date(recent[hover].date!).toLocaleDateString()}` : ''}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
