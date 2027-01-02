/**
 * Working on a page with one hand: hold for the dial, tap to type or select, drag pictures and
 * selected text, fill things, and the sheets behind the bottom bar. SpatialCanvas draws the result.
 */

import React, { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { AnglePart, DialCommand, capital, dragSpacing, hasAngleParts, setTextFills, shiftAlign, spacingFor, textAngle, textFills, turnText } from '../utils/dialMenus';
import { patchPictureLine } from '../utils/directives';
import { readParagraphText, rewriteParagraph, sourceOffset, textOffset, textRange, visibleOffset, visibleRange } from '../utils/editableText';
import { hasCover, noteTitle } from '../utils/folios';
import { turnedRect } from '../utils/angles';
import { LayoutName, NEW_TEXT, Shapes, applyLayout, layoutHead, layoutLabel, layoutOf, needsPicture } from '../utils/layouts';
import { autoArrange, chooseFor, keepChanges, switchAuto } from '../utils/autoLayout';
import { vibrate } from '../utils/haptics';
import { copyWords, readWords } from '../utils/clipboard';
import { parseMoteMarkdown } from '../utils/markdownParser';
import { changeEnd } from '../utils/noteHistory';
import { patchAttrs } from '../utils/attrs';
import { Note, NoteOp, applyOp, freePlace, isEmptyText, joinNote, pageAttrs, sectionOf, sectionsOf, textBefore } from '../utils/noteModel';
import { PAGE, PAGE_GRID, freePlaceOnPage, pageRect } from '../utils/pageFlow';
import { COLUMNS, GAP, Place, ROW } from '../utils/pageGrid';
import { lineBeforeTurn, rememberTurn } from '../utils/pageTurns';
import { getPhoto, savePhoto } from '../utils/photoStore';
import { MASK_NAMES, newShape, paperPlace, pickPage, pictureAngle, pictureParts, placePatch, readPage, shapePlace, snapPatch, turnPicture } from '../utils/pictureMenus';
import { PAST_GRID, Picture, ShapeName, photoId, readPicture } from '../utils/pictures';
import { copyRange, insertAt, plainText, removeRange, visibleAt } from '../utils/richText';
import { RippleSource } from '../utils/rippleMath';
import { SolarPalette, getAtmosphericPalette } from '../utils/solarMath';
import { isDarkPage, styleSheet } from '../utils/styles';
import { NoteEditor } from '../utils/useNote';
import { usePhotos } from '../utils/usePhotos';
import { AngleStrip } from './AngleStrip';
import { Dial } from './Dial';
import { beginEditing, endEditing, selectText } from './EditableParagraph';
import { FillPanel, FillSubject } from './FillPanel';
import { MoteBar } from './MoteBar';
import { InsertPlace, PageSheet, PictureUse, Sheet } from './PageSheet';
import { Notice } from './Notice';
import { pagesLabel } from './PagesSheet';
import { PrintPages } from './PrintPages';
import { SpatialCanvas } from './SpatialCanvas';
import { TextActions } from './TextActions';
import { TurnButtons } from './TurnButtons';
import { caretBox, typedIn } from './caret';
import { pageTheme, pageVariables } from './pageVariables';
import { Spot, isBelowText, scrollWhenSettled, spotAt, textAfter } from './pagePlaces';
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
import { straightBox, textBox } from './turnedText';
import { useAutoArrange } from './useAutoArrange';
import { TAP_PAUSE_MS, useHints } from './useHints';
import { HoldPress, useHold } from './useHold';
import { useKeyboardInset } from './useKeyboardInset';
import { DialTarget, usePageDial } from './usePageDial';
import { usePages } from './usePages';
import { GridGuide, anchorIdOf, guideAt, measureAnchors, usePictureDrag } from './usePictureDrag';
import { usePrint } from './usePrint';
import { usePullDown } from './usePullDown';
import { DragPill, TextDrag, useTextDrag } from './useTextDrag';
import { useTextTaps } from './useTextTaps';
import { useTouchText } from './useTouchText';
import { useTypingView } from './useTypingView';

const DOUBLE_TAP_MS = 350;
const GUIDE_MS = 1200;
const PANEL_ROOM = 24;
const ACTIONS_ROOM = 68; // A hint may stand above Cut, Copy and Paste
const TYPING_ROOM = 8;
const PANEL_PX = 420; // The fill panel, over fixed pages
const STRIP_PX = 190; // The angle strip
const MEDITATION_PX = 190; // Its words stand above the page
const SETTLE_MS = 600;

const isMenuKey = (e: { key: string; shiftKey: boolean }) => e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey);

/** What the angle strip turns. */
interface Angling {
  target: TextTarget | { kind: 'picture'; id: string };
  part: AnglePart;
}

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
  printRequest: number; // Counts how often the menu asked to print
}

const isBeside = (picture: Picture) => picture.layer === 'text' && picture.wrap !== 'jump';

const SHAPES_MS = 500;
const LEAST_ROOM = 6; // Rows

function loadSize(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth || 300, height: image.naturalHeight || 200 });
    image.onerror = () => reject(new Error('No picture there'));
    image.src = src;
  });
}

