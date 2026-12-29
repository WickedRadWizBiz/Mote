/** What a finger, a selection or the keyboard is pointing at on the page. */

import { PictureChoice } from '../utils/pictureMenus';
import { Scope, TextChoice } from '../utils/dialMenus';
import { offsetAtPoint, readParagraphText, rewriteParagraph, textOffset, toVisibleOffset, visibleRange } from '../utils/editableText';
import { ClippedTextDirective, readMask } from '../utils/markdownParser';
import { Note, maskLine } from '../utils/noteModel';
import { readPicture } from '../utils/pictures';
import { plainText } from '../utils/richText';
import { StyleSheet, resolveText } from '../utils/styles';
import { TextRange, getSentenceAtOffset, getWordAtOffset } from '../utils/textSelection';
import { PAGE_GRID } from '../utils/pageFlow';
import { hasDropCap } from './PageFlow';
import { Spot, placeOnPaper } from './pagePlaces';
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

export const pictureAt = (target: EventTarget | null) => {
  const el = (target as HTMLElement | null)?.closest<HTMLElement>('[data-picture], [data-select]');
  return el?.dataset.picture ?? el?.dataset.select ?? null;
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

/** Marks chosen words without opening the keyboard or touching the page's text. */
export function showChoice(range: Range | null): void {
  if (!('highlights' in CSS)) return;
  if (range) CSS.highlights.set(CHOICE, new Highlight(range));
  else CSS.highlights.delete(CHOICE);
}

function selectedRange(): Range | null {
  const selection = window.getSelection();
  if (selection?.rangeCount && !selection.isCollapsed) return selection.getRangeAt(0);
  const [marked] = ('highlights' in CSS && CSS.highlights.get(CHOICE)) || [];
  return (marked as Range | undefined) ?? null;
}

/** The selected or marked text when it is inside this element and covers the point. */
export function selectionAt(el: HTMLElement, x: number, y: number): Range | null {
  const range = selectedRange();
  if (!range || range.collapsed || !el.contains(range.commonAncestorContainer)) return null;
  const isInside = [...range.getClientRects()].some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
  return isInside ? range : null;
}

const covers = (r: DOMRect, x: number, y: number) =>
  x >= r.left - WORD_SLOP && x <= r.right + WORD_SLOP && y >= r.top - WORD_SLOP && y <= r.bottom + WORD_SLOP;

function textTarget(el: HTMLElement, scope: Scope, { start, end }: Pick<TextRange, 'start' | 'end'>): TextTarget {
  return { kind: 'text', id: el.dataset.block!, scope, start, end };
}

/** The word under a point, if the point is really on it. */
export function wordTarget(el: HTMLElement, x: number, y: number): TextTarget | null {
  const offset = offsetAtPoint(el, x, y);
  if (offset === null) return null;
  const word = getWordAtOffset(plainText(readParagraphText(el)), toVisibleOffset(el, offset));
  if (!word.text) return null;
  const rects = visibleRange(el, word.start, word.end)?.getClientRects() ?? [];
  return [...rects].some((r) => covers(r, x, y)) ? textTarget(el, 'word', word) : null;
}

/** The selected text, named by what it covers. */
export function selectionTarget(el: HTMLElement, range: Range): TextTarget {
  const [from, to] = [textOffset(el, range.startContainer, range.startOffset), textOffset(el, range.endContainer, range.endOffset)];
  // Formatting that was just typed isn't drawn yet. Offsets counted with the marks stay the same.
  rewriteParagraph(el, readParagraphText(el));
  const text = plainText(readParagraphText(el));
  const [start, end] = [toVisibleOffset(el, from), Math.min(text.length, toVisibleOffset(el, to))];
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
  const at = toVisibleOffset(el, textOffset(el, range.startContainer, range.startOffset));
  return { target: textTarget(el, 'word', getWordAtOffset(plainText(readParagraphText(el)), at)), ...place };
}

export function textChoiceOf(note: Note, sheet: StyleSheet, { id, scope, start, end }: TextTarget): TextChoice | null {
  const block = note.blocks.find((b) => b.id === id);
  if (!block) return null;
  const look = resolveText(sheet, block.attrsLine);
  return { block, look, sheet, scope, start, end, dropCap: hasDropCap(note.blocks, block, look) };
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
