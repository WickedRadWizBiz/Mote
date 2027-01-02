/** From the screen to fixed pages and back. Pages are shown smaller or larger than they are. */

import { PAGE } from '../utils/pageFlow';
import { Rect } from '../utils/pageGrid';
import { straightBox, textBox } from './turnedText';

/** A point on a page, in page pixels. */
export interface Spot {
  index: number; // The page, counted through the whole note, from 0
  section: number;
  page: number; // Within its section, from 1, as saved with a picture
  columns: string;
  x: number;
  y: number;
}

/** The row of all pages, or null while the note scrolls. */
const stripIn = (content: HTMLElement | null) => content?.querySelector<HTMLElement>('[data-strip]') ?? null;

/** A point on the row of pages, in page pixels from its start. */
export function stripPoint(content: HTMLElement | null, clientX: number, clientY: number): { x: number; y: number } | null {
  const strip = stripIn(content);
  if (!strip) return null;
  const { left, top, width } = strip.getBoundingClientRect();
  const scale = width / strip.offsetWidth;
  return { x: (clientX - left) / scale, y: (clientY - top) / scale };
}

/** The page at a point on the row of pages, or the nearest one. */
export function spotOnStrip(content: HTMLElement | null, x: number, y: number): Spot | null {
  const papers = stripIn(content)?.querySelectorAll<HTMLElement>('[data-paper]');
  if (!papers?.length) return null;
  const index = Math.min(papers.length - 1, Math.max(0, Math.floor(x / PAGE.width)));
  const { section, page, columns } = papers[index].dataset;
  return { index, section: Number(section), page: Number(page), columns: columns!, x: x - index * PAGE.width, y };
}

/** The page under a point on the screen, or null while the note scrolls. */
export function spotAt(content: HTMLElement | null, clientX: number, clientY: number): Spot | null {
  const point = stripPoint(content, clientX, clientY);
  return point && spotOnStrip(content, point.x, point.y);
}

/** Where something is shown, on the page that holds its middle. The frame of a turned picture counts as it is before the turn. */
export function placeOnPaper(content: HTMLElement | null, el: HTMLElement): { spot: Spot; rect: Rect } | null {
  const box = straightBox(el);
  const [from, to] = [stripPoint(content, box.left, box.top), stripPoint(content, box.right, box.bottom)];
  const spot = from && to && spotOnStrip(content, (from.x + to.x) / 2, (from.y + to.y) / 2);
  if (!spot) return null;
  return { spot, rect: { x: from.x - spot.index * PAGE.width, y: from.y, width: to.x - from.x, height: to.y - from.y } };
}

/** The first paragraph that starts after a point, in reading order. null means the end of its section. */
export function textAfter(content: HTMLElement | null, spot: Spot): string | null {
  const flow = content?.querySelector<HTMLElement>(`[data-flow="${spot.section}"]`);
  if (!flow) return null;
  const start = flow.getBoundingClientRect();
  const box = start.width / Number(flow.dataset.flowColumns);
  const order = (clientX: number, clientY: number) => Math.floor((clientX - start.left) / box + 0.01) * 1e5 + clientY;
  const strip = stripIn(content)!.getBoundingClientRect();
  const scale = start.width / flow.offsetWidth;
  const at = order(strip.left + (spot.index * PAGE.width + spot.x) * scale, strip.top + spot.y * scale);
  const texts = [...flow.querySelectorAll<HTMLElement>('.mote-text[data-block]')];
  return texts.find((el) => order(textBox(el).getClientRects()[0].left, textBox(el).getClientRects()[0].top) >= at)?.dataset.block ?? null;
}

/** Whether a point comes after the last line of a paragraph, in reading order. */
export function isBelowText(content: HTMLElement | null, spot: Spot, el: HTMLElement): boolean {
  const last = [...textBox(el).getClientRects()].at(-1);
  const strip = stripIn(content);
  if (!last || !strip) return false;
  const [from, to] = [stripPoint(content, last.left, last.top)!, stripPoint(content, last.right, last.bottom)!];
  const x = spot.index * PAGE.width + spot.x;
  return x >= to.x || (x >= from.x && spot.y >= to.y);
}

/**
 * Scrolls down smoothly once a change of the layout is on the screen. Fixed pages snap into place again
 * in the frame after such a change, and that would end a scroll which has already begun.
 */
export function scrollWhenSettled(scroller: HTMLElement | null, top: number): () => void {
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => scroller?.scrollBy({ top, behavior: 'smooth' }));
  });
  return () => cancelAnimationFrame(frame);
}
