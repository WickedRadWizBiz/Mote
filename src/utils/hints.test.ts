import { test } from 'node:test';
import assert from 'node:assert/strict';
import { takeHint } from './hints';

test('each hint is given once and remembered in storage', () => {
  const data = new Map([['mote_hints', '["word"]']]);
  const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) };
  assert.equal(takeHint('caret', storage), 'Double tap to select the word');
  assert.equal(takeHint('caret', storage), null);
  assert.equal(takeHint('word', storage), null);
  assert.deepEqual(JSON.parse(data.get('mote_hints')!), ['word', 'caret']);
});

test('blocked storage still shows a hint only once', () => {
  const blocked = () => {
    throw new Error('blocked');
  };
  assert.equal(takeHint('sentence', { getItem: blocked, setItem: blocked }), 'Triple tap again to select the paragraph');
  assert.equal(takeHint('sentence', { getItem: blocked, setItem: blocked }), null);
});

test('a hint is also given when the browser refuses the storage itself', () => {
  const own = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => { throw new Error('refused'); } });
  try {
    assert.equal(takeHint('swipe'), 'Swipe to turn the page');
    assert.equal(takeHint('swipe'), null);
  } finally {
    delete (globalThis as { localStorage?: unknown }).localStorage;
    if (own) Object.defineProperty(globalThis, 'localStorage', own);
  }
});