export const PageEditor: React.FC<PageEditorProps> = ({
  editor: base,
  palette,
  ripples,
  isTyping,
  onKeystroke,
  foggedInkMode,
  isMeditationActive,
  onAddRipple,
  notice,
  onNotice,
  printRequest,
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
  const [angling, setAngling] = useState<Angling | null>(null);
  const [turnPill, setTurnPill] = useState<DragPill | null>(null);
  const [gridGuide, setGridGuide] = useState<GridGuide | null>(null);
  const [pageWidth, setPageWidth] = useState(0);
  const [isTopShown, setIsTopShown] = useState(false); // On a phone held sideways, where it is put away
  const copied = useRef({ words: '', source: '' }); // Keeps the formatting for pasting inside Mote
  const lastTap = useRef({ id: '', count: 0, at: 0 });
  const [keepsDark, setKeepsDark] = useState(false); // Prints dark pages dark
  const goal = useRef<{ section: number; at: number } | null>(null); // Where the view goes once the pages are laid out again
  const guideTimer = useRef(0);
  const { hint, show: showHint } = useHints();
  const keyboard = useKeyboardInset();

  // ------------------------------------------------------------------------------------- The note

  // What is arranged by hand stays like that in a note that arranges itself
  const editor: NoteEditor = {
    ...base,
    apply: (ops, group) => base.apply(keepChanges(base.latest().note, ops), group),
    undo: () => settled(base.undo()),
    redo: () => settled(base.redo()),
  };
  const settled = (raw: string) => {
    auto.settle(raw);
    return raw;
  };
  const { shown, note } = editor;
  const shownRaw = useMemo(() => joinNote(shown), [shown]);
  const parsedDoc = useMemo(() => parseMoteMarkdown(shownRaw), [shownRaw]);
  const saved = useMemo(() => parseMoteMarkdown(editor.raw), [editor.raw]);
  const photos = usePhotos(shownRaw);
  const page = readPage(pageAttrs(parsedDoc.pageLines));
  const sections = useMemo(() => sectionsOf(shown), [shown]);
  const isFixed = page.fixed && !isRawEdit && supportsFlow();
  const isAuto = page.auto && page.fixed && supportsFlow();

  // Justified text falls apart in narrow lines, in columns or beside a picture
  const hasBeside = useMemo(() => shown.blocks.some((b) => b.kind === 'picture' && isBeside(readPicture(b.text)!)), [shown]);
  const isLoose = !isFixed && (hasBeside || page.columns !== '1');
  const sheetsOf = (styleLines: typeof saved.styleLines) => ({ full: styleSheet(styleLines, isLoose, isFixed), loose: styleSheet(styleLines, true, isFixed) });
  const textStyles = useMemo(() => sheetsOf(parsedDoc.styleLines), [parsedDoc.styleLines, isLoose, isFixed]);
  const savedStyles = useMemo(() => sheetsOf(saved.styleLines), [saved, isLoose, isFixed]);

  // Whatever was open belongs to the note it was opened in
  const [session, setSession] = useState(editor.session);
  if (session !== editor.session) {
    setSession(editor.session);
    setSheet(null);
    setSelected(null);
    setChosen(null);
    setFilling(null);
    setAngling(null);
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

  const pages = usePages(scrollerRef, { isFixed, sections: sections.length, session: editor.session, headRoom: isMeditationActive ? MEDITATION_PX : 0, hasCover: hasCover(sections[0].attrs) });
  /** Columns and fills are those of a section, grid lines those of the note. */
  const pageOf = (section: number) => ({ ...readPage(pageAttrs(parsedDoc.pageLines, section)), guides: page.guides });
  const pagesOf = (section: number): [number, number] => [pages.starts[section] + 1, pages.starts[section] + pages.layouts[section].pages];
  const currentSection = Math.max(0, pages.starts.filter((start) => start <= pages.active).length - 1);
  // On fixed pages it depends on the section, and in one column on the pictures around each paragraph
  const looseIds = useMemo(() => {
    if (!isFixed) return new Set<string>();
    return new Set(sections.flatMap(({ attrs, blocks }, i) => (readPage(attrs).columns !== '1' ? blocks.map(({ id }) => id) : pages.layouts[i].beside)));
  }, [isFixed, sections, JSON.stringify(pages.layouts.map(({ beside }) => beside))]);
  const sheetOf = (id: string) => (looseIds.has(id) ? textStyles.loose : textStyles.full);
  const savedSheetOf = (id: string) => (looseIds.has(id) ? savedStyles.loose : savedStyles.full);
  // Pages before it may still be added while the lines settle
  useLayoutEffect(() => {
    if (!goal.current || !isFixed) return;
    if (performance.now() - goal.current.at > SETTLE_MS) goal.current = null;
    else pages.goTo(pages.starts[goal.current.section] ?? 0, true);
  }, [isFixed, pages.starts.join()]);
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
  /** In the middle of what is seen, or of the active page. */
  const placeInView = (): InsertPlace => {
    const paper = isFixed && contentRef.current?.querySelector(`[data-paper="${pages.active}"]`)?.getBoundingClientRect();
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

  const columnWidthNow = () => [...(contentRef.current?.querySelectorAll<HTMLElement>('.mote-text') ?? [])].map((el) => textBox(el).getClientRects()[0]?.width)[0] ?? pageWidth - 2 * pageSide;

  /** The place for something new on a fixed page: around the thumb, but over no other picture. */
  const paperSpot = ({ section, page: at, y }: Spot, place: Omit<Place, 'down'>, canShrink = false): Place => {
    const others = sections[section].blocks.flatMap((block) => (block.kind === 'picture' ? [readPicture(block.text)!] : [])).filter((other) => other.page === at);
    const taken = others.map((other) => turnedRect(pageRect({ ...other, rows: other.rows ?? 10 }), other.turn));
    return { ...freePlaceOnPage({ ...place, row: y / PAGE.row + 1 - place.rows / 2 }, taken, canShrink), down: 0, page: at };
  };

  /** Where the words of a page stand low, a picture goes above them and leaves their lines alone. */
  const roomAboveWords = ({ section, page: at }: Spot, place: Omit<Place, 'down'>): Place | null => {
    const room = at === 1 ? pages.layouts[section].free : undefined;
    const rows = room ? Math.min(place.rows, Math.floor(room.height / PAGE.row) - 1) : 0;
    if (!room || rows < LEAST_ROOM) return null;
    return { ...place, rows, row: Math.ceil(room.y / PAGE.row) + Math.ceil((room.height / PAGE.row - rows) / 2), down: 0, page: at };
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

  /** In a note that arranges itself, pictures only go to the words they were put next to. The rest follows. */
  const dropPictures = async (at: InsertPlace, urls: string[], isDropped = false) => {
    const { session: since } = editor.latest();
    const sources = urls.map((url) => patchPictureLine('![Picture](new)', {}, { url }));
    const shapes = await loadShapes(urls);
    if (!isStillOpen(since)) return;
    const now = editor.latest().note;
    const section = at.spot?.section;
    const own = section === undefined ? undefined : sectionsOf(now)[section];
    // Between long text it stands by the words in view. Elsewhere one comes after the other
    const isInText = own !== undefined && ['story', 'opener'].includes(layoutOf(own.attrs) ?? '');
    const isAwaited = own !== undefined && needsPicture(own.attrs, own.blocks);
    const beforeId = isAwaited ? (own.blocks[0]?.id ?? null) : isInText || isDropped ? freePlace(now, textAfter(contentRef.current, at.spot!)) : null;
    const known = new Set(now.blocks.map(({ id }) => id));
    const isTypingNow = typedIn() !== null; // Then the pages wait until that is over
    const next = editor.change((old) => {
      const filled = sources.reduce((rest, source) => applyOp(rest, { type: 'insert', beforeId, source, section }), old);
      if (isTypingNow) return filled;
      const arranged = autoArrange(filled, shapes);
      const added = arranged.blocks.find(({ id }) => !known.has(id));
      setSelected(added && urls.length === 1 ? { id: added.id, isInside: false } : null);
      if (added) goal.current = { section: sectionOf(arranged, added.id), at: performance.now() };
      return arranged;
    });
    if (!isTypingNow) auto.settle(joinNote(next));
  };

  const addPicture = async (at: InsertPlace, url: string, src: string) => {
    if (isAuto) return dropPictures(at, [url]);
    // A layout that waits for a picture has a place for it
    const own = at.spot && sectionsOf(editor.latest().note)[at.spot.section];
    if (own && needsPicture(own.attrs, own.blocks)) return fillSlot(at.spot!.section, url, src);
    const { session: since } = editor.latest();
    const { width, height } = await loadSize(src);
    if (!isStillOpen(since)) return;
    const span = at.spot ? COLUMNS / 2 : COLUMNS; // On a fixed page, text goes on beside it
    const room = at.spot ? pageRect({ col: 1, span, rows: 1, row: 1 }).width : columnWidthNow();
    const rows = Math.min(at.spot ? 20 : 24, Math.max(4, Math.round((room * height) / width / ROW)));
    const place = { col: COLUMNS + 1 - span, span, rows };
    const patch = placePatch(at.spot ? (roomAboveWords(at.spot, place) ?? paperSpot(at.spot, place, true)) : { ...place, down: 0 });
    insertPicture(at, patchPictureLine('![Picture](new)', at.spot ? { ...patch, wrap: 'box' } : patch, { url }));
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

  /** Several pictures at once, from the phone or dropped on the page. */
  const addFiles = async (at: InsertPlace, files: File[], isDropped = false) => {
    setSheet(null);
    const taken = await Promise.all(files.map(async (file) => ({ file, url: await takeFile(file) })));
    const opened = taken.flatMap(({ file, url }) => (url === null ? [] : [{ file, url }]));
    if (opened.length === 0) return;
    if (isAuto) return dropPictures(at, opened.map(({ url }) => url), isDropped);
    for (const { file, url } of opened) {
      const src = URL.createObjectURL(file);
      await addPicture(at, url, src);
      URL.revokeObjectURL(src);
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
    if (use.to === 'slot') await fillSlot(use.section, url, src);
    else await addPicture(use.at, url, src);
    if (file) URL.revokeObjectURL(src);
  };

  // --------------------------------------------------------------------------------------- Layouts

  /** How tall the pictures of the note are for their width. Those that take long to load are left out. */
  const loadShapes = async (added: string[] = []): Promise<Shapes> => {
    const placed = note.blocks.flatMap((b) => (b.kind === 'picture' ? [readPicture(b.text)!.url] : []));
    const urls = [...parsedDoc.backdropAssets, ...parsedDoc.depthSplitAssets].map(({ url }) => url).concat(placed, added);
    const shapes: Shapes = {};
    const loading = urls.map(async (url) => {
      // A picture that was just added is not on the page yet
      const id = photoId(url);
      const isNew = id !== null && !photos.src(url);
      const blob = isNew ? await getPhoto(id).catch(() => null) : null;
      const src = blob ? URL.createObjectURL(blob) : photos.src(url);
      if (!src) return;
      await loadSize(src).then(({ width, height }) => void (shapes[url] = height / width), () => {});
      if (blob) URL.revokeObjectURL(src);
    });
    await Promise.race([Promise.all(loading), new Promise((done) => setTimeout(done, SHAPES_MS))]);
    return { ...shapes };
  };

  const chooseLayout = async (section: number, layout: LayoutName | null) => {
    if (isAuto || layout === null) {
      if (!supportsFlow()) return onNotice("This browser can't show pages yet");
      setSheet(null);
      const now = editor.latest().note;
      base.apply([chooseFor(now, section, layout), ...(isAuto ? [] : [switchAuto(true)])]);
      return onNotice(layout ? layoutLabel(layout) : 'Mote picks the layout');
    }
    const { session: since } = editor.latest();
    const shapes = await loadShapes();
    if (editor.latest().session === since) lay(section, layout, shapes);
  };

  /** One step to undo. Turns the note into pages if it is not. */
  const lay = (section: number, layout: LayoutName, shapes: Shapes, before: (note: Note) => Note = (same) => same) => {
    if (!supportsFlow()) return onNotice("This browser can't show pages yet");
    setSheet(null);
    setSelected(null);
    setChosen(null);
    editor.change((now) => {
      const laid = applyLayout(before(now), section, layout, shapes);
      goal.current = { section: laid.section, at: performance.now() };
      return laid.note;
    });
    onNotice(layoutLabel(layout));
  };

  /** The picture that a layout was waiting for. The page is laid out again around it. */
  const fillSlot = async (section: number, url: string, src: string) => {
    if (isAuto) return dropPictures({ beforeId: null, spot: { index: 0, section, page: 1, columns: '1', x: 0, y: 0 } }, [url]);
    const { session: since } = editor.latest();
    const [{ width, height }, shapes] = await Promise.all([loadSize(src), loadShapes()]);
    const own = sectionsOf(editor.latest().note)[section];
    const layout = own && layoutOf(own.attrs);
    if (!isStillOpen(since) || !layout) return;
    const source = patchPictureLine('![Picture](new)', {}, { url });
    lay(section, layout, { ...shapes, [url]: height / width }, (now) => applyOp(now, { type: 'insert', beforeId: own.blocks[0]?.id ?? null, source, section }));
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

  /** One tap selects, two go inside the frame, three turn snapping on or off. `now` is when the finger did it, as a slow phone hears of it later. */
  const tapPicture = (id: string, now: number) => {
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
    const past = picture.turn ? PAST_GRID : 0;
    const col = Math.min(COLUMNS + 1 + past - picture.span, Math.max(1 - past, picture.col + dx));
    const down = anchorIdOf(note, id) ? Math.max(0, picture.down + dy) : 0;
    patchPicture(id, placePatch({ col, span: picture.span, rows, down }));
  };

  /** On fixed pages, going on past the side of a page leads to the next one of its section. */
  const nudgeOnPaper = (place: ReturnType<typeof paperPlace>, id: string, dx: number, dy: number) => {
    const section = sectionOf(note, id);
    const past = pictureById(id)?.turn ? PAST_GRID : 0; // A turned one may reach past the margins
    const [first, last] = [1 - past, COLUMNS + 1 + past - place.span];
    const [col, row] = [place.col + dx, place.row + dy];
    const by = col < first ? -1 : col > last ? 1 : 0;
    const to = place.page! + by;
    const isTurned = by !== 0 && to >= 1 && to <= pages.layouts[section].pages;
    const at = isTurned ? { page: to, col: by > 0 ? 1 : COLUMNS + 1 - place.span } : { col: Math.min(last, Math.max(first, col)) };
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
    const choice = textChoiceOf(note, savedSheetOf(target.id), target);
    return choice && textFills(choice);
  };

  const fillOp = (target: PageTarget, values: string[]): NoteOp[] => {
    if (target.kind === 'page') return [{ type: 'pageAttrs', section: target.spot?.section ?? 0, patch: { fill: values } }];
    if (target.kind === 'picture') return [{ type: 'blockAttrs', id: target.id, patch: { fill: values } }];
    if (target.kind === 'mask') return [{ type: 'mask', ref: target.ref, patch: { fill: values } }];
    const choice = textChoiceOf(editor.latest().note, savedSheetOf(target.id), target);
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

  // ----------------------------------------------------------------------------------------- Angles

  /** Starts with the part that is turned already. */
  const openAngle = (picked: Angling['target']) => {
    const target = picked.kind === 'text' ? widened(endTyping(picked)) : picked;
    const now = target.kind === 'text' ? textChoiceOf(note, savedSheetOf(target.id), target)?.look : pictureById(target.id);
    if (!now) return;
    const isStraight = target.kind === 'picture' && !pictureParts(pictureById(target.id)!).includes('frame');
    setChosen(null);
    showHint(null);
    pickPart(target, isStraight || (now.tilt && !now.turn) ? 'inside' : 'frame');
  };

  const pickPart = (target: Angling['target'], part: AnglePart) => {
    setAngling({ target, part });
    if (target.kind === 'picture') setSelected({ id: target.id, isInside: part === 'inside' });
  };

  /** Words turn in one line. More than fit into one are the paragraph. */
  const widened = (target: TextTarget): TextTarget => {
    const el = blockElement(target.id);
    const range = el && visibleRange(el, target.start, target.end);
    if (!el || !range || target.scope === 'paragraph') return target;
    const wide = [...range.getClientRects()].reduce((sum, { width }) => sum + width, 0);
    return wide > textBox(el).getClientRects()[0].width ? { ...target, scope: 'paragraph' } : target;
  };

  /** The strip for what is being turned, as long as it is there. */
  const describeAngle = () => {
    if (!angling) return null;
    const { target, part } = angling;
    if (target.kind === 'picture') {
      const block = shown.blocks.find((b) => b.id === target.id);
      const picture = block && readPicture(block.text);
      return picture ? { name: picture.alt || 'Picture', inside: pictureParts(picture).length > 1 ? 'Picture' : null, part, angle: pictureAngle(picture, part), snaps: picture.snap } : null;
    }
    const choice = textChoiceOf(shown, sheetOf(target.id), target);
    if (!choice) return null;
    const hasParts = hasAngleParts(choice);
    return { name: hasParts ? 'Paragraph' : 'Words', inside: hasParts ? 'Words' : null, part, angle: textAngle(choice, part), snaps: true };
  };
  const turning = describeAngle();

  const angleOps = (degrees: number): NoteOp[] => {
    if (!angling) return [];
    const { target, part } = angling;
    if (target.kind === 'picture') return [turnPicture(target.id, part, degrees)];
    const choice = textChoiceOf(editor.latest().note, savedSheetOf(target.id), target);
    return choice ? [turnText(choice, part, degrees)] : [];
  };

  const saveAngle = (degrees: number, group?: string) => {
    flushSync(() => editor.preview(angleOps(degrees)));
    if (blockElement(angling?.target.id)?.closest('[data-too-large]')) {
      editor.preview(null);
      return onNotice('Too large for the page at this angle');
    }
    editor.apply(angleOps(degrees), group);
  };

  // What is being filled or turned must not be under the panel
  useLayoutEffect(() => {
    const target = filling ?? angling?.target;
    if (!target || target.kind === 'page') return;
    const panel = document.querySelector<HTMLElement>('.fill-panel, .angle-strip'); // Still sliding in, so only its layout says where it ends up
    const el = target.kind === 'mask' ? contentRef.current?.querySelector(`[data-mask="${target.ref}"]`) : (contentRef.current?.querySelector(`[data-picture="${target.id}"]`) ?? blockElement(target.id));
    const words = angling && target.kind === 'text' && target.scope !== 'paragraph' ? visibleRange(el as HTMLElement, target.start, target.end) : null;
    const box = (words ?? el)?.getBoundingClientRect();
    const top = pages.isSideways ? 8 : 80; // Of what is seen of the page
    const hidden = panel && box ? Math.min(box.bottom - panel.offsetTop + PANEL_ROOM, box.top - top) : 0;
    if (hidden > 0) return scrollWhenSettled(scrollerRef.current, hidden);
  }, [filling, angling?.target]);

  // ------------------------------------------------------------------------------------------ Dial

  const runCommand = (command: DialCommand, target: DialTarget) => {
    if (command === 'fill') return setFilling(target);
    if (command === 'angle' && (target.kind === 'text' || target.kind === 'picture')) return openAngle(target);
    if (command === 'add-picture') return setSheet({ kind: 'picture', use: { to: 'add', at: placeAt(target.x, target.y) } });
    if (command === 'layout') return setSheet({ kind: 'layout', section: (target.kind === 'page' && target.spot?.section) || 0 });
    if (command.startsWith('add-')) return addShape(placeAt(target.x, target.y), command.slice(4) as ShapeName);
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

  const dial = usePageDial({ editor, sheetOf, savedSheetOf, pageOf, content: contentRef, onCommand: runCommand, onNotice });
  useTypingView(scrollerRef, contentRef, { pages: isFixed ? pages : null, keyboard, isBusy: chosen !== null || dial.target !== null || filling !== null || angling !== null });
  // The top bar belongs to the app around the page
  const isTopHidden = pages.isSideways && !isTopShown;
  useLayoutEffect(() => {
    document.documentElement.toggleAttribute('data-top-hidden', isTopHidden);
    return () => document.documentElement.removeAttribute('data-top-hidden');
  }, [isTopHidden]);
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
    if (isRawEdit || filling || angling || target.closest('button, input, textarea, [data-no-hold], [data-handle="turn"]')) return false;
    const text = textAt(target);
    // With a mouse, a press in the paragraph being typed in is for selecting
    return isFinger || !text?.isContentEditable || selectionAt(text, x, y) !== null || pictureBehind(target, x, y) !== null;
  };

  const isHeld = useHold(scrollerRef, {
    canHold,
    onHold: ({ x, y, target }) => openDial({ ...targetAt(target, x, y), x, y, isHeld: true }),
  });

  useTextTaps(scrollerRef, {
    canTap: () => !filling && !angling,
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
    const choice = textChoiceOf(note, savedSheetOf(target.id), target);
    if (!choice) return null;
    if (drag.kind === 'align') {
      const { align, ops } = shiftAlign(choice, drag.steps);
      return { label: capital(align), ops };
    }
    const key = spacingFor(choice, drag.axis);
    return key && dragSpacing(choice, key, drag.distance);
  };
  const textDrag = useTextDrag(scrollerRef, { isHeld, resolve: resolveDrag, onPreview: editor.preview, onCommit: (ops) => editor.apply(ops) });
  const pill = textDrag ?? turnPill;
  const { wasDragged, isPressed } = usePictureDrag(scrollerRef, contentRef, {
    note,
    selectedId,
    insideId: selected?.isInside ? selectedId : null,
    isHeld,
    onPreview: editor.preview,
    onCommit: (ops) => editor.apply(ops),
    onTurn: pages.turn,
    onDragging: pages.hold,
    onPill: setTurnPill,
    onGuide: (guide) => {
      clearTimeout(guideTimer.current);
      setGridGuide(guide);
    },
  });
  usePullDown(scrollerRef, contentRef, () => isHeld() || isPressed());
  const auto = useAutoArrange({
    editor: base,
    isOn: isAuto,
    isBusy: isRawEdit || sheet !== null || filling !== null || angling !== null || dial.target !== null,
    isMoving: () => isHeld() || isPressed(),
    keyboard,
    loadShapes,
  });

  // Follows the words while their size changes under the dial
  useLayoutEffect(() => {
    const target = dial.target?.kind === 'text' ? dial.target : chosen;
    const el = target && blockElement(target.id);
    showChoice(target && el ? visibleRange(el, target.start, Math.max(target.end, target.start + 1)) : null);
  });

  // --------------------------------------------------------------------------- Cut, copy and paste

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
    if (typedIn()?.dataset.block !== id) editor.settle(id, typedIn() !== null);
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
    const at = typing && caret?.focusNode && typing.contains(caret.focusNode) ? visibleOffset(typing, caret.focusNode, caret.focusOffset) : 0;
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

  /** Sheets act on the page that was touched last. */
  const onPaperPress = useEffectEvent((e: PointerEvent) => {
    const spot = isFixed && e.isPrimary && !(e.target as HTMLElement).closest('button') ? spotAt(contentRef.current, e.clientX, e.clientY) : null;
    if (spot && pages.isInView(spot.index)) pages.setActive(spot.index);
  });

  const onClick = useEffectEvent((e: MouseEvent) => {
    if (isHeld() || wasDragged() || (e.target as HTMLElement).closest('button')) return;
    const behind = pictureBehind(e.target, e.clientX, e.clientY);
    const id = pictureAt(e.target) ?? behind;
    const hadSelected = selected !== null;
    if (behind || !textAt(e.target)) setChosen(null);
    if (isTopShown) setIsTopShown(false);
    if (behind) (document.activeElement as HTMLElement | null)?.blur(); // Typing is over
    if (id) return tapPicture(id, e.timeStamp);
    setSelected(null);
    const spot = isFixed && !textAt(e.target) && !maskAt(e.target) ? spotAt(contentRef.current, e.clientX, e.clientY) : null;
    if (spot && (e.target as HTMLElement).closest('[data-paper]') && !hadSelected) writeBelow(spot);
  });

  /** A tap on empty paper goes on writing where the text of its section ends. */
  const writeBelow = (spot: Spot) => {
    const last = sections[spot.section].blocks.filter(({ kind }) => kind === 'text').at(-1);
    const el = blockElement(last?.id);
    if (!el) return writeAt({ beforeId: null, spot });
    if (isBelowText(contentRef.current, spot, el)) beginEditing(el, el.textContent?.length ?? 0);
  };

  /** With the fill panel or the angle strip open, a tap on the page only closes it. */
  const onClickFirst = useEffectEvent((e: MouseEvent) => {
    if ((!filling && !angling) || wasDragged()) return;
    e.stopPropagation();
    setFilling(null);
    setAngling(null);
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
    if (e.defaultPrevented || !chosen || dial.target || sheet || filling || angling || (active !== document.body && !scrollerRef.current!.contains(active)) || active?.isContentEditable) return;
    if (e.key === 'Escape') return setChosen(null);
    const isEdit = e.ctrlKey || e.metaKey ? /^[cxv]$/i.test(e.key) : !e.altKey && (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete');
    const el = isEdit ? blockElement(chosen.id) : null;
    const range = el && visibleRange(el, chosen.start, chosen.end);
    if (!el || !range) return;
    beginEditing(el, textOffset(el, range.startContainer, range.startOffset), textOffset(el, range.endContainer, range.endOffset));
    setChosen(null);
  };

  /** The cursor as a visible character, and the end of what is selected with it. */
  const caretIn = (el: HTMLElement): [number, number] | null => {
    const selection = window.getSelection();
    if (!selection?.rangeCount || !el.contains(selection.getRangeAt(0).commonAncestorContainer)) return null;
    const { startContainer, startOffset, endContainer, endOffset } = selection.getRangeAt(0);
    const place: [number, number] = [visibleOffset(el, startContainer, startOffset), visibleOffset(el, endContainer, endOffset)];
    rewriteParagraph(el, readParagraphText(el));
    return place;
  };

  /** Enter starts the next paragraph, in the way the note is saved: with a blank line between them. */
  const splitAtCaret = (el: HTMLElement) => {
    const id = el.dataset.block!;
    const place = caretIn(el);
    if (!place) return;
    const [start, end] = place;
    const block = editor.latest().note.blocks.find((b) => b.id === id);
    if (!block || isEmptyText(block)) return; // An empty paragraph is enough
    let next = note;
    flushSync(() => {
      setIsCaretNew(false);
      next = editor.apply([...(end > start ? [{ type: 'text' as const, id, text: removeRange(block.text, start, end) }] : []), { type: 'split', id, at: start }]);
    });
    // At the start the cursor stays with its words, below the empty paragraph
    const isAbove = start === 0 && next.blocks.find((b) => b.id === id)?.text !== '';
    const added = isAbove ? null : blockElement(next.blocks[next.blocks.findIndex((b) => b.id === id) + 1]?.id);
    if (added) beginEditing(added, 0);
    else placeCaret(el, 0);
  };

  /** Backspace at the start of a paragraph puts it at the end of the one before it. */
  const joinAtCaret = (el: HTMLElement): boolean => {
    const id = el.dataset.block!;
    const place = isFixed ? caretIn(el) : null;
    const before = textBefore(editor.latest().note, id);
    const into = blockElement(before?.id);
    if (!place || place[0] !== 0 || place[1] !== 0 || !before || !into) return false;
    if (isEmptyText(before)) {
      flushSync(() => editor.apply([{ type: 'joinText', id }]));
      placeCaret(el, 0);
      return true;
    }
    // The cursor goes first, so that the paragraph it was in can go
    beginEditing(into, 0);
    const length = plainText(readParagraphText(el)).length;
    flushSync(() => editor.apply([{ type: 'joinText', id }]));
    placeCaret(into, plainText(readParagraphText(into)).length - length);
    return true;
  };

  const onInput = useEffectEvent((e: InputEvent) => {
    // A keyboard that composes can't be stopped before it breaks the line. The break is taken out again
    const el = textAt(e.target);
    if (!isFixed || !el || e.inputType !== 'insertParagraph' || isBreaking.current) return;
    const selection = window.getSelection();
    if (!selection?.focusNode) return;
    const at = sourceOffset(el, selection.focusNode, selection.focusOffset);
    const text = readParagraphText(el);
    const breakAt = text[at - 1] === '\n' ? at - 1 : text[at] === '\n' ? at : -1;
    if (breakAt < 0) return;
    const whole = text.slice(0, breakAt) + text.slice(breakAt + 1);
    flushSync(() => editor.apply([{ type: 'text', id: el.dataset.block!, text: whole }], `text:${el.dataset.block}`));
    placeCaret(el, visibleAt(whole, breakAt));
    splitAtCaret(el);
  });

  const onDropFiles = useEffectEvent((e: DragEvent) => {
    const files = [...(e.dataTransfer?.files ?? [])];
    if (files.length === 0) return;
    e.preventDefault(); // Or the browser leaves the note and opens the picture
    const images = files.filter(({ type }) => type.startsWith('image/'));
    if (isRawEdit || images.length === 0) return onNotice('Only pictures can be dropped here');
    addFiles(placeAt(e.clientX, e.clientY), images, true);
  });

  const isBreaking = useRef(false); // Shift is held, for a new line in the same paragraph
  const onTextKey = useEffectEvent((e: KeyboardEvent) => {
    const el = textAt(e.target);
    if (e.key === 'Enter') isBreaking.current = e.shiftKey;
    if (e.key === 'Backspace' && el?.isContentEditable && !e.isComposing && !(e.ctrlKey || e.metaKey || e.altKey) && joinAtCaret(el)) e.preventDefault();
  });

  const onBeforeInput = useEffectEvent((e: InputEvent) => {
    const el = textAt(e.target);
    if (el && chosen && chosen.id === el.dataset.block && /^(insert|delete)/.test(e.inputType)) typeOverChosen(el, chosen, e);
    // On the scrolling page Enter still breaks the line, and a blank line starts a paragraph
    const isEnter = isFixed && (e.inputType === 'insertParagraph' || (e.inputType === 'insertLineBreak' && !isBreaking.current));
    if (el && isEnter && e.cancelable) {
      e.preventDefault();
      return splitAtCaret(el);
    }
    if (el && e.inputType === 'deleteContentBackward' && e.cancelable && joinAtCaret(el)) return e.preventDefault();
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
    const turn = { PageUp: -1, ArrowLeft: -1, PageDown: 1, ArrowRight: 1, Home: -Infinity, End: Infinity }[e.key];
    const isOnPage = document.activeElement === document.body || document.activeElement === scrollerRef.current;
    if (isFixed && turn && isOnPage && !sheet && !dial.target && !(e.ctrlKey || e.metaKey || e.altKey)) {
      e.preventDefault();
      pages.turn(turn);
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
    const input = (e: Event) => onInput(e as InputEvent);
    const textKey = (e: KeyboardEvent) => onTextKey(e);
    const pointerDown = (e: PointerEvent) => onPaperPress(e);
    const key = (e: KeyboardEvent) => onWindowKey(e);
    const dragOver = (e: DragEvent) => e.dataTransfer?.types.includes('Files') && e.preventDefault();
    const drop = (e: DragEvent) => onDropFiles(e);
    el.addEventListener('click', clickFirst, true);
    el.addEventListener('click', click);
    el.addEventListener('contextmenu', contextMenu);
    el.addEventListener('beforeinput', beforeInput);
    el.addEventListener('input', input);
    el.addEventListener('keydown', textKey);
    el.addEventListener('pointerdown', pointerDown);
    el.addEventListener('dragover', dragOver);
    el.addEventListener('drop', drop);
    window.addEventListener('keydown', key);
    return () => {
      el.removeEventListener('click', clickFirst, true);
      el.removeEventListener('click', click);
      el.removeEventListener('contextmenu', contextMenu);
      el.removeEventListener('beforeinput', beforeInput);
      el.removeEventListener('input', input);
      el.removeEventListener('keydown', textKey);
      el.removeEventListener('pointerdown', pointerDown);
      el.removeEventListener('dragover', dragOver);
      el.removeEventListener('drop', drop);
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
    if (isTouch) {
      beginEditing(el, 0);
      setChosen({ kind: 'text', id: el.dataset.block!, scope: 'paragraph', start: 0, end: NEW_TEXT.length });
    } else beginEditing(el, 0, NEW_TEXT.length);
    if (!spot) el.scrollIntoView({ block: 'center' });
  };
  const addText = () => {
    const at = placeInView();
    flushSync(() => setSheet(null));
    writeAt(at);
  };

  /** An empty page after the section of the active page, which looks the same. */
  const addPage = () => {
    const { attrs } = sections[currentSection];
    const { columns } = readPage(attrs);
    const own = patchAttrs(attrs, { fixed: null, guides: null, layout: null, text: null, numbers: null, running: null, by: null, was: null, columns });
    const next = pages.starts[currentSection] + pages.layouts[currentSection].pages;
    flushSync(() => {
      setSheet(null);
      editor.apply([{ type: 'addSection', after: currentSection, attrs: own }]);
    });
    pages.goTo(next);
    onNotice(`Page ${next + 1} added`);
  };

  /** The section of the active page goes on where the one before it ends. Its pictures stay on the pages they are on. */
  const joinPages = () => {
    const before = pages.layouts[currentSection - 1].pages;
    const moved = sections[currentSection].blocks.flatMap((block): NoteOp[] => {
      const at = block.kind === 'picture' ? readPicture(block.text)!.page : null;
      return at === null ? [] : [{ type: 'blockAttrs', id: block.id, patch: { page: String(at + before) } }];
    });
    base.apply([...moved, { type: 'joinSection', section: currentSection }]);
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
      const found = blockElement(id)?.querySelector<HTMLElement>('.picture-frame');
      const frame = found && straightBox(found);
      return picture && anchorId && frame && picture.page === null && isBeside(picture) ? [{ id, picture, anchorId, shape: frame.height / frame.width }] : [];
    });
    const turn: NoteOp = { type: 'pageAttrs', section: 0, patch: { fixed: isOn ? true : null } };
    const placed: { spot: Spot; place: Place; op: Extract<NoteOp, { type: 'blockAttrs' }> }[] = [];
    besides.forEach(({ id, picture, anchorId, shape }, i) => {
      // Those that have no place yet may not take room from the text
      const waiting = besides.slice(i).map((other): NoteOp => ({ type: 'blockAttrs', id: other.id, patch: { page: '1', under: true } }));
      flushSync(() => editor.preview([turn, ...placed.map(({ op }) => op), ...waiting]));
      const anchor = blockElement(anchorId);
      const start = anchor && textBox(anchor).getClientRects()[0];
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
    const lineOf = (id: string) => editor.latest().note.blocks.find((block) => block.id === id)!.text;
    const before = placed.map(({ op }) => lineOf(op.id));
    // Back to scrolling, pictures that nobody changed since are written as they were
    const restored = isOn ? [] : note.blocks.flatMap(({ id, kind, text }): NoteOp[] => {
      const line = kind === 'picture' ? lineBeforeTurn(text) : null;
      return line === null ? [] : [{ type: 'text', id, text: line }];
    });
    base.apply([turn, ...placed.map(({ op }) => op), ...restored]);
    if (placed.length > 0) rememberTurn(placed.map(({ op }, i) => [lineOf(op.id), before[i]]));
  };

  const setAuto = (isOn: boolean) => {
    if (isOn && !supportsFlow()) return onNotice("This browser can't show pages yet");
    setSheet(null);
    base.apply([switchAuto(isOn)]);
    onNotice(isOn ? 'Mote arranges this note' : 'Everything stays where it is');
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

  // ----------------------------------------------------------------------------------------- Printing

  const wasRaw = useRef(false);
  const { isPrinting, print } = usePrint({
    content: contentRef,
    title: noteTitle(saved, note.blocks),
    photos: notePictures().flatMap(({ url }) => photos.src(url) ?? []),
    onStart: () => {
      const el = textAt(document.activeElement);
      wasRaw.current = isRawEdit;
      flushSync(() => {
        if (el?.isContentEditable) endEditing(el);
        setSheet(null);
        setSelected(null);
        setChosen(null);
        setFilling(null);
        setAngling(null);
        setIsRawEdit(false);
      });
    },
    onEnd: () => setIsRawEdit(wasRaw.current),
    onNotice,
  });
  const printFromMenu = useEffectEvent(print);
  useEffect(() => {
    if (printRequest > 0) printFromMenu();
  }, [printRequest]);
  const isDark = isDarkPage(palette);

  // ------------------------------------------------------------------------------------------ View

  const variables = {
    ...pageVariables(palette, photos),
    '--keyboard': `${keyboard}px`,
    '--side': `${pages.fit.side}px`,
  } as React.CSSProperties;

  const wantsActions = isTouch && !isRawEdit && !sheet && !filling && !angling && !dial.target && (words !== '' || (hasCursor && isCaretNew));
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
      const el = chosen && blockElement(chosen.id);
      const box = el ? visibleRange(el, chosen.start, chosen.end)?.getBoundingClientRect() : caretBox();
      // On pages, the line that is typed already stands above them, and the page must not move twice
      const room = isFixed && !chosen ? TYPING_ROOM : ACTIONS_ROOM;
      const hidden = bar && box?.height ? Math.min(box.bottom - bar.top + room, box.top - 80) : 0;
      if (hidden > 0) scrollWhenSettled(scrollerRef.current, hidden);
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
    <div className="contents" data-filling={filling ? '' : undefined} data-angling={turning ? '' : undefined} data-actions={hasActions || undefined} data-sideways={pages.isSideways || undefined} data-top-shown={isTopShown || undefined} data-zooming={pages.isZoomed || undefined} data-theme={pageTheme(palette)} style={variables}>
      <SpatialCanvas
        scrollerRef={scrollerRef}
        contentRef={contentRef}
        parsedDoc={parsedDoc}
        blocks={shown.blocks}
        rawText={editor.raw}
        sheet={textStyles.full}
        sheetOf={({ id }) => sheetOf(id)}
        page={page}
        pages={isFixed ? pages : null}
        sections={sections}
        room={Math.max(keyboard, filling ? PANEL_PX : turning ? STRIP_PX : 0)}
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
        onFillSlot={(section) => setSheet({ kind: 'picture', use: { to: 'slot', section } })}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
      />

      {isFixed && !pages.isSideways && !pages.isZoomed && <TurnButtons pages={pages} onTurn={pages.turn} />}
      {pages.isSideways && !pages.isZoomed && (
        <div className="side-room">
          {!isTopShown && (
            <button type="button" aria-label="Show the top bar" onClick={() => setIsTopShown(true)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 9l7 7 7-7" />
              </svg>
            </button>
          )}
        </div>
      )}

      {(notice ?? hint) && (
        <Notice key={notice ?? hint} text={(notice ?? hint)!} isShifted={hasActions} />
      )}
      {pill && (
        <div aria-live="polite" className="dial-pill drag-pill" style={{ left: Math.min(pageWidth - 90, Math.max(90, pill.x)), top: Math.max(8, pill.y - 88) }}>
          {pill.text}
        </div>
      )}

      {hasActions && <TextActions hasWords={words !== ''} onCut={cut} onCopy={async () => void ((await copy()) && onNotice('Copied'))} onPaste={paste} onAngle={() => chosen && openAngle(chosen)} />}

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
          page={isFixed ? { ...pageOf(currentSection), numbers: page.numbers } : page}
          layout={sheet.kind === 'layout' ? readPage(pageAttrs(parsedDoc.pageLines, sheet.section)).layout : null}
          isAuto={isAuto}
          look={sheet.kind === 'layout' ? readPage(pageAttrs(parsedDoc.pageLines, layoutHead(note, sheet.section))).look : null}
          onAuto={setAuto}
          layoutPages={sheet.kind === 'layout' && isFixed && sections.length > 1 ? `For ${pagesLabel(pagesOf(sheet.section))}` : null}
          keepsDark={isDark ? keepsDark : null}
          onLayout={chooseLayout}
          onPrint={print}
          onKeepDark={setKeepsDark}
          fixed={
            isFixed
              ? {
                  content: contentRef,
                  current: pages.active,
                  total: pages.total,
                  sections: sections.length,
                  section: currentSection,
                  sectionPages: pagesOf(currentSection),
                  version: `${shownRaw}/${pages.total}/${palette.canvasBg}` }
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
          onFiles={(use, files) => (use.to === 'add' ? addFiles(use.at, files) : applyPicture(use, files[0], takeFile(files[0])))}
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

      {turning && (
        <AngleStrip
          {...turning}
          onPart={(part) => pickPart(angling!.target, part)}
          onPreview={(degrees) => editor.preview(degrees === null ? null : angleOps(degrees))}
          onCommit={saveAngle}
          onClose={() => setAngling(null)}
        />
      )}

      {isPrinting && <PrintPages content={contentRef} palette={isDark && !keepsDark ? getAtmosphericPalette('daylight') : palette} photos={photos} />}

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
