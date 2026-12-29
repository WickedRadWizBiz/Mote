/**
 * Turning things: how angles are read, written and lightly snapped, and the geometry of turned boxes.
 * Angles are in degrees, clockwise, from -180 to 180. Pure functions, no state.
 */

import { Rect } from './pageGrid';

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

const RAD = Math.PI / 180;
const round1 = (value: number) => Math.round(value * 10) / 10;

/** The same direction between -180 and 180. */
export function normalAngle(degrees: number): number {
  const turned = ((degrees % 360) + 360) % 360;
  return turned > 180 ? turned - 360 : turned;
}

/** An angle as it is saved, to a tenth of a degree. */
export const savedAngle = (degrees: number): number => round1(normalAngle(round1(normalAngle(degrees)))) + 0; // Never -0

/** Reads a `turn:` or `tilt:`. Whatever is no number counts as straight. */
export function readAngle(value: string | true | undefined): number {
  const degrees = typeof value === 'string' ? Number(value.replace(/(°|deg)$/, '')) : 0;
  return Number.isFinite(degrees) ? savedAngle(degrees) : 0;
}

/** The angle as an attribute, or null when it is straight. */
export function angleText(degrees: number): string | null {
  const angle = savedAngle(degrees);
  return angle === 0 ? null : String(angle);
}

/** The angle as it is shown: near straight every tenth counts. */
export function angleLabel(degrees: number): string {
  const angle = savedAngle(degrees);
  const text = Math.abs(angle) < 10 ? String(Math.abs(angle)) : String(Math.round(Math.abs(angle)));
  return `${angle < 0 ? '−' : ''}${text}°`;
}

/** For screen readers. */
export function angleWords(degrees: number): string {
  const angle = savedAngle(degrees);
  return angle === 0 ? 'Straight' : `${Math.abs(angle)} degrees ${angle > 0 ? 'clockwise' : 'counterclockwise'}`;
}

// ------------------------------------------------------------------------------------------ Light snap

export const SNAP_STEP = 15;
/** Held exactly within `hold` degrees, pulled within `reach`. Straight and upright angles pull a little wider. */
const PULL = { hold: 1.5, reach: 4 };
const STRONG_PULL = { hold: 2.2, reach: 6 };

export const isSnapAngle = (degrees: number): boolean => savedAngle(degrees) % SNAP_STEP === 0;

/**
 * The angle to show for the angle of the finger. Near every 15 degrees it settles onto that angle. The curve
 * never jumps and never turns back, so all angles between can be reached, and it only depends on the finger.
 */
export function snapAngle(raw: number): number {
  const nearest = Math.round(raw / SNAP_STEP) * SNAP_STEP + 0;
  const off = raw - nearest;
  const { hold, reach } = nearest % 90 === 0 ? STRONG_PULL : PULL;
  const away = Math.abs(off);
  if (away >= reach) return raw;
  if (away <= hold) return nearest;
  // Leaves the angle level and joins the finger at its own pace
  const width = reach - hold;
  const u = (away - hold) / width;
  return nearest + Math.sign(off) * (reach * u * u * (3 - 2 * u) + width * u * u * (u - 1));
}

