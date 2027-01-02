import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  Obstacle, PAGE, STEP, TEXT_HEIGHT, bandsForColumn, columnBox, columnsPerPage, fitPages, freePlaceOnPage, pageCount, pagePlaceFor, pageRect, roomAbove, roomBetween, textWidth, typingScale, zoomPages,
} from './pageFlow';
import { cornersOf, turnedRect, turnedSize } from './angles';
import { isRound, outlineAt, outlineFromAlpha, turnedOutline } from './outline';

const SETS = ['1', '2', '3', '62/38'];
const box = (more: Partial<Obstacle> = {}): Obstacle => ({ page: 0, rect: { x: 36, y: 144, width: 216, height: 96 }, wrap: 'box', ...more });

/** The band at a height from the top of the column. */
const bandAt = (y: number, ...rest: Parameters<typeof bandsForColumn>) => {
  let top = 0;
  return bandsForColumn(...rest).find((band) => (top += band.height) > y)!;
};

test('the text keeps the margins in every kind of column', () => {
  assert.deepEqual(SETS.map(columnsPerPage), [1, 2, 3, 2]);
  for (const columns of SETS) {
    const boxes = Array.from({ length: columnsPerPage(columns) }, (_, i) => columnBox(i, columns));
    const [first, last] = [boxes[0], boxes[boxes.length - 1]];
    assert.equal(first.x + first.left, PAGE.side);
    assert.equal(last.x + last.width - last.right, PAGE.width - PAGE.side);
    boxes.slice(1).forEach((next, i) => assert.equal(next.x + next.left - (boxes[i].x + boxes[i].width - boxes[i].right), PAGE.gap));
    // The next page starts exactly one page further on
    assert.deepEqual(columnBox(boxes.length, columns), { ...first, page: 1 });
  }
  assert.deepEqual([0, 1].map((i) => textWidth(i, '62/38')), [264, 174]);
  assert.deepEqual([0, 1, 2].map((i) => textWidth(i, '3')), [140, 140, 140]);
  assert.equal(textWidth(0, 'nonsense'), 456);
});

test('bands always add up to the column', () => {
  const cap = { column: 0, y: 30, height: 72, width: 50 };
  for (const columns of SETS) {
    for (let column = 0; column < 4; column++) {
      const bands = bandsForColumn(column, columns, [box(), box({ wrap: 'jump', rect: { x: 100, y: 700, width: 200, height: 92 } })], 91, [cap]);
      assert.equal(bands.reduce((sum, { height }) => sum + height, 0), TEXT_HEIGHT);
    }
  }
  assert.deepEqual(bandsForColumn(0, '2', []), [{ height: TEXT_HEIGHT, left: 36, right: 9 }]);
});

test('the head takes the first page only, across all columns', () => {
  for (const column of [0, 1]) assert.equal(bandAt(50, column, '2', [], 100).left, 264);
  assert.equal(bandAt(110, 1, '2', [], 100).left, 9);
  assert.equal(bandAt(50, 2, '2', [], 100).left, 36);
});

test('a picture across the gutter narrows both columns', () => {
  const picture = box({ rect: { x: 200, y: 144, width: 128, height: 96 } });
  assert.deepEqual([bandAt(120, 0, '2', [picture]).left, bandAt(120, 0, '2', [picture]).right], [36, 264 - 188]);
  assert.deepEqual([bandAt(120, 1, '2', [picture]).left, bandAt(120, 1, '2', [picture]).right], [340 - 264, 36]);
  assert.equal(bandAt(120, 2, '2', [picture]).right, 9, 'the next page is free');
});

test('text goes to the wider side, and jumps where that is too narrow', () => {
  const at = (x: number, width: number) => bandAt(120, 0, '1', [box({ rect: { x, y: 144, width, height: 96 } })]);
  assert.deepEqual(at(100, 80), { height: at(100, 80).height, left: 192, right: 36 });
  assert.equal(at(340, 80).right, PAGE.width - 328);
  assert.equal(at(100, 360).left, PAGE.width, 'closed');
  assert.equal(bandAt(120, 0, '1', [box({ wrap: 'jump' })]).left, PAGE.width);
  assert.equal(bandAt(20, 0, '1', [box({ wrap: 'jump' })]).left, 36, 'free above it');
});

