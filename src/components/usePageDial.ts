import { RefObject, useState } from 'react';
import {
  DialCommand,
  DialMenu,
  DialResult,
  PageLook,
  PictureChoice,
  Scope,
  TextChoice,
  liveText,
  pageMenu,
  pickPage,
  pickPicture,
  pickText,
  pictureMenu,
  textMenu,
} from '../utils/dialMenus';
import { offsetAtPoint, readParagraphText, textOffset, toVisibleOffset, visibleRange, writeParagraphText } from '../utils/editableText';
import { getHeadingLevel } from '../utils/inlineMarkdown';
import { Note } from '../utils/noteModel';
import { readPicture } from '../utils/pictures';
import { plainText } from '../utils/richText';
import { StyleSheet, resolveText } from '../utils/styles';
import { TextRange, getSentenceAtOffset, getWordAtOffset } from '../utils/textSelection';
import { NoteEditor } from '../utils/useNote';
import { hasDropCap } from './PageFlow';
import { gridAround } from './usePictureDrag';

const WORD_SLOP = 6;

interface Opened {
  x: number;
  y: number;
  isHeld: boolean;
  isFromKeyboard?: boolean;
}

interface TextTarget {
  kind: 'text';
  id: string;
  scope: Scope;
  at: number; // The visible character that was pressed
  start: number;
  end: number;
}

export type DialTarget = Opened & (TextTarget | { kind: 'picture'; id: string } | { kind: 'page' });

const covers = (r: DOMRect, x: number, y: number) =>
  x >= r.left - WORD_SLOP && x <= r.right + WORD_SLOP && y >= r.top - WORD_SLOP && y <= r.bottom + WORD_SLOP;

function textTarget(el: HTMLElement, at: number, scope: Scope, range: Pick<TextRange, 'start' | 'end'>): TextTarget {
  return { kind: 'text', id: el.dataset.block!, scope, at, start: range.start, end: range.end };
}

/** The word under a point, if the point is really on it. */
export function wordTarget(el: HTMLElement, x: number, y: number): TextTarget | null {
  const offset = offsetAtPoint(el, x, y);
  if (offset === null) return null;
  const at = toVisibleOffset(el, offset);
  const word = getWordAtOffset(plainText(readParagraphText(el)), at);
  if (!word.text) return null;
  const rects = visibleRange(el, word.start, word.end)?.getClientRects() ?? [];
  return [...rects].some((r) => covers(r, x, y)) ? textTarget(el, at, 'word', word) : null;
}

/** The selected text, named by what it covers. */
export function selectionTarget(el: HTMLElement, range: Range): TextTarget {
  const [from, to] = [textOffset(el, range.startContainer, range.startOffset), textOffset(el, range.endContainer, range.endOffset)];
  // Formatting that was just typed isn't drawn yet. Offsets counted with the marks stay the same.
  writeParagraphText(el, readParagraphText(el));
  const text = plainText(readParagraphText(el));
  const [start, end] = [toVisibleOffset(el, from), Math.min(text.length, toVisibleOffset(el, to))];
  const sentence = getSentenceAtOffset(text, start);
  const scope = start === 0 && end >= text.trimEnd().length ? 'paragraph' : start === sentence.start && end === sentence.end ? 'sentence' : 'selection';
  return textTarget(el, start, scope, { start, end });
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
  return { target: textTarget(el, at, 'word', getWordAtOffset(plainText(readParagraphText(el)), at)), ...place };
}

const NEXT_SCOPE: Record<Scope, Scope> = { word: 'sentence', sentence: 'paragraph', selection: 'paragraph', paragraph: 'all', all: 'word' };

interface PageDialOptions {
  editor: NoteEditor;
  sheet: StyleSheet;
  savedSheet: StyleSheet; // Without a change that is still being made
  page: PageLook;
  content: RefObject<HTMLElement | null>;
  onCommand: (command: DialCommand, target: DialTarget, choice: TextChoice | null) => void;
}

