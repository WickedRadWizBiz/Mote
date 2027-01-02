/** What a finger, a selection or the keyboard is pointing at on the page. */

import { PictureChoice } from '../utils/pictureMenus';
import { Scope, TextChoice } from '../utils/dialMenus';
import { offsetAtPoint, readParagraphText, rewriteParagraph, toVisibleOffset, visibleOffset, visibleRange } from '../utils/editableText';
import { ClippedTextDirective, readMask } from '../utils/markdownParser';
import { layoutOf } from '../utils/layouts';
import { Note, maskLine, sectionsOf } from '../utils/noteModel';
import { readPicture } from '../utils/pictures';
import { plainText } from '../utils/richText';
import { StyleSheet, resolveText } from '../utils/styles';
import { TextRange, getSentenceAtOffset, getWordAtOffset } from '../utils/textSelection';
import { PAGE_GRID } from '../utils/pageFlow';
import { hasDropCap } from './PageFlow';
import { Spot, placeOnPaper } from './pagePlaces';
import { angleAt, whileStraight } from './turnedText';
import { gridAround } from './usePictureDrag';

const WORD_SLOP = 6;
const CHOICE = 'mote-choice';

export interface TextTarget {
  kind: 'text';
  id: string;
  scope: Scope;
  start: number; // Visible characters
  end: number;
}

export type PageTarget = TextTarget | { kind: 'picture'; id: string } | { kind: 'mask'; ref: string } | { kind: 'page'; spot?: Spot };

export const textAt = (target: EventTarget | null) => (target as HTMLElement | null)?.closest<HTMLElement>('.mote-text') ?? null;

export const maskAt = (target: EventTarget | null) => (target as HTMLElement | null)?.closest<HTMLElement>('[data-mask]')?.dataset.mask ?? null;

const HIT = 48;

function smallPictureIn(box: HTMLElement): string | null {
  const { width, height } = box.getBoundingClientRect();
  return Math.min(width, height) < HIT ? (box.querySelector<HTMLElement>('[data-picture]')?.dataset.picture ?? null) : null;
}

export const pictureAt = (target: EventTarget | null) => {
  const el = (target as HTMLElement | null)?.closest<HTMLElement>('[data-picture], [data-select]');
  if (el) return el.dataset.picture ?? el.dataset.select ?? null;
  // Around a picture on a fixed page that is too small to hit
  return (target as HTMLElement | null)?.matches?.('[data-strip] .picture-box') ? smallPictureIn(target as HTMLElement) : null;
};

/** The picture under a point, also when text covers it. */
export const pictureUnder = (x: number, y: number) =>
  document.elementsFromPoint(x, y).map(pictureAt).find((id) => id !== null) ?? null;

/** The picture behind a paragraph, at a point where the paragraph has no word. Words come first. */
export function pictureBehind(target: EventTarget | null, x: number, y: number): string | null {
  const el = textAt(target);
  if (!el || selectionAt(el, x, y) || wordTarget(el, x, y)) return null;
  return pictureUnder(x, y);
}

let marked: Range | null = null;

/** Marks chosen words without opening the keyboard or touching the page's text. */
export function showChoice(range: Range | null): void {
  marked = range;
  if (!('highlights' in CSS)) drawBoxes(range);
  else if (range) CSS.highlights.set(CHOICE, new Highlight(range));
  else CSS.highlights.delete(CHOICE);
}

/** For browsers without highlights: a box over each line, which moves along with the page. */
function drawBoxes(range: Range | null): void {
  document.querySelector('.mote-choice-boxes')?.remove();
  const content = range?.startContainer.parentElement?.closest('.mote-page')?.firstElementChild;
  if (!range || !content) return;
  const origin = content.getBoundingClientRect();
  const boxes = document.createElement('div');
  boxes.className = 'mote-choice-boxes';
  boxes.ariaHidden = 'true';
  const el = textAt(range.startContainer.parentElement)!;
  // Around a turned paragraph they turn with it
  const [lines, about] = whileStraight(el, 0, 0, (_x, _y, middle) => [[...range.getClientRects()], middle] as const);
  Object.assign(boxes.style, { position: 'absolute', inset: '0', pointerEvents: 'none', rotate: `${angleAt(el)}deg`, transformOrigin: `${about.x - origin.left}px ${about.y - origin.top}px` });
  for (const { left, top, width, height } of lines) {
    const box = document.createElement('span');
    Object.assign(box.style, { left: `${left - origin.left}px`, top: `${top - origin.top}px`, width: `${width}px`, height: `${height}px` });
    boxes.append(box);
  }
  content.append(boxes);
}

function selectedRange(): Range | null {
  const selection = window.getSelection();
  if (selection?.rangeCount && !selection.isCollapsed) return selection.getRangeAt(0);
  return marked;
}