const circle = (size: number): number[] =>
  Array.from({ length: size * size }, (_, i) => (Math.hypot((i % size) + 0.5 - size / 2, Math.floor(i / size) + 0.5 - size / 2) <= size / 2 ? 255 : 0));

test('a circle pushes the text away evenly above, below and on both sides', () => {
  const outline = outlineFromAlpha(circle(60), 60, 60, { width: 240, height: 240 }, 12);
  outline.forEach((span, i) => {
    const mirror = outline[outline.length - 1 - i];
    assert.equal(span === null, mirror === null);
    if (!span || !mirror) return;
    assert.ok(Math.abs(span[0] + span[1] - 240) < 0.01);
    assert.ok(Math.abs(span[0] - mirror[0]) < 0.01);
  });
  const widest = outline[Math.floor(outline.length / 2)]!;
  assert.ok(widest[0] <= -11.9 && widest[1] >= 251.9);

  const picture = box({ rect: { x: 144, y: 240, width: 240, height: 240 }, wrap: 'outline', outline });
  const sides = (column: number) => bandsForColumn(column, '2', [picture]);
  assert.deepEqual(sides(0).map((b) => [b.height, b.right - 9]), sides(1).map((b) => [b.height, b.left - 9]));
  // Text comes closer beside the top of the circle than beside its middle
  assert.ok(bandAt(200, 0, '2', [picture]).right < bandAt(240, 0, '2', [picture]).right);
});

test('outlines of clear, solid and hollow pictures', () => {
  const size = { width: 40, height: 40 };
  assert.ok(outlineFromAlpha(Array(100).fill(0), 10, 10, size, 12).every((span) => span === null));
  assert.ok(outlineFromAlpha(Array(100).fill(20), 10, 10, size, 12).every((span) => span === null), 'a soft shadow');
  const solid = outlineFromAlpha(Array(100).fill(255), 10, 10, size, 12);
  assert.equal(solid.length, 11);
  assert.deepEqual(solid[5], [-12, 52]);
  const ring = Array.from({ length: 100 }, (_, i) => (i % 10 === 0 || i % 10 === 9 ? 255 : 0));
  assert.deepEqual(outlineFromAlpha(ring, 10, 10, size, 12)[5], [-12, 52], 'text does not go inside');
});

test('a section has the pages that its text and pictures need', () => {
  assert.equal(pageCount(1, '1', []), 1);
  assert.equal(pageCount(0, '2', []), 1, 'an empty page is a page');
  assert.equal(pageCount(5, '2', []), 3);
  assert.equal(pageCount(7, '3', [{ page: 0 }]), 3);
  assert.equal(pageCount(1, '2', [{ page: 3 }]), 4);
});

test('a place on the page survives the trip through pixels', () => {
  for (const place of [{ col: 1, span: 6, rows: 10, row: 1 }, { col: 4, span: 3, rows: 7, row: 27 }]) assert.deepEqual(pagePlaceFor(pageRect(place), true), place);
  const free = { col: 2.35, span: 3.1, rows: 7.42, row: 4.3 };
  assert.deepEqual(pagePlaceFor(pageRect(free), false), free);
  assert.deepEqual(pagePlaceFor({ x: 900, y: 2000, width: 9, height: 3 }, true), { col: 6, span: 1, rows: 2, row: 32 });
});

test('a picture that touches a margin can run off the page there', () => {
  assert.deepEqual(pageRect({ col: 1, span: 6, rows: 10, row: 3 }, true), { x: 0, y: 0, width: 528, height: 288 });
  assert.deepEqual(pageRect({ col: 4, span: 3, rows: 7, row: 25 }, true), { x: 273, y: 576, width: 255, height: 216 });
  assert.deepEqual(pageRect({ col: 2, span: 3, rows: 7, row: 10 }, true), pageRect({ col: 2, span: 3, rows: 7, row: 10 }));
});

