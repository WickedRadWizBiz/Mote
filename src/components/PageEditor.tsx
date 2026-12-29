/**
 * Working on a page with one hand: hold for the dial, tap to type or select, drag pictures and
 * selected text, fill things, and the sheets behind the bottom bar. SpatialCanvas draws the result.
 */

import React, { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { DialCommand, capital, dragSpacing, setTextFills, shiftAlign, spacingFor, textFills } from '../utils/dialMenus';
import { patchPictureLine } from '../utils/directives';
import { textOffset, visibleRange } from '../utils/editableText';
import { vibrate } from '../utils/haptics';
import { parseMoteMarkdown } from '../utils/markdownParser';
import { changeEnd } from '../utils/noteHistory';
import { patchAttrs } from '../utils/attrs';
import { NoteOp, freePlace, joinNote, pageAttrs, sectionOf, sectionsOf } from '../utils/noteModel';
import { PAGE, PAGE_GRID, columnsPerPage, freePlaceOnPage, pageRect, textWidth } from '../utils/pageFlow';
import { COLUMNS, GAP, Place, ROW } from '../utils/pageGrid';
import { savePhoto } from '../utils/photoStore';
import { MASK_NAMES, newShape, paperPlace, pickPage, placePatch, readPage, shapePlace, snapPatch } from '../utils/pictureMenus';
import { Picture, ShapeName, readPicture } from '../utils/pictures';
import { RippleSource } from '../utils/rippleMath';
import { SolarPalette } from '../utils/solarMath';
import { SWATCHES, isDarkPage, styleSheet, swatch } from '../utils/styles';
import { NoteEditor } from '../utils/useNote';
import { usePhotos } from '../utils/usePhotos';
import { Dial } from './Dial';
import { beginEditing } from './EditableParagraph';
import { FillPanel, FillSubject } from './FillPanel';
import { MoteBar } from './MoteBar';
import { InsertPlace, PageSheet, PictureUse, Sheet } from './PageSheet';
import { SpatialCanvas } from './SpatialCanvas';
import { TurnButtons } from './TurnButtons';
import { Spot, scrollWhenSettled, spotAt, textAfter } from './pagePlaces';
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
import { supportsFlow } from './supportsFlow';
import { useCaretPage } from './useCaretPage';
import { useHints } from './useHints';
import { HoldPress, useHold } from './useHold';
import { useKeyboardInset } from './useKeyboardInset';
import { DialTarget, usePageDial } from './usePageDial';
import { usePages } from './usePages';
import { GridGuide, anchorIdOf, guideAt, measureAnchors, usePictureDrag } from './usePictureDrag';
import { usePullDown } from './usePullDown';
import { TextDrag, useTextDrag } from './useTextDrag';
import { useTextTaps } from './useTextTaps';

const DOUBLE_TAP_MS = 350;
const GUIDE_MS = 1200;
const PANEL_ROOM = 24;
const NARROW_PX = 480;
const NARROW_COLUMN_PX = 300;
const NARROW_PAPER_PX = 200;
const PANEL_PX = 420; // The fill panel, over fixed pages
const MEDITATION_PX = 190; // Its words stand above the page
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
  const [filling, setFilling] = useState<PageTarget | null>(null);
  const [gridGuide, setGridGuide] = useState<GridGuide | null>(null);
  const [pageWidth, setPageWidth] = useState(0);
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
  const sections = useMemo(() => sectionsOf(shown), [shown]);
  const isFixed = page.fixed && !isRawEdit && supportsFlow();

  // Justified text falls apart in narrow lines, beside a picture or in columns on a phone
  const hasBeside = useMemo(() => shown.blocks.some((b) => b.kind === 'picture' && isBeside(readPicture(b.text)!)), [shown]);
  const columnWidth = pageWidth / (page.columns === '3' ? 3 : page.columns === '1' ? 1 : 2);
  const hasNarrowPaper = sections.some(({ attrs }) => {
    const { columns } = readPage(attrs);
    return textWidth(columnsPerPage(columns) - 1, columns) < NARROW_PAPER_PX;
  });
  const isLoose = isFixed ? hasNarrowPaper : pageWidth > 0 && ((hasBeside && pageWidth < NARROW_PX) || (page.columns !== '1' && columnWidth < NARROW_COLUMN_PX));
  const textStyles = useMemo(() => styleSheet(parsedDoc.styleLines, isLoose, isFixed), [parsedDoc.styleLines, isLoose, isFixed]);
  const savedStyles = useMemo(() => styleSheet(saved.styleLines, isLoose, isFixed), [saved, isLoose, isFixed]);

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

  const pages = usePages(scrollerRef, { isFixed, sections: sections.length, session: editor.session, headRoom: isMeditationActive ? MEDITATION_PX : 0 });
  /** Columns and fills are those of a section, grid lines those of the note. */
  const pageOf = (section: number) => ({ ...readPage(pageAttrs(parsedDoc.pageLines, section)), guides: page.guides });
  const currentSection = Math.max(0, pages.starts.filter((start) => start <= pages.current).length - 1);
  useCaretPage(contentRef, isFixed ? pages : null, keyboard);
  useEffect(() => {
    if (page.fixed && !supportsFlow()) onNotice("This browser can't show pages yet");
  }, [page.fixed, editor.session]);

  // Once the Pages sheet no longer covers the page
  const hadSheet = useRef(false);
  useEffect(() => {
    if (hadSheet.current && !sheet && isFixed && pages.total > 1) showHint('swipe');
    hadSheet.current = sheet !== null;
  }, [sheet]);

  const pageSide = pageWidth < 640 ? 24 : Math.max(48, (pageWidth - 672) / 2);

  const pictureById = (id: string) => {
    const block = note.blocks.find((b) => b.id === id);
    return block ? readPicture(block.text) : null;
  };
  const patchPicture = (id: string, patch: Extract<NoteOp, { type: 'blockAttrs' }>['patch']) => editor.apply([{ type: 'blockAttrs', id, patch }]);

  /** Where something new goes: before the first paragraph whose middle is below this height, and its pictures. */
  const placeAt = (clientX: number, clientY: number): InsertPlace => {
    const spot = isFixed && spotAt(contentRef.current, clientX, clientY);
    if (spot) return { beforeId: null, spot };
    const top = clientY - contentRef.current!.getBoundingClientRect().top;
    return { beforeId: freePlace(note, measureAnchors(contentRef.current!).find((a) => (a.top + a.bottom) / 2 > top)?.id ?? null) };
  };
  /** In the middle of what is seen, or of the first page in view. */
  const placeInView = (): InsertPlace => {
    const paper = isFixed && contentRef.current?.querySelector(`[data-paper="${pages.current}"]`)?.getBoundingClientRect();
    return placeAt(paper ? paper.left + paper.width / 2 : pageWidth / 2, window.innerHeight * 0.45);
  };

  /** Applies a change right away and returns the id of the block it added. */
  const insert = (beforeId: string | null, source: string, section?: number): string | undefined => {
    let next = editor.latest().note;
    const known = new Set(next.blocks.map((b) => b.id));
    flushSync(() => {
      next = editor.apply([{ type: 'insert', beforeId, source, section }]);
    });
    return next.blocks.find((b) => !known.has(b.id))?.id;
  };
  const blockElement = (id: string | undefined) => contentRef.current?.querySelector<HTMLElement>(`[data-block="${id}"]`) ?? null;

  // -------------------------------------------------------------------------------------- Pictures

  const columnWidthNow = () => contentRef.current?.querySelector('.mote-text')?.getClientRects()[0]?.width ?? pageWidth - 2 * pageSide;

  /** The place for something new on a fixed page: around the thumb, but over no other picture. */
  const paperSpot = ({ section, page: at, y }: Spot, place: Omit<Place, 'down'>, canShrink = false): Place => {
    const others = sections[section].blocks.flatMap((block) => (block.kind === 'picture' ? [readPicture(block.text)!] : [])).filter((other) => other.page === at);
    const taken = others.map((other) => pageRect({ ...other, rows: other.rows ?? 10 }));
    return { ...freePlaceOnPage({ ...place, row: y / PAGE.row + 1 - place.rows / 2 }, taken, canShrink), down: 0, page: at };
  };

  const insertPicture = ({ beforeId, spot }: InsertPlace, line: string) => {
    const id = insert(beforeId, line, spot?.section);
    if (!id) return;
    setSelected({ id, isInside: false });
    if (spot) return showHint('edge');
    blockElement(id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  /** Loading takes a moment, and another note may be open by then. */
  const isStillOpen = (since: number) => {
    if (editor.latest().session === since) return true;
    onNotice('Picture not added: another note is open');
    return false;
  };

  const addPicture = async (at: InsertPlace, url: string, src: string) => {
    const { session: since } = editor.latest();
    const { width, height } = await loadSize(src);
    if (!isStillOpen(since)) return;
    const isTall = at.spot !== undefined && height > width; // On a page of its own size it would fill all of it
    const span = isTall ? COLUMNS / 2 : COLUMNS;
    const room = at.spot ? pageRect({ col: 1, span, rows: 1, row: 1 }).width : columnWidthNow();
    const rows = Math.min(at.spot ? 20 : 24, Math.max(4, Math.round((room * height) / width / ROW)));
    const place = { col: COLUMNS + 1 - span, span, rows };
    const patch = placePatch(at.spot ? paperSpot(at.spot, place, true) : { ...place, down: 0 });
    insertPicture(at, patchPictureLine('![Picture](new)', patch, { url }));
  };

  const addShape = (at: InsertPlace, shape: ShapeName) => {
    setSheet(null);
    if (at.spot) return insertPicture(at, newShape(shape, PAGE_GRID, paperSpot(at.spot, shapePlace(shape, PAGE_GRID))));
    insertPicture(at, newShape(shape, { width: columnWidthNow(), gap: GAP, row: ROW }));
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
    await addPicture(use.at, url, src);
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
    const choice = pictureChoiceOf(note, contentRef.current, id);
    if (choice?.paper) return nudgeOnPaper(paperPlace({ ...choice, paper: choice.paper }), id, dx, dy);
    const rows = picture.rows ?? Math.round((blockElement(id)?.offsetHeight ?? 240) / ROW);
    const col = Math.min(COLUMNS + 1 - picture.span, Math.max(1, picture.col + dx));
    const down = anchorIdOf(note, id) ? Math.max(0, picture.down + dy) : 0;
    patchPicture(id, placePatch({ col, span: picture.span, rows, down }));
  };

  /** On fixed pages, going on past the side of a page leads to the next one of its section. */
  const nudgeOnPaper = (place: ReturnType<typeof paperPlace>, id: string, dx: number, dy: number) => {
    const section = sectionOf(note, id);
    const last = COLUMNS + 1 - place.span;
    const [col, row] = [place.col + dx, place.row + dy];
    const by = col < 1 ? -1 : col > last ? 1 : 0;
    const to = place.page! + by;
    const isTurned = by !== 0 && to >= 1 && to <= pages.layouts[section].pages;
    const at = isTurned ? { page: to, col: by > 0 ? 1 : last } : { col: Math.min(last, Math.max(1, col)) };
    const next = { ...place, ...at, row: Math.min(PAGE.height / ROW + 1 - place.rows, Math.max(1, row)) };
    flushSync(() => patchPicture(id, placePatch(next)));
    // A picture from a column is another element now
    contentRef.current?.querySelector<HTMLElement>(`[data-picture="${id}"]`)?.focus({ preventScroll: true });
    if (isTurned) pages.goTo(pages.starts[section] + to - 1);
  };

  // ------------------------------------------------------------------------------------------ Fill

  const fillsOf = (target: PageTarget): string[] | null => {
    if (target.kind === 'page') return readPage(pageAttrs(saved.pageLines, target.spot?.section)).fills;
    if (target.kind === 'picture') return pictureById(target.id)?.fills ?? null;
    if (target.kind === 'mask') return maskOf(note, target.ref)?.fills ?? null;
    const choice = textChoiceOf(note, savedStyles, target);
    return choice && textFills(choice);
  };

  const fillOp = (target: PageTarget, values: string[]): NoteOp[] => {
    if (target.kind === 'page') return [{ type: 'pageAttrs', section: target.spot?.section ?? 0, patch: { fill: values } }];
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
    const panel = document.querySelector<HTMLElement>('.fill-panel'); // Still sliding in, so only its layout says where it ends up
    const box = (filling.kind === 'mask' ? contentRef.current?.querySelector(`[data-mask="${filling.ref}"]`) : blockElement(filling.id))?.getBoundingClientRect();
    const hidden = panel && box ? Math.min(box.bottom - panel.offsetTop + PANEL_ROOM, box.top - 80) : 0;
    if (hidden > 0) return scrollWhenSettled(scrollerRef.current, hidden);
  }, [filling]);

  // ------------------------------------------------------------------------------------------ Dial

  const runCommand = (command: DialCommand, target: DialTarget) => {
    if (command === 'fill') return setFilling(target);
    if (command === 'add-picture') return setSheet({ kind: 'picture', use: { to: 'add', at: placeAt(target.x, target.y) } });
    if (command.startsWith('add-')) return addShape(placeAt(target.x, target.y), command.slice(4) as ShapeName);
    if (target.kind === 'mask' && command === 'words') setSheet({ kind: 'words', ref: target.ref });
    if (target.kind !== 'picture') return;
    if (command === 'inside') goInside(target.id);
    if (command === 'snap') toggleSnap(target.id);
    if (command === 'describe') setSheet({ kind: 'describe', id: target.id });
    if (command === 'from-phone') setSheet({ kind: 'picture', use: { to: 'swap', id: target.id } });
    if (command === 'from-address') setSheet({ kind: 'picture', use: { to: 'swap', id: target.id }, startsWithAddress: true });
  };

  const dial = usePageDial({ editor, sheet: textStyles, savedSheet: savedStyles, pageOf, content: contentRef, onCommand: runCommand });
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
    if (id) return { kind: 'picture', id };
    const spot = isFixed ? spotAt(contentRef.current, x, y) : null;
    return spot ? { kind: 'page', spot } : { kind: 'page' };
  };

  const openDial = (target: DialTarget) => {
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

  const canHold = ({ x, y, target }: HoldPress) => {
    if (isRawEdit || filling || target.closest('button, input, textarea, [data-no-hold]')) return false;
    const text = textAt(target);
    // While typing, a hold is the phone's own: select, copy, paste
    return !text?.isContentEditable || selectionAt(text, x, y) !== null || pictureBehind(target, x, y) !== null;
  };

  const isHeld = useHold(scrollerRef, {
    canHold,
    onHold: ({ x, y, target }) => openDial({ ...targetAt(target, x, y), x, y, isHeld: true }),
  });

  useTextTaps(scrollerRef, {
    isHeld,
    isPicture: (e) => pictureBehind(e.target, e.clientX, e.clientY) !== null,
    onStep: (step) => {
      setChosen(null);
      showHint(step === 'paragraph' ? null : step);
    },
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
    onTurn: (by) => pages.goTo(Math.min(pages.total - 1, Math.max(0, pages.current + by * pages.fit.perView))),
    onDragging: pages.hold,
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

  // --------------------------------------------------------------------------- Clicks and the keyboard

  const onClick = useEffectEvent((e: MouseEvent) => {
    if (isHeld() || wasDragged() || (e.target as HTMLElement).closest('button')) return;
    const behind = pictureBehind(e.target, e.clientX, e.clientY);
    const id = pictureAt(e.target) ?? behind;
    if (behind || !textAt(e.target)) setChosen(null);
    if (behind) (document.activeElement as HTMLElement | null)?.blur(); // Typing is over
    if (id) return tapPicture(id);
    setSelected(null);
    const spot = isFixed && !textAt(e.target) && !maskAt(e.target) ? spotAt(contentRef.current, e.clientX, e.clientY) : null;
    if (spot && (e.target as HTMLElement).closest('[data-paper]') && sections[spot.section].blocks.length === 0) writeAt({ beforeId: null, spot });
  });

  /** With the fill panel open, a tap on the page only closes it. */
  const onClickFirst = useEffectEvent((e: MouseEvent) => {
    if (!filling || wasDragged()) return;
    e.stopPropagation();
    setFilling(null);
  });

  const onContextMenu = useEffectEvent((e: PointerEvent) => {
    const target = e.target as HTMLElement;
    if (target.isContentEditable || target.closest('textarea, input, button')) return;
    if (isRawEdit && e.pointerType === 'mouse') return;
    e.preventDefault();
    // With a mouse the right button opens the dial right away
    if (e.pointerType === 'mouse' && !dial.target) {
      openDial({ ...targetAt(target, e.clientX, e.clientY), x: e.clientX, y: e.clientY, isHeld: false });
    }
  });

  const onBeforeInput = useEffectEvent((e: InputEvent) => {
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
    const turn = { PageUp: -1, ArrowLeft: -1, PageDown: 1, ArrowRight: 1, Home: -Infinity, End: Infinity }[e.key];
    const isOnPage = document.activeElement === document.body || document.activeElement === scrollerRef.current;
    if (isFixed && turn && isOnPage && !sheet && !dial.target && !(e.ctrlKey || e.metaKey || e.altKey)) {
      e.preventDefault();
      turnPage(turn);
    }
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
    } else openDial({ kind: 'page', spot: placeInView().spot, ...center });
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

  /** New text, ready to be typed over. */
  const writeAt = ({ beforeId, spot }: InsertPlace) => {
    const before = spot ? textAfter(contentRef.current, spot) : beforeId;
    const el = blockElement(insert(before, NEW_TEXT, spot?.section));
    if (!el) return;
    beginEditing(el, 0, NEW_TEXT.length);
    if (!spot) el.scrollIntoView({ block: 'center' });
  };
  const addText = () => {
    const at = placeInView();
    flushSync(() => setSheet(null));
    writeAt(at);
  };

  const turnPage = (by: number) => pages.goTo(Math.min(pages.total - 1, Math.max(0, pages.current + by * pages.fit.perView)));

  /** An empty page after the section in view, which looks the same. */
  const addPage = () => {
    const { attrs } = sections[currentSection];
    const { columns } = readPage(attrs);
    const own = patchAttrs(attrs, { fixed: null, guides: null, layout: null, text: null, numbers: null, running: null, columns });
    const next = pages.starts[currentSection] + pages.layouts[currentSection].pages;
    flushSync(() => {
      setSheet(null);
      editor.apply([{ type: 'addSection', after: currentSection, attrs: own }]);
    });
    pages.goTo(next);
    onNotice(`Page ${next + 1} added`);
  };

  /** The section in view goes on where the one before it ends. Its pictures stay on the pages they are on. */
  const joinPages = () => {
    const before = pages.layouts[currentSection - 1].pages;
    const moved = sections[currentSection].blocks.flatMap((block): NoteOp[] => {
      const at = block.kind === 'picture' ? readPicture(block.text)!.page : null;
      return at === null ? [] : [{ type: 'blockAttrs', id: block.id, patch: { page: String(at + before) } }];
    });
    editor.apply([...moved, { type: 'joinSection', section: currentSection }]);
  };

  /**
   * Turns fixed pages on or off. On pages of one column, pictures that had text beside them get their
   * place where their paragraph starts. In narrower columns they stand between the paragraphs.
   */
  const setFixed = (isOn: boolean) => {
    if (isOn && !supportsFlow()) return onNotice("This browser can't show pages yet");
    const besides = !isOn || page.columns !== '1' ? [] : note.blocks.flatMap(({ id, text, kind }) => {
      const picture = kind === 'picture' ? readPicture(text) : null;
      const anchorId = anchorIdOf(note, id);
      const frame = blockElement(id)?.querySelector('.picture-frame')?.getBoundingClientRect();
      return picture && anchorId && frame && picture.page === null && isBeside(picture) ? [{ id, picture, anchorId, shape: frame.height / frame.width }] : [];
    });
    const turn: NoteOp = { type: 'pageAttrs', section: 0, patch: { fixed: isOn ? true : null } };
    const placed: { spot: Spot; place: Place; op: NoteOp }[] = [];
    besides.forEach(({ id, picture, anchorId, shape }, i) => {
      // Those that have no place yet may not take room from the text
      const waiting = besides.slice(i).map((other): NoteOp => ({ type: 'blockAttrs', id: other.id, patch: { page: '1', under: true } }));
      flushSync(() => editor.preview([turn, ...placed.map(({ op }) => op), ...waiting]));
      const start = blockElement(anchorId)?.getClientRects()[0];
      const spot = start && spotAt(contentRef.current, start.left + start.width / 2, start.top + 1);
      if (!spot) return;
      const { col, span, down } = picture;
      const height = (pageRect({ col, span, rows: 1, row: 1 }).width * shape) / ROW;
      const rows = picture.round === 'full' ? Math.round(height * 100) / 100 : Math.max(2, Math.round(height));
      const row = Math.round(spot.y / ROW + 1 + down);
      const taken = placed.filter((other) => other.spot.index === spot.index).map((other) => pageRect({ ...other.place, row: other.place.row! }));
      const place = { ...freePlaceOnPage({ col, span, row, rows }, taken, false), page: spot.page, down };
      // down stays as it is, for the way back
      placed.push({ spot, place, op: { type: 'blockAttrs', id, patch: { ...placePatch(place), down: down ? String(down) : null } } });
    });
    editor.apply([turn, ...placed.map(({ op }) => op)]);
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

  return (
    <div className="contents" data-filling={filling ? '' : undefined} data-theme={isDarkPage(palette) ? 'night' : 'day'} style={variables}>
      <SpatialCanvas
        scrollerRef={scrollerRef}
        contentRef={contentRef}
        parsedDoc={parsedDoc}
        blocks={shown.blocks}
        rawText={editor.raw}
        sheet={textStyles}
        page={page}
        pages={isFixed ? pages : null}
        sections={sections}
        room={Math.max(keyboard, filling ? PANEL_PX : 0)}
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
        onTextChange={(id, text) => editor.apply([{ type: 'text', id, text }], `text:${id}`)}
        onDone={editor.settle}
        onChoosePicture={(id) => setSheet({ kind: 'picture', use: { to: 'swap', id } })}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
      />

      {isFixed && <TurnButtons pages={pages} onTurn={turnPage} />}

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

      <MoteBar
        canUndo={editor.canUndo}
        onUndo={editor.undo}
        onRedo={() => {
          editor.redo();
          onNotice('Redo');
        }}
        pageCount={isFixed ? { current: pages.current + 1, total: pages.total } : null}
        onPages={() => setSheet({ kind: 'pages' })}
        onAdd={() => setSheet({ kind: 'add' })}
      />

      {sheet && (
        <PageSheet
          sheet={sheet}
          page={isFixed ? pageOf(currentSection) : page}
          fixed={
            isFixed
              ? { content: contentRef, current: pages.current, total: pages.total, sections: sections.length, section: currentSection, version: `${shownRaw}/${pages.total}/${palette.canvasBg}` }
              : null
          }
          description={sheet.kind === 'describe' ? (pictureById(sheet.id)?.alt ?? '') : sheet.kind === 'words' ? (maskOf(note, sheet.ref)?.text ?? '') : ''}
          raw={editor.raw}
          blocks={note.blocks}
          onSheet={setSheet}
          onAddPicture={() => setSheet({ kind: 'picture', use: { to: 'add', at: placeInView() } })}
          onAddText={addText}
          onAddShape={(shape) => addShape(placeInView(), shape)}
          onReplace={replaceAndShowTop}
          onChangePage={(key, value) => editor.apply(pickPage(key, value, isFixed ? currentSection : 0).ops ?? [])}
          onFixed={setFixed}
          onGoTo={(to) => {
            setSheet(null);
            pages.goTo(to);
          }}
          onAddPage={addPage}
          onJoinPages={joinPages}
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