/** The angle of the finger that shows this angle, for going on from where something stands. */
export function fingerAngle(shown: number): number {
  const nearest = Math.round(shown / SNAP_STEP) * SNAP_STEP;
  if (shown === nearest) return shown;
  let [low, high] = shown > nearest ? [nearest, nearest + SNAP_STEP / 2] : [nearest - SNAP_STEP / 2, nearest];
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2;
    if (snapAngle(middle) < shown) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

/** Where something stands after a finger turned it by so much. */
export function turnedBy(from: number, by: number, snaps: boolean): number {
  return savedAngle(snaps ? snapAngle(fingerAngle(from) + by) : from + by);
}

// -------------------------------------------------------------------------------------------- Geometry

/** A point after a turn about another one. */
export function turnPoint({ x, y }: Point, about: Point, degrees: number): Point {
  const [sin, cos] = [Math.sin(degrees * RAD), Math.cos(degrees * RAD)];
  const [dx, dy] = [x - about.x, y - about.y];
  return { x: about.x + dx * cos - dy * sin, y: about.y + dx * sin + dy * cos };
}

/** The direction from one point to another. */
export const angleOf = (from: Point, to: Point): number => Math.atan2(to.y - from.y, to.x - from.x) / RAD;

/** The share of a side that a turned box is wide and high for: |cos| of the same side and |sin| of the other. */
export function shares(degrees: number): { cos: number; sin: number } {
  const tidy = (value: number) => (Math.abs(value) < 1e-9 ? 0 : Math.abs(value));
  return { cos: tidy(Math.cos(degrees * RAD)), sin: tidy(Math.sin(degrees * RAD)) };
}

/** The straight box that a turned one fits into. */
export function turnedSize({ width, height }: Size, degrees: number): Size {
  const { cos, sin } = shares(degrees);
  return { width: width * cos + height * sin, height: width * sin + height * cos };
}

/** The straight box around a turned ellipse, which is smaller. A circle always needs the same. */
export function turnedOvalSize({ width, height }: Size, degrees: number): Size {
  const { cos, sin } = shares(degrees);
  return { width: Math.hypot(width * cos, height * sin), height: Math.hypot(width * sin, height * cos) };
}

export const middleOf = ({ x, y, width, height }: Rect): Point => ({ x: x + width / 2, y: y + height / 2 });

/** The same around a rectangle that turns about its middle, or around the ellipse in it. */
export function turnedRect(rect: Rect, degrees: number, isOval = false): Rect {
  if (!degrees) return rect;
  const { width, height } = isOval ? turnedOvalSize(rect, degrees) : turnedSize(rect, degrees);
  const { x, y } = middleOf(rect);
  return { x: x - width / 2, y: y - height / 2, width, height };
}

/** The corners of a turned rectangle, in order around it. */
export function cornersOf({ x, y, width, height }: Rect, degrees: number): Point[] {
  const middle = middleOf({ x, y, width, height });
  return [[x, y], [x + width, y], [x + width, y + height], [x, y + height]].map(([px, py]) => turnPoint({ x: px, y: py }, middle, degrees));
}

/** How far a turned rectangle reaches to the left and right between two heights, or null when it is not there. */
export function reachBetween(rect: Rect, degrees: number, top: number, bottom: number): [left: number, right: number] | null {
  const corners = cornersOf(rect, degrees);
  const xs = corners.filter(({ y }) => y >= top && y <= bottom).map(({ x }) => x);
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length];
    for (const y of [top, bottom]) if (y > Math.min(a.y, b.y) && y < Math.max(a.y, b.y)) xs.push(a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y));
  });
  return xs.length ? [Math.min(...xs), Math.max(...xs)] : null;
}

/**
 * A turned rectangle after one of its lower corners was dragged. It grows along its own sides, and the
 * corner across stays where it is. sizeOf may round the new size.
 */
export function resizeTurned(rect: Rect, degrees: number, side: 'left' | 'right', by: Point, sizeOf: (size: Size) => Size): Rect {
  const local = turnPoint(by, { x: 0, y: 0 }, -degrees);
  const { width, height } = sizeOf({ width: rect.width + (side === 'left' ? -local.x : local.x), height: rect.height + local.y });
  const across = side === 'left' ? 1 : -1;
  const reach = (size: Size) => turnPoint({ x: (across * size.width) / 2, y: -size.height / 2 }, { x: 0, y: 0 }, degrees);
  const [middle, before, after] = [middleOf(rect), reach(rect), reach({ width, height })];
  return { x: middle.x + before.x - after.x - width / 2, y: middle.y + before.y - after.y - height / 2, width, height };
}

/** How far letters reach up and down, from the middle of the box they stand in. */
export interface Ink {
  up: number;
  down: number;
}

/**
 * The room that words turned in their line need above and below it, so that they do not touch the lines next
 * to them. free is how far they may reach. 0 as long as that is enough, and it grows evenly from there.
 */
export function roomInLine(width: number, ink: Ink, free: Ink, degrees: number): Ink {
  const { cos, sin } = shares(degrees);
  const [up, down] = Math.abs(normalAngle(degrees)) > 90 ? [ink.down, ink.up] : [ink.up, ink.down];
  const past = (reach: number, most: number) => Math.max(0, (width / 2) * sin + reach * cos - Math.max(most, reach));
  return { up: past(up, free.up), down: past(down, free.down) };
}

/** What is left of a turned rectangle inside straight limits, as a clip-path of its own box. undefined: all of it. */
export function clipTurned(rect: Rect, degrees: number, limits: Rect): string | undefined {
  const around = turnedRect(rect, degrees);
  const isInside = around.x >= limits.x && around.y >= limits.y && around.x + around.width <= limits.x + limits.width && around.y + around.height <= limits.y + limits.height;
  if (isInside) return undefined;
  const corners = cornersOf(limits, 0).map((corner) => turnPoint(corner, middleOf(rect), -degrees));
  return `polygon(${corners.map(({ x, y }) => `${(x - rect.x).toFixed(2)}px ${(y - rect.y).toFixed(2)}px`).join(', ')})`;
}