test('a new picture takes the nearest free rows, and gets lower to fit', () => {
  const place = { col: 1, span: 6, rows: 8, row: 5 };
  const near = (at: typeof place, taken: typeof place[] = [], canShrink = false) => {
    const { rows, row } = freePlaceOnPage(at, taken.map((other) => pageRect(other)), canShrink);
    return [row, rows];
  };
  assert.deepEqual(near(place), [5, 8]);
  assert.deepEqual(near(place, [{ ...place, row: 3 }]), [11, 8]);
  assert.deepEqual(near({ ...place, row: 40 }), [24, 8]);
  const circle = { col: 3, span: 2, rows: 5.83, row: 15 };
  assert.deepEqual(near({ ...place, rows: 13, row: 11 }, [circle], true), [3, 12]);
  assert.deepEqual(near({ ...place, rows: 13, row: 11 }, [circle]), [11, 13], 'over it when it has to keep its size');
  assert.deepEqual(near(place, [{ ...place, row: 1, rows: 33 }], true), [5, 8], 'a full page');
});

test('two pages are shown side by side on wide and sideways screens', () => {
  const shown = (width: number, height: number) => fitPages(width, height).perView;
  assert.deepEqual([shown(390, 844), shown(844, 390), shown(1280, 800), shown(820, 1180), shown(480, 400)], [1, 2, 2, 1, 1]);
  const phone = fitPages(390, 844);
  assert.equal(phone.spread, phone.scale * PAGE.width);
  assert.ok(phone.spread <= 390 && phone.scale >= 0.7);
  const desk = fitPages(1280, 800);
  assert.ok(desk.top + PAGE.height * desk.scale <= 800, 'the whole page is in view');
});

test('a phone held sideways shows two whole pages with room for the bar beside them', () => {
  for (const [width, height] of [[844, 390], [740, 360], [667, 375], [932, 430], [600, 440]]) {
    const { scale, spread, side, top } = fitPages(width, height);
    assert.ok(top >= 0 && top + PAGE.height * scale <= height, `${width}x${height} in height`);
    assert.ok(side >= 72 && Math.abs(2 * side + spread - width) < 0.01, `${width}x${height} in width`);
  }
});

test('while typing, pages get as large as the text needs, and never smaller', () => {
  const fit = fitPages(390, 844, 48);
  const scale = typingScale(19, fit.scale);
  assert.ok(19 * scale >= 16 && 19 * scale < 17);
  assert.equal(typingScale(46, fit.scale), fit.scale, 'a headline can be read already');
  const zoomed = zoomPages(fit, scale, 390, 844, 48);
  assert.equal(zoomed.perView, fit.perView);
  assert.equal(zoomed.spread, PAGE.width * scale);
  assert.equal(zoomPages(fit, fit.scale, 390, 844, 48).top, fit.top);
});

test('text at the bottom or in the middle leaves whole steps of room above it', () => {
  assert.equal(roomAbove(301, 'bottom'), 300);
  assert.equal(roomAbove(300, 'top'), 0);
  assert.equal(roomAbove(-40, 'bottom'), 0, 'text that fills the page starts at its top');
  assert.ok(roomAbove(300, 'middle') < 150 && roomAbove(300, 'middle') > 100);
});

test('below a picture that fills the top of the page there is a free line', () => {
  const picture = box({ rect: { x: 0, y: 0, width: 528, height: 240 }, wrap: 'jump' });
  assert.equal(bandsForColumn(0, '1', [picture])[0].height, 240 + 6 - PAGE.top);
  assert.equal(bandsForColumn(0, '1', [{ ...picture, isAtTop: true }])[0].height, 240 + 24 - PAGE.top);
});

test('text follows the sides of a turned frame', () => {
  const [width, height, degrees, pad] = [200, 100, 30, 12];
  const outline = turnedOutline(width, height, degrees, pad);
  const around = turnedSize({ width, height }, degrees);
  assert.equal(outline.length, Math.ceil((around.height + 2 * pad) / STEP));
  const middle = outline[Math.floor(outline.length / 2)]!;
  const upper = outline[4]!;
  assert.ok(upper[0] > middle[0] && upper[1] < around.width + pad); // The corners are cut
  assert.ok(Math.min(...outline.flatMap((span) => (span ? [span[0]] : []))) <= -pad + 2);
  assert.ok(outline.every((span) => !span || (span[0] >= -pad - 1 && span[1] <= around.width + pad + 1)));
  // Every point of the frame lies in the outline of its strip
  for (const { x, y } of cornersOf({ x: (around.width - width) / 2, y: (around.height - height) / 2, width, height }, degrees)) {
    const span = outline[Math.floor((y + pad) / STEP)]!;
    assert.ok(span[0] <= x && span[1] >= x, `${x},${y}`);
  }
});

