/**
 * The page grid: six columns with gaps and even 24px rows. Pure geometry for placing pictures.
 */

import { Picture } from './pictures';

export const COLUMNS = 6;
export const GAP = 12;
export const ROW = 24;
export const ROOM_ABOVE = 12; // What a turned frame may take of the space above its paragraph, px
const MIN_TEXT_COLUMNS = 1.5; // Less room than this beside a picture sends text above and below it

export interface Grid {
  width: number; // Width of the text column, px
  gap: number;
  row: number;
}

/** Offset from the text column's left edge and the top of the following paragraph. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** On a fixed page, page and row say where it is instead of down. */
export type Place = Pick<Picture, 'col' | 'span' | 'down'> & { rows: number; page?: number; row?: number };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round2 = (value: number) => Math.round(value * 100) / 100;
/** One column with its gap. */
const pitch = (grid: Grid) => (grid.width + grid.gap) / COLUMNS;

export function rectFor(place: Place, grid: Grid): Rect {
  return {
    x: (place.col - 1) * pitch(grid),
    y: place.down * grid.row,
    width: place.span * pitch(grid) - grid.gap,
    height: place.rows * grid.row,
  };
}

/** The nearest place for a rectangle: whole columns and rows, or free to 1/100 without snapping. A turned one may reach past the sides. */
export function placeFor(rect: Rect, grid: Grid, snap: boolean, past = 0): Place {
  const fix = snap ? Math.round : round2;
  const span = clamp(fix((rect.width + grid.gap) / pitch(grid)), 1, COLUMNS);
  return {
    span,
    col: clamp(fix(rect.x / pitch(grid) + 1), 1 - past, round2(COLUMNS + 1 + past - span)),
    rows: Math.max(2, fix(rect.height / grid.row)),
    down: Math.max(0, fix(rect.y / grid.row)),
  };
}

export interface PictureLayout {
  mode: 'block' | 'float' | 'layer';
  side: 'left' | 'right';
  boxCol: number; // The columns kept free of text, which include the narrow side of the picture
  boxSpan: number;
}

/**
 * How a picture sits in the text. Beside text it floats toward the side with less room, because
 * text only runs along the wider side.
 */
export function pictureLayout(picture: Pick<Picture, 'layer' | 'wrap' | 'col' | 'span' | 'down'>, hasTextBelow: boolean): PictureLayout {
  const { layer, wrap, col, span, down } = picture;
  const [before, after] = [col - 1, COLUMNS + 1 - col - span];
  const full = { side: 'left' as const, boxCol: 1, boxSpan: COLUMNS };
  if (layer !== 'text') return { mode: 'layer', ...full };
  if (!hasTextBelow) return { mode: 'block', ...full };
  if (wrap === 'jump' || Math.max(before, after) < MIN_TEXT_COLUMNS) return { mode: down > 0 ? 'float' : 'block', ...full };
  return before <= after
    ? { mode: 'float', side: 'left', boxCol: 1, boxSpan: round2(before + span) }
    : { mode: 'float', side: 'right', boxCol: col, boxSpan: round2(COLUMNS + 1 - col) };
}

/** A paragraph a picture can hang on, measured without the picture on the page. */
export interface Anchor {
  id: string;
  left: number;
  top: number;
  width: number;
  bottom: number;
}

/**
 * The paragraph that a picture dropped at this point belongs to: the one it starts in, or the next
 * one when it starts just above it. null means after the last paragraph.
 */
export function anchorFor(anchors: Anchor[], x: number, top: number): Anchor | null {
  if (anchors.length === 0) return null;
  const distance = (a: Anchor) => Math.max(a.left - x, x - a.left - a.width, 0);
  const nearest = Math.min(...anchors.map(distance));
  const column = anchors.filter((a) => distance(a) === nearest);
  const anchor = column.filter((a) => a.top <= top + ROW / 2).at(-1) ?? column[0];
  const isLast = anchor === anchors[anchors.length - 1];
  return isLast && top > anchor.bottom - ROW / 2 ? null : anchor;
}
