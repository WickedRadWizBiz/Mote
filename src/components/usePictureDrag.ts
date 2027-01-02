import { RefObject, useEffect, useEffectEvent, useRef } from 'react';
import { Point, Size, angleLabel, angleOf, angleText, isSnapAngle, middleOf, normalAngle, resizeTurned, turnPoint, turnedBy, turnedSize } from '../utils/angles';
import { AttrPatch } from '../utils/attrs';
import { AnglePart } from '../utils/dialMenus';
import { vibrate } from '../utils/haptics';
import { Note, NoteOp, applyOp, sectionOf } from '../utils/noteModel';
import { PAGE, PagePlace, pagePlaceFor, pageRect } from '../utils/pageFlow';
import { Anchor, COLUMNS, GAP, Grid, Place, ROOM_ABOVE, ROW, Rect, anchorFor, placeFor, rectFor } from '../utils/pageGrid';
import { pictureAngle, pictureParts, placePatch, turnPicture, zoomText } from '../utils/pictureMenus';
import { PAST_GRID, Picture, readPicture } from '../utils/pictures';
import { placeOnPaper, spotOnStrip, stripPoint } from './pagePlaces';
import { pictureAt, pictureBehind } from './pageTargets';
import { straightBox, textBox } from './turnedText';
import { CLICK_MS, HOLD_SLOP } from './useHold';
import { DragPill } from './useTextDrag';

const EDGE = 84; // Dragging this close to the top or bottom scrolls the page
const SCROLL_STEP = 7;
const TURN_EDGE = 30; // Holding it this close to the side of the screen turns the page
const TURN_MS = 500;
const TURN_SLOP = 3; // The handle turns soon. Up and down, a finger scrolls the page with it instead
const STEEP = 1.4; // Up or down is within 35 degrees of it. The way around the picture is at least 45 off
const TOO_NEAR = 24; // This close to the middle of the picture, a finger has no clear direction
const TWIST_SLOP = 6; // Degrees that two fingers may twist by chance

/** crop and zoom work on the picture inside its frame, move and the corners on the frame, turn on either. */
type DragMode = 'move' | 'left' | 'right' | 'crop' | 'zoom' | 'turn';

interface Drag {
  id: string;
  mode: DragMode;
  picture: Picture;
  startX: number;
  startY: number;
  x: number;
  y: number;
  pointerId: number;
  /** For pinching and twisting, with where the first finger was when it came. */
  second: { id: number; startX: number; startY: number; x: number; y: number; first: Point } | null;
  part: AnglePart; // What a turn is for
  pans: boolean; // Up and down is for the page, as long as nothing turns
  twist: number | null; // How far two fingers were twisted when it was clear that they mean to turn
  angle: number | null; // Shown now
  kept: NoteOp[]; // Where the frame was moved before it was turned
  frame: DOMRect;
  before: AttrPatch; // What was changed before a finger was added or lifted
  /** Set once the finger has moved far enough. */
  started: { rect: Rect; anchors: Anchor[]; anchor: Anchor; anchorId: string | null; scroll: number } | null;
  /** The same on fixed pages: where the picture and the finger were, in page pixels on the row of pages. */
  paper: { rect: Rect; place: PagePlace | null; from: { x: number; y: number }; section: number } | null;
  ops: NoteOp[] | null;
  key: string;
}

/** The grid to draw while a picture moves, in page coordinates. */
export interface GridGuide {
  left: number;
  top: number;
  width: number;
  page?: number; // On fixed pages, the one that shows it
  isLeaving?: boolean;
}

interface PictureDragOptions {
  note: Note;
  onTurn: (by: 1 | -1) => void; // The next or previous fixed page
  onPill: (pill: DragPill | null) => void; // Names the angle while something turns
  onDragging: (isDragging: boolean) => void;
  selectedId: string | null;
  insideId: string | null; // The picture that is being moved inside its frame
  isHeld: () => boolean;
  onPreview: (ops: NoteOp[] | null) => void;
  onCommit: (ops: NoteOp[]) => void;
  onGuide: (guide: GridGuide | null) => void;
}

