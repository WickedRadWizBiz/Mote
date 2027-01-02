/**
 * Fixed pages: their size, the boxes that text runs through, and the room that margins, pictures and
 * drop caps take from them. Pure geometry in page pixels, the same on every screen and in print.
 *
 * A section is one row of text columns, all pages next to each other. The boxes are the page's width
 * divided by its columns, without gaps, so that every page starts exactly one page after the last.
 * Everything that is not text is cut out of the boxes from the left and the right, as bands.
 */

import { Grid, Place, Rect } from './pageGrid';

export const PAGE = { width: 528, height: 792, side: 36, top: 48, bottom: 48, gap: 18, row: 24 } as const;

/** Six columns between the side margins. Rows count from the top of the page, so text is on rows 3 to 31. */
export const PAGE_GRID: Grid = { width: PAGE.width - 2 * PAGE.side, gap: PAGE.gap, row: PAGE.row };
const PAGE_ROWS = PAGE.height / PAGE.row;
const TEXT_ROW = PAGE.top / PAGE.row + 1;
export const TEXT_HEIGHT = PAGE.height - PAGE.top - PAGE.bottom;
const LAST_TEXT_ROW = PAGE_ROWS - PAGE.bottom / PAGE.row;

export const STEP = 6; // Height of the thinnest band
export const WRAP_PAD = 12; // Between a picture and the text beside it
const WRAP_ROW_PAD = 6; // Above and below, where the line spacing adds more
const TOP_PICTURE_PAD = 24; // Below a picture that fills the top of the page
export const CAPTION_GAP = 6; // Between a picture and its caption
const EVEN = 0.01; // In the middle, a picture may not change its side because of how numbers are rounded
const MIN_TEXT = 72; // Less room than this beside a picture stays empty

// --------------------------------------------------------------------------------------- Columns

interface ColumnSet {
  offset: number; // Where the first box starts on the page
  insets: readonly (readonly [left: number, right: number])[];
}

/** All boxes of a page are equally wide, so 62 / 38 moves them over instead: 264 and 174 pixels of text. */
const COLUMN_SETS: Record<string, ColumnSet> = {
  '1': { offset: 0, insets: [[36, 36]] },
  '2': { offset: 0, insets: [[36, 9], [9, 36]] },
  '3': { offset: 0, insets: [[36, 0], [18, 18], [0, 36]] },
  '62/38': { offset: 36, insets: [[0, 0], [18, 72]] },
};

const setOf = (columns: string): ColumnSet => COLUMN_SETS[columns] ?? COLUMN_SETS['1'];

export const columnsPerPage = (columns: string): number => setOf(columns).insets.length;

export interface ColumnBox {
  page: number; // Within the section, from 0
  x: number; // Left edge of the box on its page
  width: number;
  left: number; // Kept free at the sides
  right: number;
}

/** The box of a text column, counted through all pages of a section. */
export function columnBox(column: number, columns: string): ColumnBox {
  const { offset, insets } = setOf(columns);
  const at = column % insets.length;
  const width = PAGE.width / insets.length;
  return { page: Math.floor(column / insets.length), x: offset + at * width, width, left: insets[at][0], right: insets[at][1] };
}

/** Width of the text in a column. */
export function textWidth(column: number, columns: string): number {
  const { width, left, right } = columnBox(column, columns);
  return width - left - right;
}

// ------------------------------------------------------------------------------------- Obstacles

/** The left and right edge of a picture's subject in strips of 6px, with the space around it. null is clear. */
export type Outline = ([left: number, right: number] | null)[];

export interface Obstacle {
  page: number; // Within the section, from 0
  rect: Rect;
  wrap: 'jump' | 'box' | 'outline';
  isAtTop?: boolean; // Fills the top of the page, with a headline or text right below it
  outline?: Outline; // Counted from the rectangle's corner, starting WRAP_PAD above it
}

/** Room for a drop cap, in the column where its paragraph starts. */
export interface Cap {
  column: number;
  y: number; // From the top of the column
  height: number;
  width: number;
}

export interface Band {
  height: number;
  left: number;
  right: number;
}

type Span = [left: number, right: number];

const unite = (a: Span | null, b: Span | null): Span | null => (a && b ? [Math.min(a[0], b[0]), Math.max(a[1], b[1])] : (a ?? b));

/** What a picture covers between two heights on the page, or null when it is not there. */
function spanAt({ rect, wrap, isAtTop, outline }: Obstacle, top: number, bottom: number): Span | null {
  if (wrap === 'outline' && outline) {
    const start = rect.y - WRAP_PAD;
    let span: Span | null = null;
    for (let i = Math.max(0, Math.floor((top - start) / STEP)); i < outline.length && start + i * STEP < bottom; i++) span = unite(span, outline[i]);
    return span && [rect.x + span[0], rect.x + span[1]];
  }
  const isBeside = bottom > rect.y - WRAP_ROW_PAD && top < rect.y + rect.height + (isAtTop ? TOP_PICTURE_PAD : WRAP_ROW_PAD);
  return isBeside ? [rect.x - WRAP_PAD, rect.x + rect.width + WRAP_PAD] : null;
}

