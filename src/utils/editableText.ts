import { readAngle } from './angles';
import { attrMap } from './attrs';
import { letterFill } from './fills';
import { Insert, RichNode, emphasisMarks, parseNodes, plainText, splitPieces, visibleAt, wordMarks } from './richText';
import { readLook } from './styles';

/**
 * The only two places that move paragraph text between Markdown source and the page.
 * They must stay inverses: reading an element back returns the text that was written to it.
 */

export function writeParagraphText(target: HTMLElement, text: string): void {
  const el = document.createElement('p');
  // A final line break needs a second one to be visible, and readParagraphText drops one
  const source = text.endsWith('\n') ? `${text}\n` : text;

  // Each line keeps its own line break
  for (const piece of splitPieces(source)) {
    if (!piece.level) {
      appendNodes(el, parseNodes(piece.text));
      continue;
    }
    const heading = document.createElement('span');
    heading.className = 'md-heading';
    heading.setAttribute('role', 'heading');
    heading.setAttribute('aria-level', String(piece.level));
    appendMark(heading, piece.marks);
    appendNodes(heading, parseNodes(piece.text));
    el.append(heading);
  }

  // Turned words have their room in the line from the page, not from the text
  const now = target.cloneNode(true) as HTMLElement;
  for (const words of now.querySelectorAll<HTMLElement>('.turned-words')) words.style.removeProperty('margin-block');
  // Replacing content makes the browser forget how to undo typing in it, so only do it for a change
  if (now.innerHTML !== el.innerHTML) target.replaceChildren(...el.childNodes);
}

/** Where words with an angle go: together with those right before them at the same angle, or they would turn one by one. */
function turnedHome(parent: HTMLElement, angle: number): HTMLElement {
  const last = parent.lastChild;
  if (last instanceof HTMLElement && last.dataset.angle === String(angle)) return last;
  const home = document.createElement('span');
  home.className = 'turned-words';
  home.dataset.angle = String(angle);
  home.style.rotate = `${angle}deg`;
  parent.append(home);
  return home;
}

function appendNodes(parent: HTMLElement, nodes: RichNode[]): void {
  for (const node of nodes) {
    if (node.kind === 'text') {
      parent.append(node.text);
    } else if (node.kind === 'words') {
      const angle = readAngle(attrMap(node.attrs).get('turn'));
      const words = document.createElement('span');
      words.dataset.attrs = node.attrs;
      styleWords(words, node.attrs);
      appendNodes(words, node.children);
      (angle ? turnedHome(parent, angle) : parent).append(words);
    } else {
      const el = document.createElement(node.kind === 'bold' ? 'strong' : 'em');
      appendNodes(el, node.children);
      appendMark(parent, node.marker);
      parent.append(el);
      appendMark(parent, node.marker);
    }
  }
}

/** Colors and stored photos are custom properties on the page, so they follow the theme by themselves. */
function styleWords(el: HTMLElement, attrs: string): void {
  const { size, weight, letters, words, color, fills } = readLook(attrs);
  if (size) {
    el.style.fontSize = `${size}px`;
    el.style.lineHeight = '1.2';
  }
  if (weight) el.style.fontWeight = String(weight);
  if (letters !== undefined) el.style.letterSpacing = `${letters}em`;
  if (words !== undefined) el.style.wordSpacing = `${words}em`;
  if (color) el.style.color = `var(--swatch-${color})`;
  // The paragraph around them may have filled letters
  if (color && !fills?.length) el.style.setProperty('-webkit-text-fill-color', `var(--swatch-${color})`);
  if (fills?.length) {
    el.className = 'mote-fill';
    Object.assign(el.style, letterFill(fills));
  }
}

function appendMark(parent: HTMLElement, mark: string): void {
  const span = document.createElement('span');
  span.className = 'md-mark';
  span.textContent = mark;
  parent.append(span);
}

/** A part of what is on the page and what it is in the source. They differ where marks are only in one of them. */
interface Part {
  shown: string;
  source: string;
}

const same = (text: string): Part[] => (text ? [{ shown: text, source: text }] : []);

function putInParts(parts: Part[], inserts: Insert[]): Part[] {
  const out: Part[] = [];
  let at = 0;
  let next = 0;
  const putUpTo = (place: number) => {
    while (next < inserts.length && inserts[next].at <= place) out.push({ shown: '', source: inserts[next++].mark });
  };
  for (const part of parts) {
    let from = 0;
    while (part.shown === part.source && next < inserts.length && inserts[next].at < at + part.source.length) {
      const to = Math.max(from, inserts[next].at - at);
      out.push(...same(part.source.slice(from, to)));
      from = to;
      putUpTo(at + to);
    }
    out.push(...(from ? same(part.source.slice(from)) : [part]));
    at += part.source.length;
  }
  putUpTo(at);
  return out;
}

const sourceOf = (parts: Part[]) => parts.map((part) => part.source).join('');

const markOf = (node: Node | null) => (node instanceof HTMLElement && node.classList.contains('md-mark') ? node.textContent! : null);

/** The marks around bold or italic words that a blank line was typed into. It has to end them. */
function brokenMarker(el: Node, words: string): string | null {
  if (!/^(STRONG|EM)$/.test(el.nodeName) || !/\n\s*\n/.test(words)) return null;
  const marker = markOf(el.previousSibling)?.match(/([*_])\1?$/)?.[0];
  return marker && markOf(el.nextSibling)?.startsWith(marker) ? marker : null;
}