const isInside = (mode: DragMode) => mode === 'crop' || mode === 'zoom';
/** The frame stays where it is and as large as it is. */
const isInPlace = (mode: DragMode) => mode === 'crop' || mode === 'zoom' || mode === 'turn';

const px = (value: number) => Math.round(value * 100) / 100;

/** Paragraphs as they lie without the dragged picture, so that it doesn't push its own target away. */
export function measureAnchors(content: HTMLElement, withoutId?: string): Anchor[] {
  const hidden = withoutId ? content.querySelector<HTMLElement>(`[data-block="${withoutId}"]`) : null;
  if (hidden) hidden.style.display = 'none';
  const origin = content.getBoundingClientRect();
  const anchors = [...content.querySelectorAll<HTMLElement>('.mote-text[data-block]')].map((el) => {
    const parts = textBox(el).getClientRects();
    const [first, last] = [parts[0], parts[parts.length - 1]];
    return { id: el.dataset.block!, left: first.left - origin.left, top: first.top - origin.top, width: first.width, bottom: last.bottom - origin.top };
  });
  if (hidden) hidden.style.display = '';
  return anchors;
}

/** The first paragraph after a picture, which its place is counted from. */
export function anchorIdOf(note: Note, id: string): string | null {
  const index = note.blocks.findIndex((block) => block.id === id);
  return note.blocks.slice(index + 1).find((block) => block.kind === 'text')?.id ?? null;
}

const gridOf = ({ width }: { width: number }): Grid => ({ width, gap: GAP, row: ROW });

/** The grid lines where a picture is now. */
export function guideAt(content: HTMLElement, note: Note, id: string): GridGuide {
  const paper = placeOnPaper(content, content.querySelector<HTMLElement>(`[data-block="${id}"]`)!);
  if (paper) return { left: 0, top: 0, width: PAGE.width, page: paper.spot.index };
  const anchors = measureAnchors(content);
  const anchor = anchors.find((a) => a.id === anchorIdOf(note, id)) ?? anchors[anchors.length - 1];
  if (anchor) return { left: anchor.left, top: anchor.top, width: anchor.width };
  const [origin, box] = [content, content.querySelector(`[data-block="${id}"]`)!.parentElement!].map((el) => el.getBoundingClientRect());
  return { left: box.left - origin.left, top: box.top - origin.top, width: box.width };
}

/** The grid around a picture. In a row of columns, any paragraph is as wide as one of them. */
export function gridAround(content: HTMLElement, id: string): Grid {
  const parent = content.querySelector(`[data-block="${id}"]`)!.parentElement!;
  const text = parent.querySelector<HTMLElement>('.mote-text');
  const paragraph = text && textBox(text).getClientRects()[0];
  return gridOf(paragraph ?? { width: parent.clientWidth });
}

const pastOf = ({ turn }: Picture) => (turn ? PAST_GRID : 0);

/**
 * A turned frame may stand between the lines of the grid, or past the margin, after its size was changed.
 * It snaps to the lines and to where it was, so moving it down does not move it sideways.
 */
const settled = (free: number, was: number, snaps: boolean) => (!snaps ? free : Math.abs(free - was) <= Math.abs(free - Math.round(free)) ? was : Math.round(free));

/** A turned frame grows along its own sides, in whole columns and rows, and the corner across stays where it is. */
function resizedTurned(picture: Picture, rect: Rect, mode: DragMode, dx: number, dy: number, sizeOf: (size: Size) => Size): Rect {
  return resizeTurned(rect, picture.turn, mode === 'left' ? 'left' : 'right', { x: dx, y: dy }, sizeOf);
}

/** The place after a resize. The other side of the picture stays where it is. */
function resized(picture: Picture, rect: Rect, mode: DragMode, dx: number, dy: number, grid: Grid): Place {
  if (picture.turn) {
    const next = resizedTurned(picture, rect, mode, dx, dy, (size) => {
      const { width, height } = rectFor(placeFor({ x: 0, y: 0, ...size }, grid, picture.snap), grid);
      return { width, height: picture.round === 'full' ? width : height };
    });
    return placeFor(next, grid, false, PAST_GRID);
  }
  const next = placeFor(
    { x: rect.x + (mode === 'left' ? dx : 0), y: rect.y, width: rect.width + (mode === 'left' ? -dx : dx), height: rect.height + dy },
    grid,
    picture.snap
  );
  const place = { ...next, col: picture.col, down: picture.down };
  if (mode === 'left') {
    const end = picture.col + picture.span;
    place.col = px(Math.min(next.col, end - 1));
    place.span = px(end - place.col);
  } else {
    place.span = px(Math.min(next.span, COLUMNS + 1 - picture.col));
  }
  if (picture.round === 'full') place.rows = px(rectFor(place, grid).width / ROW);
  return place;
}

