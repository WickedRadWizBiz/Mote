import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineBeforeTurn, rememberTurn } from './pageTurns';

const store = () => {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) };
};

test('an untouched picture is written as before, a changed one stays', () => {
  const storage = store();
  rememberTurn([['![a :: page:1, row:4](u)', '![a :: left](u)']], storage);
  assert.equal(lineBeforeTurn('![a :: page:1, row:4](u)', storage), '![a :: left](u)');
  assert.equal(lineBeforeTurn('![a :: page:1, row:5](u)', storage), null);
  rememberTurn([['![a :: page:1, row:4](u)', '![a :: right](u)']], storage);
  assert.equal(lineBeforeTurn('![a :: page:1, row:4](u)', storage), '![a :: right](u)', 'the last time counts');
  assert.equal(JSON.parse(storage.getItem('mote_page_turns')!).length, 1);
});

test('blocked storage still works for this visit, and old pictures are forgotten', () => {
  const blocked = { getItem: () => null, setItem: () => assert.fail('blocked') };
  rememberTurn(Array.from({ length: 230 }, (_, i): [string, string] => [`after ${i}`, `before ${i}`]), { ...blocked, setItem: () => { throw new Error('blocked'); } });
  assert.equal(lineBeforeTurn('after 229', blocked), 'before 229');
  assert.equal(lineBeforeTurn('after 0', blocked), null);
});
