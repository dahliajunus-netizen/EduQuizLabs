'use client';

import { useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { StatTile, scoreStats } from '@/components/score-analytics';

export type QuestionRate = { label: string; question: string; correct: number; total: number };

const BINS = [
  { label: '0–19', min: 0, max: 20 },
  { label: '20–39', min: 20, max: 40 },
  { label: '40–59', min: 40, max: 60 },
  { label: '60–79', min: 60, max: 80 },
  { label: '80–100', min: 80, max: 101 },
];

const fmt = (n: number | null, suffix = '') => (n === null ? '—' : `${Number.isInteger(n) ? n : n.toFixed(1)}${suffix}`);

/** Teacher view of one test: summary numbers, score spread and per-question results. */
export default function TestAnalytics({
  scores,
  enrolled,
  questionRates,
}: {
  /** Latest score per student, 0-100. */
  scores: number[];
  enrolled: number;
  questionRates: QuestionRate[];
}) {
  const [passMark, setPassMark] = useState(75);
  const [hover, setHover] = useState<string | null>(null);
  const stats = scoreStats(scores, passMark);
  const bins = BINS.map((b) => ({ ...b, count: scores.filter((s) => s >= b.min && s < b.max).length }));
  const maxBin = Math.max(1, ...bins.map((b) => b.count));
  const hardest = [...questionRates].filter((q) => q.total > 0).sort((a, b) => a.correct / a.total - b.correct / b.total)[0];

  return (
    <div className="space-y-4 rounded-2xl border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h4 className="flex items-center gap-2 font-bold">
          <BarChart3 className="size-4 text-primary" />
          Score analytics
        </h4>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          Pass mark (KKM)
          <input
            type="number"
            min={0}
            max={100}
            value={passMark}
            onChange={(e) => setPassMark(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
            className="h-8 w-16 rounded-md border bg-background px-2 text-sm text-foreground"
          />
        </label>
      </div>

      {scores.length === 0 ? (
        <p className="rounded-xl border border-dashed p-5 text-center text-sm text-muted-foreground">No submissions yet. Analytics appear after the first student submits.</p>
      ) : (
        <>
          <div className="edu-stagger grid grid-cols-2 gap-3 md:grid-cols-6">
            <StatTile label="Submitted" value={`${scores.length}/${Math.max(enrolled, scores.length)}`} />
            <StatTile label="Average" value={fmt(stats.average)} />
            <StatTile label="Median" value={fmt(stats.median)} />
            <StatTile label="Highest" value={fmt(stats.best)} />
            <StatTile label="Lowest" value={fmt(stats.lowest)} />
            <StatTile label={`Passed ≥${passMark}`} value={fmt(stats.passRate, '%')} />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <div>
              <p className="mb-2 text-sm font-semibold">Score spread <span className="font-normal text-muted-foreground">(students per range)</span></p>
              <div className="flex h-36 items-end gap-[2px] border-b border-border/70">
                {bins.map((b) => (
                  <div
                    key={b.label}
                    className="relative flex h-full flex-1 flex-col items-center justify-end"
                    onMouseEnter={() => setHover(`bin:${b.label}`)}
                    onMouseLeave={() => setHover(null)}
                  >
                    {b.count > 0 && <span className="mb-1 text-xs font-semibold tabular-nums">{b.count}</span>}
                    <span
                      className={`edu-bar-y block w-3/4 rounded-t-[4px] transition-colors ${hover === `bin:${b.label}` ? 'bg-primary' : 'bg-primary/70'}`}
                      style={{ height: `${(b.count / maxBin) * 85}%`, minHeight: b.count ? 4 : 0 }}
                      title={`${b.label}: ${b.count} student${b.count === 1 ? '' : 's'}`}
                    />
                  </div>
                ))}
              </div>
              <div className="mt-1 flex gap-[2px] text-center text-[11px] text-muted-foreground">
                {bins.map((b) => <span key={b.label} className="flex-1">{b.label}</span>)}
              </div>
            </div>

            <div>
              <p className="mb-2 text-sm font-semibold">Correct answers per question</p>
              {hardest && (
                <p className="mb-2 text-xs text-muted-foreground">
                  Hardest: <span className="font-semibold text-foreground">{hardest.label}</span> ({Math.round((hardest.correct / hardest.total) * 100)}% correct)
                </p>
              )}
              <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                {questionRates.map((q) => {
                  const pct = q.total ? Math.round((q.correct / q.total) * 100) : 0;
                  return (
                    <div key={q.label} className="grid grid-cols-[2.5rem_1fr_5.5rem] items-center gap-2 text-xs" title={q.question}>
                      <span className="font-semibold">{q.label}</span>
                      <span className="h-2.5 overflow-hidden rounded-full bg-muted">
                        <span className="edu-bar-x block h-full rounded-full bg-primary/80" style={{ width: `${pct}%` }} />
                      </span>
                      <span className="text-right tabular-nums text-muted-foreground">{pct}% · {q.correct}/{q.total}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
