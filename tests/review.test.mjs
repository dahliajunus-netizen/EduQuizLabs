import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deadlineISO, deadlineInput, displayDeadline } from '../lib/quiz/deadline.ts';
import { afterResults } from '../lib/quiz/live-timing.ts';
import { calculateScore, isCorrect, questionBreakdown } from '../lib/quiz/scoring.ts';

test('one question goes straight to the podium and multi-question games pause only between questions', () => {
  assert.equal(afterResults(0, 1), 'finished');
  assert.deepEqual(
    [0, 1, 2].map((i) => afterResults(i, 3)),
    ['intermission', 'intermission', 'finished'],
  );
});

test('one instant appears at the correct local time in Jakarta and Kuala Lumpur', () => {
  const original = process.env.TZ;
  try {
    process.env.TZ = 'Asia/Jakarta';
    const due = deadlineISO('2027-01-31T23:30');
    assert.equal(due, '2027-01-31T16:30:00.000Z');
    assert.match(displayDeadline(due), /23:30 GMT\+7/);
    process.env.TZ = 'Asia/Kuala_Lumpur';
    assert.equal(deadlineInput(due), '2027-02-01T00:30');
    assert.match(displayDeadline(due), /00:30 GMT\+8/);
    assert.equal(deadlineISO(deadlineInput(due)), due);
    process.env.TZ = 'Europe/Berlin';
    assert.equal(deadlineISO('2027-03-28T02:30'), null);
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

test('optional dates and invalid date input', () => {
  for (const raw of ['', '2027-02-30T12:15', '2027-03-31', 'not a date'])
    assert.equal(deadlineISO(raw), null);
  assert.equal(deadlineInput(null), '');
  assert.equal(displayDeadline(''), '');
});

test('classroom example gives points only for correct answers, with rounding at the end', () => {
  const qs = [
    { id: 'one', question_type: 'multiple-choice', correct_answer: 'B' },
    { id: 'two', question_type: 'true-false', correct_answer: 'False' },
  ];
  const answers = { one: 'B', two: 'True' };
  assert.deepEqual(
    qs.map((q) => (isCorrect(q, answers[q.id]) ? 50 : 0)),
    [50, 0],
  );
  assert.equal(calculateScore(qs, answers), 50);
  assert.equal(
    calculateScore([...qs, { id: 'three', question_type: 'fill_blank', option_a: '1,000 || 1000' }], {
      ...answers,
      three: '1,000',
    }),
    66.67,
  );
});

test('unanswered questions never receive points, including missing keys', () => {
  assert.equal(isCorrect({ question_type: 'true_false' }, undefined), false);
  assert.equal(isCorrect({ correct_answer: 'A' }, ''), false);
  assert.equal(isCorrect({ question_type: 'fill_blank', option_a: '1,000' }, '1'), false);
  assert.equal(isCorrect({ question_type: 'fill_blank', option_a: '["Seoul","서울"]' }, 'seoul'), true);
});

test('displayed question points sum to the grade and a maximum of 100', () => {
  assert.deepEqual(questionBreakdown([], {}), []);
  for (const n of [1, 2, 3, 6, 7, 11, 33, 99]) {
    const questions = Array.from({ length: n }, (_, i) => ({ id: String(i), correct_answer: 'A' }));
    for (let k = 0; k <= n; k++) {
      const answers = Object.fromEntries(questions.slice(0, k).map(({ id }) => [id, 'A']));
      const rows = questionBreakdown(questions, answers);
      const sum = (items) => items.reduce((total, row) => total + Math.round(row.points * 100), 0);
      assert.equal(sum(rows), 10000);
      assert.equal(sum(rows.filter((r) => r.ok)), Math.round(100 * calculateScore(questions, answers)));
    }
  }
});