/** The place on a fixed page after a resize. The sides that are not dragged stay where they are. */
function resizedOnPage(picture: Picture, rect: Rect, mode: DragMode, dx: number, dy: number): PagePlace {
  if (picture.turn) {
    const next = resizedTurned(picture, rect, mode, dx, dy, (size) => {
      const { width, height } = pageRect({ ...pagePlaceFor({ x: PAGE.side, y: 0, ...size }, picture.snap), row: 1 });
      return { width, height: picture.round === 'full' ? width : height };
    });
    return pagePlaceFor(next, false, PAST_GRID);
  }
  const isLeft = mode === 'left';
  const before = pagePlaceFor(rect, picture.snap);
  const next = pagePlaceFor({ ...rect, x: rect.x + (isLeft ? dx : 0), width: rect.width + (isLeft ? -dx : dx), height: rect.height + dy }, picture.snap);
  const end = before.col + before.span;
  const place = isLeft ? { ...next, col: px(Math.min(next.col, end - 1)) } : { ...next, col: before.col };
  place.span = px(isLeft ? end - place.col : Math.min(next.span, 7 - before.col));
  if (picture.round === 'full') place.rows = pageRect(place).width / ROW;
  place.row = before.row;
  place.rows = px(Math.min(place.rows, PAGE.height / ROW + 1 - place.row));
  return place;
}

/** Moving the picture inside its frame, in percent of what the frame hides or leaves empty. It goes the way of the finger at any angle. */
function cropPatch(picture: Picture, frame: DOMRect, image: HTMLImageElement | null, dx: number, dy: number): AttrPatch {
  if (!image?.naturalWidth) return {};
  const way = turnPoint({ x: dx, y: dy }, { x: 0, y: 0 }, -(picture.turn + picture.tilt));
  const box = picture.fit === 'contain' ? frame : turnedSize(frame, picture.tilt);
  const fits = [box.width / image.naturalWidth, box.height / image.naturalHeight];
  const scale = (picture.fit === 'contain' ? Math.min(...fits) : Math.max(...fits)) * picture.zoom;
  const moved = (from: number, delta: number, hidden: number) => (Math.abs(hidden) < 1 ? from : Math.round(Math.min(100, Math.max(0, from - (delta / hidden) * 100))));
  const x = moved(picture.crop.x, way.x, image.naturalWidth * scale - box.width);
  const y = moved(picture.crop.y, way.y, image.naturalHeight * scale - box.height);
  return x === picture.crop.x && y === picture.crop.y ? {} : { crop: `${x}/${y}` };
}

/** How far two fingers were twisted, or one finger went around the middle of the frame. */
function turnOf({ second, frame, startX, startY, x, y }: Drag): number {
  const middle = middleOf(frame);
  if (second) return normalAngle(angleOf(second, { x, y }) - angleOf({ x: second.startX, y: second.startY }, second.first));
  return normalAngle(angleOf(middle, { x, y }) - angleOf(middle, { x: startX, y: startY }));
}

/** How much farther apart the two fingers are, or one finger from the middle of the frame. */
function spread({ second, frame, startX, startY, x, y }: Drag): number {
  const middle = { x: frame.left + frame.width / 2, y: frame.top + frame.height / 2 };
  const [from, to] = second ? [{ x: second.startX, y: second.startY }, second] : [middle, middle];
  return Math.hypot(x - to.x, y - to.y) / Math.max(1, Math.hypot(startX - from.x, startY - from.y));
}

/**
 * Drags the selected picture and its corner handles with one finger or a mouse. The change is shown
 * while the finger moves and saved once when it lifts. Tells whether
 * the last press was a drag, and whether a press is on the picture now.
 */
