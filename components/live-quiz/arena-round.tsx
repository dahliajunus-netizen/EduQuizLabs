'use client';

import { useState } from 'react';
import {
  Check,
  Clock3,
  Flag,
  LockKeyhole,
  Mountain,
  ShieldCheck,
  Timer,
  TrendingUp,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { clampScore, scoreAnswer, shieldReady, SPEED_WINDOW, summitSteps } from '@/lib/quiz/live-modes';
import type { StandingPlayer } from './modes';
import { MountainMap, Shield, ModeBoard, type ArenaMode } from './arena-board';
import styles from './arena.module.css';

type RoundQuestion = {
  question: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
};
type Props = {
  mode: ArenaMode;
  player: StandingPlayer;
  question: RoundQuestion;
  index: number;
  total: number;
  status: string;
  remainingMs: number;
  limitMs: number;
  opensIn: number;
  open: boolean;
  locked: boolean;
  submitting: boolean;
  answer: string;
  responseTime: number | null;
  result: boolean | null;
  earned: number | null;
  correctAnswer: string;
  explanation: string | null;
  ranking: StandingPlayer[];
  submitError: string;
  error: string;
  wager: number;
  submit: (letter: string, level: 1 | 2 | 3, route: 'trail' | 'ridge') => void;
};
const signed = (n: number) => (n > 0 ? '+' + n : String(n));
const seconds = (ms: number) => Math.ceil(ms / 1000);
const options = ['A', 'B', 'C', 'D'];

export function ArenaRound(props: Props) {
  const {
    mode,
    player,
    question,
    index,
    total,
    status,
    remainingMs,
    limitMs,
    opensIn,
    open,
    locked,
    submitting,
    answer,
    responseTime,
    result,
    earned,
    correctAnswer,
    explanation,
    ranking,
    submitError,
    error,
    wager,
    submit,
  } = props;
  const [start] = useState(player);
  const [restored] = useState(locked || status === 'results');
  const [selected, setSelected] = useState('');
  const [route, setRoute] = useState<'trail' | 'ridge'>('trail');
  const pickLabel =
    mode === 'climb' ? (restored ? '' : route === 'ridge' ? ' · Ridge' : ' · Trail') : ' · ' + wager + '×';
  const climbing = mode === 'climb';
  const showing = status === 'results';
  const finished = status === 'intermission';
  const goal = summitSteps(total);
  const progress = remainingMs / limitMs;
  const elapsedMs = locked && responseTime !== null ? responseTime : limitMs - remainingMs;
  const speedy = elapsedMs <= limitMs * SPEED_WINDOW;
  const choices = [question.option_a, question.option_b, question.option_c, question.option_d];
  const timeout = open && remainingMs <= 0;
  const enabled = open && !timeout && !locked && !submitting;
  const streak = start.streak || 0;
  const loss = (n: number) => clampScore(start.score, n) - start.score;
  const preview = (correct: boolean, level: number, path: 'trail' | 'ridge') =>
    scoreAnswer(mode, { correct, wager: level, route: path, limitMs, elapsedMs, streak }).points;
  const score = showing ? player.score : start.score;
  const rank = ranking.findIndex((p) => p.id === player.id);
  const delta = earned ?? (result === null ? player.score - start.score : 0);
  // A reloaded player already has the new score and streak. Keep those
  // hidden until results, including the shield hint and mountain marker.
  const waitingAfterReload = restored && locked && !showing;
  const shielded =
    !climbing &&
    result === false &&
    wager > 1 &&
    (restored ? earned === 0 && player.score > 0 : shieldReady(streak));
  const effect = climbing
    ? result === true && player.score >= goal
      ? 'Summit reached!'
      : result === true
        ? 'Moving up!'
        : delta < 0
          ? 'Slipped back'
          : 'Holding position'
    : shielded
      ? 'Shield saved you!'
      : result === true
        ? 'Correct!'
        : result === null
          ? 'Time’s up'
          : 'Not quite';
  const showAnswer = correctAnswer && choices[options.indexOf(correctAnswer)];
  const units = climbing ? ' m' : ' pts';
  const value = (n: number) => (climbing ? n * 10 : n);
  const statusText = !open
    ? `Opens in ${seconds(opensIn)}s`
    : timeout
      ? 'Time’s up'
      : `${seconds(remainingMs)}s`;

  if (finished)
    return (
      <main className={styles.arena} data-mode={mode}>
        <div className={styles.breakScreen}>
          <h1>{rank >= 0 ? `You’re #${rank + 1}` : 'Round complete'}</h1>
          <ModeBoard mode={mode} players={ranking} meId={player.id} total={total} wide />
          <p>
            {index + 1 >= total
              ? 'Final results coming up…'
              : climbing
                ? 'Next round · Choose your route'
                : 'Next round · Pick an answer, then lock it'}
          </p>
        </div>
      </main>
    );
  return (
    <main className={styles.arena} data-mode={mode}>
      <div className={styles.console}>
        <header>
          <span>
            {climbing ? <Mountain /> : <Zap />}
            {climbing ? 'Summit Climb' : 'Confidence Bet'}
          </span>
          <b>
            {index + 1} / {total}
          </b>
          {showing ? (
            <strong>#{rank >= 0 ? rank + 1 : '–'}</strong>
          ) : (
            <strong data-low={open && remainingMs <= 5000}>
              <Clock3 size={17} />
              {statusText}
            </strong>
          )}
        </header>
        {!showing && (
          <div className={styles.timer}>
            <div style={{ transform: `scaleX(${progress})` }} />
          </div>
        )}
        {error && (
          <p role="status" className={styles.error}>
            <WifiOff size={16} /> Reconnecting…
          </p>
        )}
        {waitingAfterReload ? null : climbing ? (
          <div className={styles.scenery}>
            <MountainMap goal={goal} score={score} />
            <div>
              <b>{score * 10} m</b>
              <span>
                <Flag size={14} />
                {goal * 10} m
              </span>
            </div>
          </div>
        ) : (
          <div className={styles.bank}>
            <strong>
              <Zap size={24} fill="currentColor" />
              {score} <small>pts</small>
            </strong>
            <Shield streak={showing ? player.streak || 0 : streak} />
          </div>
        )}
        {showing ? (
          <section className={styles.payout} data-win={result === true} role="status">
            <div className={styles.stamp}>
              {result === null ? <Timer /> : result ? <Check /> : shielded ? <ShieldCheck /> : <X />}
            </div>
            <h1>{effect}</h1>
            <strong>
              {signed(value(delta))}
              {units}
            </strong>
            <p>
              {result === null
                ? 'No answer'
                : `${result ? 'Correct' : 'Incorrect'}${pickLabel}${responseTime !== null ? ' · ' + (responseTime / 1000).toFixed(2) + 's' : ''}`}
            </p>
            {showAnswer && (
              <div className={styles.solution}>
                <b>
                  {correctAnswer} · {showAnswer}
                </b>
                {explanation && <p>{explanation}</p>}
              </div>
            )}
            {climbing && result === true && (
              <p>{(player.streak || 0) >= 3 ? 'Streak bonus +10 m' : `${player.streak} correct in a row`}</p>
            )}
            {!climbing && result && player.streak === 2 && <p>Shield unlocked for the next pick</p>}
            {rank >= 0 && (
              <p>
                Rank {rank + 1} of {ranking.length}
              </p>
            )}
          </section>
        ) : (
          <>
            <h1>{question.question}</h1>
            {climbing && !restored && (
              <div>
                <div className={styles.prompt}>
                  <strong>{locked ? 'Route locked' : 'Choose your route'}</strong>
                  <span>
                    {locked ? (
                      speedy ? (
                        'Fast pick'
                      ) : (
                        'Standard pick'
                      )
                    ) : speedy ? (
                      <>
                        <Zap size={14} fill="currentColor" />
                        Fast · {seconds(Math.max(0, remainingMs - limitMs * (1 - SPEED_WINDOW)))}s
                      </>
                    ) : (
                      'Speed window closed'
                    )}
                  </span>
                </div>
                <div className={styles.routes} role="group" aria-label="Climbing route">
                  {(['trail', 'ridge'] as const).map((path) => (
                    <button
                      type="button"
                      key={path}
                      aria-pressed={path === route}
                      onClick={() => setRoute(path)}
                      disabled={locked || timeout}
                    >
                      <span>
                        {path === 'trail' ? <TrendingUp size={19} /> : <Mountain size={19} />}
                        {path === 'trail' ? 'Trail' : 'Ridge'}
                      </span>
                      <b>+{preview(true, 1, path) * 10} m</b>
                      <small>Miss {loss(preview(false, 1, path)) * 10} m</small>
                    </button>
                  ))}
                </div>
                <p className={styles.hint}>
                  {locked
                    ? 'Waiting for the class'
                    : streak >= 2
                      ? 'Streak active · +10 m included'
                      : speedy
                        ? 'After speed ends, Trail +20 m · Ridge +10 m'
                        : 'Tap an answer to lock your route'}
                </p>
              </div>
            )}
            {!climbing && !waitingAfterReload && (
              <div className={styles.prompt}>
                <strong>
                  {locked
                    ? 'Answer locked'
                    : selected
                      ? 'Change your pick or lock it'
                      : '1. Pick your answer'}
                </strong>
                <span>{shieldReady(streak) ? 'Loss protected' : '2 correct → shield'}</span>
              </div>
            )}
            <div className={styles.choices} role="group" aria-label="Answers">
              {options.map((letter, i) => {
                const chosen = locked ? answer === letter : selected === letter;
                return (
                  <button
                    type="button"
                    key={letter}
                    disabled={!enabled}
                    aria-pressed={chosen}
                    onClick={() => (climbing ? submit(letter, 1, route) : setSelected(letter))}
                  >
                    <b>{letter}</b>
                    <span>{choices[i]}</span>
                    {chosen && (locked ? <LockKeyhole size={18} /> : <Check size={19} />)}
                  </button>
                );
              })}
            </div>
            {locked || timeout ? (
              <div className={styles.lock} role="status">
                <LockKeyhole size={18} />
                {submitting ? 'Sending…' : locked ? `${answer} locked${pickLabel}` : 'Time’s up'}
                {!submitting && ' · Waiting for results'}
              </div>
            ) : !climbing ? (
              <div className={styles.lockTray}>
                <div className={styles.prompt}>
                  <strong>{selected ? `2. Lock answer ${selected}` : '2. Tap a multiplier to lock'}</strong>
                </div>
                <div className={styles.levels}>
                  {([1, 2, 3] as const).map((n) => (
                    <button
                      type="button"
                      key={n}
                      disabled={!enabled || !selected}
                      onClick={() => submit(selected, n, 'trail')}
                    >
                      <strong>{n}×</strong>
                      <b>+{preview(true, n, 'trail')}</b>
                      <small>
                        {shieldReady(streak) ? 'Protected' : `Miss ${loss(preview(false, n, 'trail'))}`}
                      </small>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className={styles.hint}>{open ? 'Tap an answer to climb' : 'Get ready to climb'}</p>
            )}
            {submitError && (
              <p role="alert" className={styles.error}>
                {submitError} Try again.
              </p>
            )}
          </>
        )}
      </div>
    </main>
  );
}