export interface PageDial {
  target: DialTarget | null;
  menu: DialMenu | null;
  open: (target: DialTarget) => void;
  close: () => void;
  /** Makes a choice. A command opens something else, which gets the focus. */
  pick: (item: string, option?: string) => 'stays' | 'done' | 'command';
  live: (item: string, steps: number) => string;
  liveEnd: (item: string, steps: number, isDone: boolean) => void;
  widen: () => void;
}

/** What the open dial is about, and what its choices do to the note. */
export function usePageDial({ editor, sheet, savedSheet, page, content, onCommand }: PageDialOptions): PageDial {
  const [target, setTarget] = useState<DialTarget | null>(null);

  const textChoice = (note: Note, look: StyleSheet): TextChoice | null => {
    const block = target?.kind === 'text' ? note.blocks.find((b) => b.id === target.id) : undefined;
    if (!block || target?.kind !== 'text') return null;
    const resolved = resolveText(look, block.attrsLine);
    const { scope, start, end } = target;
    return { block, look: resolved, sheet: look, scope, start, end, dropCap: hasDropCap(note.blocks, block, resolved) };
  };

  const pictureChoice = (note: Note): PictureChoice | null => {
    const block = target?.kind === 'picture' ? note.blocks.find((b) => b.id === target.id) : undefined;
    const picture = block && readPicture(block.text);
    const frame = block && content.current?.querySelector<HTMLElement>(`[data-picture="${block.id}"]`);
    if (!block || !picture || !frame) return null;
    return { id: block.id, picture, height: frame.offsetHeight, grid: gridAround(content.current!, block.id) };
  };

  const menuNow = (): DialMenu | null => {
    if (target?.kind === 'page') return pageMenu(page);
    if (target?.kind === 'text') {
      const choice = textChoice(editor.shown, sheet);
      return choice && textMenu(choice);
    }
    const choice = pictureChoice(editor.shown);
    return choice && pictureMenu(choice);
  };
  const menu = target && menuNow();

  const close = () => setTarget(null);

  const resultOf = (item: string, option: string): DialResult => {
    if (target?.kind === 'page') return pickPage(item, option);
    const text = textChoice(editor.note, savedSheet);
    if (text) return pickText(text, item, option);
    const picture = pictureChoice(editor.note);
    return picture ? pickPicture(picture, item, option) : {};
  };

  const pick: PageDial['pick'] = (item, option = '') => {
    const { ops, command } = resultOf(item, option);
    if (ops) editor.apply(ops, `dial/${item}/${option}`);
    if (command && target) {
      onCommand(command, target, textChoice(editor.note, savedSheet));
      return 'command';
    }
    const chosen = menu?.items.find(({ id }) => id === item)?.options?.find(({ id }) => id === option);
    return chosen?.stays ? 'stays' : 'done';
  };

  const live = (item: string, steps: number): string => {
    const choice = textChoice(editor.note, savedSheet);
    if (!choice) return '';
    const { value, ops } = liveText(choice, item, steps);
    editor.preview(ops);
    return value;
  };

  const liveEnd = (item: string, steps: number, isDone: boolean) => {
    const choice = textChoice(editor.note, savedSheet);
    if (choice && isDone && steps !== 0) editor.apply(liveText(choice, item, steps).ops);
    else editor.preview(null);
  };

  const widen = () => {
    if (target?.kind !== 'text') return;
    const block = editor.note.blocks.find((b) => b.id === target.id);
    if (!block) return;
    const text = plainText(block.text);
    let scope = NEXT_SCOPE[target.scope];
    // A heading without a style has no style to change everywhere
    if (scope === 'all' && getHeadingLevel(block.text) && !resolveText(savedSheet, block.attrsLine).style) scope = 'word';
    const ranges: Partial<Record<Scope, Pick<TextRange, 'start' | 'end'>>> = {
      word: getWordAtOffset(text, target.at),
      sentence: getSentenceAtOffset(text, target.at),
    };
    const { start, end } = ranges[scope] ?? { start: 0, end: text.length };
    setTarget({ ...target, scope, start, end });
  };

  return { target, menu, open: setTarget, close, pick, live, liveEnd, widen };
}
