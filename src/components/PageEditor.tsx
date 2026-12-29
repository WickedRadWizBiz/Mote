/**
 * Working on a page with one hand: hold for the dial, tap to type or select, drag pictures and
 * selected text, fill things, and the sheets behind the bottom bar. SpatialCanvas draws the result.
 */

import React, { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { DialCommand, capital, dragSpacing, setTextFills, shiftAlign, spacingFor, textFills } from '../utils/dialMenus';
import { patchPictureLine } from '../utils/directives';
import { readParagraphText, textOffset, textRange, toVisibleOffset, visibleRange } from '../utils/editableText';
import { vibrate } from '../utils/haptics';
import { copyWords, readWords } from '../utils/clipboard';
import { parseMoteMarkdown } from '../utils/markdownParser';
import { changeEnd } from '../utils/noteHistory';
import { NoteOp, freePlace, joinNote, pageAttrs } from '../utils/noteModel';
import { COLUMNS, GAP, ROW } from '../utils/pageGrid';
import { savePhoto } from '../utils/photoStore';
import { MASK_NAMES, newShape, pickPage, placePatch, readPage, snapPatch } from '../utils/pictureMenus';
import { Picture, ShapeName, readPicture } from '../utils/pictures';
import { copyRange, insertAt, plainText, removeRange } from '../utils/richText';
import { RippleSource } from '../utils/rippleMath';
import { SolarPalette } from '../utils/solarMath';
import { SWATCHES, isDarkPage, styleSheet, swatch } from '../utils/styles';
import { NoteEditor } from '../utils/useNote';
import { usePhotos } from '../utils/usePhotos';
import { Dial } from './Dial';
import { beginEditing, endEditing } from './EditableParagraph';
import { FillPanel, FillSubject } from './FillPanel';
import { MoteBar } from './MoteBar';
import { PageSheet, PictureUse, Sheet } from './PageSheet';
import { SpatialCanvas } from './SpatialCanvas';
import { TextActions } from './TextActions';
import {
  PageTarget,
  TextTarget,
  focusedTarget,
  maskAt,
  maskOf,
  pictureAt,
  pictureBehind,
  pictureChoiceOf,
  pictureUnder,
  selectionAt,
  selectionTarget,
  showChoice,
  textAt,
  textChoiceOf,
  wordTarget,
} from './pageTargets';
import { TAP_PAUSE_MS, useHints } from './useHints';
import { HoldPress, useHold } from './useHold';
import { useKeyboardInset } from './useKeyboardInset';
import { DialTarget, usePageDial } from './usePageDial';
import { GridGuide, anchorIdOf, guideAt, measureAnchors, usePictureDrag } from './usePictureDrag';
import { usePullDown } from './usePullDown';
import { TextDrag, useTextDrag } from './useTextDrag';
import { useTextTaps } from './useTextTaps';
import { useTouchText } from './useTouchText';

const DOUBLE_TAP_MS = 350;
const GUIDE_MS = 1200;
const PANEL_ROOM = 24;
const ACTIONS_ROOM = 68; // A hint may stand above Cut, Copy and Paste
const NARROW_PX = 480;
const NARROW_COLUMN_PX = 300;
const NEW_TEXT = 'Begin writing here';

const isMenuKey = (e: { key: string; shiftKey: boolean }) => e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey);

interface PageEditorProps {
  editor: NoteEditor;
  palette: SolarPalette;
  ripples: RippleSource[];
  isTyping: boolean;
  onKeystroke: (char: string) => void;
  foggedInkMode: boolean;
  isMeditationActive: boolean;
  onAddRipple: (ripple: RippleSource) => void;
  notice: string | null;
  onNotice: (text: string) => void;
}

const pagePatch = (key: 'columns' | 'guides', value: string): NoteOp[] => pickPage(key, value).ops ?? [];

const isBeside = (picture: Picture) => picture.layer === 'text' && picture.wrap !== 'jump';

function loadSize(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth || 300, height: image.naturalHeight || 200 });
    image.onerror = () => reject(new Error('No picture there'));
    image.src = src;
  });
}