test('the outline of a subject turns with its frame', () => {
  const frame = { x: 100, y: 200, width: 200, height: 100 };
  const solid = { alpha: Array(100 * 50).fill(255), w: 100, h: 50, size: frame };
  assert.deepEqual(outlineAt(solid, frame, 0, frame, 12).outline, outlineFromAlpha(solid.alpha, 100, 50, frame, 12));
  for (const degrees of [10, 30, -75, 90]) {
    const cover = turnedRect(frame, degrees);
    const { rect, outline } = outlineAt(solid, frame, degrees, cover, 12);
    const sides = turnedOutline(200, 100, degrees, 12); // Known from the sides of the frame
    assert.deepEqual(rect, cover);
    assert.equal(outline.length, sides.length);
    outline.forEach((span, i) => {
      if (span && sides[i] && i > 2 && i < sides.length - 3) assert.ok(Math.abs(span[0] - sides[i][0]) < 4 && Math.abs(span[1] - sides[i][1]) < 4, `${degrees} ${i} ${span} ${sides[i]}`);
    });
  }
});

test('text beside a circle stays as it is while the circle turns', () => {
  const frame = { x: 144, y: 240, width: 240, height: 240 }; // In the middle of the page
  const mask = { alpha: circle(60), w: 60, h: 60, size: frame };
  assert.ok(isRound(mask));
  const bands = [0, 0.3, 17, 45, 90, -133.3].map((degrees) => {
    const around = outlineAt(mask, frame, degrees, turnedRect(frame, degrees, true), 12);
    return JSON.stringify(bandsForColumn(0, '1', [box({ wrap: 'outline', ...around })]));
  });
  assert.equal(new Set(bands).size, 1);
  // Not round: a box, and a bar whose ends are equally far from the middle
  assert.ok(!isRound({ ...mask, alpha: Array(3600).fill(255) }));
  assert.ok(!isRound({ ...mask, alpha: Array.from({ length: 3600 }, (_, i) => (Math.floor(i / 60) === 30 ? 255 : 0)) }));
});

test('a picture in the middle does not change its side because of rounding', () => {
  const right = (off: number) => bandAt(200, 0, '1', [box({ rect: { x: 164 + off, y: 200, width: 200, height: 200 } })]).right;
  assert.ok(Math.abs(right(-1e-9) - right(1e-9)) <= 1);
});

test('a turned picture may reach past the grid, others may not', () => {
  const rect = { x: PAGE.side - 60, y: 240, width: 216, height: 96 };
  assert.equal(pagePlaceFor(rect, false).col, 1);
  const place = pagePlaceFor(rect, false, 1);
  assert.ok(place.col < 1 && place.col >= 0);
  assert.ok(Math.abs(pageRect(place).x - rect.x) < 1);
});

test('the room beside a drop cap counts the pictures there', () => {
  const at = (top: number, bottom: number, obstacles: Obstacle[]) => roomBetween(bandsForColumn(0, '1', obstacles), columnBox(0, '1').width, top, bottom);
  const picture = box({ rect: { x: PAGE.side + 100, y: PAGE.top + 96, width: 356, height: 96 } });
  assert.equal(at(0, 60, []), textWidth(0, '1'));
  assert.equal(at(0, 60, [picture]), textWidth(0, '1'), 'above the picture');
  assert.equal(at(60, 120, [picture]), 100 - 12, 'the narrowest row counts');
  assert.equal(at(60, 120, [{ ...picture, wrap: 'jump' }]), 0);
});

test('every drop cap of a column gets its room', () => {
  const caps = [
    { column: 0, y: 0, height: 60, width: 50 },
    { column: 0, y: 120, height: 60, width: 70 },
    { column: 1, y: 240, height: 60, width: 90 },
  ];
  const width = columnBox(0, '2').width;
  const plain = bandsForColumn(0, '2', []);
  const bands = bandsForColumn(0, '2', [], 0, caps);
  const taken = (top: number, bottom: number) => roomBetween(plain, width, top, bottom) - roomBetween(bands, width, top, bottom);
  assert.deepEqual([taken(0, 60), taken(66, 114), taken(120, 180), taken(240, 300)], [50, 0, 70, 0]);
});
