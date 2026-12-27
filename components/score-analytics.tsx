'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Check, Table2, TrendingDown, TrendingUp } from 'lucide-react';

export type ScoreItem = {
  name: string;
  /** 0-100 */
  score: number;
  date?: string | null;
  kind?: 'test' | 'assignment';
  classCode?: string | null;
};

export type ClassOption = { code: string; name?: string | null };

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

export function StatTile({ label, value, hint, tone }: { label: string; value: string; hint?: React.ReactNode; tone?: 'up' | 'down' }) {
  return (
    <div className="rounded-2xl border bg-muted/20 p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className={`mt-1 text-2xl font-black tabular-nums ${tone === 'up' ? 'text-emerald-600 dark:text-emerald-400' : tone === 'down' ? 'text-red-600 dark:text-red-400' : ''}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

const fmt = (n: number | null, suffix = '') => (n === null ? '—' : `${Number.isInteger(n) ? n : n.toFixed(1)}${suffix}`);
const shortDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '');

// Chart geometry (SVG user units).
const H = 240;
const PAD = { top: 16, right: 20, bottom: 40, left: 36 };
const STEP = 64; // horizontal space per score

type Labels = {
  allClasses: string; average: string; latest: string; change: string; passed: string;
  test: string; assignment: string; showTable: string; showChart: string; noneForFilter: string;
  sinceFirst: string; graded: string; timelineHint: string; item: string; type: string; date: string; score: string; klass: string;
};
const EN: Labels = {
  allClasses: 'All classes', average: 'Average', latest: 'Latest', change: 'First → latest', passed: 'Passed',
  test: 'Test', assignment: 'Assignment', showTable: 'Show table', showChart: 'Show chart',
  noneForFilter: 'No graded work in the selected classes yet.', sinceFirst: 'since the first score', graded: 'graded',
  timelineHint: 'Every graded test and assignment in the order you did them, first to latest.',
  item: 'Item', type: 'Type', date: 'Date', score: 'Score', klass: 'Class',
};
const ID: Labels = {
  allClasses: 'Semua kelas', average: 'Rata-rata', latest: 'Terbaru', change: 'Pertama → terbaru', passed: 'Lulus',
  test: 'Tes', assignment: 'Tugas', showTable: 'Lihat tabel', showChart: 'Lihat grafik',
  noneForFilter: 'Belum ada nilai di kelas yang dipilih.', sinceFirst: 'sejak nilai pertama', graded: 'dinilai',
  timelineHint: 'Semua tes dan tugas yang sudah dinilai, urut dari yang pertama sampai terbaru.',
  item: 'Nama', type: 'Jenis', date: 'Tanggal', score: 'Nilai', klass: 'Kelas',
};

/**
 * Progress over time: every graded test and assignment from first to latest,
 * filterable by one, several or all classes. Used on the student and parent dashboards.
 */
export function ScoreAnalytics({
  items,
  classes = [],
  title = 'Score analytics',
  passMark = 75,
  emptyText = 'No graded tests or assignments yet.',
  language = 'en',
}: {
  items: ScoreItem[];
  classes?: ClassOption[];
  title?: string;
  passMark?: number;
  emptyText?: string;
  language?: string;
}) {
  const t = language === 'id' ? ID : EN;
  const [showTable, setShowTable] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  // Empty selection means "all classes".
  const [selected, setSelected] = useState<string[]>([]);
  // The chart fills its box; with many scores it gets wider and scrolls sideways.
  const boxRef = useRef<HTMLDivElement>(null);
  const [boxWidth, setBoxWidth] = useState(0);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const update = () => setBoxWidth(el.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [showTable, items.length]);

  const classList = useMemo(() => {
    const byCode = new Map<string, string>();
    for (const c of classes) if (c.code && !byCode.has(c.code)) byCode.set(c.code, c.name || c.code);
    for (const i of items) if (i.classCode && !byCode.has(i.classCode)) byCode.set(i.classCode, i.classCode);
    return [...byCode.entries()].map(([code, name]) => ({ code, name, count: items.filter((i) => i.classCode === code).length }));
  }, [classes, items]);
  const className = useMemo(() => new Map(classList.map((c) => [c.code, c.name])), [classList]);

  const ordered = useMemo(
    () =>
      items
        .filter((i) => Number.isFinite(i.score))
        .filter((i) => !selected.length || (i.classCode && selected.includes(i.classCode)))
        .sort((a, b) => (a.date ? new Date(a.date).getTime() : 0) - (b.date ? new Date(b.date).getTime() : 0)),
    [items, selected],
  );
  const stats = useMemo(() => scoreStats(ordered.map((i) => i.score), passMark), [ordered, passMark]);
  const first = ordered[0];
  const last = ordered[ordered.length - 1];
  const change = ordered.length >= 2 ? round(last.score - first.score) : null;

  const toggle = (code: string) =>
    setSelected((cur) => {
      const next = cur.includes(code) ? cur.filter((c) => c !== code) : [...cur, code];
      return next.length === classList.length ? [] : next; // every class picked = "All"
    });

  // Chart points.
  const width = Math.max(boxWidth || 560, PAD.left + PAD.right + Math.max(1, ordered.length - 1) * STEP + 24);
  const innerH = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + 12 + (ordered.length <= 1 ? (width - PAD.left - PAD.right - 24) / 2 : i * ((width - PAD.left - PAD.right - 24) / (ordered.length - 1)));
  const y = (score: number) => PAD.top + innerH * (1 - Math.max(0, Math.min(100, score)) / 100);
  const points = ordered.map((item, i) => ({ item, cx: x(i), cy: y(item.score) }));
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${p.cx.toFixed(1)},${p.cy.toFixed(1)}`).join(' ');
  const area = points.length > 1 ? `${line} L${points[points.length - 1].cx.toFixed(1)},${PAD.top + innerH} L${points[0].cx.toFixed(1)},${PAD.top + innerH} Z` : '';
  const labelEvery = Math.max(1, Math.ceil(ordered.length / 14));
  const hovered = hover !== null ? points[hover] : null;

  return (
    <section className="edu-enter rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <BarChart3 className="size-5 text-primary" />
          {title}
        </h2>
        {items.length > 0 && (
          <button
            type="button"
            onClick={() => setShowTable((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-muted"
          >
            {showTable ? <BarChart3 className="size-3.5" /> : <Table2 className="size-3.5" />}
            {showTable ? t.showChart : t.showTable}
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <>
          {classList.length > 1 && (
            <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter by class">
              <button
                type="button"
                aria-pressed={!selected.length}
                onClick={() => setSelected([])}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${!selected.length ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
              >
                {!selected.length && <Check className="size-3.5" />}
                {t.allClasses}
              </button>
              {classList.map((c) => {
                const on = selected.includes(c.code);
                return (
                  <button
                    key={c.code}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(c.code)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${on ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
                  >
                    {on && <Check className="size-3.5" />}
                    {c.name}
                    <span className="tabular-nums opacity-60">{c.count}</span>
                  </button>
                );
              })}
            </div>
          )}

          {ordered.length === 0 ? (
            <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{t.noneForFilter}</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <StatTile label={t.average} value={fmt(stats.average)} hint={`${stats.count} ${t.graded}`} />
                <StatTile label={t.latest} value={fmt(last ? round(last.score) : null)} hint={last ? `${last.name} · ${shortDate(last.date)}` : undefined} />
                <StatTile
                  label={t.change}
                  value={change === null ? '—' : `${change > 0 ? '+' : ''}${fmt(change)}`}
                  tone={change === null || change === 0 ? undefined : change > 0 ? 'up' : 'down'}
                  hint={change === null ? undefined : <span className="inline-flex items-center gap-1">{change >= 0 ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}{t.sinceFirst}</span>}
                />
                <StatTile label={`${t.passed} (≥${passMark})`} value={fmt(stats.passRate, '%')} />
              </div>

              {showTable ? (
                <div className="mt-5 overflow-x-auto rounded-xl border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/40 text-left">
                      <tr>
                        <th className="px-3 py-2 font-semibold">#</th>
                        <th className="px-3 py-2 font-semibold">{t.item}</th>
                        <th className="px-3 py-2 font-semibold">{t.klass}</th>
                        <th className="px-3 py-2 font-semibold">{t.type}</th>
                        <th className="px-3 py-2 font-semibold">{t.date}</th>
                        <th className="px-3 py-2 text-right font-semibold">{t.score}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {ordered.map((item, i) => (
                        <tr key={`${item.name}-${i}`}>
                          <td className="px-3 py-2 tabular-nums text-muted-foreground">{i + 1}</td>
                          <td className="px-3 py-2">{item.name}</td>
                          <td className="px-3 py-2 text-muted-foreground">{item.classCode ? className.get(item.classCode) || item.classCode : '—'}</td>
                          <td className="px-3 py-2 text-muted-foreground">{item.kind === 'assignment' ? t.assignment : t.test}</td>
                          <td className="px-3 py-2 text-muted-foreground">{shortDate(item.date) || '—'}</td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums">{item.score.toFixed(1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="mt-5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>{t.timelineHint}</span>
                    <span className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-primary" />{t.test}</span>
                      <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rotate-45 rounded-[2px] bg-chart-2" />{t.assignment}</span>
                      <span className="inline-flex items-center gap-1.5"><span className="w-4 border-t border-dashed border-muted-foreground" />{passMark}</span>
                    </span>
                  </div>
                  <div ref={boxRef} className="relative overflow-x-auto rounded-xl border bg-muted/10" onMouseLeave={() => setHover(null)}>
                    <div className="relative" style={{ width }}>
                      <svg viewBox={`0 0 ${width} ${H}`} width={width} height={H} className="block" role="img" aria-label={`${title}: ${ordered.length} ${ordered.length===1?'score':'scores'} from ${shortDate(first?.date)} to ${shortDate(last?.date)}`}>
                        {[0, 25, 50, 75, 100].map((v) => (
                          <g key={v}>
                            <line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth={1} />
                            <text x={PAD.left - 8} y={y(v) + 4} textAnchor="end" className="fill-muted-foreground text-[10px]">{v}</text>
                          </g>
                        ))}
                        <line x1={PAD.left} x2={width - PAD.right} y1={y(passMark)} y2={y(passMark)} className="stroke-muted-foreground" strokeDasharray="4 4" strokeWidth={1} />
                        {area && <path d={area} className="fill-primary/10 edu-fade" />}
                        {points.length > 1 && (
                          <path key={selected.join('|')} d={line} pathLength={1} className="edu-draw fill-none stroke-primary" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                        )}
                        {hovered && <line x1={hovered.cx} x2={hovered.cx} y1={PAD.top} y2={PAD.top + innerH} className="stroke-muted-foreground/60" strokeWidth={1} />}
                        {points.map((p, i) => (
                          <g key={i}>
                            {p.item.kind === 'assignment' ? (
                              <rect
                                x={p.cx - 5} y={p.cy - 5} width={10} height={10} rx={2}
                                transform={`rotate(45 ${p.cx} ${p.cy})`}
                                className={`fill-chart-2 stroke-card transition-[stroke-width] ${hover === i ? 'stroke-[3]' : ''}`} strokeWidth={2}
                              />
                            ) : (
                              <circle cx={p.cx} cy={p.cy} r={hover === i ? 6.5 : 5} className="fill-primary stroke-card transition-[r]" strokeWidth={2} />
                            )}
                            {(i % labelEvery === 0 || i === points.length - 1) && (
                              <text x={p.cx} y={H - PAD.bottom + 18} textAnchor="middle" className="fill-muted-foreground text-[10px]">{shortDate(p.item.date) || `#${i + 1}`}</text>
                            )}
                            <rect
                              x={p.cx - STEP / 2} y={PAD.top} width={STEP} height={innerH + 24} fill="transparent"
                              onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onClick={() => setHover(i)}
                              tabIndex={0} aria-label={`${p.item.name}: ${p.item.score.toFixed(1)}`}
                            />
                          </g>
                        ))}
                      </svg>
                      {hovered && (
                        <div
                          className={`pointer-events-none absolute z-10 w-max max-w-56 -translate-x-1/2 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md ${hovered.cy < 90 ? '' : '-translate-y-full'}`}
                          // High scores sit near the top, so show the details below the point there.
                          style={{ left: Math.min(Math.max(hovered.cx, 90), width - 90), top: hovered.cy < 90 ? hovered.cy + 14 : hovered.cy - 12 }}
                        >
                          <p className="font-semibold text-foreground">{hovered.item.name}</p>
                          <p className="text-muted-foreground">
                            <span className="font-semibold text-foreground tabular-nums">{hovered.item.score.toFixed(1)}</span>
                            {' · '}{hovered.item.kind === 'assignment' ? t.assignment : t.test}
                            {hovered.item.date ? ` · ${shortDate(hovered.item.date)}` : ''}
                          </p>
                          {hovered.item.classCode && <p className="text-muted-foreground">{className.get(hovered.item.classCode) || hovered.item.classCode}</p>}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
