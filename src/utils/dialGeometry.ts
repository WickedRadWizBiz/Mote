/**
 * Where the dial sits and which wedge the thumb means. Angles are clockwise from the top.
 */

export const DIAL_RADIUS = 140;
export const HUB_RADIUS = 42;
export const LABEL_RADIUS = 95;
const MARGIN = 8;
const PILL_ROOM = 36; // Kept free above the dial for the name of the choice
const HALF_OVERLAP = 12; // Degrees that a half dial reaches past the vertical, so its end labels fit
const END_LABEL_RADIUS = 106; // The ends of a half dial are wide enough for a word only further out
const LANE = 30; // Degrees around the horizontal, at most, in which a slide changes the spacing
const MIN_LANE = 8;
const WEDGE_ROOM = 18; // Degrees kept free of the lane around the way to each wedge
const EDGE_SLACK = 13; // Degrees past the ends of an open dial that still count

/** Where the part of a circle opens to, when a whole one has no room. */
export type Facing = 'left' | 'right' | 'up' | 'down' | 'up-left' | 'up-right' | 'down-left' | 'down-right';

export interface DialShape {
  cx: number;
  cy: number;
  facing: Facing | null; // null: a whole circle
  radius: number;
}

/** sweep is negative where the choices run counterclockwise, so that they always read down or to the right. */
const ARCS: Record<Facing, { start: number; sweep: number; radius: number }> = {
  right: { start: -HALF_OVERLAP, sweep: 180 + 2 * HALF_OVERLAP, radius: DIAL_RADIUS },
  left: { start: HALF_OVERLAP, sweep: -180 - 2 * HALF_OVERLAP, radius: DIAL_RADIUS },
  up: { start: -72, sweep: 144, radius: 170 },
  down: { start: 252, sweep: -144, radius: 170 },
  'up-right': { start: -12, sweep: 114, radius: 200 },
  'up-left': { start: 12, sweep: -114, radius: 200 },
  'down-right': { start: 78, sweep: 114, radius: 200 },
  'down-left': { start: 282, sweep: -114, radius: 200 },
};

export interface Wedge {
  start: number;
  end: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(min, max), Math.max(min, value));

/**
 * A full circle where it fits around the thumb, else the part of one that faces the page: half near
 * one edge, a quarter in a corner. The thumb is always in the middle, so every way from it means
 * the wedge that is drawn there.
 */
export function dialShape(x: number, y: number, viewport: { width: number; height: number }): DialShape {
  const edge = HUB_RADIUS + MARGIN;
  const [cx, cy] = [clamp(x, edge, viewport.width - edge), clamp(y, edge, viewport.height - edge)];
  const room = DIAL_RADIUS + MARGIN;
  const isNear = (at: number, before: number, after: number, size: number) => at < before || at > size - after;
  const toSide = (at: number, size: number) => at < size / 2;

  const vertical = isNear(cy, room + PILL_ROOM, room, viewport.height) ? (toSide(cy, viewport.height) ? 'down' : 'up') : null;
  const sideRoom = vertical ? ARCS[vertical].radius : room;
  const side = isNear(cx, sideRoom, sideRoom, viewport.width) ? (toSide(cx, viewport.width) ? 'right' : 'left') : null;
  const facing: Facing | null = vertical && side ? `${vertical}-${side}` : (vertical ?? side);
  return { cx, cy, facing, radius: facing ? ARCS[facing].radius : DIAL_RADIUS };
}

/** Wedges run clockwise from the top. On a part of a circle they run down, or from left to right. */
export function wedges({ facing }: Pick<DialShape, 'facing'>, count: number): Wedge[] {
  const step = (facing ? Math.abs(ARCS[facing].sweep) : 360) / count;
  return Array.from({ length: count }, (_, i) => {
    if (!facing) return { start: (i - 0.5) * step, end: (i + 0.5) * step };
    const { start, sweep } = ARCS[facing];
    return sweep > 0 ? { start: start + i * step, end: start + (i + 1) * step } : { start: start - (i + 1) * step, end: start - i * step };
  });
}

