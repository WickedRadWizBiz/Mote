/**
 * Turned text on the page. A turned paragraph stands in a straight box that keeps the room it needs, and
 * turns about the middle of its words. Finding things in it is easiest while it stands straight for a moment.
 */

import { Ink, Point, roomInLine, turnPoint, turnedSize } from '../utils/angles';

const NARROWER = 0.05; // How much shorter the lines get at a time, until tilted words fit between the sides
const NARROWEST = 0.3;
const ASIDE = 18; // How far turned words may reach over the sides of their column, where the page does not say it
const PASSES = 3; // A higher box may move to a narrower place

interface Words {
  left: number;
  width: number;
  height: number;
}

/** Where the words are in a straight paragraph of this width, in the pixels of the page. */
function measure(el: HTMLElement, width: number): Words {
  el.style.width = `${width}px`;
  const box = el.getBoundingClientRect();
  const scale = box.width / width || 1;
  const range = document.createRange();
  range.selectNodeContents(el);
  const lines = [...range.getClientRects()].filter((line) => line.width > 0);
  const [left, right] = lines.length ? [Math.min(...lines.map((line) => line.left)), Math.max(...lines.map((line) => line.right))] : [box.left, box.right];
  return { left: (left - box.left) / scale, width: (right - left) / scale, height: box.height / scale };
}

/** Tilted words stay between the sides of their column, with shorter lines where that is needed. */
function fitWords(el: HTMLElement, room: number, tilt: number): Words {
  const across = (words: Words) => turnedSize(words, tilt).width;
  let best = measure(el, room);
  let width = room;
  for (let share = 1 - NARROWER; tilt && across(best) > room + 0.5 && share >= NARROWEST; share -= NARROWER) {
    const next = measure(el, room * share);
    if (across(next) < across(best)) [best, width] = [next, room * share];
    if (across(next) <= room) break;
  }
  return measure(el, width);
}

/**
 * Gives a turned paragraph its place in its box, and the box its height. One that would reach over the sides
 * of the page, or is higher than a page can be, stands straight instead and breaks over the pages as usual.
 */
export function layTurned(box: HTMLElement): void {
  const el = box.firstElementChild as HTMLElement;
  const [turn, tilt, most] = [box.dataset.turn, box.dataset.tilt, box.dataset.most ?? Infinity].map(Number);
  delete box.dataset.tooLarge;
  el.style.rotate = 'none';
  for (let pass = 0, seen = 0; pass < PASSES; pass++) {
    const room = parseFloat(getComputedStyle(box).width);
    if (Math.abs(room - seen) < 0.1) break;
    seen = room;
    const words = fitWords(el, room, tilt);
    const middle = words.left + words.width / 2;
    const across = turnedSize(words, turn + tilt).width;
    const beside = turn ? parseFloat(getComputedStyle(box).getPropertyValue('--aside')) || ASIDE : 0;
    const reach = across / 2 - beside;
    const at = Math.min(room - reach, Math.max(reach, middle));
    // While it is typed in, it stands straight in the same place
    const height = Math.max(turnedSize(words, turn + tilt).height, el.dataset.editing === undefined ? 0 : words.height);
    if (height > most || across > room + 2 * beside + 0.5 || (tilt && turnedSize(words, tilt).width > room + 0.5)) {
      box.dataset.tooLarge = '';
      Object.assign(el.style, { width: '', marginTop: '', marginLeft: '', transformOrigin: '', rotate: '' });
      box.style.height = '';
      delete el.dataset.angle;
      return;
    }
    box.style.height = `${height.toFixed(2)}px`;
    Object.assign(el.style, {
      marginTop: `${((height - words.height) / 2).toFixed(2)}px`,
      marginLeft: `${(at - middle).toFixed(2)}px`,
      transformOrigin: `${middle.toFixed(2)}px 50%`,
    });
  }
  el.dataset.angle = String(turn + tilt);
  el.style.rotate = `${turn + tilt}deg`;
}

