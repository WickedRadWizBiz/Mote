import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLE_DOCUMENTS } from '../data/sampleDocuments';
import { autoArrange, chooseFor, chooseLook, keepChanges, switchAuto } from './autoLayout';
import { isLayoutLine, parsePictureLine } from './directives';
import { LayoutName, layoutOf } from './layouts';
import { Note, NoteOp, applyOp, joinNote, parseNote, sectionsOf } from './noteModel';
import { readPicture } from './pictures';

const LONG = 'The morning sun creeps over the basalt ledge without a sound. Space on a page was never empty; it was the breath between stones, the pause that lets a sentence settle into memory. Remove the noise and the mind stops scanning, then gives itself over to the work. '.repeat(3).trim();
const SHORT = 'We walked down to the water before anyone else was up, and the tide had left the whole beach to us.';
const photo = (name: string, attrs = '') => `![${name}${attrs ? ` :: ${attrs}` : ''}](https://example.com/${name}.jpg)`;
const AUTO = '/page fixed, auto\n\n';

const NOTES: Record<string, [raw: string, look: LayoutName | null]> = {
  'a new note': ['Begin your thought here...', null],
  'a few lines': ['Milk, eggs and bread.\n\nCall the plumber before noon on Tuesday.', null],
  'long text': [`A short first line\n\n${LONG}\n\n${LONG}`, 'story'],
  'a quote': ['“Space was never empty.”\n\n— Mara Lind', 'quote'],
  'a picture': [photo('A'), 'essay'],
  'a picture and a title': [`Morning at the quarry\n\n${photo('A')}`, 'cover'],
  'a title, a line and a picture': [`# The quiet of stone\n\n${photo('A')}\n\n${SHORT}`, 'cover'],
  'pictures with short text': [`Three days\n\n${photo('A')}\n\n${SHORT}\n\n${photo('B')}\n\n${SHORT}\n\n${photo('C')}\n\n${SHORT}`, 'essay'],
  'a picture, then long text': [`The quarry\n\n${photo('A')}\n\n${LONG}\n\n${LONG}`, 'opener'],
  'a picture further down': [`The quarry\n\n${LONG}\n\n${photo('A')}\n\n${LONG}`, 'story'],
};

const arrange = (raw: string) => joinNote(autoArrange(parseNote(raw)));
const shown = (raw: string) => raw.replace(/, (by|was)(:[^,\]\n]*)?/g, '');
const wordsOf = (raw: string) => {
  const lines = raw.split('\n').filter((line) => line.trim() && !isLayoutLine(line));
  return { words: lines.filter((line) => !parsePictureLine(line)), pictures: lines.flatMap((line) => parsePictureLine(line)?.url ?? []).sort() };
};
const byHand = (note: Note, ...ops: NoteOp[]) => keepChanges(note, ops).reduce(applyOp, note);
const idOf = (note: Note, words: string) => note.blocks.find(({ text }) => text.includes(words))!.id;
const lineOf = (note: Note, words: string) => note.blocks.find(({ text }) => text.includes(words))!.text;
const placeOf = (note: Note, name: string) => {
  const { page, row, col, span, rows } = readPicture(lineOf(note, `![${name}`))!;
  return { page, row, col, span, rows };
};
const PLACE = { page: '1', row: '9', col: '2', span: '3', rows: '8' };

test('each kind of note gets the look that the style guide names', () => {
  for (const [name, [raw, look]] of Object.entries(NOTES)) {
    assert.equal(chooseLook(parseNote(AUTO + raw), 0), look, name);
    assert.equal(layoutOf(sectionsOf(parseNote(arrange(AUTO + raw)))[0].attrs), look, name);
  }
});

test('arranging keeps every word in order and every picture, and a second time changes nothing', () => {
  const all = [...Object.values(NOTES).map(([raw]) => AUTO + raw), ...SAMPLE_DOCUMENTS.map(({ content }) => `/page fixed, auto\n${content}`), `${AUTO}${LONG}\n\n/page columns:1\n\n${photo('A')}\n\n${LONG}\n\n/page columns:2\n\n${SHORT}`];
  for (const raw of all) {
    const once = arrange(raw);
    assert.deepEqual(wordsOf(once), wordsOf(raw));
    assert.equal(arrange(once), once);
  }
});

test('what is added later gives the same pages as if it had been there from the start', () => {
  const notes = Object.values(NOTES).map(([raw]) => raw);
  for (const first of notes) {
    for (const second of notes) {
      const grown = arrange(`${arrange(AUTO + first)}\n\n${second}`);
      assert.deepEqual(wordsOf(grown), wordsOf(AUTO + `${first}\n\n${second}`));
      assert.equal(arrange(grown), grown);
    }
  }
});

test('a picture that is moved stays there, and the rest goes on arranging itself', () => {
  for (const [name, [raw, look]] of Object.entries(NOTES)) {
    if (!raw.includes('![A') || look === null) continue;
    let note = autoArrange(parseNote(AUTO + raw));
    note = byHand(note, { type: 'blockAttrs', id: idOf(note, '![A'), patch: PLACE });
    note = autoArrange(note);
    const place = { page: 1, row: 9, col: 2, span: 3, rows: 8 };
    assert.deepEqual(placeOf(note, 'A'), place, name);
    assert.equal(layoutOf(sectionsOf(note)[0].attrs), look, `${name} keeps its look`);
    const more = parseNote(`${joinNote(note)}\n\n${photo('Z')}\n\n${LONG}`);
    const grown = autoArrange(more);
    assert.deepEqual(placeOf(grown, 'A'), place, `${name}, with more below`);
    assert.equal(joinNote(autoArrange(grown)), joinNote(grown), name);
  }
});

