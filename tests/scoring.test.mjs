import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isCorrect, calculateScore, normalizeLetterSet } from '../lib/quiz/scoring.ts';

test('multiple choice is case and space insensitive', () => {
  assert.equal(isCorrect({ question_type: 'multiple_choice', correct_answer: 'B' }, ' b '), true);
  assert.equal(isCorrect({ question_type: 'multiple_choice', correct_answer: 'B' }, 'C'), false);
});

test('true/false accepts letters and words', () => {
  const q = { question_type: 'true_false', correct_answer: 'A' };
  assert.equal(isCorrect(q, 'true'), true);
  assert.equal(isCorrect(q, 'B'), false);
});

test('complex multiple choice needs exactly the correct set', () => {
  const q = { question_type: 'multiple_select', correct_answer: 'A,C' };
  assert.equal(isCorrect(q, 'C,A'), true);
  assert.equal(isCorrect(q, 'A'), false, 'missing a correct option');
  assert.equal(isCorrect(q, 'A,B,C'), false, 'extra wrong option');
  assert.equal(normalizeLetterSet(['c', 'a', 'c']), 'A,C');
});

test('fill in the blank accepts any listed answer', () => {
  const q = { question_type: 'fill_blank', option_a: 'jakarta || Batavia' };
  assert.equal(isCorrect(q, '  Batavia '), true);
  assert.equal(isCorrect(q, 'bandung'), false);
});

test('matching needs every pair right', () => {
  const q = { question_type: 'matching', option_a: JSON.stringify([{ left: 'H2O', right: 'water' }, { left: 'NaCl', right: 'salt' }]) };
  assert.equal(isCorrect(q, JSON.stringify({ H2O: 'water', NaCl: 'salt' })), true);
  assert.equal(isCorrect(q, JSON.stringify({ H2O: 'water', NaCl: 'sugar' })), false);
});

test('every question weighs the same and a test is out of 100', () => {
  const qs = [
    { id: '1', question_type: 'multiple_choice', correct_answer: 'A' },
    { id: '2', question_type: 'multiple_choice', correct_answer: 'B' },
    { id: '3', question_type: 'multiple_select', correct_answer: 'A,D' },
  ];
  assert.equal(calculateScore(qs, { 1: 'A', 2: 'B', 3: 'D,A' }), 100);
  assert.equal(calculateScore(qs, { 1: 'A', 2: 'C', 3: 'A' }), 33.33);
  assert.equal(calculateScore([], {}), 0);
});
