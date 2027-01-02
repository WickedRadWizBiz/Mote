import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coversFolio, foliosFor, noteTitle, pairsFor } from './folios';
import { parseNote } from './noteModel';
import { pageRect } from './pageFlow';

const short = (list: ReturnType<typeof foliosFor>) => list.map((folio) => folio && `${folio.hasNumber ? folio.page : ''}${folio.side[0]} ${folio.title ?? ''}`.trim());

test('numbers stand on the outer side, away from the page beside them', () => {
  assert.deepEqual(short(foliosFor([{ attrs: 'fixed, numbers' }], [4], 'T')), ['1l', '2r', '3l', '4r']);
  assert.deepEqual(short(foliosFor([{ attrs: 'fixed, layout:cover, numbers' }, { attrs: 'layout:story' }], [1, 4], 'T')), [null, '2l', '3r', '4l', '5r'], 'after a cover, as in a magazine');
});

test('the running title is the one of the note, or its own', () => {
  assert.deepEqual(short(foliosFor([{ attrs: 'numbers, running' }], [1], 'Stone')), ['1l Stone']);
  assert.deepEqual(short(foliosFor([{ attrs: 'running:The quarry' }], [2], 'Stone')), ['l The quarry', 'r The quarry']);
  assert.deepEqual(short(foliosFor([{ attrs: 'running, numbers:off' }], [1], '')), [null]);
  assert.deepEqual(short(foliosFor([{ attrs: 'fixed' }], [2], 'Stone')), [null, null]);
});

test('covers, quote pages, covered margins and sections without numbers are left out, and still count', () => {
  const sections = [{ attrs: 'numbers, running' }, { attrs: 'layout:quote' }, { attrs: 'numbers:off, running:off' }, { attrs: 'numbers:off' }, { attrs: '' }];
  assert.deepEqual(short(foliosFor(sections, [2, 1, 1, 1, 1], 'T', (page) => page === 1)), ['1l T', null, null, null, 'l T', '6r T']);
  assert.ok(coversFolio(pageRect({ col: 1, span: 6, row: 10, rows: 24 }, true)));
  assert.ok(!coversFolio(pageRect({ col: 4, span: 3, row: 19, rows: 13 })), 'a picture may reach down to the last line');
});

test('pages in pairs, with a cover alone', () => {
  assert.deepEqual(pairsFor(5, false), [[0, 1], [2, 3], [4]]);
  assert.deepEqual(pairsFor(5, true), [[0], [1, 2], [3, 4]]);
  assert.deepEqual(pairsFor(1, true), [[0]]);
  assert.deepEqual(pairsFor(2, true), [[0], [1]]);
});

test('a note without a title takes its first headline', () => {
  const { blocks } = parseNote('/text headline\nThe *quiet* of stone\n\nText');
  assert.equal(noteTitle({ title: 'Untitled Mote', isUntitled: true }, blocks), 'The quiet of stone');
  assert.equal(noteTitle({ title: 'Tide', isUntitled: false }, blocks), 'Tide');
  assert.equal(noteTitle({ title: 'Untitled Mote', isUntitled: true }, []), '');
});
