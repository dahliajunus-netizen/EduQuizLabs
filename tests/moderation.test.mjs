import { test } from 'node:test';
import assert from 'node:assert/strict';
import { containsBlockedTerm, ruleViolation, sanitizeMessage } from '../lib/moderation.ts';

test('blocks English and Indonesian profanity, including disguised spellings', () => {
  for (const bad of ['you are a bitch', 'dasar anjing', 'anjiiing lu', 'f.u.c.k this', 'k0nt0l', 'kontolnya', 'b4ngs4t']) {
    assert.equal(containsBlockedTerm(bad), true, bad);
  }
});

test('does not block ordinary school words', () => {
  for (const ok of ['Can someone help with the assignment?', 'Class starts at 7', 'Scunthorpe is a town', 'push it to the top', 'sekolah tasikmalaya', 'cocktail of ideas']) {
    assert.equal(containsBlockedTerm(ok), false, ok);
  }
});

test('blocks links, contact details and spam', () => {
  assert.match(ruleViolation('join www.example.com') || '', /Links/);
  assert.match(ruleViolation('wa me 0812 3456 7890') || '', /phone|emails/i);
  assert.match(ruleViolation('mail me at kid@example.com') || '', /Links|emails/);
  assert.match(ruleViolation('ig: @mycoolname') || '', /social/);
  assert.match(ruleViolation('THIS IS ALL CAPS SHOUTING') || '', /capital/);
  assert.match(ruleViolation('hiiiiiiiiiii') || '', /repeated/);
  assert.equal(ruleViolation('Good luck on the test tomorrow!'), null);
});

test('sanitizes invisible characters and spacing', () => {
  assert.equal(sanitizeMessage('  hi​   there  '), 'hi there');
});
