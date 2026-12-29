import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NoteOp, applyOp, joinNote, parseNote } from './noteModel';
import { PictureChoice, newShape, pageMenu, pickPage, pickPicture, pictureAngle, pictureMenu, pictureParts, readPage, snapPatch, turnPicture } from './pictureMenus';
import { DialMenu } from './dialMenus';
import { patchPictureLine } from './directives';
import { PAGE_GRID, pageRect } from './pageFlow';
import { readPicture } from './pictures';

const grid = { width: 342, gap: 12, row: 24 };
const choice = (line: string): PictureChoice => ({ id: 'b1', line, picture: readPicture(line)!, height: 336, grid });

const after = (raw: string, ops: NoteOp[] = []) => {
  const note = parseNote(raw);
  const [id] = note.blocks.map((b) => b.id);
  return joinNote(ops.map((op) => ('id' in op ? { ...op, id } : op)).reduce(applyOp, note));
};

test('no dial for pictures, shapes or the page offers more than six choices', () => {
  const pictures = ['![a](u)', '![a](shape:box)', '![a](shape:circle)', '![a](shape:line)'].map((line) => pictureMenu(choice(line)));
  for (const menu of [...pictures, pageMenu(readPage(''))]) {
    for (const items of [menu.items, ...menu.items.flatMap((item) => (item.options ? [item.options] : []))]) assert.ok(items.length <= 6);
  }
});

test('picture choices write short attributes and take them away again', () => {
  const pick = (attrs: string, path: string) => {
    const line = `![a :: ${attrs}](u)`;
    const [item, option] = path.split('/');
    return after(line, pickPicture(choice(line), item, option).ops);
  };
  assert.equal(pick('col:1, span:6, rows:14', 'wrap/beside'), '![a :: col:4, span:3, rows:7, wrap:box](u)');
  assert.equal(pick('col:1, span:3, rows:9', 'layer/under'), '![a :: col:1, span:3, rows:9, under](u)');
  assert.equal(pick('col:1, span:3, rows:9, backdrop', 'layer/text'), '![a :: col:1, span:3, rows:9](u)');
  assert.equal(pick('col:1, span:3, dim:80', 'layer/fade'), '![a :: col:1, span:3](u)');
  assert.equal(pick('col:1, span:3, blend:mult', 'layer/blend'), '![a :: col:1, span:3, blend:screen](u)');
  assert.equal(pick('col:1, span:3, rows:9', 'frame/circle'), '![a :: col:1, span:3, rows:6.88, round:full](u)');
  assert.equal(pick('col:1, span:3', 'fit/bigger'), '![a :: col:1, span:3, zoom:1.15](u)');
});

test('page choices write the /page line', () => {
  assert.equal(after('# T\n\nOne', pickPage('columns', '62/38').ops), '# T\n/page columns:62/38\n\nOne');
  assert.equal(after('# T\n/page columns:2, fixed\n\nOne', pickPage('columns', '1').ops), '# T\n/page fixed\n\nOne');
});

test('fills of the page are layers of the /page line', () => {
  const op = (fill: string[]): NoteOp => ({ type: 'pageAttrs', section: 0, patch: { fill } });
  const raw = after('# T\n/page columns:2\n\nOne', [op(['sand 40%', 'texture paper 40%'])]);
  assert.equal(raw, '# T\n/page columns:2, fill:sand 40%, fill:texture paper 40%\n\nOne');
  assert.deepEqual(readPage(' columns:2, fill:sand 40%, fill:texture paper 40%').fills, ['sand 40%', 'texture paper 40%']);
  assert.equal(after(raw, [op([])]), '# T\n/page columns:2\n\nOne');
});

