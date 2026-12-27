import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { clampScore, scoreAnswer } from '../lib/quiz/live-modes.ts';
import { LIVE_QUIZ_REVEAL_MS } from '../lib/quiz/live-timing.ts';

const db = new PGlite();
const room = randomUUID(),
  question = randomUUID(),
  user = randomUUID();
const start = 1800000000000;
const migration = readFileSync(
  new URL('../supabase/migrations/20261227190000_live_answer.sql', import.meta.url),
  'utf8',
);

before(async () => {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create table live_quizzes (id uuid primary key, game_mode text, current_question int, status text, question_started_at timestamptz);
    create table live_quiz_questions (id uuid primary key, quiz_id uuid, question_order int, time_limit_seconds int, correct_answer text);
    create table live_quiz_players (id uuid primary key, quiz_id uuid, nickname text, student_id uuid, score int, streak int, team smallint, correct_answers int default 0, total_response_time_ms bigint default 0);
    create table live_quiz_answers (quiz_id uuid, question_id uuid, player_id uuid, answer text, correct boolean, response_time_ms int, points_earned int, wager smallint, unique(question_id,player_id));
    grant select,insert,update on all tables in schema public to service_role;
    insert into live_quizzes values ('${room}','classic',0,'answering',to_timestamp(${start}/1000));
    insert into live_quiz_questions values ('${question}','${room}',0,20,'B');
  `);
  await db.exec(migration);
  await db.exec('set role service_role;');
});
after(async () => {
  await db.close();
});

async function player({ score = 50, streak = 0, owner = null } = {}) {
  const id = randomUUID();
  await db.query(
    "insert into live_quiz_players(id,quiz_id,nickname,score,streak,student_id) values ($1,$2,'test',$3,$4,$5)",
    [id, room, score, streak, owner],
  );
  return id;
}

async function submit(
  id,
  {
    guest = id,
    account = null,
    letter = 'B',
    wager = 1,
    route = 'trail',
    elapsedMs = 1000,
    q = question,
  } = {},
) {
  const { rows } = await db.query(
    'select public.submit_live_answer_v1($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as result',
    [room, q, id, account, guest, letter, wager, route === 'ridge', start + elapsedMs, LIVE_QUIZ_REVEAL_MS],
  );
  return rows[0].result;
}

test('direct API users cannot execute the service-only transaction', async () => {
  for (const role of ['anon', 'authenticated', 'service_role']) {
    const { rows } = await db.query(
      "select has_function_privilege($1::name, 'public.submit_live_answer_v1(uuid,uuid,uuid,uuid,uuid,text,integer,boolean,bigint,integer)','execute') as allowed",
      [role],
    );
    assert.equal(rows[0].allowed, role === 'service_role');
  }
});

test('match all four mode previews, speed boundaries, shields and score floors', async () => {
  for (const mode of ['classic', 'teams', 'climb', 'confidence']) {
    await db.query("update live_quizzes set game_mode=$1,status='answering'", [mode]);
    for (const elapsedMs of [0, 8000, 8001, 19800, 20000]) {
      for (const correct of [true, false]) {
        for (const [wager, route, streak] of [
          [1, 'trail', 0],
          [2, 'ridge', 1],
          [3, 'trail', 2],
          [3, 'ridge', 4],
          [3, 'ridge', 0],
        ]) {
          const id = await player({ streak });
          const {
            saved,
            answer,
            player: p,
          } = await submit(id, { letter: correct ? 'B' : 'A', elapsedMs, wager, route });
          const expected = scoreAnswer(mode, { correct, wager, route, elapsedMs, limitMs: 20000, streak });
          assert.ok(saved);
          assert.equal(
            p.score,
            clampScore(50, expected.points),
            JSON.stringify({ mode, elapsedMs, correct, route, wager, streak }),
          );
          assert.equal(p.streak, expected.streak);
          assert.equal(p.correct_answers, Number(correct));
          assert.equal(p.total_response_time_ms, elapsedMs);
          assert.equal(answer.points_earned, p.score - 50);
          assert.equal(answer.wager, mode === 'confidence' ? wager : null);
        }
      }
    }
  }
});

test('check ownership on first pick and retry, including after reveal', async () => {
  const id = await player({ owner: user }),
    guest = await player();
  assert.equal((await submit(id)).status, 403);
  assert.equal((await submit(guest, { guest: null, account: user })).status, 403);
  const first = await submit(id, { account: user, guest: null });
  assert.ok(first.saved);
  await db.exec("update live_quizzes set status='results'");
  assert.equal((await submit(id, { account: randomUUID() })).status, 403);
  assert.equal((await submit(guest)).status, 409);
  const replay = await submit(id, { account: user, letter: 'D' });
  assert.equal(replay.saved, false);
  assert.deepEqual(replay.answer, first.answer);
  assert.deepEqual(replay.player, first.player);
});

test('enforce the scheduled opening, expiry, question and grace windows', async () => {
  await db.exec("update live_quizzes set status='question_reveal'");
  const id = await player();
  const tap = (elapsedMs) => submit(id, { elapsedMs: LIVE_QUIZ_REVEAL_MS + elapsedMs });
  assert.equal((await tap(-301)).status, 409);
  assert.equal((await tap(21501)).status, 409);
  assert.equal((await tap(-300)).answer.response_time_ms, 0);
  await db.exec("update live_quizzes set status='answering'");
  assert.equal((await submit(await player(), { q: randomUUID() })).status, 409);
  assert.equal((await submit(await player(), { elapsedMs: 21500 })).answer.response_time_ms, 20000);
});

test('a failed scoreboard write rolls back the pick and allows retry', async () => {
  const id = await player();
  await db.exec(
    "reset role; alter table live_quiz_players add constraint simulated_failure check (id <> '" +
      id +
      "' or correct_answers=0); set role service_role;",
  );
  await assert.rejects(submit(id), /simulated_failure/);
  const { rows } = await db.query('select count(*) as n from live_quiz_answers where player_id=$1', [id]);
  assert.equal(Number(rows[0].n), 0);
  await db.exec(
    'reset role; alter table live_quiz_players drop constraint simulated_failure; set role service_role;',
  );
  assert.equal((await submit(id)).saved, true);
});
