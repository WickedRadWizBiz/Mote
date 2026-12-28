import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DIAL_RADIUS, HUB_RADIUS, LABEL_RADIUS, dialShape, pointAt, turnDelta, wedgeAt, wedges } from './dialGeometry';

const phone = { width: 390, height: 844 };

test('the dial is whole in the middle, half at the edges, and always on screen', () => {
  assert.equal(dialShape(195, 400, phone).half, null);
  assert.deepEqual(dialShape(60, 400, phone), { cx: 60, cy: 400, half: 'right' });
  assert.equal(dialShape(340, 400, phone).half, 'left');
  for (const [x, y] of [[2, 2], [388, 2], [2, 842], [388, 842], [195, 2], [195, 842]]) {
    const { cx, cy, half } = dialShape(x, y, phone);
    assert.ok(cy - DIAL_RADIUS >= 0 && cy + DIAL_RADIUS <= phone.height);
    assert.ok(cx - (half === 'right' ? HUB_RADIUS : DIAL_RADIUS) >= 0);
    assert.ok(cx + (half === 'left' ? HUB_RADIUS : DIAL_RADIUS) <= phone.width);
  }
});

test('every wedge is found at its middle, on whole and half dials', () => {
  for (const x of [195, 20, 370]) {
    const shape = dialShape(x, 400, phone);
    for (const count of [3, 4, 5, 6]) {
      wedges(shape.half, count).forEach(({ start, end }, i) => {
        const at = pointAt((start + end) / 2, LABEL_RADIUS);
        assert.equal(wedgeAt(shape, count, shape.cx + at.x, shape.cy + at.y), i);
      });
    }
  }
});

test('half dials list their choices from top to bottom on both sides', () => {
  for (const x of [20, 370]) {
    const shape = dialShape(x, 400, phone);
    const inward = shape.half === 'right' ? 60 : -60;
    assert.equal(wedgeAt(shape, 6, shape.cx + inward / 4, 300), 0);
    assert.equal(wedgeAt(shape, 6, shape.cx + inward / 4, 500), 5);
    assert.equal(wedgeAt(shape, 6, shape.cx - inward / 6, 300), 0); // A little past the end still counts
    assert.equal(wedgeAt(shape, 6, shape.cx - inward, 400), null);
  }
});

test('the hub is never a wedge', () => {
  const shape = dialShape(195, 400, phone);
  assert.equal(wedgeAt(shape, 6, 200, 410), null);
  assert.equal(wedgeAt(shape, 6, 195, 400 - HUB_RADIUS - 1), 0);
});

test('six choices on a half dial are at least 48px wide at the label', () => {
  const [{ start, end }] = wedges('right', 6);
  const [a, b] = [pointAt(start, LABEL_RADIUS), pointAt(end, LABEL_RADIUS)];
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 48);
});

test('circling adds up past a whole turn, clockwise positive', () => {
  const shape = dialShape(195, 400, phone);
  const total = (step: number, count: number) => {
    let sum = 0;
    for (let i = 0; i < count; i++) {
      const at = (n: number) => ({ x: 195 + pointAt(n * step, 95).x, y: 400 + pointAt(n * step, 95).y });
      sum += turnDelta(at(i), at(i + 1), shape);
    }
    return Math.round(sum);
  };
  assert.equal(total(15, 36), 540);
  assert.equal(total(-15, 36), -540);
});