test('moving the second picture of an essay leaves the first page as it was', () => {
  const before = autoArrange(parseNote(AUTO + NOTES['pictures with short text'][0]));
  const moved = autoArrange(byHand(before, { type: 'blockAttrs', id: idOf(before, '![B'), patch: PLACE }));
  assert.equal(sectionsOf(moved).length, 3);
  for (const name of ['A', 'C']) assert.deepEqual(placeOf(moved, name), placeOf(before, name), name);
  assert.deepEqual(placeOf(moved, 'B'), { page: 1, row: 9, col: 2, span: 3, rows: 8 });
});

test('a moved picture that is given back is arranged again', () => {
  const before = autoArrange(parseNote(AUTO + NOTES['a picture, then long text'][0]));
  const id = idOf(before, '![A');
  const moved = autoArrange(byHand(before, { type: 'blockAttrs', id, patch: PLACE }));
  const back = autoArrange(byHand(moved, { type: 'blockAttrs', id, patch: { keep: null, page: null, row: null, col: null, span: null, rows: null } }));
  assert.equal(shown(joinNote(back)), shown(joinNote(before)));
});

test('a look inside the frame does not take a picture out of the layout', () => {
  const note = autoArrange(parseNote(AUTO + NOTES['a picture, then long text'][0]));
  const zoomed = byHand(note, { type: 'blockAttrs', id: idOf(note, '![A'), patch: { crop: '20/30', zoom: '2' } });
  assert.doesNotMatch(joinNote(zoomed), /keep|held/);
  assert.match(joinNote(autoArrange(zoomed)), /crop:20\/30/);
});

test('words made plain by hand stay plain, and columns and colors of a page stay', () => {
  let note = autoArrange(parseNote(AUTO + NOTES['long text'][0]));
  note = byHand(note, { type: 'blockAttrs', id: idOf(note, 'A short'), patch: { size: null }, style: 'body' }, { type: 'pageAttrs', section: 0, patch: { columns: '3' } });
  const again = autoArrange(note);
  assert.match(joinNote(again), /\/text body, keep\nA short/);
  assert.match(sectionsOf(again)[0].attrs, /columns:3/);
  assert.equal(joinNote(autoArrange(again)), joinNote(again));
});

test('a layout that the person picks stays until it is left to Mote again', () => {
  const raw = AUTO + NOTES['long text'][0];
  const note = autoArrange(parseNote(raw));
  const picked = autoArrange(applyOp(note, chooseFor(note, 0, 'opener')));
  assert.equal(layoutOf(sectionsOf(picked)[0].attrs), 'opener');
  assert.equal(layoutOf(sectionsOf(autoArrange(picked))[0].attrs), 'opener');
  const left = autoArrange(applyOp(picked, chooseFor(picked, 0, null)));
  assert.equal(shown(joinNote(left)), shown(joinNote(note)));
});

test('turning it off changes nothing but the switch, and what is moved then stays when it is on again', () => {
  const note = autoArrange(parseNote(AUTO + NOTES['a picture, then long text'][0]));
  const off = applyOp(note, switchAuto(false));
  assert.equal(joinNote(off).replace('auto:off', 'auto'), joinNote(note));
  const moved = byHand(off, { type: 'blockAttrs', id: idOf(off, '![A'), patch: PLACE });
  assert.equal(placeOf(autoArrange(applyOp(moved, switchAuto(true))), 'A').row, 9);
});

test('notes that never arranged themselves get no notes about what is moved', () => {
  const note = parseNote(`${photo('A')}\n\n${LONG}`);
  const ops: NoteOp[] = [{ type: 'blockAttrs', id: idOf(note, '![A'), patch: PLACE }];
  assert.equal(keepChanges(note, ops), ops);
});

const ESSAY = `${AUTO}Three days\n\n${photo('A')}\n\nOne.\n\n${photo('B')}\n\nTwo.\n\n${photo('C')}\n\nThree.\n\n- And a list\n- Of things`;

test('a picture dragged to the page of another stays with it, and both keep their places', () => {
  const before = autoArrange(parseNote(ESSAY));
  const id = idOf(before, '![C');
  const moved = autoArrange(byHand(before, { type: 'blockAttrs', id, patch: PLACE }, { type: 'move', id, beforeId: null, section: 0 }));
  const [first, second, ...more] = sectionsOf(moved);
  assert.equal(more.length, 0);
  assert.deepEqual(first.blocks.flatMap(({ kind, text }) => (kind === 'picture' ? [parsePictureLine(text)!.alt] : [])), ['A', 'C']);
  assert.ok(second.blocks.some(({ text }) => text.includes('![B')));
  assert.deepEqual(placeOf(moved, 'A'), placeOf(before, 'A'));
  assert.deepEqual(placeOf(moved, 'C'), { page: 1, row: 9, col: 2, span: 3, rows: 8 });
  assert.equal(joinNote(moved).match(/\/text headline/g)?.length, 1);
  assert.equal(joinNote(autoArrange(moved)), joinNote(moved));
});

test('text below a moved picture never becomes a headline, and giving the picture back restores every page', () => {
  const before = autoArrange(parseNote(ESSAY));
  for (const name of ['A', 'B', 'C']) {
    const id = idOf(before, `![${name}`);
    const moved = autoArrange(byHand(before, { type: 'blockAttrs', id, patch: PLACE }));
    assert.equal(joinNote(moved).match(/\/text headline/g)?.length, 1, name);
    const back = autoArrange(byHand(moved, { type: 'blockAttrs', id, patch: { keep: null, page: null, row: null, col: null, span: null, rows: null, bleed: null } }));
    for (const other of ['A', 'B', 'C']) assert.deepEqual(placeOf(back, other), placeOf(before, other), `${other} after ${name}`);
    assert.equal(sectionsOf(back).length, 3);
  }
});