test('shapes are picture lines that can turn into one another', () => {
  assert.equal(newShape('box', grid), '![Box :: col:2, span:4, rows:6, fill:sand](shape:box)');
  assert.equal(newShape('circle', grid), '![Circle :: col:3, span:2, rows:4.42, fill:sand](shape:circle)');
  const to = (line: string, shape: string) => after(line, pickPicture(choice(line), 'shape', shape).ops);
  assert.equal(to(newShape('box', grid), 'line'), '![Line :: col:2, span:4, rows:6, fill:sand](shape:line)');
  assert.equal(to('![My mark :: col:1, span:2, rows:3](shape:line)', 'circle'), '![My mark :: col:1, span:2, rows:4.42](shape:circle)');
  const circle = '![C :: col:1, span:2, rows:4.42](shape:circle)';
  assert.equal(readPicture(circle)!.round, 'full');
  const square = after(circle, pickPicture(choice(circle), 'frame', 'square').ops);
  assert.equal(readPicture(square)!.round, 0);
});

test('snapping off keeps the place, on again it goes to the grid', () => {
  const line = '![a :: col:2, span:3, rows:9](u)';
  const off = patchPictureLine(line, snapPatch(choice(line)));
  assert.equal(off, '![a :: col:2, span:3, rows:9, snap:off](u)');
  const moved = off.replace('col:2', 'col:2.41').replace('rows:9', 'rows:8.7');
  assert.equal(patchPictureLine(moved, snapPatch(choice(moved))), line);
});

const onPage = (line: string, columns = '2', rect = { x: 36, y: 96, width: 219, height: 144 }): PictureChoice => ({
  ...choice(line),
  grid: PAGE_GRID,
  paper: { page: 2, rect, columns },
});
const onPageAfter = (line: string, path: string, columns?: string) => {
  const [item, option] = path.split('/');
  return after(line, pickPicture(onPage(line, columns), item, option).ops);
};

test('on fixed pages a picture gets a page and a row once it has text beside it', () => {
  const placed = '![a :: page:2, col:1, span:3, row:5, rows:6](u)';
  assert.equal(onPageAfter('![a](u)', 'wrap/beside', '1'), '![a :: col:1, span:3, rows:6, page:2, row:5, wrap:box](u)');
  assert.equal(onPageAfter(placed, 'wrap/outline', '1'), '![a :: page:2, col:1, span:3, row:5, rows:6, wrap:outline](u)');
  assert.equal(onPageAfter(placed.replace('rows:6', 'rows:6, wrap:outline'), 'wrap/jump'), placed);
});

test('on fixed pages Wrap never changes the size of a picture', () => {
  const wide = '![a :: page:1, col:1, span:6, row:3, rows:12](u)';
  const wrapped = (line: string, columns: string, option = 'beside') => pickPicture(onPage(line, columns), 'wrap', option);
  for (const columns of ['1', '2', '3', '62/38']) {
    assert.equal(onPageAfter(wide, 'wrap/beside', columns), wide.replace(']', ', wrap:box]'));
    // Nothing fits beside a picture as wide as the page, so that is said
    assert.match(wrapped(wide, columns).notice!, /No room/);
    assert.match(wrapped('![a](u)', columns).notice ?? '', /^$/);
  }
  assert.equal(wrapped(wide, '1', 'jump').notice, undefined);
  // Not on the grid and without rows: still where and as large as it is shown
  const rect = { x: 45, y: 100, width: 210, height: 131 };
  const line = after('![a](u)', pickPicture(onPage('![a](u)', '1', rect), 'wrap', 'beside').ops);
  const { col, span, row, rows } = readPicture(line)!;
  const shown = pageRect({ col, span, row, rows: rows! });
  for (const key of ['x', 'y', 'width', 'height'] as const) assert.ok(Math.abs(shown[key] - rect[key]) < 0.5, key);
});

test('only fixed pages offer text along the outline', () => {
  const wraps = (menu: DialMenu) => menu.items.find(({ id }) => id === 'wrap')!.options!.map(({ id }) => id);
  const line = '![a :: col:1, span:3](u)';
  assert.ok(!wraps(pictureMenu(choice(line))).includes('outline'));
  assert.ok(wraps(pictureMenu(onPage(line))).includes('outline'));
});

