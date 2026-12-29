import { RefObject, useState } from 'react';
import { DialCommand, DialMenu, DialResult, Scope, dragSpacing, liveText, pickText, spacingFor, textMenu } from '../utils/dialMenus';
import { NoteOp } from '../utils/noteModel';
import { PageLook, maskMenu, pageMenu, pickMask, pickPage, pickPicture, pictureMenu } from '../utils/pictureMenus';
import { plainText } from '../utils/richText';
import { StyleSheet } from '../utils/styles';
import { NoteEditor } from '../utils/useNote';
import { PageTarget, TextTarget, maskOf, pictureChoiceOf, textChoiceOf } from './pageTargets';

interface Opened {
  x: number;
  y: number;
  isHeld: boolean;
  isFromKeyboard?: boolean;
  before?: Pick<TextTarget, 'scope' | 'start' | 'end'>; // What was chosen before all text of a style
}

export type DialTarget = Opened & PageTarget;

interface PageDialOptions {
  editor: NoteEditor;
  sheetOf: (id: string) => StyleSheet; // For a block
  savedSheetOf: (id: string) => StyleSheet; // Without a change that is still being made
  pageOf: (section: number) => PageLook;
  content: RefObject<HTMLElement | null>;
  onCommand: (command: DialCommand, target: DialTarget) => void;
  onNotice: (text: string) => void;
}

export interface PageDial {
  target: DialTarget | null;
  menu: DialMenu | null;
  open: (target: DialTarget) => void;
  close: () => void;
  /** 'stays' keeps the dial open, 'command' hands over to something else. */
  pick: (item: string, option?: string) => 'done' | 'stays' | 'command';
  live: (item: string, steps: number) => string;
  liveEnd: (item: string, steps: number, isDone: boolean) => void;
  spacing: (distance: number) => string;
  spacingEnd: (distance: number, isDone: boolean) => void;
}

/** Connects the dial to the note: what it is open for, what it offers and what a choice changes. */
export function usePageDial({ editor, sheetOf, savedSheetOf, pageOf, content, onCommand, onNotice }: PageDialOptions): PageDial {
  const [target, setTarget] = useState<DialTarget | null>(null);

  const section = target?.kind === 'page' ? (target.spot?.section ?? 0) : 0;

  const savedText = () => (target?.kind === 'text' ? textChoiceOf(editor.note, savedSheetOf(target.id), target) : null);

  const menuNow = (): DialMenu | null => {
    if (target?.kind === 'page') return pageMenu(pageOf(section));
    if (target?.kind === 'text') {
      const choice = textChoiceOf(editor.shown, sheetOf(target.id), target);
      return choice && textMenu(choice);
    }
    if (target?.kind === 'mask') {
      const mask = maskOf(editor.shown, target.ref);
      return mask && maskMenu(mask);
    }
    const choice = target && pictureChoiceOf(editor.shown, content.current, target.id);
    return choice && pictureMenu(choice);
  };
  const menu = menuNow();

  const resultOf = (item: string, option: string): DialResult => {
    if (target?.kind === 'page') return pickPage(item, option, section);
    if (target?.kind === 'mask') return pickMask(target.ref, item, option);
    if (target?.kind === 'picture') {
      const choice = pictureChoiceOf(editor.note, content.current, target.id);
      return choice ? pickPicture(choice, item, option) : {};
    }
    const choice = savedText();
    return choice ? pickText(choice, item, option) : {};
  };

  /** All text of a style, or back to what was chosen before. */
  const changeScope = (isAll: boolean) => {
    const block = target?.kind === 'text' && editor.note.blocks.find((b) => b.id === target.id);
    if (!block || target?.kind !== 'text') return;
    const { scope, start, end } = target;
    const all = { scope: 'all' as Scope, start: 0, end: plainText(block.text).length, before: { scope, start, end } };
    setTarget({ ...target, ...(isAll ? all : target.before) });
  };

  const pick: PageDial['pick'] = (item, option = '') => {
    const { ops, command, notice } = resultOf(item, option);
    if (ops) editor.apply(ops, `dial/${item}/${option}`);
    if (notice) onNotice(notice);
    if (command === 'widen' || command === 'narrow') {
      changeScope(command === 'widen');
      return 'stays';
    }
    if (command && target) {
      onCommand(command, target);
      return 'command';
    }
    const chosen = menu?.items.find(({ id }) => id === item)?.options?.find(({ id }) => id === option);
    return chosen?.stays ? 'stays' : 'done';
  };

  const live = (item: string, steps: number): string => {
    const choice = savedText();
    if (!choice) return '';
    const { value, ops } = liveText(choice, item, steps);
    editor.preview(ops);
    return value;
  };

  const liveEnd = (item: string, steps: number, isDone: boolean) => {
    const choice = savedText();
    if (choice && isDone && steps !== 0) editor.apply(liveText(choice, item, steps).ops);
    else editor.preview(null);
  };

  const spacingAfter = (distance: number): { label: string; ops: NoteOp[] } => {
    const choice = savedText();
    return choice ? dragSpacing(choice, spacingFor(choice, 'x')!, distance) : { label: '', ops: [] };
  };

  return {
    target,
    menu,
    open: setTarget,
    close: () => setTarget(null),
    pick,
    live,
    liveEnd,
    spacing: (distance) => {
      const { label, ops } = spacingAfter(distance);
      editor.preview(ops);
      return label;
    },
    spacingEnd: (distance, isDone) => {
      if (isDone) editor.apply(spacingAfter(distance).ops);
      else editor.preview(null);
    },
  };
}
