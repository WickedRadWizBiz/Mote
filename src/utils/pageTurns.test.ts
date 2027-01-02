import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linesBeforeTurn, rememberTurn } from './pageTurns';

const lineBeforeTurn = (line: string, storage: Parameters<typeof linesBeforeTurn>[2]) => linesBeforeTurn([line], 'doc-1', storage)[0];

const store = () => {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) };
};

test('an untouched picture is written as before, a changed one stays', () => {
  const storage = store();
  rememberTurn([['![a :: page:1, row:4](u)', '![a :: left](u)']], 'doc-1', storage);
  assert.equal(lineBeforeTurn('![a :: page:1, row:4](u)', storage), '![a :: left](u)');
  assert.equal(lineBeforeTurn('![a :: page:1, row:5](u)', storage), null);
  rememberTurn([['![a :: page:1, row:4](u)', '![a :: right](u)']], 'doc-1', storage);
  assert.equal(lineBeforeTurn('![a :: page:1, row:4](u)', storage), '![a :: right](u)', 'the last time counts');
  assert.equal(JSON.parse(storage.getItem('mote_page_turns')!).length, 1);
});

test('blocked storage still works for this visit, and old pictures are forgotten', () => {
  const blocked = { getItem: () => null, setItem: () => assert.fail('blocked') };
  rememberTurn(Array.from({ length: 230 }, (_, i): [string, string] => [`after ${i}`, `before ${i}`]), 'doc-1', { ...blocked, setItem: () => { throw new Error('blocked'); } });
  assert.equal(lineBeforeTurn('after 229', blocked), 'before 229');
  assert.equal(lineBeforeTurn('after 0', blocked), null);
});

test('the same line in another note is not taken for the one that was turned', () => {
  const storage = store();
  rememberTurn([['![b :: page:1, rows:5](u)', '![b :: rows:7](u)']], 'doc-1', storage);
  assert.deepEqual(linesBeforeTurn(['![b :: page:1, rows:5](u)'], 'doc-2', storage), [null]);
  rememberTurn([['![b :: page:1, rows:5](u)', '![b :: rows:8](u)']], 'doc-2', storage);
  assert.deepEqual(['doc-1', 'doc-2'].map((note) => linesBeforeTurn(['![b :: page:1, rows:5](u)'], note, storage)[0]), ['![b :: rows:7](u)', '![b :: rows:8](u)']);
});

test('pictures that look the same on pages each go back to their own line', () => {
  const storage = store();
  const [line, other] = ['![c :: page:1, rows:5](u)', '![d](u)'];
  rememberTurn([[line, '![c :: rows:7](u)'], [line, '![c :: rows:8](u)']], 'doc-1', storage);
  assert.deepEqual(linesBeforeTurn([line, other, line], 'doc-1', storage), ['![c :: rows:7](u)', null, '![c :: rows:8](u)']);
  assert.deepEqual(linesBeforeTurn([line], 'doc-1', storage), [null], 'with one of them gone, nobody knows which one is left');
});

test('pictures that were turned before notes were told apart still go back, also when storage is refused', async () => {
  const load = async (name: string): Promise<typeof import('./pageTurns')> => import(`./pageTurns?${name}`);
  const storage = store();
  storage.setItem('mote_page_turns', '[["after","before"],["odd"]]');
  assert.deepEqual((await load('older')).linesBeforeTurn(['after', 'odd'], 'doc-1', storage), ['before', null]);

  const own = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => { throw new Error('refused'); } });
  try {
    const turns = await load('refused');
    assert.deepEqual(turns.linesBeforeTurn(['after'], 'doc-1'), [null]);
    turns.rememberTurn([['after', 'before']], 'doc-1');
    assert.deepEqual(turns.linesBeforeTurn(['after'], 'doc-1'), ['before']);
  } finally {
    delete (globalThis as { localStorage?: unknown }).localStorage;
    if (own) Object.defineProperty(globalThis, 'localStorage', own);
  }
});
