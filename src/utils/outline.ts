/** The outline of a picture's subject, for text that follows it. */

import { Size, reachBetween, shares, turnPoint, turnedSize } from './angles';
import { Outline, STEP } from './pageFlow';
import { Rect } from './pageGrid';

const SOLID = 32; // Fainter pixels, such as a soft shadow, do not push the text away
const ROUND = 8; // A subject whose edge is as far from the middle all around, give or take this, looks the same at every angle

type Span = [left: number, right: number] | null;

/** A small copy of what is seen in a straight frame, for reading which part of it is solid. */
export interface Mask {
  alpha: ArrayLike<number>;
  w: number; // Of the copy
  h: number;
  size: Size; // Of the frame
}

/** The first and the last solid pixel of each row, in the pixels of the frame. */
const rowsOf = ({ alpha, w, h, size }: Mask): Span[] =>
  Array.from({ length: h }, (_, y): Span => {
    let [first, last] = [-1, -1];
    for (let x = 0; x < w; x++) {
      if (alpha[y * w + x] <= SOLID) continue;
      if (first < 0) first = x;
      last = x;
    }
    return first < 0 ? null : [(first * size.width) / w, ((last + 1) * size.width) / w];
  });

/**
 * Reads the outline from the transparency of a small copy of the frame. The space around it is the same
 * in every direction, so it is round at the corners.
 */
export const outlineFromAlpha = (alpha: ArrayLike<number>, w: number, h: number, size: Size, pad: number): Outline =>
  growOutline(rowsOf({ alpha, w, h, size }), size.height, pad);

/** Puts space around rows of equal height, and reads them in the strips of an outline. */
function growOutline(spans: Span[], height: number, pad: number): Outline {
  const rowHeight = height / spans.length;
  return Array.from({ length: Math.ceil((height + 2 * pad) / STEP) }, (_, i) => {
    const [top, bottom] = [i * STEP - pad, (i + 1) * STEP - pad];
    let [left, right] = [Infinity, -Infinity];
    spans.forEach((span, y) => {
      const away = Math.max(0, y * rowHeight - bottom, top - (y + 1) * rowHeight);
      if (!span || away >= pad) return;
      const reach = Math.sqrt(pad * pad - away * away);
      left = Math.min(left, span[0] - reach);
      right = Math.max(right, span[1] + reach);
    });
    return right > left ? [left, right] : null;
  });
}

/** The outline of a turned frame, counted from the straight box around it. */
export function turnedOutline(width: number, height: number, degrees: number, pad: number): Outline {
  const around = turnedSize({ width, height }, degrees);
  const frame = { x: (around.width - width) / 2, y: (around.height - height) / 2, width, height };
  const rows = Math.max(1, Math.ceil(around.height / 2));
  const spans = Array.from({ length: rows }, (_, i) => reachBetween(frame, degrees, (i * around.height) / rows, ((i + 1) * around.height) / rows));
  return growOutline(spans, around.height, pad);
}

/** Whether the subject is a disk in the middle of its frame, or nearly one. */
export function isRound(mask: Mask): boolean {
  const { h, size } = mask;
  const rows = rowsOf(mask);
  const away = rows.flatMap((span, y) => (span ? span.map((x) => Math.hypot(x - size.width / 2, ((y + 0.5) * size.height) / h - size.height / 2)) : []));
  const [least, most] = [Math.min(...away), Math.max(...away)];
  // The ends of a thin bar are equally far away, too, but it is not as high as it is wide
  return away.length > 0 && most - least <= ROUND && (rows.filter(Boolean).length * size.height) / h >= 2 * most - ROUND;
}

const edges = new WeakMap<Mask, [x: number, y: number][]>();

/** The solid pixels at the edge of the subject, counted from the middle of the frame. */
function edgeOf(mask: Mask): [x: number, y: number][] {
  const known = edges.get(mask);
  if (known) return known;
  const { alpha, w, h, size } = mask;
  const isSolid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && alpha[y * w + x] > SOLID;
  const edge: [number, number][] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!isSolid(x, y) || (isSolid(x - 1, y) && isSolid(x + 1, y) && isSolid(x, y - 1) && isSolid(x, y + 1))) continue;
      edge.push([((x + 0.5) / w - 0.5) * size.width, ((y + 0.5) / h - 0.5) * size.height]);
    }
  }
  edges.set(mask, edge);
  return edge;
}

/**
 * Where text goes along a subject in a frame that turns. It is worked out from the straight frame, so it is
 * there at once at every angle. Something round stays the same while it turns, and so does the text.
 */
export function outlineAt(mask: Mask, frame: Rect, degrees: number, cover: Rect, pad: number): { rect: Rect; outline: Outline } {
  if (!degrees || isRound(mask)) return { rect: frame, outline: growOutline(rowsOf(mask), mask.size.height, pad) };
  const { cos, sin } = shares(degrees);
  const [across, down] = [mask.size.width / mask.w / 2, mask.size.height / mask.h / 2];
  const [reachX, reachY] = [across * cos + down * sin, across * sin + down * cos]; // Of one pixel, which turns too
  const rows: Span[] = Array.from({ length: Math.max(1, Math.ceil(cover.height / 2)) }, () => null);
  const rowAt = (y: number) => Math.min(rows.length - 1, Math.max(0, Math.floor((y / cover.height) * rows.length)));
  for (const [px, py] of edgeOf(mask)) {
    const { x, y } = turnPoint({ x: cover.width / 2 + px, y: cover.height / 2 + py }, { x: cover.width / 2, y: cover.height / 2 }, degrees);
    for (let row = rowAt(y - reachY); row <= rowAt(y + reachY); row++) {
      const span = rows[row];
      rows[row] = [Math.min(span?.[0] ?? Infinity, x - reachX), Math.max(span?.[1] ?? -Infinity, x + reachX)];
    }
  }
  return { rect: cover, outline: growOutline(rows, cover.height, pad) };
}
