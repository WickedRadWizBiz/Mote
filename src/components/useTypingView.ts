import { RefObject, useEffect, useEffectEvent, useRef } from 'react';
import { flushSync } from 'react-dom';
import { PAGE, columnBox, columnsPerPage, typingScale } from '../utils/pageFlow';
import { caretBox, typedIn } from './caret';
import { scrollWhenSettled, spotAt, stripPoint } from './pagePlaces';
import { TAP_PAUSE_MS } from './useHints';
import { Pages } from './usePages';

const ABOVE_KEYBOARD = 40;
const BELOW_LINE = 72; // Room for Cut, Copy and Paste below the line, so that nothing moves when they come
const ABOVE_LINE = 12;
const KEYBOARD_MS = 300; // How long to wait for the keyboard, so that the page moves only once
const LEAVE_MS = 200;
const ZOOM_MS = 220;
const SIDE = 12;
const NEXT_LINE = 60;

interface TypingViewOptions {
  pages: Pages | null; // null while the note scrolls
  keyboard: number;
  isBusy: boolean; // Words are marked, or a dial is open for them, so the text stays as large as it is
}

/** What is typed, in page pixels from the start of the row of pages. */
interface Line {
  x: number;
  top: number;
  bottom: number;
  column: [left: number, right: number];
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(min, max), Math.max(min, value));

/** The column that a point is in. Headline, byline and intro have one across the page. */
function columnAt(index: number, columns: string, x: number, isHead: boolean): [number, number] {
  const boxes = isHead ? [columnBox(0, '1')] : Array.from({ length: columnsPerPage(columns) }, (_, i) => columnBox(i, columns));
  const box = boxes.find((one) => x < one.x + one.width) ?? boxes[boxes.length - 1];
  return [index * PAGE.width + box.x + box.left, index * PAGE.width + box.x + box.width - box.right];
}

/**
 * Fixed pages while something is typed: turns to the page where it goes on and keeps the line above the
 * keyboard. On a phone the pages get larger until the text can be read, and small again afterwards. Only
 * the scale changes, so the lines stay as they are.
 */
