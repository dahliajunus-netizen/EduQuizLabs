import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  acceptsSnapshot,
  answersOpenAt,
  createServerClock,
  LIVE_QUIZ_REVEAL_MS,
} from '../lib/quiz/live-timing.ts';

const room = (status, current_question = 0, id = 'room') => ({ id, status, current_question });
test('ignore late reads, including the previous question and events after the final', () => {
  assert.equal(acceptsSnapshot(room('results'), room('answering')), false);
  assert.equal(acceptsSnapshot(room('question_reveal', 1), room('intermission')), false);
  assert.equal(acceptsSnapshot(room('finished'), room('question_reveal', 1)), false);
});
test('allow refreshed scores, skipped phases on reconnect and a new room', () => {
  assert.equal(acceptsSnapshot(room('results'), room('results')), true);
  assert.equal(acceptsSnapshot(room('answering'), room('results', 2)), true);
  assert.equal(acceptsSnapshot(room('finished'), room('lobby', -1, 'other')), true);
});
test('the reveal countdown and answering phase agree despite delayed responses', () => {
  const start = Date.now();
  const open = answersOpenAt('question_reveal', new Date(start).toISOString());
  assert.equal(open, start + LIVE_QUIZ_REVEAL_MS);
  assert.equal(answersOpenAt('answering', new Date(open).toISOString()), open);
  assert.equal(answersOpenAt('results', new Date(start).toISOString()), null);
  const clock = createServerClock();
  clock.sync(new Date(start + 3000).toISOString(), start);
  clock.sync(new Date(start + 3000).toISOString(), start + 900);
  assert.ok(clock.now() >= start + 3000);
});