const AIR = 1; // Between turned words and the letters above and below, px
const pen = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');

/** The height of a line, and how far tall and low letters reach from its middle. */
function lineOf(el: HTMLElement): Ink & { height: number } {
  const { fontStyle, fontWeight, fontSize, fontFamily, lineHeight } = getComputedStyle(el);
  pen!.font = `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`;
  const { fontBoundingBoxAscent, fontBoundingBoxDescent, actualBoundingBoxAscent, actualBoundingBoxDescent } = pen!.measureText('dlpg');
  const base = (fontBoundingBoxAscent - fontBoundingBoxDescent) / 2; // From the middle down to the line that letters stand on
  return { height: parseFloat(lineHeight) || 1.2 * parseFloat(fontSize), up: actualBoundingBoxAscent - base, down: actualBoundingBoxDescent + base };
}

function layWord(el: HTMLElement): void {
  const { width, height } = getComputedStyle(el);
  const [own, around] = [lineOf((el.firstElementChild as HTMLElement | null) ?? el), lineOf(el.parentElement!)];
  const middle = parseFloat(height) / 2;
  const more = middle - own.height / 2; // With more than one line in them
  const free = middle + around.height / 2 - AIR;
  const { up, down } = roomInLine(parseFloat(width), { up: own.up + more, down: own.down + more }, { up: free - around.down, down: free - around.up }, Number(el.dataset.angle));
  const margin = up || down ? `${up.toFixed(2)}px ${down.toFixed(2)}px` : '';
  if (el.style.marginBlock !== margin) el.style.marginBlock = margin;
}

// Type that arrives later changes how wide they are
const watcher = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver((entries) => entries.forEach(({ target }) => target.isConnected && layWord(target as HTMLElement)));

/** Words turned in their line stay clear of the lines above and below. Lines they do not reach keep their height. */
export function layWords(paragraph: HTMLElement): void {
  for (const el of paragraph.querySelectorAll<HTMLElement>('.turned-words')) {
    layWord(el);
    watcher?.observe(el);
  }
}

/** The box that a paragraph takes up in the text. It is straight, also when the paragraph is turned. */
export const textBox = (el: HTMLElement): HTMLElement => el.closest<HTMLElement>('.turned-text:not([data-too-large])') ?? el;

/** The box of a picture's frame as it is before it is turned. */
export const straightBox = (el: HTMLElement): DOMRect => (el.closest<HTMLElement>('.picture-box[data-turned]') ?? el).getBoundingClientRect();

const isStanding = (el: HTMLElement) => el.closest('[data-editing]') !== null;

/** How far the words at a place are turned on the page, with their paragraph. */
export function angleAt(node: Node | null): number {
  let sum = 0;
  let el = node instanceof HTMLElement ? node : (node?.parentElement ?? null);
  if (!el || isStanding(el)) return 0;
  for (; el; el = el.matches('.mote-text') ? null : el.parentElement) sum += Number(el.dataset.angle ?? 0);
  return sum;
}

/**
 * Reads boxes in a paragraph while it stands straight. The point is turned back in the same way, and
 * `about` is what the paragraph turns about. Nothing of this is painted.
 */
export function whileStraight<T>(el: HTMLElement, x: number, y: number, read: (x: number, y: number, about: Point) => T): T {
  const angle = isStanding(el) ? 0 : Number(el.dataset.angle ?? 0);
  if (!angle) return read(x, y, { x, y });
  const { rotate, transformOrigin } = el.style;
  el.style.rotate = 'none';
  const box = el.getBoundingClientRect();
  const about = { x: box.left + parseFloat(transformOrigin) * (box.width / parseFloat(el.style.width)), y: box.top + box.height / 2 };
  const point = turnPoint({ x, y }, about, -angle);
  try {
    return read(point.x, point.y, about);
  } finally {
    el.style.rotate = rotate;
  }
}
