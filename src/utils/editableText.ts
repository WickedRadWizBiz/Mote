import { letterFill } from './fills';
import { RichNode, parseNodes, splitPieces, writeWords } from './richText';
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

  // Replacing content makes the browser forget how to undo typing in it, so only do it for a change
  if (target.innerHTML !== el.innerHTML) target.replaceChildren(...el.childNodes);
}

function appendNodes(parent: HTMLElement, nodes: RichNode[]): void {
  for (const node of nodes) {
    if (node.kind === 'text') {
      parent.append(node.text);
    } else if (node.kind === 'words') {
      const words = document.createElement('span');
      words.dataset.attrs = node.attrs;
      styleWords(words, node.attrs);
      appendNodes(words, node.children);
      parent.append(words);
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

export function readParagraphText(el: HTMLElement): string {
  const read = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue ?? '';
    if (node.nodeName === 'BR') return '\n';
    const text = [...node.childNodes].map(read).join('');
    const attrs = node instanceof HTMLElement ? node.dataset.attrs : undefined;
    return attrs ? writeWords(text, attrs) : text;
  };

  // A final line break is invisible: browsers add it only to give the last line its height
  return read(el).replace(/\n$/, '');
}

/** The letters on the page, without Markdown marks. */
function visibleText(el: HTMLElement): string {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let text = '';
  for (let node = walker.nextNode(); node; node = walker.nextNode()) if (!isMark(node)) text += node.nodeValue;
  return text;
}

/**
 * Writes text into a paragraph without losing what is selected in it. Returns false when the letters
 * themselves changed, so that there is no telling where the selection should be.
 */
export function rewriteParagraph(el: HTMLElement, text: string): boolean {
  const selection = window.getSelection();
  const range = selection?.rangeCount && el.contains(selection.anchorNode) && el.contains(selection.focusNode) ? selection.getRangeAt(0) : null;
  const before = visibleText(el);
  const place = range && {
    start: toVisibleOffset(el, textOffset(el, range.startContainer, range.startOffset)),
    end: toVisibleOffset(el, textOffset(el, range.endContainer, range.endOffset)),
  };
  writeParagraphText(el, text);
  if (visibleText(el) !== before) return false;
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