export function usePictureDrag(
  scroller: RefObject<HTMLElement | null>,
  content: RefObject<HTMLElement | null>,
  options: PictureDragOptions
): { wasDragged: () => boolean; isPressed: () => boolean } {
  const wasDragged = useRef(false);
  const isPressed = useRef(false);

  const begin = useEffectEvent((e: PointerEvent): Drag | null => {
    const target = e.target as HTMLElement;
    // Behind text, the selected picture is reached between the words
    const behind = () => pictureAt(target) ?? pictureBehind(target, e.clientX, e.clientY);
    const id = target.closest<HTMLElement>('[data-select]')?.dataset.select ?? (options.selectedId && behind() === options.selectedId ? options.selectedId : undefined);
    const block = options.note.blocks.find((b) => b.id === id);
    const picture = block && readPicture(block.text);
    const found = content.current?.querySelector<HTMLElement>(`[data-picture="${id}"]`);
    if (!id || !picture || !found) return null;
    const frame = straightBox(found);
    const handle = target.closest<HTMLElement>('[data-handle]')?.dataset.handle as DragMode | undefined;
    const part = options.insideId === id ? 'inside' : 'frame';
    const mode = handle === 'turn' ? 'turn' : part === 'inside' ? (handle ? 'zoom' : 'crop') : (handle ?? 'move');
    const pans = mode === 'turn' && e.pointerType !== 'mouse' && target.closest('[data-pans]') !== null;
    return { id, mode, picture, frame, part, pans, twist: null, angle: null, kept: [], startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, pointerId: e.pointerId, second: null, before: {}, started: null, paper: null, ops: null, key: '' };
  });

  /** Goes on from what is shown, after a finger was added or lifted. */
  const goOn = useEffectEvent((drag: Drag) => {
    const op = drag.ops?.[0];
    if (op?.type === 'blockAttrs') drag.before = op.patch;
    const block = applyOp(options.note, { type: 'blockAttrs', id: drag.id, patch: drag.before }).blocks.find((b) => b.id === drag.id);
    drag.picture = readPicture(block!.text)!;
    [drag.startX, drag.startY] = [drag.x, drag.y];
    drag.twist = null;
    options.onPill(null);
    if (drag.started) drag.started.scroll = scroller.current!.scrollTop;
  });

  const start = useEffectEvent((drag: Drag) => {
    const inner = content.current!;
    const origin = inner.getBoundingClientRect();
    const anchors = measureAnchors(inner, drag.id);
    const anchorId = anchorIdOf(options.note, drag.id);
    const { left, top, width } = inner.querySelector(`[data-block="${drag.id}"]`)!.parentElement!.getBoundingClientRect();
    const onPaper = placeOnPaper(inner, inner.querySelector<HTMLElement>(`[data-picture="${drag.id}"]`)!);
    if (onPaper) {
      const { picture } = drag;
      const place = picture.page === null ? null : { ...picture, rows: picture.rows ?? Math.round(onPaper.rect.height / ROW) };
      const rect = place ? pageRect(place) : onPaper.rect;
      const from = stripPoint(inner, drag.startX, drag.startY)!;
      drag.paper = { rect: { ...rect, x: rect.x + onPaper.spot.index * PAGE.width }, place, from, section: sectionOf(options.note, drag.id) };
    }
    const alone = { id: '', left: left - origin.left, top: top - origin.top, width, bottom: top - origin.top };
    const anchor = anchors.find((a) => a.id === anchorId) ?? anchors[anchors.length - 1] ?? alone;
    const rect = { x: drag.frame.left - origin.left, y: drag.frame.top - origin.top, width: drag.frame.width, height: drag.frame.height };
    drag.started = { rect, anchors, anchor, anchorId, scroll: scroller.current!.scrollTop };
    wasDragged.current = true;
    options.onDragging(true);
  });

  /** On fixed pages: any place on any page. A picture that was in a column gets a place of its own. */
  const opsOnPages = (drag: Drag): { ops: NoteOp[]; anchor: Anchor; page: number } => {
    const { rect, place: old, from, section } = drag.paper!;
    const { id, mode, picture } = drag;
    const now = stripPoint(content.current, drag.x, drag.y)!;
    const [dx, dy] = [now.x - from.x, now.y - from.y];
    const x = mode === 'move' ? rect.x + dx : rect.x;
    const spot = spotOnStrip(content.current, x + rect.width / 2, 0)!;
    const local = { ...rect, x: x - spot.index * PAGE.width };
    let place: PagePlace;
    if (mode === 'move') {
      const past = pastOf(picture);
      place = pagePlaceFor({ ...local, y: rect.y + dy }, picture.snap && !past, past);
      if (past && old) Object.assign(place, { col: settled(place.col, old.col, picture.snap), row: settled(place.row, old.row, picture.snap) });
      if (old) Object.assign(place, { span: old.span, rows: old.rows, col: px(Math.min(place.col, 7 + past - old.span)), row: px(Math.max(1, Math.min(place.row, PAGE.height / ROW + 1 - old.rows))) });
    } else {
      place = resizedOnPage(picture, local, mode, dx, dy);
    }
    const ops: NoteOp[] = [{ type: 'blockAttrs', id, patch: placePatch({ ...place, down: 0, page: spot.page }) }];
    if (spot.section !== section) ops.push({ type: 'move', id, beforeId: null, section: spot.section });
    return { ops, anchor: { id: '', left: 0, top: 0, width: PAGE.width, bottom: 0 }, page: spot.index };
  };

  /** The angle after a turn. Without snapping nothing pulls. */
  const turned = (drag: Drag) => {
    const { picture, part, twist, frame, second } = drag;
    const middle = middleOf(frame);
    if (!second && Math.hypot(drag.x - middle.x, drag.y - middle.y) < TOO_NEAR) return drag.angle ?? pictureAngle(picture, part);
    const by = turnOf(drag) - (twist ?? 0);
    return turnedBy(pictureAngle(picture, part), by, picture.snap);
  };

  /** Two fingers turn only once they were clearly twisted. */
  const noticeTwist = useEffectEvent((drag: Drag): boolean => {
    if (!drag.second || drag.twist !== null || Math.abs(turnOf(drag)) < TWIST_SLOP || !pictureParts(drag.picture).includes(drag.part)) return false;
    drag.twist = turnOf(drag);
    if (drag.part === 'inside') return false;
    drag.kept = drag.ops ?? [];
    drag.mode = 'turn';
    return true;
  });

  const opsFor = (drag: Drag): { ops: NoteOp[]; anchor: Anchor; page?: number } => {
    if (drag.paper && !isInPlace(drag.mode)) return opsOnPages(drag);
    const { rect, anchors, anchor, anchorId, scroll } = drag.started!;
    const { id, mode, picture, before } = drag;
    const [dx, dy] = [drag.x - drag.startX, drag.y - drag.startY + scroller.current!.scrollTop - scroll];
    const patch = (attrs: AttrPatch): NoteOp => ({ type: 'blockAttrs', id, patch: attrs });
    if (mode === 'turn') return { ops: [...drag.kept, turnPicture(id, drag.part, turned(drag))], anchor };

    if (isInPlace(mode)) {
      const image = content.current!.querySelector<HTMLImageElement>(`[data-picture="${id}"] img`);
      const { second, frame } = drag;
      if (mode === 'crop' && !second) return { ops: [patch({ ...before, ...cropPatch(picture, frame, image, dx, dy) })], anchor };
      const zoom = zoomText(picture.zoom * spread(drag));
      const moved = second && [(dx + second.x - second.startX) / 2, (dy + second.y - second.startY) / 2];
      const tilt = drag.twist === null ? picture.tilt : turned(drag);
      const crop = moved ? cropPatch({ ...picture, tilt, zoom: Number(zoom ?? 1) }, frame, image, moved[0], moved[1]) : {};
      return { ops: [patch({ ...before, zoom, ...crop, ...(drag.twist === null ? {} : { tilt: angleText(tilt) }) })], anchor };
    }
    if (mode !== 'move') {
      const local = { ...rect, x: rect.x - anchor.left, y: picture.down * ROW };
      return { ops: [patch(placePatch(resized(picture, local, mode, dx, dy, gridOf(anchor))))], anchor };
    }

    const [left, top] = [rect.x + dx, rect.y + dy];
    // A turned frame reaches higher, and needs that room beside its paragraph, too
    const reach = picture.layer === 'text' ? Math.max(0, (turnedSize(rect, picture.turn).height - rect.height) / 2 - ROOM_ABOVE) : 0;
    const found = anchorFor(anchors, left + rect.width / 2, top - reach);
    const near = found ?? anchors[anchors.length - 1] ?? anchor;
    const past = pastOf(picture);
    const place = placeFor({ ...rect, x: left - near.left, y: found ? top - near.top : 0 }, gridOf(near), picture.snap && !past, past);
    if (past) Object.assign(place, { col: settled(place.col, picture.col, picture.snap), down: settled(place.down, (found?.id ?? null) === anchorId ? picture.down : Math.round(place.down), picture.snap) });
    // Moving never changes the size, except to say how tall the picture is
    place.span = picture.span;
    place.rows = picture.rows ?? (picture.snap ? Math.round(place.rows) : place.rows);
    place.col = px(Math.min(place.col, COLUMNS + 1 + past - place.span));
    const ops: NoteOp[] = [patch(placePatch(place))];
    if (anchors.length > 0 && (found?.id ?? null) !== anchorId) ops.unshift({ type: 'move', id, beforeId: found?.id ?? null });
    return { ops, anchor: near };
  };

  /** Names the angle at the finger and lets it be felt when it settles on one of the even ones. */
  const showAngle = (drag: Drag) => {
    if (drag.mode !== 'turn' && drag.twist === null) return;
    const angle = turned(drag);
    if (drag.picture.snap && drag.angle !== null && drag.angle !== angle && isSnapAngle(angle)) vibrate(8);
    drag.angle = angle;
    options.onPill({ x: drag.x, y: Math.min(drag.y, drag.second?.y ?? drag.y), text: angleLabel(angle) });
  };

  const update = useEffectEvent((drag: Drag) => {
    const { ops, anchor, page } = opsFor(drag);
    showAngle(drag);
    const key = JSON.stringify(ops);
    if (key === drag.key) return;
    if (drag.key && drag.picture.snap && !isInPlace(drag.mode)) vibrate(8);
    drag.key = key;
    drag.ops = ops;
    options.onPreview(ops);
    if (!isInPlace(drag.mode)) options.onGuide(drag.picture.snap ? { left: anchor.left, top: anchor.top, width: anchor.width, page } : null);
  });

  const finish = useEffectEvent((drag: Drag, isDone: boolean) => {
    if (!drag.started) return;
    options.onGuide(null);
    options.onPill(null);
    options.onDragging(false);
    if (isDone && drag.ops) options.onCommit(drag.ops);
    else options.onPreview(null);
  });
  const isHeld = useEffectEvent(options.isHeld);
  const onTurn = useEffectEvent(options.onTurn);

  useEffect(() => {
    const page = scroller.current;
    if (!page) return;
    let drag: Drag | null = null;
    let frame = 0;
    let forget = 0;
    let atEdge = { side: 0 as 0 | 1 | -1, since: 0 };
    let scrolled = '';

    /** Turns the page when the picture is held at the side of the screen, and once more after a pause. */
    const turnAtEdge = (now: Drag) => {
      const { left, right } = page.getBoundingClientRect();
      const side = now.mode !== 'move' ? 0 : now.x < left + TURN_EDGE ? -1 : now.x > right - TURN_EDGE ? 1 : 0;
      if (side !== atEdge.side) atEdge = { side, since: performance.now() };
      if (side && performance.now() - atEdge.since > TURN_MS) {
        onTurn(side);
        atEdge = { side, since: performance.now() + TURN_MS };
      }
      // The pages move under a finger that rests
      const place = `${page.scrollLeft},${page.scrollTop}`;
      if (place !== scrolled) update(now);
      scrolled = place;
    };
    const scrollNearEdge = () => {
      if (!drag?.started) return;
      if (drag.paper) turnAtEdge(drag);
      const { top, bottom } = page.getBoundingClientRect();
      const direction = drag.y < top + EDGE ? -1 : drag.y > bottom - EDGE ? 1 : 0;
      if (direction && !isInPlace(drag.mode) && (!drag.paper || page.scrollHeight > page.clientHeight)) {
        page.scrollBy({ top: direction * SCROLL_STEP, behavior: 'instant' });
        update(drag);
      }
      frame = requestAnimationFrame(scrollNearEdge);
    };
    const begins = (now: Drag) => {
      // The picture may move to another place in the page, so something that stays has to listen
      page.setPointerCapture(now.pointerId);
      start(now);
      frame = requestAnimationFrame(scrollNearEdge);
    };
    const down = (e: PointerEvent) => {
      const isExtra = drag !== null && (!e.isPrimary || drag.started !== null);
      if (isExtra && drag && isInside(drag.mode) && !drag.second && !isHeld()) {
        const [x, y] = [e.clientX, e.clientY];
        goOn(drag);
        drag.second = { id: e.pointerId, startX: x, startY: y, x, y, first: { x: drag.x, y: drag.y } };
        page.setPointerCapture(e.pointerId);
        if (!drag.started) begins(drag);
      } else if (isExtra && drag?.mode === 'move' && !drag.second && !isHeld()) {
        // It may be the start of a twist. Until that is clear, the first finger goes on alone
        drag.second = { id: e.pointerId, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, first: { x: drag.x, y: drag.y } };
      }
      if (isExtra || !e.isPrimary || e.button !== 0) return;
      clearTimeout(forget);
      wasDragged.current = false;
      drag = begin(e);
      isPressed.current = drag !== null;
    };
    const move = (e: PointerEvent) => {
      const finger = e.pointerId === drag?.pointerId ? drag : e.pointerId === drag?.second?.id ? drag.second : null;
      if (!drag || !finger || isHeld()) return;
      [finger.x, finger.y] = [e.clientX, e.clientY];
      const isTwisted = noticeTwist(drag);
      if (!drag.started) {
        const [dx, dy] = [Math.abs(drag.x - drag.startX), Math.abs(drag.y - drag.startY)];
        if (drag.pans && dy > dx * STEEP) {
          if (dy <= HOLD_SLOP) return; // A thumb often twitches before it goes its way
          drag = null;
          isPressed.current = false;
          return;
        }
        if (!isTwisted && Math.hypot(drag.x - drag.startX, drag.y - drag.startY) <= (drag.mode === 'turn' ? TURN_SLOP : HOLD_SLOP)) return;
        begins(drag);
      }
      update(drag);
    };
    // The page may not scroll under the picture
    const keepStill = (e: TouchEvent) => {
      if (drag && e.cancelable && (!drag.pans || drag.started)) e.preventDefault();
    };
    const up = (e: PointerEvent) => {
      if (!drag) return;
      const { second } = drag;
      const isOver = drag.mode === 'turn' && e.pointerId === second?.id; // With the first of the fingers that twisted
      if (second && drag.mode === 'move' && e.pointerId === second.id) return void (drag.second = null);
      if (second && isInside(drag.mode) && (e.pointerId === second.id || e.pointerId === drag.pointerId)) {
        // One of two fingers: the other one goes on moving the picture
        if (e.pointerId === drag.pointerId) [drag.pointerId, drag.x, drag.y] = [second.id, second.x, second.y];
        goOn(drag);
        drag.second = null;
        drag.mode = 'crop';
        return;
      }
      if (e.pointerId !== drag.pointerId && !isOver) return;
      cancelAnimationFrame(frame);
      finish(drag, e.type === 'pointerup');
      if (drag.started) forget = window.setTimeout(() => (wasDragged.current = false), CLICK_MS);
      drag = null;
      isPressed.current = false;
    };

    page.addEventListener('pointerdown', down);
    page.addEventListener('touchmove', keepStill, { passive: false });
    page.addEventListener('pointermove', move);
    page.addEventListener('pointerup', up);
    page.addEventListener('pointercancel', up);
    return () => {
      cancelAnimationFrame(frame);
      page.removeEventListener('pointerdown', down);
      page.removeEventListener('touchmove', keepStill);
      page.removeEventListener('pointermove', move);
      page.removeEventListener('pointerup', up);
      page.removeEventListener('pointercancel', up);
    };
  }, [scroller, content]);

  return { wasDragged: () => wasDragged.current, isPressed: () => isPressed.current };
}
