import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  angleLabel, angleText, angleWords, clipTurned, cornersOf, fingerAngle, isSnapAngle, normalAngle, reachBetween, readAngle, resizeTurned, roomInLine, snapAngle, turnPoint, turnedBy, turnedRect,
} from './angles';

const near = (a: number, b: number, off = 1e-6) => assert.ok(Math.abs(a - b) <= off, `${a} is not ${b}`);
const range = (from: number, to: number, step: number) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);

test('angles are read, written to a tenth and left out when straight', () => {
  assert.deepEqual([readAngle('12.34'), readAngle('-8'), readAngle('200'), readAngle('-180'), readAngle('7deg'), readAngle('round'), readAngle(true), readAngle(undefined)], [12.3, -8, -160, 180, 7, 0, 0, 0]);
  assert.deepEqual([angleText(0), angleText(-0.04), angleText(359.96), angleText(7.31), angleText(-190), angleText(180)], [null, null, null, '7.3', '170', '180']);
  assert.deepEqual([angleLabel(7.3), angleLabel(-7.26), angleLabel(23.4), angleLabel(0), angleLabel(-90)], ['7.3°', '−7.3°', '23°', '0°', '−90°']);
  assert.deepEqual([angleWords(0), angleWords(-7.5), angleWords(30)], ['Straight', '7.5 degrees counterclockwise', '30 degrees clockwise']);
  assert.equal(normalAngle(-540), 180);
});

test('the light snap never jumps and never turns back', () => {
  const angles = range(-200, 200, 0.01);
  let before = snapAngle(angles[0]);
  for (const raw of angles.slice(1)) {
    const now = snapAngle(raw);
    assert.ok(now >= before - 1e-9, `turns back at ${raw}`);
    assert.ok(now - before < 0.04, `jumps at ${raw}`);
    assert.ok(Math.abs(now - raw) < 4, `far from the finger at ${raw}`);
    before = now;
  }
});

test('every angle can be reached, and those every 15 degrees over a wide stretch', () => {
  for (const degrees of range(-180, 180, 1)) near(snapAngle(fingerAngle(degrees)), degrees, 1e-6);
  near(turnedBy(0, 7.3, true), 7.3);
  for (const degrees of range(-180, 180, 15)) {
    const reach = degrees % 90 === 0 ? 2.2 : 1.5;
    for (const off of [-reach, -0.7, 0, 0.7, reach]) assert.equal(snapAngle(degrees + off), degrees);
    assert.ok(isSnapAngle(degrees));
  }
  assert.ok(Math.abs(snapAngle(48) - 45) < 2.5, 'pulled');
  assert.equal(snapAngle(52), 52, 'free in between');
});

test('going on from any angle starts right there, and without snapping nothing pulls', () => {
  for (const degrees of range(-179, 180, 0.7)) near(turnedBy(degrees, 0, true), readAngle(String(degrees)), 0.11);
  assert.equal(turnedBy(0, 2, true), 0);
  assert.equal(turnedBy(0, 2, false), 2);
  assert.equal(turnedBy(175, 10, false), -175);
});

test('a turned rectangle keeps its middle and fits into its box', () => {
  const rect = { x: 100, y: 200, width: 80, height: 40 };
  const quarter = turnedRect(rect, 90);
  [quarter.x, quarter.y, quarter.width, quarter.height].forEach((value, i) => near(value, [120, 180, 40, 80][i]));
  assert.equal(turnedRect(rect, 0), rect);
  for (const degrees of [-170, -33, 12, 45, 91]) {
    const [around, corners] = [turnedRect(rect, degrees), cornersOf(rect, degrees)];
    near(Math.min(...corners.map(({ x }) => x)), around.x);
    near(Math.max(...corners.map(({ y }) => y)), around.y + around.height);
  }
});

test('what a turned rectangle covers between two heights', () => {
  const rect = { x: 0, y: 0, width: 100, height: 100 };
  const [left, right] = reachBetween(rect, 45, 49, 51)!;
  near(right - left, 100 * Math.SQRT2);
  const tip = reachBetween(rect, 45, -100, 50 - 50 * Math.SQRT2 + 5)!;
  near(tip[1] - tip[0], 10);
  assert.equal(reachBetween(rect, 45, -100, -50), null);
  assert.deepEqual(reachBetween(rect, 0, 10, 20), [0, 100]);
});

test('resizing a turned rectangle leaves the corner across where it is', () => {
  const rect = { x: 100, y: 200, width: 160, height: 90 };
  for (const degrees of [0, 20, -35, 90, 150]) {
    for (const side of ['left', 'right'] as const) {
      const by = turnPoint({ x: side === 'left' ? -30 : 30, y: 24 }, { x: 0, y: 0 }, degrees);
      const next = resizeTurned(rect, degrees, side, by, (size) => size);
      near(next.width, 190);
      near(next.height, 114);
      const across = side === 'left' ? 1 : 0;
      const [before, after] = [cornersOf(rect, degrees)[across], cornersOf(next, degrees)[across]];
      near(before.x, after.x);
      near(before.y, after.y);
      // Also when the size is rounded
      const rounded = cornersOf(resizeTurned(rect, degrees, side, by, () => ({ width: 200, height: 96 })), degrees)[across];
      near(before.x, rounded.x);
    }
  }
});

test('a turned picture is cut only where it leaves its page', () => {
  const page = { x: 0, y: 0, width: 528, height: 792 };
  assert.equal(clipTurned({ x: 100, y: 100, width: 200, height: 100 }, 30, page), undefined);
  assert.equal(clipTurned({ x: 0, y: 0, width: 528, height: 100 }, 0, page), undefined);
  assert.equal(clipTurned({ x: -10, y: 0, width: 100, height: 100 }, 0, page), 'polygon(10.00px 0.00px, 538.00px 0.00px, 538.00px 792.00px, 10.00px 792.00px)');
  assert.match(clipTurned({ x: 20, y: 20, width: 300, height: 200 }, 25, page)!, /^polygon\(/);
});

test('a circle needs the same room at every angle, an ellipse less than its frame', () => {
  const rect = { x: 10, y: 20, width: 80, height: 80 };
  for (const degrees of [15, 45, 90]) for (const key of ['x', 'y', 'width', 'height'] as const) near(turnedRect(rect, degrees, true)[key], rect[key]);
  const [oval, frame] = [turnedRect({ ...rect, height: 40 }, 45, true), turnedRect({ ...rect, height: 40 }, 45)];
  assert.ok(oval.width < frame.width && oval.width > 40);
});

test('words turned in their line get room only once they would touch the next line, and then evenly', () => {
  const [ink, free] = [{ up: 7, down: 9 }, { up: 14, down: 16 }];
  const at = (degrees: number, width = 120) => roomInLine(width, ink, free, degrees);
  assert.deepEqual(at(0), { up: 0, down: 0 });
  assert.deepEqual(at(5), { up: 0, down: 0 });
  assert.deepEqual(at(10, 40), { up: 0, down: 0 }, 'a short word');
  for (let degrees = 0; degrees < 180; degrees += 0.5) {
    const [now, next] = [at(degrees), at(degrees + 0.5)];
    if (degrees !== 90) assert.ok(Math.abs(next.up - now.up) < 0.7 && Math.abs(next.down - now.down) < 0.7, String(degrees));
    if (degrees < 80) assert.ok(next.up >= now.up);
  }
  near(at(90).up, 60 - 14);
  assert.deepEqual(roomInLine(120, { up: 20, down: 20 }, { up: 14, down: 14 }, 0), { up: 0, down: 0 }, 'letters larger than their line');
});
