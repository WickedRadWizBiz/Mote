import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getSentenceAtOffset } from './textSelection';

test('dots, marks and quotes at the end belong to the sentence', () => {
  const text = 'Wait for it... then go on. "Never?!" Yes.';
  const at = (word: string, plus = 0) => getSentenceAtOffset(text, text.indexOf(word) + plus);
  for (const [found, want] of [
    [at('Wait'), 'Wait for it...'],
    [at('...', 1), 'Wait for it...'],
    [at('then'), 'then go on.'],
    [at('Never'), '"Never?!"'],
    [at('Yes'), 'Yes.'],
  ] as const) {
    assert.equal(found.text, want);
    assert.equal(text.slice(found.start, found.end), want);
  }
});