export const PageEditor: React.FC<PageEditorProps> = ({
  editor,
  palette,
  ripples,
  isTyping,
  onKeystroke,
  foggedInkMode,
  isMeditationActive,
  onAddRipple,
  notice,
  onNotice,
}) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [isRawEdit, setIsRawEdit] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [selected, setSelected] = useState<{ id: string; isInside: boolean } | null>(null);
  const [chosen, setChosen] = useState<TextTarget | null>(null); // Text that stays marked after the dial
  const [isCaretNew, setIsCaretNew] = useState(false); // Placed by a tap, with nothing typed yet
  const [hasActions, setHasActions] = useState(false);
  const [filling, setFilling] = useState<PageTarget | null>(null);
  const [gridGuide, setGridGuide] = useState<GridGuide | null>(null);
  const [pageWidth, setPageWidth] = useState(0);
  const copied = useRef({ words: '', source: '' }); // Keeps the formatting for pasting inside Mote
  const lastTap = useRef({ id: '', count: 0, at: 0 });
  const guideTimer = useRef(0);
  const { hint, show: showHint } = useHints();
  const keyboard = useKeyboardInset();

  // ------------------------------------------------------------------------------------- The note

  const { shown, note } = editor;
  const shownRaw = useMemo(() => joinNote(shown), [shown]);
  const parsedDoc = useMemo(() => parseMoteMarkdown(shownRaw), [shownRaw]);
  const saved = useMemo(() => parseMoteMarkdown(editor.raw), [editor.raw]);
  const photos = usePhotos(shownRaw);
  const page = readPage(pageAttrs(parsedDoc.pageLines));

  // Justified text falls apart in narrow lines, beside a picture or in columns on a phone
  const hasBeside = useMemo(() => shown.blocks.some((b) => b.kind === 'picture' && isBeside(readPicture(b.text)!)), [shown]);
  const columnWidth = pageWidth / (page.columns === '3' ? 3 : page.columns === '1' ? 1 : 2);
  const isLoose = pageWidth > 0 && ((hasBeside && pageWidth < NARROW_PX) || (page.columns !== '1' && columnWidth < NARROW_COLUMN_PX));
  const textStyles = useMemo(() => styleSheet(parsedDoc.styleLines, isLoose), [parsedDoc.styleLines, isLoose]);
  const savedStyles = useMemo(() => styleSheet(saved.styleLines, isLoose), [saved, isLoose]);

  // Whatever was open belongs to the note it was opened in
  const [session, setSession] = useState(editor.session);
  if (session !== editor.session) {
    setSession(editor.session);
    setSheet(null);
    setSelected(null);
    setChosen(null);
    setFilling(null);
    setGridGuide(null);
  }

  const selectedId = selected && shown.blocks.some((b) => b.id === selected.id) ? selected.id : null;

  // Layout must know the width before the first paint, or narrow notes would jump
  useLayoutEffect(() => {
    const el = scrollerRef.current!;
    const measure = () => setPageWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const pageSide = pageWidth < 640 ? 24 : Math.max(48, (pageWidth - 672) / 2);

  const pictureById = (id: string) => {
    const block = note.blocks.find((b) => b.id === id);
    return block ? readPicture(block.text) : null;
  };
  const patchPicture = (id: string, patch: Extract<NoteOp, { type: 'blockAttrs' }>['patch']) => editor.apply([{ type: 'blockAttrs', id, patch }]);

  /** Where something new goes: before the first paragraph whose middle is below this height, and its pictures. */
  const placeAt = (clientY: number): string | null => {
    const top = clientY - contentRef.current!.getBoundingClientRect().top;
    return freePlace(note, measureAnchors(contentRef.current!).find((a) => (a.top + a.bottom) / 2 > top)?.id ?? null);
  };
  const placeInView = () => placeAt(window.innerHeight * 0.45);

  /** Applies a change right away and returns the id of the block it added. */
  const insert = (beforeId: string | null, source: string): string | undefined => {
    let next = editor.latest().note;
    const known = new Set(next.blocks.map((b) => b.id));
    flushSync(() => {
      next = editor.apply([{ type: 'insert', beforeId, source }]);
    });
    return next.blocks.find((b) => !known.has(b.id))?.id;
  };
  const blockElement = (id: string | undefined) => contentRef.current?.querySelector<HTMLElement>(`[data-block="${id}"]`) ?? null;

  // -------------------------------------------------------------------------------------- Pictures

  const columnWidthNow = () => contentRef.current?.querySelector('.mote-text')?.getClientRects()[0]?.width ?? pageWidth - 2 * pageSide;

  const insertPicture = (beforeId: string | null, line: string) => {
    const id = insert(beforeId, line);
    if (!id) return;
    setSelected({ id, isInside: false });
    blockElement(id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  /** Loading takes a moment, and another note may be open by then. */
  const isStillOpen = (since: number) => {
    if (editor.latest().session === since) return true;
    onNotice('Picture not added: another note is open');
    return false;
  };

  const addPicture = async (beforeId: string | null, url: string, src: string) => {
    const { session: since } = editor.latest();
    const { width, height } = await loadSize(src);
    if (!isStillOpen(since)) return;
    const rows = Math.min(24, Math.max(4, Math.round((columnWidthNow() * height) / width / ROW)));
    insertPicture(beforeId, patchPictureLine('![Picture](new)', placePatch({ col: 1, span: COLUMNS, rows, down: 0 }), { url }));
  };

  const addShape = (beforeId: string | null, shape: ShapeName) => {
    setSheet(null);
    insertPicture(beforeId, newShape(shape, { width: columnWidthNow(), gap: GAP, row: ROW }));
  };

  /** Takes in a file or an address, and says so when there is no picture in it. */
  const takeFile = async (file: File): Promise<string | null> => {
    const { session: since } = editor.latest();
    const src = URL.createObjectURL(file);
    try {
      await loadSize(src);
      const url = await savePhoto(file);
      return isStillOpen(since) ? url : null;
    } catch {
      onNotice("This picture can't be opened");
      return null;
    } finally {
      URL.revokeObjectURL(src);
    }
  };
  const takeAddress = async (url: string): Promise<string | null> => {
    const { session: since } = editor.latest();
    try {
      await loadSize(photos.src(url) ?? url);
      return isStillOpen(since) ? url : null;
    } catch {
      onNotice('No picture at this address');
      return null;
    }
  };

  const applyPicture = async (use: PictureUse, file: File | null, taken: Promise<string | null>) => {
    setSheet(null);
    const url = await taken;
    if (!url) return;
    if (use.to === 'swap') {
      const block = editor.latest().note.blocks.find((b) => b.id === use.id);
      if (block) editor.apply([{ type: 'text', id: use.id, text: patchPictureLine(block.text, { crop: null, zoom: null }, { url }) }]);
      return;
    }
    const src = file ? URL.createObjectURL(file) : (photos.src(url) ?? url);
    await addPicture(use.beforeId, url, src);
    if (file) URL.revokeObjectURL(src);
  };

  /** Shows where the grid is for a moment, or lets it fade when snapping goes off. */
  const flashGrid = (id: string, isOn: boolean) => {
    clearTimeout(guideTimer.current);
    setGridGuide({ ...guideAt(contentRef.current!, note, id), isLeaving: !isOn });
    guideTimer.current = window.setTimeout(() => setGridGuide(null), GUIDE_MS);
  };

  const toggleSnap = (id: string) => {
    const choice = pictureChoiceOf(note, contentRef.current, id);
    if (!choice) return;
    patchPicture(id, snapPatch(choice));
    vibrate([12, 40, 12]);
    flashGrid(id, !choice.picture.snap);
    onNotice(`Snap to grid: ${choice.picture.snap ? 'off' : 'on'}`);
  };

  /** Goes inside the frame. Nothing changes until the picture is moved. */
  const goInside = (id: string) => {
    if (!contentRef.current?.querySelector(`[data-picture="${id}"] img`)) return;
    setSelected({ id, isInside: true });
    showHint('inside');
  };

  /** One tap selects, two go inside the frame, three turn snapping on or off. */
  const tapPicture = (id: string) => {
    const now = performance.now();
    const continues = lastTap.current.id === id && now - lastTap.current.at < DOUBLE_TAP_MS;
    const count = continues ? lastTap.current.count + 1 : 1;
    lastTap.current = { id: count === 3 ? '' : id, count, at: now };
    if (count === 1) setSelected({ id, isInside: selected?.id === id && selected.isInside });
    if (count === 2) goInside(id);
    if (count < 3) return;
    showHint(null);
    setSelected({ id, isInside: false });
    toggleSnap(id);
  };

  /** Arrow keys move the selected picture by one column or row, or the picture inside its frame. */
  const nudgePicture = (id: string, dx: number, dy: number) => {
    const picture = pictureById(id);
    if (!picture) return;
    if (selected?.isInside) {
      const crop = [picture.crop.x - dx * 5, picture.crop.y - dy * 5].map((value) => Math.min(100, Math.max(0, value)));
      return void patchPicture(id, { crop: crop.join('/') });
    }
    const rows = picture.rows ?? Math.round((blockElement(id)?.offsetHeight ?? 240) / ROW);
    const col = Math.min(COLUMNS + 1 - picture.span, Math.max(1, picture.col + dx));
    const down = anchorIdOf(note, id) ? Math.max(0, picture.down + dy) : 0;
    patchPicture(id, placePatch({ col, span: picture.span, rows, down }));
  };

  // ------------------------------------------------------------------------------------------ Fill

  const fillsOf = (target: PageTarget): string[] | null => {
    if (target.kind === 'page') return readPage(pageAttrs(saved.pageLines)).fills;
    if (target.kind === 'picture') return pictureById(target.id)?.fills ?? null;
    if (target.kind === 'mask') return maskOf(note, target.ref)?.fills ?? null;
    const choice = textChoiceOf(note, savedStyles, target);
    return choice && textFills(choice);
  };

  const fillOp = (target: PageTarget, values: string[]): NoteOp[] => {
    if (target.kind === 'page') return [{ type: 'pageAttrs', section: 0, patch: { fill: values } }];
    if (target.kind === 'picture') return [{ type: 'blockAttrs', id: target.id, patch: { fill: values } }];
    if (target.kind === 'mask') return [{ type: 'mask', ref: target.ref, patch: { fill: values } }];
    const choice = textChoiceOf(editor.latest().note, savedStyles, target);
    return choice ? [setTextFills(choice, values)] : [];
  };

  const filled = filling && fillsOf(filling);
  const describeFilling = (): { subject: FillSubject; name: string } => {
    if (filling?.kind === 'text') return { subject: 'text', name: 'Text' };
    if (filling?.kind === 'mask') {
      const mode = maskOf(note, filling.ref)?.mode ?? 'clip';
      return { subject: mode === 'clip' ? 'text' : 'shape', name: MASK_NAMES[mode] };
    }
    const picture = filling?.kind === 'picture' ? pictureById(filling.id) : null;
    return picture ? { subject: picture.shape ? 'shape' : 'picture', name: picture.alt || 'Picture' } : { subject: 'page', name: 'Page' };
  };

  /** Pictures already in the note, to fill something else with. */
  const notePictures = () => {
    const placed = note.blocks.flatMap((b) => (b.kind === 'picture' ? [readPicture(b.text)!] : [])).filter(({ shape }) => !shape);
    const all = [...parsedDoc.backdropAssets, ...parsedDoc.depthSplitAssets, ...placed].map(({ url, alt }) => ({ url, alt }));
    return [...new Map(all.map((picture) => [picture.url, picture])).values()].filter(({ url }) => photos.src(url));
  };

  // What is being filled must not be under the panel
  useLayoutEffect(() => {
    if (!filling || filling.kind === 'page') return;
    const panel = document.querySelector('.fill-panel')?.getBoundingClientRect();
    const box = (filling.kind === 'mask' ? contentRef.current?.querySelector(`[data-mask="${filling.ref}"]`) : blockElement(filling.id))?.getBoundingClientRect();
    const hidden = panel && box ? Math.min(box.bottom - panel.top + PANEL_ROOM, box.top - 80) : 0;
    if (hidden > 0) scrollerRef.current?.scrollBy({ top: hidden, behavior: 'smooth' });
  }, [filling]);

  // ------------------------------------------------------------------------------------------ Dial

  const runCommand = (command: DialCommand, target: DialTarget) => {
    if (command === 'fill') return setFilling(target);
    if (command === 'add-picture') return setSheet({ kind: 'picture', use: { to: 'add', beforeId: placeAt(target.y) } });
    if (command.startsWith('add-')) return addShape(placeAt(target.y), command.slice(4) as ShapeName);
    if (target.kind === 'mask' && command === 'words') setSheet({ kind: 'words', ref: target.ref });
    if (target.kind !== 'picture') return;
    if (command === 'inside') goInside(target.id);
    if (command === 'snap') toggleSnap(target.id);
    if (command === 'describe') setSheet({ kind: 'describe', id: target.id });
    if (command === 'from-phone') setSheet({ kind: 'picture', use: { to: 'swap', id: target.id } });
    if (command === 'from-address') setSheet({ kind: 'picture', use: { to: 'swap', id: target.id }, startsWithAddress: true });
  };

  const { isTouch, isTyping: hasCursor } = useTouchText(scrollerRef, {
    onRange: (range) => {
      const el = textAt(range.startContainer.parentElement);
      if (el && !dial.target) chooseText(el, el.contains(range.endContainer) ? range : null);
    },
  });

  const dial = usePageDial({ editor, sheet: textStyles, savedSheet: savedStyles, page, content: contentRef, onCommand: runCommand });
  const returnFocus = useRef<{ el: HTMLElement; offset: number } | null>(null); // Only when opened from the keyboard

  const targetAt = (el: HTMLElement, x: number, y: number): PageTarget => {
    const ref = maskAt(el);
    if (ref) return { kind: 'mask', ref };
    const text = textAt(el);
    const range = text && selectionAt(text, x, y);
    if (text && range) return selectionTarget(text, range);
    const word = text && wordTarget(text, x, y);
    if (word) return word;
    const id = pictureUnder(x, y);
    return id ? { kind: 'picture', id } : { kind: 'page' };
  };

  /** Ends typing. That may split the paragraph, and then the target is in the part that holds its words. */
  const endTyping = <T extends PageTarget>(target: T): T => {
    const el = textAt(document.activeElement);
    if (!el?.isContentEditable) return target;
    const paragraphs = () => [...contentRef.current!.querySelectorAll<HTMLElement>('.mote-text')];
    const read = (paragraph: HTMLElement) => plainText(readParagraphText(paragraph));
    const [index, before] = [paragraphs().indexOf(el), read(el)];
    const isInside = target.kind === 'text' && target.id === el.dataset.block;
    flushSync(() => endEditing(el));
    if (target.kind !== 'text' || !isInside) return target;
    let from = 0;
    for (const part of paragraphs().slice(index)) {
      const text = read(part);
      const at = before.indexOf(text, from);
      if (at < 0) break;
      from = at + text.length;
      if (target.start < from) return { ...target, id: part.dataset.block!, start: target.start - at, end: Math.min(target.end, from) - at };
    }
    return target;
  };

  /** Marks words for a finger, without a selection of the browser. */
  const chooseText = (el: HTMLElement, range: Range | null) => {
    if (!range) return;
    setSelected(null);
    setChosen(endTyping(selectionTarget(el, range)));
  };

  const openDial = (opened: DialTarget) => {
    const target = isTouch && !opened.isFromKeyboard ? endTyping(opened) : opened;
    vibrate(14);
    returnFocus.current = null;
    showHint(null);
    setChosen(null);
    setSelected(target.kind === 'picture' ? { id: target.id, isInside: false } : null);
    dial.open(target);
  };

  const closeDial = () => {
    dial.close();
    const back = returnFocus.current;
    returnFocus.current = null;
    if (back?.el.classList.contains('mote-text')) beginEditing(back.el, back.offset);
    else back?.el.focus();
  };

  /** Closes the dial and leaves the text marked, so that it can be dragged right away. */
  const keepChosen = () => {
    const { target } = dial;
    if (target?.kind === 'text' && !target.isFromKeyboard) setChosen(target.scope === 'all' ? { ...target, scope: 'paragraph' } : target);
    closeDial();
  };

  const pickOnDial = (item: string, option?: string) => {
    const result = dial.pick(item, option);
    if (result === 'command') returnFocus.current = null;
    if (result !== 'stays') closeDial();
  };

  const canHold = ({ x, y, target, isTouch: isFinger }: HoldPress) => {
    if (isRawEdit || filling || target.closest('button, input, textarea, [data-no-hold]')) return false;
    const text = textAt(target);
    // With a mouse, a press in the paragraph being typed in is for selecting
    return isFinger || !text?.isContentEditable || selectionAt(text, x, y) !== null || pictureBehind(target, x, y) !== null;
  };

  const isHeld = useHold(scrollerRef, {
    canHold,
    onHold: ({ x, y, target }) => openDial({ ...targetAt(target, x, y), x, y, isHeld: true }),
  });

  useTextTaps(scrollerRef, {
    canTap: () => !filling,
    isHeld,
    isPicture: (e) => pictureBehind(e.target, e.clientX, e.clientY) !== null,
    onStep: (step) => {
      if (step === 'caret') setChosen(null);
      setIsCaretNew(step === 'caret');
      showHint(step === 'paragraph' ? null : step);
    },
    onChoose: (el, start, end) => chooseText(el, textRange(el, start, end)),
  });
  const resolveDrag = (drag: TextDrag): { label: string; ops: NoteOp[] } | null => {
    const target = drag.kind === 'spacing' ? drag.target : { kind: 'text' as const, id: drag.id, scope: 'paragraph' as const, start: 0, end: 0 };
    const choice = textChoiceOf(note, savedStyles, target);
    if (!choice) return null;
    if (drag.kind === 'align') {
      const { align, ops } = shiftAlign(choice, drag.steps);
      return { label: capital(align), ops };
    }
    const key = spacingFor(choice, drag.axis);
    return key && dragSpacing(choice, key, drag.distance);
  };
  const textDrag = useTextDrag(scrollerRef, { isHeld, resolve: resolveDrag, onPreview: editor.preview, onCommit: (ops) => editor.apply(ops) });
  const { wasDragged, isPressed } = usePictureDrag(scrollerRef, contentRef, {
    note,
    selectedId,
    insideId: selected?.isInside ? selectedId : null,
    isHeld,
    onPreview: editor.preview,
    onCommit: (ops) => editor.apply(ops),
    onGuide: (guide) => {
      clearTimeout(guideTimer.current);
      setGridGuide(guide);
    },
  });
  usePullDown(scrollerRef, contentRef, () => isHeld() || isPressed());

  // Follows the words while their size changes under the dial
  useLayoutEffect(() => {
    const target = dial.target?.kind === 'text' ? dial.target : chosen;
    const el = target && blockElement(target.id);
    showChoice(target && el ? visibleRange(el, target.start, Math.max(target.end, target.start + 1)) : null);
  });

  // --------------------------------------------------------------------------- Cut, copy and paste

  const typedIn = () => {
    const el = textAt(document.activeElement);
    return el?.isContentEditable ? el : null;
  };

  // Undo may have taken the words away
  const chosenBlock = chosen && note.blocks.find((b) => b.id === chosen.id);
  const words = chosen && chosenBlock ? plainText(chosenBlock.text).slice(chosen.start, chosen.end) : '';

  const copy = async (): Promise<boolean> => {
    if (!chosen || !chosenBlock) return false;
    const next = { words, source: copyRange(chosenBlock.text, chosen.start, chosen.end) };
    if (!(await copyWords(words))) {
      onNotice('Copying is blocked here');
      return false;
    }
    copied.current = next;
    return true;
  };

  /** The text of a block with these characters replaced, as one step to undo. */
  const replaceText = ({ id, start, end }: Pick<TextTarget, 'id' | 'start' | 'end'>, put: string, formatted = put, group?: string) => {
    const block = editor.latest().note.blocks.find((b) => b.id === id);
    if (!block) return;
    const text = insertAt(removeRange(block.text, start, end), start, put, formatted);
    flushSync(() => editor.apply([{ type: 'text', id, text }], group));
    if (typedIn()?.dataset.block !== id) editor.settle(id);
  };

  /** The cursor before a visible character of a paragraph that is being typed in. */
  const placeCaret = (el: HTMLElement, at: number) => {
    const range = visibleRange(el, at, at);
    if (range) window.getSelection()?.collapse(range.startContainer, range.startOffset);
    else window.getSelection()?.collapse(el, 0);
  };

  const cut = async () => {
    const { session: since } = editor.latest();
    if (!chosen || !(await copy()) || editor.latest().session !== since) return;
    setChosen(null);
    replaceText(chosen, '');
  };

  const paste = async () => {
    const { session: since } = editor.latest();
    const typing = typedIn();
    const caret = window.getSelection();
    const at = typing && caret?.focusNode && typing.contains(caret.focusNode) ? toVisibleOffset(typing, textOffset(typing, caret.focusNode, caret.focusOffset)) : 0;
    const place = chosen ?? (typing && { id: typing.dataset.block!, start: at, end: at });
    const read = await readWords();
    if (!place || editor.latest().session !== since) return;
    if (read === null) {
      // With the cursor there, the keyboard has a paste button, and its text takes the place of the words
      const el = chosen && blockElement(chosen.id);
      if (el) {
        beginEditing(el, 0);
        placeCaret(el, place.start);
      }
      return onNotice("Paste is blocked here. Use your keyboard's paste button");
    }
    if (!read) return onNotice('Nothing to paste');
    setChosen(null);
    setIsCaretNew(false);
    replaceText(place, read, read === copied.current.words ? copied.current.source : read);
    const el = typedIn();
    if (el?.dataset.block === place.id) placeCaret(el, place.start + read.length);
  };

  // --------------------------------------------------------------------------- Clicks and the keyboard

  const onClick = useEffectEvent((e: MouseEvent) => {
    if (isHeld() || wasDragged() || (e.target as HTMLElement).closest('button')) return;
    const behind = pictureBehind(e.target, e.clientX, e.clientY);
    const id = pictureAt(e.target) ?? behind;
    if (behind || !textAt(e.target)) setChosen(null);
    if (behind) (document.activeElement as HTMLElement | null)?.blur(); // Typing is over
    if (id) tapPicture(id);
    else setSelected(null);
  });

  /** With the fill panel open, a tap on the page only closes it. */
  const onClickFirst = useEffectEvent((e: MouseEvent) => {
    if (!filling || wasDragged()) return;
    e.stopPropagation();
    setFilling(null);
  });

  const onContextMenu = useEffectEvent((e: PointerEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('textarea, input, button') || (e.pointerType === 'mouse' && target.isContentEditable)) return;
    if (isRawEdit && e.pointerType === 'mouse') return;
    e.preventDefault();
    // With a mouse the right button opens the dial right away
    if (e.pointerType === 'mouse' && !dial.target) {
      openDial({ ...targetAt(target, e.clientX, e.clientY), x: e.clientX, y: e.clientY, isHeld: false });
    }
  });

  /** Typing replaces marked words, like selected ones. They go first, then the browser types. */
  const typeOverChosen = (el: HTMLElement, target: TextTarget, e: InputEvent) => {
    setChosen(null);
    replaceText(target, '', '', `text:${target.id}`);
    placeCaret(el, target.start);
    if (e.inputType.startsWith('delete')) e.preventDefault();
  };

  /** A keyboard that is not on the screen takes over marked words as its own selection. */
  const giveToKeyboard = (e: KeyboardEvent) => {
    const active = document.activeElement as HTMLElement | null;
    if (e.defaultPrevented || !chosen || dial.target || sheet || filling || (active !== document.body && !scrollerRef.current!.contains(active)) || active?.isContentEditable) return;
    if (e.key === 'Escape') return setChosen(null);
    const isEdit = e.ctrlKey || e.metaKey ? /^[cxv]$/i.test(e.key) : !e.altKey && (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete');
    const el = isEdit ? blockElement(chosen.id) : null;
    const range = el && visibleRange(el, chosen.start, chosen.end);
    if (!el || !range) return;
    beginEditing(el, textOffset(el, range.startContainer, range.startOffset), textOffset(el, range.endContainer, range.endOffset));
    setChosen(null);
  };

  const onBeforeInput = useEffectEvent((e: InputEvent) => {
    const el = textAt(e.target);
    if (el && chosen && chosen.id === el.dataset.block && /^(insert|delete)/.test(e.inputType)) typeOverChosen(el, chosen, e);
    if (e.inputType !== 'historyUndo' && e.inputType !== 'historyRedo') return;
    e.preventDefault();
    if (e.inputType === 'historyUndo') editor.undo();
    else editor.redo();
  });

  const onWindowKey = useEffectEvent((e: KeyboardEvent) => {
    // With nothing in focus, the page itself is meant
    if (isMenuKey(e) && document.activeElement === document.body && !isRawEdit && !dial.target) {
      e.preventDefault();
      openDialFromKeyboard(scrollerRef.current!);
    }
    giveToKeyboard(e);
    if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).tagName === 'INPUT') return;
    const key = e.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    e.preventDefault();
    const raw = flushSync(() => (key === 'y' || e.shiftKey ? editor.redo() : editor.undo()));
    if (!(e.target instanceof HTMLTextAreaElement)) return;
    const caret = changeEnd(editor.raw, raw);
    e.target.setSelectionRange(caret, caret);
  });

  useEffect(() => {
    const el = scrollerRef.current!;
    const click = (e: MouseEvent) => onClick(e);
    const clickFirst = (e: MouseEvent) => onClickFirst(e);
    const contextMenu = (e: MouseEvent) => onContextMenu(e as PointerEvent);
    const beforeInput = (e: InputEvent) => onBeforeInput(e);
    const key = (e: KeyboardEvent) => onWindowKey(e);
    el.addEventListener('click', clickFirst, true);
    el.addEventListener('click', click);
    el.addEventListener('contextmenu', contextMenu);
    el.addEventListener('beforeinput', beforeInput);
    window.addEventListener('keydown', key);
    return () => {
      el.removeEventListener('click', clickFirst, true);
      el.removeEventListener('click', click);
      el.removeEventListener('contextmenu', contextMenu);
      el.removeEventListener('beforeinput', beforeInput);
      window.removeEventListener('keydown', key);
    };
  }, []);

  const openDialFromKeyboard = (el: HTMLElement) => {
    const id = pictureAt(el);
    const ref = maskAt(el);
    const text = textAt(el);
    const { left, top, width, height } = el.getBoundingClientRect();
    const center = { x: left + width / 2, y: top + height / 2, isHeld: false, isFromKeyboard: true };
    const caret = window.getSelection();
    const offset = text && caret?.anchorNode && text.contains(caret.anchorNode) ? textOffset(text, caret.anchorNode, caret.anchorOffset) : 0;
    if (id) openDial({ kind: 'picture', id, ...center });
    else if (ref) openDial({ kind: 'mask', ref, ...center });
    else if (text) {
      const focused = focusedTarget(text);
      if (!focused) return;
      openDial({ ...center, ...focused.target, x: focused.x, y: focused.y });
    } else openDial({ kind: 'page', ...center });
    returnFocus.current = { el, offset };
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const id = pictureAt(target);
    const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];

    if (isMenuKey(e) || (maskAt(target) && (e.key === 'Enter' || e.key === ' '))) {
      if (target.closest('textarea, button')) return;
      openDialFromKeyboard(target);
    } else if (id && (e.key === 'Enter' || e.key === ' ')) {
      setSelected(selectedId === id ? null : { id, isInside: false });
    } else if (id && arrow && selectedId === id) {
      nudgePicture(id, arrow[0], arrow[1]);
    } else if (e.key === 'Escape' && selected) {
      setSelected(null);
    } else {
      if (textAt(target)) onKeystroke(e.key);
      return;
    }
    e.preventDefault();
  };

  // Background pointer down emits water ripple
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.mote-text, .picture-box, textarea, input, button')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    onAddRipple({
      id: `rip-bg-${Date.now()}-${Math.random()}`,
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      startTime: performance.now(),
      amplitude: 1.0,
    });
  };

  // -------------------------------------------------------------------------------- Bars and sheets

  const addText = () => {
    const beforeId = placeInView();
    flushSync(() => setSheet(null));
    const el = blockElement(insert(beforeId, NEW_TEXT));
    if (!el) return;
    if (isTouch) {
      beginEditing(el, 0);
      setChosen({ kind: 'text', id: el.dataset.block!, scope: 'paragraph', start: 0, end: NEW_TEXT.length });
    } else beginEditing(el, 0, NEW_TEXT.length);
    el.scrollIntoView({ block: 'center' });
  };

  /** Large words and the title stand at the top of the page. */
  const replaceAndShowTop = (raw: string) => {
    setSheet(null);
    editor.replace(raw);
    scrollerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const changeDescription = (id: string, alt: string) => {
    setSheet(null);
    const block = note.blocks.find((b) => b.id === id);
    if (block) editor.apply([{ type: 'text', id, text: patchPictureLine(block.text, {}, { alt }) }]);
  };

  // ------------------------------------------------------------------------------------------ View

  const variables = {
    ...Object.fromEntries(SWATCHES.map((name) => [`--swatch-${name}`, swatch(name, palette)])),
    ...photos.cssVariables,
    '--page': palette.canvasBg,
    '--keyboard': `${keyboard}px`,
    '--drop-cap-color': palette.mode === 'night' ? '#A2B1C6' : '#996C42',
  } as React.CSSProperties;

  const wantsActions = isTouch && !isRawEdit && !sheet && !filling && !dial.target && (words !== '' || (hasCursor && isCaretNew));
  if (hasActions && !wantsActions) setHasActions(false);

  // Cut, Copy and Paste come after the last tap, so that a third one does not land on them, and what
  // they are for must not be under them
  useEffect(() => {
    if (!wantsActions) return;
    let timer = 0;
    const show = () => {
      stop();
      flushSync(() => setHasActions(true));
      const bar = document.querySelector('.text-actions')?.getBoundingClientRect();
      const selection = window.getSelection();
      const el = chosen && blockElement(chosen.id);
      const range = el ? visibleRange(el, chosen.start, chosen.end) : selection?.rangeCount ? selection.getRangeAt(0) : null;
      const box = range?.getBoundingClientRect();
      const hidden = bar && box?.height ? Math.min(box.bottom - bar.top + ACTIONS_ROOM, box.top - 80) : 0;
      if (hidden > 0) scrollerRef.current?.scrollBy({ top: hidden, behavior: 'smooth' });
    };
    // Nothing may move under a finger that is down again
    const hold = () => clearTimeout(timer);
    const wait = () => {
      clearTimeout(timer);
      timer = window.setTimeout(show, TAP_PAUSE_MS);
    };
    const stop = () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', hold, true);
      window.removeEventListener('pointerup', wait, true);
      window.removeEventListener('pointercancel', wait, true);
    };
    window.addEventListener('pointerdown', hold, true);
    window.addEventListener('pointerup', wait, true);
    window.addEventListener('pointercancel', wait, true);
    wait();
    return stop;
  }, [wantsActions, chosen, keyboard]);

  return (
    <div className="contents" data-filling={filling ? '' : undefined} data-actions={hasActions || undefined} data-theme={isDarkPage(palette) ? 'night' : 'day'} style={variables}>
      <SpatialCanvas
        scrollerRef={scrollerRef}
        contentRef={contentRef}
        parsedDoc={parsedDoc}
        blocks={shown.blocks}
        rawText={editor.raw}
        sheet={textStyles}
        page={page}
        photos={photos}
        palette={palette}
        ripples={ripples}
        isTyping={isTyping}
        isRawEdit={isRawEdit}
        isLoose={isLoose}
        foggedInkMode={foggedInkMode}
        isMeditationActive={isMeditationActive}
        pageSide={pageSide}
        selectedId={selectedId}
        isInside={selected?.isInside ?? false}
        gridGuide={gridGuide}
        onToggleRawEdit={() => {
          setSelected(null);
          setChosen(null);
          setIsRawEdit(!isRawEdit);
        }}
        onChangeRawText={(text) => {
          onKeystroke(text.length > editor.raw.length ? text[text.length - 1] : ' ');
          editor.replace(text, 'raw');
        }}
        onTextChange={(id, text) => {
          setIsCaretNew(false);
          editor.apply([{ type: 'text', id, text }], `text:${id}`);
        }}
        onDone={editor.settle}
        onChoosePicture={(id) => setSheet({ kind: 'picture', use: { to: 'swap', id } })}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
      />

      {(notice ?? hint) && (
        <div key={notice ?? hint} role="status" aria-live="polite" className="mote-notice">
          {notice ?? hint}
        </div>
      )}
      {textDrag && (
        <div aria-live="polite" className="dial-pill drag-pill" style={{ left: Math.min(pageWidth - 90, Math.max(90, textDrag.x)), top: Math.max(8, textDrag.y - 88) }}>
          {textDrag.text}
        </div>
      )}

      {hasActions && <TextActions hasWords={words !== ''} onCut={cut} onCopy={async () => void ((await copy()) && onNotice('Copied'))} onPaste={paste} />}

      <MoteBar
        canUndo={editor.canUndo}
        onUndo={editor.undo}
        onRedo={() => {
          editor.redo();
          onNotice('Redo');
        }}
        onPages={() => setSheet({ kind: 'pages' })}
        onAdd={() => setSheet({ kind: 'add' })}
      />

      {sheet && (
        <PageSheet
          sheet={sheet}
          page={page}
          description={sheet.kind === 'describe' ? (pictureById(sheet.id)?.alt ?? '') : sheet.kind === 'words' ? (maskOf(note, sheet.ref)?.text ?? '') : ''}
          raw={editor.raw}
          blocks={note.blocks}
          onSheet={setSheet}
          onAddPicture={() => setSheet({ kind: 'picture', use: { to: 'add', beforeId: placeInView() } })}
          onAddText={addText}
          onAddShape={(shape) => addShape(placeInView(), shape)}
          onReplace={replaceAndShowTop}
          onChangePage={(key, value) => editor.apply(pagePatch(key, value))}
          onDescribe={changeDescription}
          onWords={(ref, words) => {
            setSheet(null);
            editor.apply([{ type: 'mask', ref, words }]);
          }}
          onFile={(use, file) => applyPicture(use, file, takeFile(file))}
          onAddress={(use, url) => applyPicture(use, null, takeAddress(url))}
        />
      )}

      {filling && filled && (
        <FillPanel
          key={filling.kind === 'page' ? 'page' : filling.kind === 'mask' ? filling.ref : filling.id}
          {...describeFilling()}
          values={filled}
          pictures={notePictures()}
          onPreview={(values) => editor.preview(values && fillOp(filling, values))}
          onCommit={(values) => editor.apply(fillOp(filling, values))}
          onFile={takeFile}
          onAddress={takeAddress}
          onClose={() => setFilling(null)}
        />
      )}

      {dial.target && dial.menu && (
        <Dial
          key={`${dial.target.x},${dial.target.y}`}
          x={dial.target.x}
          y={dial.target.y}
          isHeld={dial.target.isHeld}
          isFromKeyboard={dial.target.isFromKeyboard ?? false}
          menu={dial.menu}
          onPick={pickOnDial}
          onLive={dial.live}
          onLiveEnd={dial.liveEnd}
          onSpacing={dial.spacing}
          onSpacingEnd={(distance, isDone) => {
            dial.spacingEnd(distance, isDone);
            keepChosen();
          }}
          onClose={keepChosen}
        />
      )}
    </div>
  );
};
