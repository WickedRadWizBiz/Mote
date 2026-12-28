import test from 'node:test';
import assert from 'node:assert/strict';
import { OPENING, REDUCED, openingDotColor, openingFrame } from './openingMotion';

const SCREENS = [
  [390, 844],
  [844, 390],
  [320, 568],
  [1920, 1080],
];

test('the mote stays on screen and only a few pixels wide while it drifts', () => {
  for (const [w, h] of SCREENS) {
    for (let t = 0; t <= OPENING.zoomStart; t += 1 / 60) {
      const { dot } = openingFrame(t, w, h);
      assert.ok(dot.x > 0 && dot.x < w && dot.y > 0 && dot.y < h, `${w}x${h} at ${t}`);
      assert.ok(dot.radius * 2 < 8);
    }
  }
});

test('the mote fades up from nothing, lights up in the beam and rests as a round, fully lit period', () => {
  for (const [w, h] of SCREENS) {
    let brightest = 0;
    for (let t = 1.2; t < OPENING.wordStart; t += 1 / 60) {
      brightest = Math.max(brightest, openingFrame(t, w, h).dot.opacity);
    }
    assert.equal(openingFrame(0, w, h).dot.opacity, 0);
    assert.ok(brightest > 0.85);
    const { dot, beam } = openingFrame(OPENING.zoomStart, w, h);
    assert.deepEqual([dot.opacity, dot.squash, dot.haze, beam.opacity], [1, 1, 0, 0]);
  }
});

test('the whole word fits on screen before the zoom', () => {
  for (const [w, h] of SCREENS) {
    const { letters, dot } = openingFrame(OPENING.zoomStart, w, h);
    assert.ok(letters.every((l) => l.opacity === 1));
    assert.ok(letters[0].x - 363 * letters[0].scale > 0);
    assert.ok(dot.x + dot.radius < w);
  }
});

test('the dot covers every corner before the page fades in', () => {
  for (const [w, h] of SCREENS) {
    const { dot, veil } = openingFrame(OPENING.zoomEnd, w, h);
    assert.equal(veil, 1);
    for (const [cx, cy] of [[0, 0], [w, 0], [0, h], [w, h]]) {
      assert.ok(Math.hypot(cx - dot.x, cy - dot.y) < dot.radius);
    }
  }
});

test('letters grow, and the gaps between them grow faster', () => {
  const before = openingFrame(OPENING.zoomStart, 390, 844).letters;
  const during = openingFrame(OPENING.zoomStart + 0.8, 390, 844).letters;
  const growth = during[0].scale / before[0].scale;
  const gapGrowth = (during[1].x - during[0].x) / (before[1].x - before[0].x);
  assert.ok(growth > 1.5);
  assert.ok(gapGrowth > growth * 1.2);
});

test('motion has no jumps where one stage hands over to the next', () => {
  const dt = 1 / 240;
  for (const at of [OPENING.settled, OPENING.zoomStart]) {
    const a = openingFrame(at - dt, 390, 844).dot;
    const b = openingFrame(at + dt, 390, 844).dot;
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.5);
  }
});

test('ends fully transparent, with and without reduced motion', () => {
  assert.deepEqual([openingFrame(OPENING.end, 390, 844).veil, openingFrame(OPENING.end, 390, 844).done], [0, true]);
  assert.deepEqual([openingFrame(REDUCED.end, 390, 844, true).veil, openingFrame(REDUCED.end, 390, 844, true).done], [0, true]);
  assert.equal(openingFrame(REDUCED.hold, 390, 844, true).fill, 0);
});

test('the dot stays white for a light page and becomes the page color for a dark one', () => {
  assert.equal(openingDotColor('#FAF3EB', 1), 'rgb(255, 255, 255)');
  assert.equal(openingDotColor('#0C0F14', 0), 'rgb(255, 255, 255)');
  assert.equal(openingDotColor('#0C0F14', 1), 'rgb(12, 15, 20)');
});
