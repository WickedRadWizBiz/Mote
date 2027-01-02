import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Anchor, Grid, anchorFor, pictureLayout, placeFor, rectFor } from './pageGrid';

const grid: Grid = { width: 342, gap: 12, row: 24 };

test('a place survives the trip through pixels, on and off the grid', () => {
  for (const place of [{ col: 1, span: 6, rows: 10, down: 0 }, { col: 4, span: 3, rows: 7, down: 2 }]) {
    assert.deepEqual(placeFor(rectFor(place, grid), grid, true), place);
  }
  const free = { col: 2.35, span: 3.1, rows: 7.42, down: 1.3 };
  assert.deepEqual(placeFor(rectFor(free, grid), grid, false), free);
  assert.equal(rectFor({ col: 1, span: 6, rows: 1, down: 0 }, grid).width, 342);
});

test('snapping picks the nearest column and row and stays on the page', () => {
  const near = rectFor({ col: 4, span: 3, rows: 10, down: 2 }, grid);
  assert.deepEqual(placeFor({ ...near, x: near.x + 20, y: near.y - 9 }, grid, true), { col: 4, span: 3, rows: 10, down: 2 });
  assert.deepEqual(placeFor({ x: 900, y: -50, width: 9, height: 3 }, grid, true), { col: 6, span: 1, rows: 2, down: 0 });
  assert.equal(placeFor({ ...near, x: -80 }, grid, false).col, 1);
});

test('a picture beside text floats to the side with less room', () => {
  const at = (col: number, span: number, more = {}) => pictureLayout({ layer: 'text', wrap: 'box', col, span, down: 0, ...more }, true);
  assert.deepEqual(at(4, 3), { mode: 'float', side: 'right', boxCol: 4, boxSpan: 3 });
  assert.deepEqual(at(1, 3), { mode: 'float', side: 'left', boxCol: 1, boxSpan: 3 });
  assert.deepEqual(at(2, 2), { mode: 'float', side: 'left', boxCol: 1, boxSpan: 3 });
  assert.equal(at(2, 5).mode, 'block');
  assert.deepEqual(at(2, 5, { down: 3 }), { mode: 'float', side: 'left', boxCol: 1, boxSpan: 6 });
  assert.equal(at(4, 3, { wrap: 'jump' }).mode, 'block');
  assert.equal(at(4, 3, { layer: 'under' }).mode, 'layer');
  assert.equal(pictureLayout({ layer: 'text', wrap: 'box', col: 4, span: 3, down: 3 }, false).mode, 'block');
});

test('a dropped picture belongs to the paragraph it starts in', () => {
  const anchor = (id: string, left: number, top: number): Anchor => ({ id, left, top, width: 160, bottom: top + 100 });
  const one = [anchor('a', 0, 0), anchor('b', 0, 124)];
  assert.equal(anchorFor(one, 50, 60)?.id, 'a');
  assert.equal(anchorFor(one, 50, 115)?.id, 'b');
  assert.equal(anchorFor(one, 50, -40)?.id, 'a');
  assert.equal(anchorFor(one, 50, 300), null);
  const two = [...one, anchor('c', 180, 0)];
  assert.equal(anchorFor(two, 200, 60)?.id, 'c');
  assert.equal(anchorFor(two, 50, 300)?.id, 'b');
  assert.equal(anchorFor([], 0, 0), null);
});
