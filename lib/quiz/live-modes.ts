// Live quiz game modes. Pure functions shared by the server (scoring) and the
// host/player screens (labels, standings), and covered by tests/live-modes.test.mjs.

export type GameMode = 'classic' | 'teams' | 'confidence' | 'climb';

export type ModeInfo = {
  id: GameMode;
  name: string;
  tagline: string;
  /** Short rules shown to the teacher and to players. */
  rules: string[];
};

export const GAME_MODES: ModeInfo[] = [
  {
    id: 'classic',
    name: 'Classic',
    tagline: 'Everyone for themselves. Most correct answers wins, fastest breaks ties.',
    rules: ['1 point for each correct answer.', 'Ties are broken by total answer time.'],
  },
  {
    id: 'teams',
    name: 'Team Clash',
    tagline: 'Players are split into teams. Every member counts, so the whole team has to learn.',
    rules: [
      'Players are put into teams when they join.',
      'Correct answers earn 100 points plus up to 50 for speed.',
      'A team scores the average of its members, so a small team can still win.',
    ],
  },
  {
    id: 'confidence',
    name: 'Confidence Bet',
    tagline: 'Choose your answer, then lock it with a confidence multiplier.',
    rules: [
      'Select an answer, then tap 1×, 2× or 3× to submit before time runs out.',
      'Earn 100, 200 or 300 points. A miss costs 0, 50 or 100 points.',
      'Two correct picks in a row activate a shield. Your next wrong pick costs nothing and resets the streak.',
    ],
  },
  {
    id: 'climb',
    name: 'Summit Climb',
    tagline: 'Pick a trail each round and race your classmates to the summit.',
    rules: [
      'Trail earns 20 m, or 30 m in the first 40% of the timer. A miss costs 10 m.',
      'Ridge earns 40 m while the speed window is open, then 10 m. A miss costs 20 m.',
      'Earn 10 m extra on your third correct answer in a row and each one after. A timeout costs 10 m and resets your streak.',
    ],
  },
];

export function isGameMode(value: unknown): value is GameMode {
  return GAME_MODES.some((m) => m.id === value);
}

export function modeInfo(mode: unknown): ModeInfo {
  return GAME_MODES.find((m) => m.id === mode) || GAME_MODES[0];
}

export const TEAMS = [
  { name: 'Komodo', color: '#16a34a' },
  { name: 'Rajawali', color: '#2563eb' },
  { name: 'Harimau', color: '#ea580c' },
  { name: 'Lumba-lumba', color: '#9333ea' },
] as const;

export type AnswerInput = {
  correct: boolean;
  /** Time from answers opening to the tap. */
  elapsedMs: number;
  limitMs: number;
  /** Confidence Bet only: 1-3. */
  wager?: number | null;
  route?: 'trail' | 'ridge';
  /** Correct answers in a row before this one. */
  streak?: number;
};

export type AnswerScore = {
  /** Added to the player's score (can be negative; clampScore keeps the total at 0 or more). */
  points: number;
  /** The player's streak after this answer. */
  streak: number;
};

export function cleanWager(value: unknown): 1 | 2 | 3 {
  const n = Math.trunc(Number(value));
  return n === 2 || n === 3 ? n : 1;
}

export const SPEED_WINDOW = 0.4;
export const shieldReady = (streak = 0) => streak >= 2;

export function scoreAnswer(mode: GameMode, input: AnswerInput): AnswerScore {
  const streak = input.correct ? Math.max(0, input.streak || 0) + 1 : 0;
  const share = input.limitMs > 0 ? Math.min(1, Math.max(0, input.elapsedMs / input.limitMs)) : 1;
  switch (mode) {
    case 'teams':
      return { points: input.correct ? 100 + Math.round(50 * (1 - share)) : 0, streak };
    case 'confidence': {
      const wager = cleanWager(input.wager);
      return { points: input.correct ? 100 * wager : wager > 1 && !shieldReady(input.streak) ? -50 * (wager - 1) : 0, streak };
    }
    case 'climb': {
      const ridge = input.route === 'ridge';
      if (!input.correct) return { points: ridge ? -2 : -1, streak };
      const fast = share <= SPEED_WINDOW;
      const base = ridge ? (fast ? 4 : 1) : (fast ? 3 : 2);
      return { points: base + (streak >= 3 ? 1 : 0), streak };
    }
    default:
      return { points: input.correct ? 1 : 0, streak };
  }
}

/** Summit Climb and Confidence Bet never go below zero. */
export function clampScore(previous: number, points: number) {
  return Math.max(0, Math.trunc(previous || 0) + Math.trunc(points || 0));
}

export type RankablePlayer = { id: string; score: number; correct_answers: number; total_response_time_ms: number };

export function rankPlayers<T extends RankablePlayer>(mode: GameMode | string, players: T[]): T[] {
  return [...players].sort((a, b) =>
    mode === 'classic' || !isGameMode(mode)
      ? b.correct_answers - a.correct_answers || a.total_response_time_ms - b.total_response_time_ms
      : b.score - a.score || b.correct_answers - a.correct_answers || a.total_response_time_ms - b.total_response_time_ms,
  );
}

/** The team with the fewest players; ties go to the lowest team number. */
export function pickTeam(teamCount: number, teamsOfExistingPlayers: Array<number | null | undefined>) {
  const count = Math.min(4, Math.max(2, Math.trunc(teamCount) || 2));
  const sizes = Array.from({ length: count }, (_, t) => teamsOfExistingPlayers.filter((x) => x === t).length);
  return sizes.indexOf(Math.min(...sizes));
}

export type TeamStanding = { team: number; name: string; color: string; members: number; total: number; average: number };

export function teamStandings(players: Array<{ team?: number | null; score: number }>, teamCount: number): TeamStanding[] {
  const count = Math.min(4, Math.max(2, Math.trunc(teamCount) || 2));
  return Array.from({ length: count }, (_, team) => {
    const members = players.filter((p) => p.team === team);
    const total = members.reduce((s, p) => s + (Number(p.score) || 0), 0);
    return { team, ...TEAMS[team], members: members.length, total, average: members.length ? Math.round(total / members.length) : 0 };
  }).sort((a, b) => b.average - a.average || b.total - a.total);
}

/** Confidence Bet: how often the player was right at each bet level. */
export function calibration(answers: Array<{ wager?: number | null; correct: boolean }>) {
  return ([1, 2, 3] as const).map((wager) => {
    const rows = answers.filter((a) => cleanWager(a.wager) === wager);
    return { wager, answered: rows.length, correct: rows.filter((a) => a.correct).length };
  });
}

/** Summit Climb: steps needed for the summit flag (an excellent but reachable run). */
export function summitSteps(questionCount: number) {
  return Math.max(3, Math.round(questionCount * 3));
}
