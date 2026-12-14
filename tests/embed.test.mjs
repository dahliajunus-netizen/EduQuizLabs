import { test } from 'node:test';
import assert from 'node:assert/strict';
import { embedFor } from '../lib/embed.ts';

test('Canva share links become embed links', () => {
  assert.equal(embedFor('https://www.canva.com/design/DAF1/tok2/edit?utm=x')?.src, 'https://www.canva.com/design/DAF1/tok2/view?embed');
  assert.equal(embedFor('https://www.canva.com/design/DAF1/view')?.src, 'https://www.canva.com/design/DAF1/view?embed');
});

test('Google and YouTube links are embedded; others are not', () => {
  assert.equal(embedFor('https://docs.google.com/presentation/d/abc/edit')?.src, 'https://docs.google.com/presentation/d/abc/preview');
  assert.equal(embedFor('https://youtu.be/dQw4w9WgXcQ')?.provider, 'youtube');
  assert.equal(embedFor('https://example.com/file.pdf'), null);
  assert.equal(embedFor('javascript:alert(1)'), null);
});
