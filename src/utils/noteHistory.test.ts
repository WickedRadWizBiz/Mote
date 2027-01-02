import { test } from 'node:test';
import assert from 'node:assert/strict';
import { History, changeEnd, record, redo, startHistory, typedCharacter, undo } from './noteHistory';

const type = (h: History, text: string, from: number, group = 'text:b1') =>
  [...text].reduce((next, char, i) => record(next, next.present + char, { group, at: from + i * 100 }), h);

test('typing is undone together until a pause, another block or 40 characters', () => {
  let h = type(startHistory('a'), 'bcd', 0);
  assert.equal(undo(h).present, 'a');

  h = type(h, 'ef', 5000);
  assert.equal(undo(h).present, 'abcd');

  h = type(h, 'x', 5300, 'text:b2');
  assert.equal(undo(h).present, 'abcdef');

  h = type(startHistory(''), 'x'.repeat(41), 0);
  assert.equal(undo(h).present.length, 40);
});

test('undo and redo walk the same steps, and a new edit drops the redo', () => {
  const h = record(record(startHistory('a'), 'b', { at: 1 }), 'c', { at: 2 });
  assert.equal(h.past.length, 2);
  assert.equal(redo(undo(h)).present, 'c');
  assert.equal(undo(undo(undo(h))).present, 'a');
  assert.equal(redo(record(undo(h), 'd', { at: 3 })).present, 'd');
});

test('an unchanged note is not recorded, and typing after an undo starts a new step', () => {
  const h = type(startHistory(''), 'ab', 0);
  assert.equal(record(h, 'ab', { at: 9 }), h);
  assert.equal(undo(type(undo(type(h, 'c', 5000)), 'd', 5100)).present, 'ab');
});

test('changeEnd finds the end of the edit', () => {
  assert.equal(changeEnd('one two', 'one big two'), 8);
  assert.equal(changeEnd('one big two', 'one two'), 4);
  assert.equal(changeEnd('aa', 'aaa'), 3);
});

test('the typed character is found anywhere in the text', () => {
  assert.equal(typedCharacter('a cold', 'a bcold'), 'b');
  assert.equal(typedCharacter('Still', 'Stiall'), 'a');
  assert.equal(typedCharacter('Still', 'Still.'), '.');
  assert.equal(typedCharacter('Still', 'Stil'), ' ');
});
