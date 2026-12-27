'use client';

import { memo, useId } from 'react';
import { Flag, Mountain, ShieldCheck, Zap } from 'lucide-react';
import { calibration, rankPlayers, shieldReady, summitSteps } from '@/lib/quiz/live-modes';
import type { StandingPlayer } from './modes';
import styles from './arena.module.css';

export type ArenaMode = 'climb' | 'confidence';
export type Vote = { wager: number | null; correct: boolean };
export const isArena = (mode?: string | null): mode is ArenaMode => mode === 'climb' || mode === 'confidence';
const route = [
  [25, 138],
  [82, 119],
  [133, 121],
  [172, 88],
  [226, 94],
  [252, 64],
  [285, 64],
  [315, 32],
];
function position(score: number, goal: number) {
  const x = Math.max(0, Math.min(1, score / goal)) * (route.length - 1);
  const i = Math.min(route.length - 2, Math.floor(x));
  return route[i].map((v, k) => v + (route[i + 1][k] - v) * (x - i));
}

// A single trail shared by the player's altimeter and the teacher's projector.
export const MountainMap = memo(function MountainMap({
  goal,
  score,
  racers,
}: {
  goal: number;
  score?: number;
  racers?: StandingPlayer[];
}) {
  const id = useId();
  const path = route.map((p) => p.join(',')).join(' ');
  const markers = racers?.slice(0, 3) ?? [{ id: 'me', score: score ?? 0 }];
  return (
    <svg className={styles.map} viewBox="0 0 360 160" aria-hidden="true">
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor="#205684" />
          <stop offset="1" stopColor="#8ce5dc" />
        </linearGradient>
        <g id={id + 'p'} fill="#0b3441">
          <path d="M0 -33L-7 -16H-4L-10 -6H-6L-13 3H13L6 -6H10L4 -16H7Z" />
        </g>
      </defs>
      <path fill={`url(#${id})`} d="M0 0H360V160H0Z" />
      <circle cx="56" cy="47" r="32" fill="#ffebae" opacity=".16" />
      <circle cx="56" cy="47" r="23" fill="#ffe8aa" />
      <path
        stroke="#bfe7ff"
        strokeWidth="2"
        d="M6 48h36m-12 5h25m112-22h44m-27-6h10m-93 1h28m-21-5h7"
        opacity=".65"
      />
      <path fill="#629db4" d="M0 76l33-19 31 22 48-38 30 35 38-20 41 38 41-47 64 58 34-48V160H0Z" />
      <path fill="#d0fcfc" d="M85 62l27-21 17 20-16-9-5 8-5-5Z" />
      <path fill="#25587b" d="M0 105l46-34 60 41 68-56 34 31 44-44 20 24 43-38 45 45V160H0Z" />
      <path
        fill="#397994"
        d="M174 56l-4 31-20 14-7 32-37-21zm78-13-2 23-26 39-16-18zm63-14-13 48-30 20-21-12Z"
      />
      <path
        fill="#eafff8"
        d="M140 84l34-28 25 23-20-9-6 7-6-8zm90-19 22-22 16 19-16-7-8 9-2-5zm50-5 35-31 34 34-24-11-6 4-8-13-12 13-1-5Z"
      />
      <path fill="#155566" d="M0 135l58-19 27-9 43 10 39-31 58 4 22-26 40-3 28-29-13 39 15 19 43-10V160H0Z" />
      <path fill="#103f51" d="M0 149l100-13 63-29 65 6 55-32 31 21 46-13V160H0Z" />
      <polyline points={path} fill="none" stroke="#092d42" strokeWidth="7" strokeLinejoin="round" />
      <polyline
        points={path}
        fill="none"
        stroke="#ffe0a1"
        strokeWidth="3"
        strokeDasharray="4 5"
        strokeLinecap="round"
      />
      <path stroke="#fff" strokeWidth="2" d="M315 32V7" />
      <path fill="#ff6137" d="M316 7l22 4-6 5 6 6-22-3Z" />
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <use
          key={i}
          href={'#' + id + 'p'}
          transform={`translate(${i < 3 ? i * 26 + 60 : 225 + i * 21} 158) scale(${[0.52, 0.68, 0.94, 0.66, 1.3, 1, 1.75][i]})`}
        />
      ))}
      {markers.map((p, i) => {
        const [x, y] = position(p.score, goal);
        const color = ['#ffbe39', '#9bdefb', '#ff9772'][i];
        return (
          <g
            key={p.id}
            style={{
              transform: `translate(${Math.max(14, x + (racers ? (i - (markers.length - 1) / 2) * 22 : 0))}px,${y}px)`,
              transition: 'transform .85s cubic-bezier(.15,.8,.2,1)',
            }}
          >
            {racers ? (
              <>
                <circle r="11" fill={color} stroke="#132b46" strokeWidth="2" />
                <text y="4.5" textAnchor="middle" fill="#11253d" fontSize="13" fontWeight="900">
                  {i + 1}
                </text>
              </>
            ) : (
              <g stroke="#112c44" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
                <ellipse rx="12" ry="3" cy="2" fill="#0a2939" opacity=".5" />
                <path d="M-5-7l-4 7h4m8-6 4 6h4" fill="none" strokeWidth="4" />
                <rect x="-12" y="-19" width="8" height="13" rx="3" fill="#e45736" />
                <path fill="#ffc43d" d="M-4-20h9l3 14H-7Z" />
                <path d="M13-17l-2 19M3-12l9-2" />
                <circle cy="-23" r="9" fill="#ffddaa" />
                <path fill="#ff7839" d="M-10-23a10 10 0 0 1 20-2l3 2Z" />
                <path d="M2-21h.5m4 0h.5M-6-15h11" />
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
});

export function Shield({ streak }: { streak: number }) {
  const ready = shieldReady(streak);
  return (
    <span className={styles.shield} data-ready={ready}>
      <ShieldCheck size={18} />
      {ready ? 'Shield ready' : `Shield ${streak}/2`}
    </span>
  );
}

export function ModeBoard({
  mode,
  players,
  total,
  votes = [],
  reveal = false,
  meId,
  wide = false,
}: {
  mode: ArenaMode;
  players: StandingPlayer[];
  total: number;
  votes?: Vote[];
  reveal?: boolean;
  meId?: string;
  wide?: boolean;
}) {
  const climbing = mode === 'climb';
  const ranked = rankPlayers(mode, players);
  const me = ranked.findIndex((p) => p.id === meId);
  const limit = wide ? 6 : 5;
  const visible = ranked.slice(0, limit);
  if (me >= limit) visible[limit - 1] = ranked[me];
  const goal = summitSteps(total);
  return (
    <section className={styles.board} data-mode={mode} data-wide={wide}>
      <div>
        <h2>
          {climbing ? <Mountain /> : <Zap />}
          {climbing ? 'Summit Climb' : 'Confidence Bet'}
        </h2>
        {climbing ? (
          <>
            <MountainMap goal={goal} racers={ranked} />
            <p>
              <Flag size={14} /> Summit at {goal * 10} m
            </p>
          </>
        ) : (
          !meId && (
            <>
              <p>
                {votes.length} locked · {players.length} {players.length === 1 ? 'player' : 'players'}
              </p>
              <div className={styles.histogram}>
                {calibration(votes).map((v) => (
                  <div key={v.wager}>
                    <b>{v.wager}×</b>
                    <span>
                      <i style={{ width: (100 * v.answered) / Math.max(1, votes.length) + '%' }} />
                    </span>
                    <strong>{reveal ? `${v.correct}/${v.answered}` : v.answered}</strong>
                  </div>
                ))}
              </div>
              <p>{reveal ? 'Correct / locked at each level' : 'Confidence picks this round'}</p>
            </>
          )
        )}
      </div>
      <div>
        <h3>{meId ? 'Your position' : 'Standings'}</h3>
        <ol>
          {visible.map((p, i) => (
            <li data-me={meId === p.id} key={p.id}>
              <strong>{p.id === meId ? me + 1 : i + 1}</strong>
              <span>{p.nickname}</span>
              {!climbing && shieldReady(p.streak || 0) && <ShieldCheck aria-label="Shield ready" size={16} />}
              <b>{climbing ? p.score * 10 + ' m' : p.score + ' pts'}</b>
            </li>
          ))}
        </ol>
        {ranked.length === 0 && <p>Waiting for players…</p>}
      </div>
    </section>
  );
}