/**
 * The room left in one column from top to bottom, in bands that add up to its height. Beside a picture
 * the text stays on the wider side all the way down. Where that is too narrow, the band is closed.
 */
export function bandsForColumn(column: number, columns: string, obstacles: Obstacle[], headHeight = 0, caps: Cap[] = []): Band[] {
  const { page, x, width, left, right } = columnBox(column, columns);
  const [start, end] = [x + left, x + width - right];
  const near = obstacles
    .filter((o) => o.page === page && o.rect.x < end && o.rect.x + o.rect.width > start)
    .map((obstacle) => ({ obstacle, isTextLeft: obstacle.rect.x - start >= end - obstacle.rect.x - obstacle.rect.width - EVEN }));
  const own = caps.filter((c) => c.column === column);

  const bands: Band[] = [];
  for (let y = 0; y < TEXT_HEIGHT; y += STEP) {
    let [from, to] = [start, end];
    if (page === 0 && y < headHeight) to = from;
    for (const { obstacle, isTextLeft } of near) {
      const span = spanAt(obstacle, PAGE.top + y, PAGE.top + y + STEP);
      if (!span) continue;
      if (obstacle.wrap === 'jump') to = from;
      else if (isTextLeft) to = Math.min(to, span[0]);
      else from = Math.max(from, span[1]);
    }
    const isClosed = to - from < MIN_TEXT;
    for (const cap of own) if (y + STEP > cap.y && y < cap.y + cap.height) from += cap.width;
    const band = isClosed ? { left: width, right: 0 } : { left: Math.ceil(from - x), right: Math.ceil(x + width - to) };
    const last = bands[bands.length - 1];
    if (last && last.left === band.left && last.right === band.right) last.height += STEP;
    else bands.push({ height: STEP, ...band });
  }
  return bands;
}

/** The least width that is left for text between two heights of a column. */
export function roomBetween(bands: Band[], width: number, top: number, bottom: number): number {
  let end = 0;
  const rows = bands.filter(({ height }) => (end += height) > top && end - height < bottom);
  return Math.min(...rows.map(({ left, right }) => width - left - right));
}

/** Where the text of a section stands on its first page, when it does not fill it. */
export type TextPlace = 'top' | 'middle' | 'bottom';

// The eye takes a little above the middle for the middle
const SHARE_ABOVE: Record<TextPlace, number> = { top: 0, middle: 0.44, bottom: 1 };

/** The room that stays empty above the text, for the room it leaves. */
export const roomAbove = (free: number, place: TextPlace): number => Math.max(0, Math.floor((free * SHARE_ABOVE[place]) / STEP) * STEP);

/** Pages that a section needs for its text and for pictures on later pages. */
export function pageCount(textColumns: number, columns: string, pictures: { page: number }[]): number {
  return Math.max(1, Math.ceil(textColumns / columnsPerPage(columns)), ...pictures.map(({ page }) => page + 1));
}

// ------------------------------------------------------------------------------ Pictures on a page

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(min, max), Math.max(min, value));
const round2 = (value: number) => Math.round(value * 100) / 100;
const PITCH = (PAGE_GRID.width + PAGE.gap) / 6;

export type PagePlace = Pick<Place, 'col' | 'span' | 'rows'> & { row: number };