test('snapping on a fixed page keeps page and row', () => {
  const line = '![a :: page:1, col:2, span:3, row:6, rows:9](u)';
  const off = patchPictureLine(line, snapPatch(onPage(line)));
  assert.equal(off, line.replace(']', ', snap:off]'));
  const moved = off.replace('row:6', 'row:6.31').replace('col:2', 'col:2.4');
  assert.equal(patchPictureLine(moved, snapPatch(onPage(moved))), line);
});

test('page choices change the section they are for', () => {
  const raw = '# T\n/page fixed\n\nOne\n\n/page columns:2\n\nTwo';
  assert.equal(after(raw, pickPage('columns', '3', 1).ops), raw.replace('columns:2', 'columns:3'));
});

test('page numbers and running titles are for the whole note', () => {
  const pick = (raw: string, option: string) => after(raw, pickPage('numbers', option, 1).ops);
  const raw = '# T\n/page fixed\n\nOne\n\n/page columns:2\n\nTwo';
  assert.equal(pick(raw, 'running'), raw.replace('fixed', 'fixed, numbers, running'));
  assert.equal(pick(pick(raw, 'running'), 'numbers'), raw.replace('fixed', 'fixed, numbers'));
  assert.equal(pick(pick(raw, 'running'), 'off'), raw);
  assert.equal(readPage('fixed, numbers, running').numbers, 'running');
  assert.equal(readPage('fixed, numbers:off').numbers, 'off');
  assert.deepEqual(pickPage('layout', ''), { command: 'layout' });
});

test('a soft edge fades one side of a picture into the paper, then the next', () => {
  const steps = ['a', 'a, scrim:bottom', 'a, scrim:top', 'a, scrim:radial', 'a'].map((attrs) => `![x :: ${attrs.replace('a', 'page:1, row:1, bleed')}](u)`);
  for (let i = 0; i < 4; i++) assert.equal(after(steps[i], pickPicture(choice(steps[i]), 'frame', 'scrim').ops), steps[i + 1]);
  assert.equal(readPicture(steps[2])!.scrim, 'top');
  assert.equal(readPicture('![x :: scrim:sideways](u)')!.scrim, null);
});

test('the frame and what is in it turn on their own', () => {
  const parts = (line: string) => pictureParts(readPicture(line)!);
  assert.deepEqual(parts('![a](u)'), ['frame', 'inside']);
  assert.deepEqual(parts('![a](shape:box)'), ['frame']);
  assert.deepEqual(parts('![a :: bleed](u)'), ['inside']);
  assert.deepEqual(parts('![a :: bleed](shape:box)'), []);
  assert.equal(after('![a :: turn:-8](u)', [turnPicture('x', 'inside', 12.04)]), '![a :: turn:-8, tilt:12](u)');
  assert.equal(after('![a :: turn:-8](u)', [turnPicture('x', 'frame', 0)]), '![a](u)');
  assert.deepEqual([pictureAngle(readPicture('![a :: turn:-8, tilt:3](u)')!, 'frame'), pictureAngle(readPicture('![a :: turn:-8, tilt:3](u)')!, 'inside')], [-8, 3]);
});

test('Frame offers the angle, and the corners that are not in use', () => {
  const frame = (line: string) => pictureMenu(choice(line)).items.find(({ id }) => id === 'frame')!.options!.map(({ id, value }) => (id === 'angle' ? `angle ${value}` : id));
  assert.deepEqual(frame('![a :: turn:-8](u)'), ['rounded', 'circle', 'line', 'angle −8°', 'snap', 'scrim']);
  assert.deepEqual(frame('![a :: round:12](u)'), ['square', 'circle', 'line', 'angle 0°', 'snap', 'scrim']);
  assert.ok(!frame('![a :: bleed](shape:box)').some((id) => id.startsWith('angle')));
  assert.deepEqual(pickPicture(choice('![a](u)'), 'frame', 'angle'), { command: 'angle' });
});