export function angleAt(shape: Pick<DialShape, 'cx' | 'cy'>, x: number, y: number): number {
  return ((Math.atan2(x - shape.cx, shape.cy - y) * 180) / Math.PI + 360) % 360;
}

/** Signed distance between two angles, clockwise positive, at most half a turn. */
function turn(from: number, to: number): number {
  return ((((to - from + 180) % 360) + 360) % 360) - 180;
}

/** Where the word of a wedge stands, from the middle of the dial. */
export function labelAt(shape: DialShape, count: number, index: number): { x: number; y: number } {
  const { start, end } = wedges(shape, count)[index];
  const isEnd = index === 0 || index === count - 1;
  const isHalf = shape.facing === 'left' || shape.facing === 'right';
  const radius = isHalf && isEnd ? END_LABEL_RADIUS : shape.radius - (shape.radius > DIAL_RADIUS ? 38 : DIAL_RADIUS - LABEL_RADIUS);
  return pointAt((start + end) / 2, radius);
}

/** The direction from a point to the word of each wedge. */
function waysFrom(shape: DialShape, count: number, from: { x: number; y: number }): number[] {
  return wedges(shape, count).map((_, i) => {
    const label = labelAt(shape, count, i);
    return angleAt({ cx: from.x, cy: from.y }, shape.cx + label.x, shape.cy + label.y);
  });
}

/** The wedge closest to an angle, or null behind the open side. */
function nearest(shape: DialShape, count: number, ways: number[], angle: number): number | null {
  const off = ways.map((way) => Math.abs(turn(way, angle)));
  const best = off.indexOf(Math.min(...off));
  const { start, end } = wedges(shape, count)[best];
  return off[best] <= (end - start) / 2 + (shape.facing ? EDGE_SLACK : 0.01) ? best : null;
}

/** The wedge at this place, for a tap. null in the hub and behind the open side. */
export function wedgeAt(shape: DialShape, count: number, x: number, y: number): number | null {
  if (count === 0 || Math.hypot(x - shape.cx, y - shape.cy) < HUB_RADIUS) return null;
  const middles = wedges(shape, count).map(({ start, end }) => (start + end) / 2);
  return nearest(shape, count, middles, angleAt(shape, x, y));
}

/** The wedge that a slide from the start point goes to. null while it is still close to the start. */
export function slideTo(shape: DialShape, count: number, start: { x: number; y: number }, x: number, y: number): number | null {
  if (count === 0 || Math.hypot(x - start.x, y - start.y) < HUB_RADIUS) return null;
  const at = angleAt({ cx: start.x, cy: start.y }, x, y);
  return nearest(shape, count, waysFrom(shape, count, start), at);
}

/** How far the thumb went around the dial between two points, in degrees. Clockwise is positive. */
export function turnDelta(prev: { x: number; y: number }, next: { x: number; y: number }, shape: DialShape): number {
  return turn(angleAt(shape, prev.x, prev.y), angleAt(shape, next.x, next.y));
}

export function pointAt(angle: number, radius: number): { x: number; y: number } {
  const rad = (angle * Math.PI) / 180;
  return { x: Math.sin(rad) * radius, y: -Math.cos(rad) * radius };
}

export interface Lanes {
  left: number; // Half the width in degrees, 0 where sideways slides pick a wedge
  right: number;
}

/**
 * Where a first slide from the start point means spacing instead of a choice: sideways, as far as the
 * ways to the wedges leave room. On a whole dial that is the seam between two wedges, elsewhere only
 * a side without wedges.
 */
export function spacingLanes(shape: DialShape, count: number, start: { x: number; y: number }): Lanes {
  const ways = waysFrom(shape, count, start);
  const room = (side: number) => {
    const width = Math.min(LANE, ...ways.map((way) => Math.abs(turn(side, way)) - WEDGE_ROOM));
    return width < MIN_LANE ? 0 : width;
  };
  return { left: room(270), right: room(90) };
}

/** Whether a slide from the start point runs along one of the lanes. */
export function isInLane(lanes: Lanes, dx: number, dy: number): boolean {
  const fromLevel = (Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI;
  return dx !== 0 && fromLevel < (dx < 0 ? lanes.left : lanes.right);
}
