import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calibration, clampScore, pickTeam, rankPlayers, scoreAnswer, teamStandings } from '../lib/quiz/live-modes.ts';

const limitMs = 20_000;

test('classic keeps 1 point per correct answer', () => {
  assert.equal(scoreAnswer('classic', { correct: true, elapsedMs: 5000, limitMs }).points, 1);
  assert.equal(scoreAnswer('classic', { correct: false, elapsedMs: 5000, limitMs }).points, 0);
});

test('team clash rewards correct answers and speed', () => {
  assert.equal(scoreAnswer('teams', { correct: true, elapsedMs: 0, limitMs }).points, 150);
  assert.equal(scoreAnswer('teams', { correct: true, elapsedMs: limitMs, limitMs }).points, 100);
  assert.equal(scoreAnswer('teams', { correct: false, elapsedMs: 0, limitMs }).points, 0);
});

test('confidence bet scales gains and losses with the bet', () => {
  assert.equal(scoreAnswer('confidence', { correct: true, elapsedMs: 1, limitMs, wager: 3 }).points, 300);
  assert.equal(scoreAnswer('confidence', { correct: false, elapsedMs: 1, limitMs, wager: 3 }).points, -100);
  assert.equal(scoreAnswer('confidence', { correct: false, elapsedMs: 1, limitMs, wager: 1 }).points, 0);
  assert.equal(scoreAnswer('confidence', { correct: true, elapsedMs: 1, limitMs, wager: 99 }).points, 100, 'bad bets fall back to 1x');
  assert.equal(clampScore(50, -100), 0, 'score never goes below zero');
});

test('summit climb: steps, speed step, streak bonus and sliding back', () => {
  assert.equal(scoreAnswer('climb', { correct: true, elapsedMs: 15_000, limitMs, streak: 0 }).points, 2);
  assert.equal(scoreAnswer('climb', { correct: true, elapsedMs: 4_000, limitMs, streak: 0 }).points, 3);
  const third = scoreAnswer('climb', { correct: true, elapsedMs: 15_000, limitMs, streak: 2 });
  assert.deepEqual(third, { points: 3, streak: 3 });
  assert.deepEqual(scoreAnswer('climb', { correct: false, elapsedMs: 1, limitMs, streak: 5 }), { points: -1, streak: 0 });
});

test('teams fill up evenly and score by member average', () => {
  assert.equal(pickTeam(3, []), 0);
  assert.equal(pickTeam(3, [0, 1]), 2);
  assert.equal(pickTeam(2, [0, 1, 0]), 1);
  const standings = teamStandings([{ team: 0, score: 300 }, { team: 0, score: 100 }, { team: 1, score: 250 }], 2);
  assert.equal(standings[0].name, 'Rajawali');
  assert.equal(standings[0].average, 250);
  assert.equal(standings[1].average, 200);
});

test('ranking: classic by correct answers, other modes by score', () => {
  const players = [
    { id: 'a', score: 500, correct_answers: 2, total_response_time_ms: 9000 },
    { id: 'b', score: 200, correct_answers: 3, total_response_time_ms: 9000 },
  ];
  assert.equal(rankPlayers('classic', players)[0].id, 'b');
  assert.equal(rankPlayers('confidence', players)[0].id, 'a');
});

test('calibration counts answers per bet level', () => {
  const c = calibration([{ wager: 3, correct: true }, { wager: 3, correct: false }, { wager: 1, correct: true }]);
  assert.deepEqual(c.find((x) => x.wager === 3), { wager: 3, answered: 2, correct: 1 });
});

test('ridge rewards speed, with a different tradeoff after the speed window closes', () => {
  const score = (elapsedMs, correct=true, streak=0) =>
    scoreAnswer('climb', {route:'ridge', correct, elapsedMs, limitMs, streak});
  assert.equal(score(8000).points, 4);
  assert.equal(score(8001).points, 1);
  assert.equal(score(8000,true,2).points, 5);
  assert.deepEqual(score(12000,false,5), {points:-2, streak:0});
  assert.equal(clampScore(1,score(0,false).points), 0);
  assert.equal(scoreAnswer('climb',{route:'other',correct:true,elapsedMs:8000,limitMs}).points,3);
});

test('a confidence shield costs no points, resets on a wrong pick and never multiplies rewards', () => {
  const pick = (correct,streak,wager=3) => scoreAnswer('confidence',{correct,streak,wager,elapsedMs:0,limitMs});
  assert.equal(pick(false,1).points,-100);
  const second=pick(true,1,1);
  assert.equal(second.streak,2);
  assert.deepEqual(pick(true,second.streak),{points:300,streak:3});
  const blocked=pick(false,second.streak);
  assert.deepEqual(blocked,{points:0,streak:0});
  assert.equal(pick(false,blocked.streak,2).points,-50);
  assert.equal(pick(false,9,1).streak,0);
});