/** Where a place is on its page, or as much of it as fits. */
export function pageRect({ col, span, rows, row }: PagePlace, bleed = false): Rect {
  const y = (clamp(row, 1, PAGE_ROWS) - 1) * PAGE.row;
  const rect = { x: PAGE.side + (col - 1) * PITCH, y, width: span * PITCH - PAGE.gap, height: Math.min(rows * PAGE.row, PAGE.height - y) };
  if (!bleed) return rect;
  const [left, top] = [col <= 1 ? 0 : rect.x, row <= TEXT_ROW ? 0 : y];
  const right = col + span >= 7 ? PAGE.width : rect.x + rect.width;
  const bottom = row + rows - 1 >= LAST_TEXT_ROW ? PAGE.height : y + rect.height;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * The nearest place on the page for a rectangle: whole columns and rows, or free to 1/100 without snapping.
 * The straight frame of a turned picture may reach some columns past the margins.
 */
export function pagePlaceFor({ x, y, width, height }: Rect, snap: boolean, past = 0): PagePlace {
  const fix = snap ? Math.round : round2;
  const span = clamp(fix((width + PAGE.gap) / PITCH), 1, 6);
  const rows = clamp(fix(height / PAGE.row), 2, PAGE_ROWS);
  return {
    col: clamp(fix((x - PAGE.side) / PITCH + 1), 1 - past, round2(7 + past - span)),
    span,
    rows,
    row: clamp(fix(y / PAGE.row + 1), 1, round2(PAGE_ROWS + 1 - rows)),
  };
}

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const LEAST_ROWS = 6; // A new picture is not made smaller than this

/** The nearest row between the margins where a place lies over no other picture, or null. */
function freeRow(place: PagePlace, taken: Rect[]): number | null {
  const last = LAST_TEXT_ROW + 1 - place.rows;
  const want = clamp(Math.round(place.row), TEXT_ROW, last);
  for (let away = 0; away <= PAGE_ROWS; away++) {
    for (const row of [want + away, want - away]) {
      if (row < TEXT_ROW || row > last) continue;
      if (!taken.some((rect) => overlaps(rect, pageRect({ ...place, row })))) return row;
    }
  }
  return null;
}

/** A place for something new next to the pictures on the page. It gets lower where that makes it fit. */
export function freePlaceOnPage(place: PagePlace, taken: Rect[], canShrink: boolean): PagePlace {
  const least = canShrink ? Math.min(LEAST_ROWS, place.rows) : place.rows;
  for (let rows = place.rows; rows >= least; rows--) {
    const row = freeRow({ ...place, rows, row: place.row + (place.rows - rows) / 2 }, taken);
    if (row !== null) return { ...place, rows, row };
  }
  return { ...place, row: clamp(Math.round(place.row), TEXT_ROW, LAST_TEXT_ROW + 1 - place.rows) };
}

// -------------------------------------------------------------------------------------- On a screen

const HEADER = 44; // The line with Raw Edit above the page
const BELOW = 12;
const WIDE = 900;
const MIN_LANDSCAPE = 560;
const TURN_BUTTONS = 56; // Beside the pages on a wide screen
const MIN_SCALE = { 1: 0.7, 2: 0.8 }; // Smaller is hard to read. The page scrolls up and down instead

const BESIDE_SPREAD = 72; // On a phone held sideways, the bar stands here
const LOW = 500; // A wide view lower than this is a phone held sideways

export interface PageFit {
  scale: number;
  perView: 1 | 2;
  spread: number; // Width of the pages shown together, on the screen
  side: number; // Left over beside them
  top: number; // From the top of the view to the page
}

/** A phone held sideways: too low for bars above and below the pages. */
export const isSideways = (width: number, height: number): boolean => width >= MIN_LANDSCAPE && height < LOW;

/** How pages are shown in a view: two side by side when it is wide, and whole when that stays readable. */
export function fitPages(width: number, height: number, headRoom = 0): PageFit {
  if (isSideways(width, height)) {
    const scale = Math.max(0.1, Math.min((height - 8) / PAGE.height, (width - 2 * BESIDE_SPREAD) / (2 * PAGE.width)));
    const spread = 2 * PAGE.width * scale;
    return { scale, perView: 2, spread, side: (width - spread) / 2, top: headRoom + Math.max(0, (height - PAGE.height * scale) / 2) };
  }
  const perView = width >= WIDE || (width > height && width >= MIN_LANDSCAPE) ? 2 : 1;
  const byWidth = (width - (width >= WIDE ? 2 * TURN_BUTTONS : 0)) / (perView * PAGE.width);
  const byHeight = (height - HEADER - BELOW) / PAGE.height;
  const scale = Math.max(0.1, Math.min(byWidth, Math.max(byHeight, MIN_SCALE[perView])));
  return placed(scale, perView, width, height, HEADER, headRoom);
}

function placed(scale: number, perView: 1 | 2, width: number, height: number, header: number, headRoom: number): PageFit {
  const spread = perView * PAGE.width * scale;
  const free = height - header - BELOW - PAGE.height * scale;
  return { scale, perView, spread, side: Math.max(0, (width - spread) / 2), top: header + headRoom + Math.max(0, free / 2) };
}

/** The same pages shown larger, so that what is being typed can be read. */
export const zoomPages = (fit: PageFit, scale: number, width: number, height: number, headRoom = 0): PageFit =>
  placed(scale, fit.perView, width, height, isSideways(width, height) ? BELOW : HEADER, headRoom);

const READABLE = 16.02; // px on the screen, so that rounding never goes below 16. A single column still fits a phone

/** How large pages must be shown while text of this size is typed. */
export const typingScale = (fontSize: number, scale: number): number => Math.max(scale, Math.min(1.7, READABLE / fontSize));