function readParts(node: Node): Part[] {
  if (node.nodeType === Node.TEXT_NODE) return same(node.nodeValue ?? '');
  if (node.nodeName === 'BR') return same('\n');
  const children = [...node.childNodes].map((child) => ({ child, parts: readParts(child) }));
  children.forEach(({ child, parts }, i) => {
    const words = sourceOf(parts);
    const marker = brokenMarker(child, words);
    if (!marker) return;
    // The marks on the page give way to others, around each paragraph
    const [open, close] = [markOf(child.previousSibling)!, markOf(child.nextSibling)!];
    const dropped = { shown: marker, source: '' };
    children[i - 1].parts = [...same(open.slice(0, open.length - marker.length)), dropped];
    children[i + 1].parts = [dropped, ...same(close.slice(marker.length))];
    children[i].parts = putInParts(parts, emphasisMarks(words, marker));
  });
  const parts = children.flatMap((child) => child.parts);
  const attrs = node instanceof HTMLElement ? node.dataset.attrs : undefined;
  return attrs ? putInParts(parts, wordMarks(sourceOf(parts), attrs)) : parts;
}

export function readParagraphText(el: HTMLElement): string {
  // A final line break is invisible: browsers add it only to give the last line its height
  return sourceOf(readParts(el)).replace(/\n$/, '');
}

/** Where a point in the element is in the source that readParagraphText returns. */
export function sourceOffset(el: HTMLElement, node: Node, offset: number): number {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.setEnd(node, offset);
  let left = range.toString().length + range.cloneContents().querySelectorAll('br').length;
  let at = 0;
  for (const { shown, source } of readParts(el)) {
    if (left <= 0) break;
    at += shown === source ? Math.min(left, source.length) : source.length;
    left -= shown.length;
  }
  return at;
}

/**
 * The visible characters before a point, as the note counts them. Letters typed inside a mark on the page
 * count, too: the mark is only what the source says. Ask before the paragraph is written again.
 */
export function visibleOffset(el: HTMLElement, node: Node, offset: number): number {
  return visibleAt(readParagraphText(el), sourceOffset(el, node, offset));
}

/**
 * Writes text into a paragraph without losing what is selected in it. Returns false when the letters
 * themselves changed, so that there is no telling where the selection should be.
 */
export function rewriteParagraph(el: HTMLElement, text: string): boolean {
  const selection = window.getSelection();
  const range = selection?.rangeCount && el.contains(selection.anchorNode) && el.contains(selection.focusNode) ? selection.getRangeAt(0) : null;
  const before = plainText(readParagraphText(el));
  const place = range && {
    start: visibleOffset(el, range.startContainer, range.startOffset),
    end: visibleOffset(el, range.endContainer, range.endOffset),
  };
  writeParagraphText(el, text);
  if (plainText(text) !== before) return false;
  const kept = place && visibleRange(el, place.start, place.end);
  if (kept) {
    selection!.removeAllRanges();
    selection!.addRange(kept);
  }
  return true;
}

const isMark = (node: Node) => node.parentElement?.classList.contains('md-mark') ?? false;

/** Characters before a point in the element, counting Markdown marks as well. */
export function textOffset(el: HTMLElement, node: Node, offset: number): number {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.setEnd(node, offset);
  return range.toString().length;
}

function rangeBetween(el: HTMLElement, start: number, end: number, skip: (node: Node) => boolean): Range | null {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let at = 0;
  let found = false;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (skip(node)) continue;
    const length = node.nodeValue?.length ?? 0;
    // A range starts inside the text it covers, a caret may sit at the end of a node
    if (!found && (start < at + length || (start === end && start === at + length))) {
      range.setStart(node, start - at);
      found = true;
    }
    if (found && end <= at + length) {
      range.setEnd(node, end - at);
      return range;
    }
    at += length;
  }
  return null;
}

/** The part of the page from start to end, counted like textOffset. */
export function textRange(el: HTMLElement, start: number, end: number): Range | null {
  return rangeBetween(el, start, end, () => false);
}

/** The same, counted in visible characters: without Markdown marks. */
export function visibleRange(el: HTMLElement, start: number, end: number): Range | null {
  return rangeBetween(el, start, end, isMark);
}

/** Turns an offset from textOffset into one that counts only visible characters. */
export function toVisibleOffset(el: HTMLElement, offset: number): number {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let at = 0;
  let marks = 0;
  for (let node = walker.nextNode(); node && at < offset; node = walker.nextNode()) {
    const length = node.nodeValue?.length ?? 0;
    if (isMark(node)) marks += Math.min(length, offset - at);
    at += length;
  }
  return offset - marks;
}

/** The text offset under a point on the page, or null when there is no text of this element. */
export function offsetAtPoint(el: HTMLElement, x: number, y: number): number | null {
  // Safari finds no caret in text that can't be selected
  const before = el.style.cssText;
  el.style.userSelect = 'text';
  el.style.setProperty('-webkit-user-select', 'text');
  try {
    const range = 'caretRangeFromPoint' in document ? document.caretRangeFromPoint(x, y) : null;
    if (range) return el.contains(range.startContainer) ? textOffset(el, range.startContainer, range.startOffset) : null;
    const position = document.caretPositionFromPoint?.(x, y);
    return position && el.contains(position.offsetNode) ? textOffset(el, position.offsetNode, position.offset) : null;
  } finally {
    el.style.cssText = before;
  }
}