/** The selected or marked text when it is inside this element and covers the point. */
export function selectionAt(el: HTMLElement, x: number, y: number): Range | null {
  const range = selectedRange();
  if (!range || range.collapsed || !el.contains(range.commonAncestorContainer)) return null;
  const isInside = whileStraight(el, x, y, (px, py) => [...range.getClientRects()].some((r) => px >= r.left && px <= r.right && py >= r.top && py <= r.bottom));
  return isInside ? range : null;
}

const covers = (r: DOMRect, x: number, y: number) =>
  x >= r.left - WORD_SLOP && x <= r.right + WORD_SLOP && y >= r.top - WORD_SLOP && y <= r.bottom + WORD_SLOP;

function textTarget(el: HTMLElement, scope: Scope, { start, end }: Pick<TextRange, 'start' | 'end'>): TextTarget {
  return { kind: 'text', id: el.dataset.block!, scope, start, end };
}

/** The word under a point, if the point is really on it. */
export function wordTarget(el: HTMLElement, x: number, y: number): TextTarget | null {
  // Formatting that was just typed isn't drawn yet, and letters may stand in a mark
  rewriteParagraph(el, readParagraphText(el));
  const offset = offsetAtPoint(el, x, y);
  if (offset === null) return null;
  const word = getWordAtOffset(plainText(readParagraphText(el)), toVisibleOffset(el, offset));
  if (!word.text) return null;
  const range = visibleRange(el, word.start, word.end);
  const isOnWord = range && whileStraight(el, x, y, (px, py) => [...range.getClientRects()].some((r) => covers(r, px, py)));
  return isOnWord ? textTarget(el, 'word', word) : null;
}

/** The selected text, named by what it covers. */
export function selectionTarget(el: HTMLElement, range: Range): TextTarget {
  const [start, to] = [visibleOffset(el, range.startContainer, range.startOffset), visibleOffset(el, range.endContainer, range.endOffset)];
  rewriteParagraph(el, readParagraphText(el)); // Formatting that was just typed isn't drawn yet
  const text = plainText(readParagraphText(el));
  const end = Math.min(text.length, to);
  return textTarget(el, scopeOf(text, start, end), { start, end });
}

function scopeOf(text: string, start: number, end: number): Scope {
  if (start === 0 && end >= text.trimEnd().length) return 'paragraph';
  if (!/\s/.test(text.slice(start, end).trim())) return 'word';
  const sentence = getSentenceAtOffset(text, start);
  return start === sentence.start && end === sentence.end ? 'sentence' : 'selection';
}

/** Text to work on when there is no finger to say where: the selection, or the word at the caret. */
export function focusedTarget(el: HTMLElement): { target: TextTarget; x: number; y: number } | null {
  const selection = window.getSelection();
  if (!selection?.rangeCount || !el.contains(selection.anchorNode)) return null;
  const range = selection.getRangeAt(0);
  const rect = range.getClientRects()[0] ?? el.getBoundingClientRect();
  const place = { x: rect.left, y: rect.top + rect.height / 2 };
  if (!selection.isCollapsed) return { target: selectionTarget(el, range), ...place };
  const at = visibleOffset(el, range.startContainer, range.startOffset);
  return { target: textTarget(el, 'word', getWordAtOffset(plainText(readParagraphText(el)), at)), ...place };
}

export function textChoiceOf(note: Note, sheet: StyleSheet, { id, scope, start, end }: TextTarget): TextChoice | null {
  const block = note.blocks.find((b) => b.id === id);
  if (!block) return null;
  const look = resolveText(sheet, block.attrsLine);
  const isLaidOut = layoutOf(sectionsOf(note)[0].attrs) !== null;
  return { block, look, sheet, scope, start, end, dropCap: hasDropCap(note.blocks, block, look, isLaidOut) };
}

export function maskOf(note: Note, ref: string): ClippedTextDirective | null {
  const line = maskLine(note, ref);
  return line === null ? null : readMask(line);
}

export function pictureChoiceOf(note: Note, content: HTMLElement | null, id: string): PictureChoice | null {
  const block = note.blocks.find((b) => b.id === id);
  const picture = block && readPicture(block.text);
  const frame = content?.querySelector<HTMLElement>(`[data-picture="${id}"]`);
  if (!content || !block || !picture || !frame) return null;
  const paper = placeOnPaper(content, frame);
  if (paper) {
    const { page, columns } = paper.spot;
    return { id, line: block.text, picture, height: paper.rect.height, grid: PAGE_GRID, paper: { page, columns, rect: paper.rect } };
  }
  return { id, line: block.text, picture, height: frame.offsetHeight, grid: gridAround(content, id) };
}
