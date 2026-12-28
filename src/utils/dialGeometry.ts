/**
 * Where the dial sits and which wedge is under the thumb. Angles are clockwise from the top.
 */

export const DIAL_RADIUS = 140;
export const HUB_RADIUS = 42;
export const LABEL_RADIUS = 95;
const MARGIN = 8;
const PILL_ROOM = 56; // Kept free above the dial for the name of the choice
const HALF_OVERLAP = 12; // Degrees that a half dial reaches past the vertical, so its end labels fit
const LANE = 30; // Degrees around the horizontal, at most, in which a slide changes the spacing
const MIN_LANE = 8;
const WEDGE_ROOM = 18; // Degrees kept free of the lane around the way to each wedge
const EDGE_SLACK = 13; // Degrees past the ends of a half dial that still count

export interface DialShape {
  cx: number;
  cy: number;
  half: 'left' | 'right' | null; // The side a half circle opens to
}

export interface Wedge {
  start: number;
  end: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(min, max), Math.max(min, value));

/** A full circle where it fits around the thumb, else a half circle that faces the page. */
export function dialShape(x: number, y: number, viewport: { width: number; height: number }): DialShape {
  const room = DIAL_RADIUS + MARGIN;
  const cy = clamp(y, room + PILL_ROOM, viewport.height - room);
  if (x >= room && x <= viewport.width - room) return { cx: x, cy, half: null };
  const edge = HUB_RADIUS + MARGIN;
  return { cx: clamp(x, edge, viewport.width - edge), cy, half: x < viewport.width / 2 ? 'right' : 'left' };
}

const HALF_SWEEP = 180 + 2 * HALF_OVERLAP;

/** Wedges run clockwise from the top. On a half circle facing left they run down from the top as well. */
export function wedges(half: DialShape['half'], count: number): Wedge[] {
  const step = (half ? HALF_SWEEP : 360) / count;
  return Array.from({ length: count }, (_, i) => {
    const [start, end] = [i * step - HALF_OVERLAP, (i + 1) * step - HALF_OVERLAP];
    if (half === 'right') return { start, end };
    if (half === 'left') return { start: 360 - end, end: 360 - start };
    return { start: (i - 0.5) * step, end: (i + 0.5) * step };
  });
}

export function angleAt(shape: DialShape, x: number, y: number): number {
  return ((Math.atan2(x - shape.cx, shape.cy - y) * 180) / Math.PI + 360) % 360;
}

/** Signed distance between two angles, clockwise positive, at most half a turn. */
function turn(from: number, to: number): number {
  return ((to - from + 540) % 360) - 180;
}

/** The wedge in this direction, or null in the hub and behind a half circle. */
export function wedgeAt(shape: DialShape, count: number, x: number, y: number): number | null {
  if (count === 0 || Math.hypot(x - shape.cx, y - shape.cy) < HUB_RADIUS) return null;
  const angle = angleAt(shape, x, y);
  if (!shape.half) return Math.round(angle / (360 / count)) % count;

  // Down along the open side, from the start of the first wedge
  const fromTop = (shape.half === 'right' ? angle : 360 - angle) % 360;
  const along = (fromTop > 270 ? fromTop - 360 : fromTop) + HALF_OVERLAP;
  if (along < -EDGE_SLACK || along > HALF_SWEEP + EDGE_SLACK) return null;
  return clamp(Math.floor(along / (HALF_SWEEP / count)), 0, count - 1);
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
 * ways to the wedges leave room. On a whole dial that is the seam between two wedges, on a half dial
 * only the side without wedges.
 */
export function spacingLanes(shape: DialShape, count: number, start: { x: number; y: number }): Lanes {
  const ways = wedges(shape.half, count).map((wedge) => {
    const label = pointAt((wedge.start + wedge.end) / 2, LABEL_RADIUS);
    return angleAt({ ...shape, cx: start.x, cy: start.y }, shape.cx + label.x, shape.cy + label.y);
  });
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
