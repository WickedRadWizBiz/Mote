import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HUB_RADIUS, LABEL_RADIUS, dialShape, isInLane, labelAt, pointAt, slideTo, spacingLanes, turnDelta, wedgeAt, wedges } from './dialGeometry';

const phone = { width: 390, height: 844 };

test('the dial is whole in the middle, and opens to the page at the edges and in the corners', () => {
  const facings = [[195, 400, null], [60, 400, 'right'], [340, 400, 'left'], [195, 100, 'down'], [195, 760, 'up']] as const;
  for (const [x, y, facing] of facings) assert.equal(dialShape(x, y, phone).facing, facing);
  const corners = [[60, 100, 'down-right'], [340, 100, 'down-left'], [60, 760, 'up-right'], [340, 760, 'up-left']] as const;
  for (const [x, y, facing] of corners) assert.equal(dialShape(x, y, phone).facing, facing);
});

test('the thumb is in the middle of the dial, and every word is on the screen', () => {
  for (const width of [360, 390]) {
    for (let x = 0; x <= width; x += 10) for (let y = 50; y <= 790; y += 10) {
      const shape = dialShape(x, y, { width, height: 844 });
      assert.ok(Math.hypot(shape.cx - x, shape.cy - y) <= HUB_RADIUS + 8);
      for (const count of [2, 3, 4, 5, 6]) for (let i = 0; i < count; i++) {
        const label = labelAt(shape, count, i);
        const [atX, atY] = [shape.cx + label.x, shape.cy + label.y];
        assert.ok(atX > 24 && atX < width - 24 && atY > 14 && atY < 830, `${count}/${i} from ${x},${y}: ${atX},${atY}`);
      }
    }
  }
});

test('every wedge is found at its middle, on whole and half dials', () => {
  for (const x of [195, 20, 370]) {
    const shape = dialShape(x, 400, phone);
    for (const count of [3, 4, 5, 6]) {
      wedges(shape, count).forEach(({ start, end }, i) => {
        const at = pointAt((start + end) / 2, LABEL_RADIUS);
        assert.equal(wedgeAt(shape, count, shape.cx + at.x, shape.cy + at.y), i);
      });
    }
  }
});

test('half dials list their choices from top to bottom on both sides', () => {
  for (const x of [20, 370]) {
    const shape = dialShape(x, 400, phone);
    const inward = shape.facing === 'right' ? 60 : -60;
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
  const [{ start, end }] = wedges({ facing: 'right' }, 6);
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

const phonePoints = () => {
  const points = [];
  for (let x = 6; x <= 384; x += 9) for (let y = 50; y <= 780; y += 73) points.push({ x, y });
  return points;
};

test('a straight slide to any wedge is never taken for spacing', () => {
  for (const start of phonePoints()) {
    const shape = dialShape(start.x, start.y, phone);
    const lanes = spacingLanes(shape, 6, start);
    wedges(shape, 6).forEach((_, i) => {
      const to = labelAt(shape, 6, i);
      const [dx, dy] = [shape.cx + to.x - start.x, shape.cy + to.y - start.y];
      const bend = (degrees: number) => {
        const angle = Math.atan2(dy, dx) + (degrees * Math.PI) / 180;
        return isInLane(lanes, Math.cos(angle), Math.sin(angle));
      };
      for (const degrees of [0, -17, 17]) assert.ok(!bend(degrees), `wedge ${i} from ${start.x},${start.y}, ${degrees} degrees off`);
    });
  }
});

test('the spacing lane is about 12 degrees on a whole dial and outward only on a half dial', () => {
  const lanesAt = (x: number) => spacingLanes(dialShape(x, 400, phone), 6, { x, y: 400 });
  const whole = lanesAt(195);
  assert.ok(Math.abs(whole.left - 12) < 0.01 && Math.abs(whole.right - 12) < 0.01);
  const slide = (degrees: number) => isInLane(whole, Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180));
  assert.deepEqual([0, 11.5, -11.5, 180, 168.5, 12.5, -12.5, 167.5].map(slide), [true, true, true, true, true, false, false, false]);
  assert.deepEqual([lanesAt(60).right, lanesAt(340).left], [0, 0]);
  assert.ok(lanesAt(60).left > 12 && lanesAt(340).right > 12);
  assert.equal(isInLane(lanesAt(60), 80, 0), false, 'a level slide inward is a choice');
});

test('a slide from the finger to any word picks it, whatever edge is near', () => {
  for (const start of phonePoints()) {
    const shape = dialShape(start.x, start.y, phone);
    for (const count of [3, 4, 5, 6]) for (let i = 0; i < count; i++) {
      const label = labelAt(shape, count, i);
      const [x, y] = [shape.cx + label.x, shape.cy + label.y];
      assert.equal(slideTo(shape, count, start, x, y), i, `${i} of ${count} from ${start.x},${start.y}`);
      assert.equal(wedgeAt(shape, count, x, y), i);
    }
  }
});

test('a level slide changes the spacing at every height, at least away from the page', () => {
  for (const { x, y } of phonePoints()) {
    const shape = dialShape(x, y, phone);
    const lanes = spacingLanes(shape, 6, { x, y });
    const isLevel = (dx: number) => isInLane(lanes, dx, 0);
    if (!shape.facing || shape.facing === 'up' || shape.facing === 'down') assert.ok(isLevel(40) && isLevel(-40), `${x},${y}`);
    else assert.ok(isLevel(x < 195 ? -40 : 40), `${x},${y}`);
  }
});