export function useTypingView(scroller: RefObject<HTMLElement | null>, content: RefObject<HTMLElement | null>, { pages, keyboard, isBusy }: TypingViewOptions): void {
  const isTouch = useRef(false);
  const isDown = useRef(false);
  const releasedAt = useRef(0);
  const startedAt = useRef(0); // When typing began
  const timer = useRef(0);

  const strip = () => content.current!.querySelector<HTMLElement>('[data-strip]')!;

  const lineAt = (el: HTMLElement): (Line & { page: number; box: DOMRect }) | null => {
    const box = caretBox();
    const spot = box && spotAt(content.current, box.left, box.top + box.height / 2);
    if (!box || !spot) return null;
    const [from, to] = [stripPoint(content.current, box.left, box.top)!, stripPoint(content.current, box.left, box.bottom)!];
    const isHead = el.closest<HTMLElement>('.page-flow')?.dataset.flow === undefined;
    return { x: from.x, top: from.y, bottom: to.y, column: columnAt(spot.index, spot.columns, spot.x, isHead), page: spot.index, box };
  };

  /** Where to scroll so that the whole column and the line can be seen, as near as possible to a place. */
  const scrollFor = (line: Line, near: { left: number; top: number }) => {
    const [el, row] = [scroller.current!, strip()];
    const view = el.getBoundingClientRect();
    const { scale } = pages!.fit;
    const bar = document.querySelector('.mote-bar');
    const isBarSeen = bar !== null && !pages!.isSideways;
    const above = pages!.isSideways ? 0 : Math.max(0, (document.querySelector('header')?.getBoundingClientRect().bottom ?? 0) - view.top);
    const below = Math.min(view.bottom, window.innerHeight - keyboard, isBarSeen ? bar.getBoundingClientRect().top : Infinity) - view.top;
    const [left, right] = line.column.map((x) => row.offsetLeft + x * scale);
    const caret = row.offsetLeft + line.x * scale;
    const width = el.clientWidth;
    const pad = Math.min(SIDE, (width - (right - left)) / 2);
    const x = pad >= 0 ? Math.max(caret + 2 - width, clamp(near.left, right + pad - width, left - pad)) : clamp(near.left, caret + 2 * SIDE - width, caret - 2 * SIDE);
    const [top, bottom] = [row.offsetTop + line.top * scale, row.offsetTop + line.bottom * scale];
    return { left: x, top: clamp(near.top, bottom + BELOW_LINE - below, top - ABOVE_LINE - above) };
  };

  /** Shows the pages at another scale. They grow or shrink from where they were. */
  const zoom = (scale: number | null, settle: () => void) => {
    const before = strip().getBoundingClientRect();
    flushSync(() => pages!.zoomTo(scale));
    settle();
    const row = strip();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const after = row.getBoundingClientRect();
    const now = after.width / row.offsetWidth;
    row.animate(
      [{ transform: `translate(${before.left - after.left}px, ${before.top - after.top}px) scale(${before.width / row.offsetWidth})` }, { transform: `scale(${now})` }],
      { duration: ZOOM_MS, easing: 'ease-out' }
    );
  };

  const settleLine = useEffectEvent((line: Line, box: DOMRect) => {
    const [el, row] = [scroller.current!, strip()];
    const view = el.getBoundingClientRect();
    const { scale } = pages!.fit;
    // The words that were tapped stay under the finger where that is possible
    const near = { left: row.offsetLeft + line.x * scale - (box.left - view.left), top: row.offsetTop + line.top * scale - (box.top - view.top) };
    el.scrollTo({ ...scrollFor(line, near), behavior: 'instant' });
  });

  const follow = useEffectEvent(() => {
    const el = typedIn();
    if (!pages || !scroller.current) return;
    clearTimeout(timer.current);
    if (!el || !content.current!.contains(el)) {
      startedAt.current = 0;
      if (!pages.isZoomed || isBusy) return;
      // A tap on the next paragraph has the focus there first, and typing starts a little later
      const isGoingOn = document.activeElement?.matches('.mote-text') ?? false;
      timer.current = window.setTimeout(leave, isGoingOn ? TAP_PAUSE_MS + LEAVE_MS : LEAVE_MS);
      return;
    }
    const line = lineAt(el);
    if (!line) return;
    if (!startedAt.current) startedAt.current = performance.now();
    const wanted = typingScale(parseFloat(getComputedStyle(el).fontSize), pages.fit.scale);
    if (isTouch.current && wanted > pages.fit.scale + 0.001 && !isBusy) {
      if (isDown.current) return;
      // After the last tap, and with the keyboard where it comes soon
      const wait = Math.max(releasedAt.current + TAP_PAUSE_MS, keyboard > 0 ? 0 : startedAt.current + KEYBOARD_MS) - performance.now();
      if (wait > 0) return void (timer.current = window.setTimeout(follow, wait));
      pages.setActive(line.page);
      return zoom(wanted, () => settleLine(line, line.box));
    }
    if (pages.isZoomed) {
      pages.setActive(line.page);
      const { scrollLeft, scrollTop } = scroller.current;
      const to = scrollFor(line, { left: scrollLeft, top: scrollTop });
      const way = Math.hypot(to.left - scrollLeft, to.top - scrollTop);
      // The next line comes at once, as in any editor. Fast typing would hold up a smooth scroll again and again
      const isInstant = way < NEXT_LINE || matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (way > 1 && !isDown.current) scroller.current.scrollTo({ ...to, behavior: isInstant ? 'instant' : 'smooth' });
      return;
    }
    if (Math.floor(line.page / pages.fit.perView) !== Math.floor(pages.current / pages.fit.perView)) pages.goTo(line.page);
    else if (line.page !== pages.active) pages.setActive(line.page);
    const under = line.box.bottom + ABOVE_KEYBOARD - (window.innerHeight - keyboard);
    if (keyboard > 0 && under > 0) scrollWhenSettled(scroller.current, under);
  });

  const leave = useEffectEvent(() => {
    if (!pages?.isZoomed || isBusy || typedIn() || !strip()) return;
    zoom(null, () => scroller.current!.scrollTo({ top: 0, behavior: 'instant' }));
  });

  useEffect(() => {
    let frame = 0;
    const changed = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => follow());
    };
    const down = (e: PointerEvent) => {
      isTouch.current = e.pointerType !== 'mouse';
      isDown.current = true;
      clearTimeout(timer.current);
    };
    const up = () => {
      isDown.current = false;
      releasedAt.current = performance.now();
      changed();
    };
    document.addEventListener('selectionchange', changed);
    document.addEventListener('focusin', changed);
    document.addEventListener('focusout', changed);
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer.current);
      document.removeEventListener('selectionchange', changed);
      document.removeEventListener('focusin', changed);
      document.removeEventListener('focusout', changed);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
  }, []);

  useEffect(() => {
    const frame = requestAnimationFrame(() => follow());
    return () => cancelAnimationFrame(frame);
  }, [keyboard, isBusy, pages?.view]);
}
