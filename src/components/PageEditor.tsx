/**
 * Working on a page with one hand: hold for the dial, tap to type or select, drag pictures,
 * and the sheets behind the bottom bar. SpatialCanvas draws the result.
 */

import React, { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { DialCommand, PageLook, TextChoice, fillText, placePatch, readPage } from '../utils/dialMenus';
import { patchPictureLine } from '../utils/directives';
import { textOffset, visibleRange } from '../utils/editableText';
import { vibrate } from '../utils/haptics';
import { parseMoteMarkdown } from '../utils/markdownParser';
import { changeEnd } from '../utils/noteHistory';
import { NoteOp, joinNote, pageAttrs } from '../utils/noteModel';
import { COLUMNS, ROW, placeFor, rectFor } from '../utils/pageGrid';
import { savePhoto } from '../utils/photoStore';
import { Picture, readPicture } from '../utils/pictures';
import { RippleSource } from '../utils/rippleMath';
import { SolarPalette } from '../utils/solarMath';
import { SWATCHES, isDarkPage, styleSheet, swatch } from '../utils/styles';
import { NoteEditor } from '../utils/useNote';
import { usePhotos } from '../utils/usePhotos';
import { BottomSheet, SheetField } from './BottomSheet';
import { Dial } from './Dial';
import { beginEditing } from './EditableParagraph';
import { MoteBar } from './MoteBar';
import { AddSheet, PagesSheet, PictureSheet } from './Sheets';
import { SpatialCanvas } from './SpatialCanvas';
import { HoldPress, useHold } from './useHold';
import { DialTarget, focusedTarget, selectionTarget, usePageDial, wordTarget } from './usePageDial';
import { GridGuide, anchorIdOf, gridAround, measureAnchors, usePictureDrag } from './usePictureDrag';
import { usePullDown } from './usePullDown';
import { selectionAt, textAt, useTextTaps } from './useTextTaps';

const DOUBLE_TAP_MS = 350;
const NARROW_PX = 480;
const NARROW_COLUMN_PX = 300;
const NEW_TEXT = 'Begin writing here';

export interface Notice {
  text: string;
  place: 'top' | 'bottom';
}

type Sheet =
  | { kind: 'add' }
  | { kind: 'pages' }
  | { kind: 'describe'; id: string }
  | { kind: 'picture'; use: PictureUse; startsWithAddress?: boolean };

type PictureUse = { to: 'add'; beforeId: string | null } | { to: 'swap'; id: string } | { to: 'fill'; choice: TextChoice };

interface PageEditorProps {
  editor: NoteEditor;
  palette: SolarPalette;
  ripples: RippleSource[];
  isTyping: boolean;
  onKeystroke: (char: string) => void;
  foggedInkMode: boolean;
  isMeditationActive: boolean;
  onAddRipple: (ripple: RippleSource) => void;
  notice: Notice | null;
  onNotice: (text: string, place?: Notice['place']) => void;
}

const isBeside = (picture: Picture) => picture.layer === 'text' && picture.wrap !== 'jump';

const pictureAt = (target: EventTarget | null) => {
  const el = (target as HTMLElement | null)?.closest<HTMLElement>('[data-picture], [data-select]');
  return el?.dataset.picture ?? el?.dataset.select ?? null;
};

/** The picture under a point, also when text covers it. */
const pictureUnder = (x: number, y: number) =>
  document.elementsFromPoint(x, y).map(pictureAt).find((id) => id !== null) ?? null;

function loadSize(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth || 300, height: image.naturalHeight || 200 });
    image.onerror = () => reject(new Error('No picture there'));
    image.src = src;
  });
}

/** Marks the words that the dial is about, without touching the page or the phone's own selection. */
function showChoice(range: Range | null): void {
  if (!('highlights' in CSS)) return;
  if (range) CSS.highlights.set('mote-choice', new Highlight(range));
  else CSS.highlights.delete('mote-choice');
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
  const [selected, setSelected] = useState<{ id: string; isCropping: boolean } | null>(null);
  const [gridGuide, setGridGuide] = useState<GridGuide | null>(null);
  const [pageWidth, setPageWidth] = useState(0);
  const lastTap = useRef({ id: '', at: 0 });

  // ------------------------------------------------------------------------------------- The note

  const { shown, note } = editor;
  const shownRaw = useMemo(() => joinNote(shown), [shown]);
  const parsedDoc = useMemo(() => parseMoteMarkdown(shownRaw), [shownRaw]);
  const savedLines = useMemo(() => parseMoteMarkdown(editor.raw).styleLines, [editor.raw]);
  const photos = usePhotos(shownRaw);
  const page = readPage(pageAttrs(parsedDoc.pageLines));

  // Justified text falls apart in narrow lines, beside a picture or in columns on a phone
  const hasBeside = useMemo(() => shown.blocks.some((b) => b.kind === 'picture' && isBeside(readPicture(b.text)!)), [shown]);
  const columnWidth = pageWidth / (page.columns === '3' ? 3 : page.columns === '1' ? 1 : 2);
  const isLoose = pageWidth > 0 && ((hasBeside && pageWidth < NARROW_PX) || (page.columns !== '1' && columnWidth < NARROW_COLUMN_PX));
  const textStyles = useMemo(() => styleSheet(parsedDoc.styleLines, isLoose), [parsedDoc.styleLines, isLoose]);
  const savedStyles = useMemo(() => styleSheet(savedLines, isLoose), [savedLines, isLoose]);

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

  /** Where something new goes: before the first paragraph whose middle is below this height. */
  const placeAt = (clientY: number): string | null => {
    const top = clientY - contentRef.current!.getBoundingClientRect().top;
    return measureAnchors(contentRef.current!).find((a) => (a.top + a.bottom) / 2 > top)?.id ?? null;
  };
  const placeInView = () => placeAt(window.innerHeight * 0.45);

  /** Applies a change right away and returns the id of the block it added. */
  const insert = (beforeId: string | null, source: string): string | undefined => {
    const known = new Set(note.blocks.map((b) => b.id));
    let next = note;
    flushSync(() => {
      next = editor.apply([{ type: 'insert', beforeId, source }]);
    });
    return next.blocks.find((b) => !known.has(b.id))?.id;
  };
  const blockElement = (id: string | undefined) => contentRef.current?.querySelector<HTMLElement>(`[data-block="${id}"]`) ?? null;

  // -------------------------------------------------------------------------------------- Pictures

  const addPicture = async (beforeId: string | null, url: string, src: string) => {
    const { width, height } = await loadSize(src);
    const column = contentRef.current?.querySelector('.mote-text')?.getClientRects()[0]?.width ?? pageWidth - 2 * pageSide;
    const rows = Math.min(24, Math.max(4, Math.round((column * height) / width / ROW)));
    const line = patchPictureLine('![Picture](new)', placePatch({ col: 1, span: COLUMNS, rows, down: 0 }), { url });
    const id = insert(beforeId, line);
    if (!id) return;
    setSelected({ id, isCropping: false });
    blockElement(id)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  const applyPicture = async (use: PictureUse, url: string, src: string) => {
    if (use.to === 'add') return addPicture(use.beforeId, url, src);
    if (use.to === 'fill') return void editor.apply([fillText(use.choice, url)]);
    await loadSize(src);
    const block = editor.note.blocks.find((b) => b.id === use.id);
    if (block) editor.apply([{ type: 'text', id: use.id, text: patchPictureLine(block.text, { crop: null, zoom: null }, { url }) }]);
  };

  const chooseFile = async (use: PictureUse, file: File) => {
    setSheet(null);
    const src = URL.createObjectURL(file);
    try {
      await loadSize(src);
      await applyPicture(use, await savePhoto(file), src);
    } catch {
      onNotice("This picture can't be opened");
    } finally {
      URL.revokeObjectURL(src);
    }
  };

  const chooseAddress = async (use: PictureUse, url: string) => {
    setSheet(null);
    try {
      await applyPicture(use, url, photos.src(url) ?? url);
    } catch {
      onNotice('No picture at this address');
    }
  };

  const toggleSnap = (id: string) => {
    const picture = pictureById(id);
    const frame = contentRef.current?.querySelector<HTMLElement>(`[data-picture="${id}"]`);
    if (!picture || !frame) return;
    const isOn = !picture.snap;
    const grid = gridAround(contentRef.current!, id);
    const place = { ...picture, rows: picture.rows ?? Math.round(frame.offsetHeight / ROW) };
    // Turned on again, the picture goes to the nearest place on the grid
    patchPicture(id, { snap: isOn ? null : 'off', ...(isOn ? placePatch(placeFor(rectFor(place, grid), grid, true)) : {}) });
    vibrate([12, 40, 12]);
    onNotice(`Snap to grid: ${isOn ? 'on' : 'off'}`);
  };

  const tapPicture = (id: string) => {
    const now = performance.now();
    const isDouble = lastTap.current.id === id && now - lastTap.current.at < DOUBLE_TAP_MS;
    lastTap.current = { id: isDouble ? '' : id, at: now };
    if (isDouble) toggleSnap(id);
    setSelected({ id, isCropping: false });
  };

  const startCropping = (id: string) => {
    const picture = pictureById(id);
    const frame = contentRef.current?.querySelector<HTMLElement>(`[data-picture="${id}"]`);
    const image = frame?.querySelector('img');
    if (!picture || !frame || !image) return;
    const isSameShape = Math.abs(image.naturalWidth / image.naturalHeight - frame.offsetWidth / frame.offsetHeight) < 0.03;
    // Nothing is hidden yet, so there would be nothing to move
    const needsZoom = isSameShape && picture.zoom === 1;
    if (picture.fit === 'contain' || needsZoom) patchPicture(id, { fit: null, ...(needsZoom && { zoom: '1.3' }) });
    setSelected({ id, isCropping: true });
    onNotice('Drag to move the picture in its frame');
  };

  /** Arrow keys move the selected picture by one column or row. */
  const nudgePicture = (id: string, dx: number, dy: number) => {
    const picture = pictureById(id);
    if (!picture) return;
    const rows = picture.rows ?? Math.round((blockElement(id)?.offsetHeight ?? 240) / ROW);
    const col = Math.min(COLUMNS + 1 - picture.span, Math.max(1, picture.col + dx));
    const down = anchorIdOf(note, id) ? Math.max(0, picture.down + dy) : 0;
    patchPicture(id, placePatch({ col, span: picture.span, rows, down }));
  };

  // ------------------------------------------------------------------------------------------ Dial

  const runCommand = (command: DialCommand, target: DialTarget, choice: TextChoice | null) => {
    if (command === 'add-picture') setSheet({ kind: 'picture', use: { to: 'add', beforeId: placeAt(target.y) } });
    if (command === 'fill' && choice) setSheet({ kind: 'picture', use: { to: 'fill', choice } });
    if (target.kind !== 'picture') return;
    if (command === 'move-inside') startCropping(target.id);
    if (command === 'describe') setSheet({ kind: 'describe', id: target.id });
    if (command === 'from-phone') setSheet({ kind: 'picture', use: { to: 'swap', id: target.id } });
    if (command === 'from-address') setSheet({ kind: 'picture', use: { to: 'swap', id: target.id }, startsWithAddress: true });
  };

  const dial = usePageDial({ editor, sheet: textStyles, savedSheet: savedStyles, page, content: contentRef, onCommand: runCommand });
  const returnFocus = useRef<{ el: HTMLElement; offset: number } | null>(null); // Only when opened from the keyboard

  const targetAt = (el: HTMLElement, x: number, y: number) => {
    const text = textAt(el);
    const range = text && selectionAt(text, x, y);
    if (text && range) return selectionTarget(text, range);
    const word = text && wordTarget(text, x, y);
    if (word) return word;
    const id = pictureUnder(x, y);
    return id ? { kind: 'picture' as const, id } : { kind: 'page' as const };
  };

  const openDial = (target: DialTarget) => {
    vibrate(14);
    returnFocus.current = null;
    setSelected(target.kind === 'picture' ? { id: target.id, isCropping: false } : null);
    dial.open(target);
  };

  const closeDial = () => {
    dial.close();
    const back = returnFocus.current;
    returnFocus.current = null;
    if (back?.el.classList.contains('mote-text')) beginEditing(back.el, back.offset);
    else back?.el.focus();
  };

  const pickOnDial = (item: string, option?: string) => {
    const result = dial.pick(item, option);
    if (result === 'command') returnFocus.current = null;
    if (result !== 'stays') closeDial();
  };

  const canHold = ({ x, y, target }: HoldPress) => {
    if (isRawEdit || target.closest('button, input, textarea, [data-no-hold]')) return false;
    const text = textAt(target);
    // While typing, a hold is the phone's own: select, copy, paste
    return !text?.isContentEditable || selectionAt(text, x, y) !== null;
  };

  const isHeld = useHold(scrollerRef, {
    canHold,
    onHold: ({ x, y, target }) => openDial({ ...targetAt(target, x, y), x, y, isHeld: true }),
  });

  useTextTaps(scrollerRef, { isHeld, onSelected: (what) => onNotice(what, 'top') });
  usePullDown(scrollerRef, contentRef, isHeld);
  const wasDragged = usePictureDrag(scrollerRef, contentRef, {
    note,
    croppingId: selected?.isCropping ? selectedId : null,
    isHeld,
    onPreview: editor.preview,
    onCommit: (ops) => editor.apply(ops),
    onGuide: setGridGuide,
  });

  // Follows the words while their size changes under the dial
  useLayoutEffect(() => {
    const target = dial.target?.kind === 'text' ? dial.target : null;
    const el = target && blockElement(target.id);
    showChoice(target && el ? visibleRange(el, target.start, Math.max(target.end, target.start + 1)) : null);
  });

  // --------------------------------------------------------------------------- Clicks and the keyboard

  const onClick = useEffectEvent((e: MouseEvent) => {
    if (isHeld() || wasDragged() || (e.target as HTMLElement).closest('button')) return;
    const id = pictureAt(e.target);
    if (id && !(selected?.isCropping && selected.id === id)) tapPicture(id);
    else setSelected(null);
  });

  const onContextMenu = useEffectEvent((e: PointerEvent) => {
    const target = e.target as HTMLElement;
    if (target.isContentEditable || target.closest('textarea, input')) return;
    const isBlock = target.closest('.mote-text, [data-picture], [data-select]') !== null;
    if (isBlock || e.pointerType === 'touch') e.preventDefault();
    // With a mouse the right button opens the dial right away
    if (isBlock && e.pointerType === 'mouse' && !dial.target) {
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
    const contextMenu = (e: MouseEvent) => onContextMenu(e as PointerEvent);
    const beforeInput = (e: InputEvent) => onBeforeInput(e);
    const key = (e: KeyboardEvent) => onWindowKey(e);
    el.addEventListener('click', click);
    el.addEventListener('contextmenu', contextMenu);
    el.addEventListener('beforeinput', beforeInput);
    window.addEventListener('keydown', key);
    return () => {
      el.removeEventListener('click', click);
      el.removeEventListener('contextmenu', contextMenu);
      el.removeEventListener('beforeinput', beforeInput);
      window.removeEventListener('keydown', key);
    };
  }, []);

  const openDialFromKeyboard = (el: HTMLElement) => {
    const id = pictureAt(el);
    const text = textAt(el);
    const { left, top, width, height } = el.getBoundingClientRect();
    const center = { x: left + width / 2, y: top + height / 2, isHeld: false, isFromKeyboard: true };
    const caret = window.getSelection();
    const offset = text && caret?.anchorNode && text.contains(caret.anchorNode) ? textOffset(text, caret.anchorNode, caret.anchorOffset) : 0;
    if (id) openDial({ kind: 'picture', id, ...center });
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

    if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
      if (target.closest('textarea, button')) return;
      openDialFromKeyboard(target);
    } else if (id && (e.key === 'Enter' || e.key === ' ')) {
      setSelected(selectedId === id ? null : { id, isCropping: false });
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

  // ---------------------------------------------------------------------------------------- Sheets

  const addText = () => {
    const beforeId = placeInView();
    flushSync(() => setSheet(null));
    const el = blockElement(insert(beforeId, NEW_TEXT));
    if (!el) return;
    beginEditing(el, 0, NEW_TEXT.length);
    el.scrollIntoView({ block: 'center' });
  };

  const addMask = (type: 'clip' | 'punch', words: string) => {
    setSheet(null);
    editor.replace(`${editor.raw}\n/${type} ${words || (type === 'clip' ? 'NEW PERSPECTIVE' : 'SILENT MONOLITH')}\n`);
    scrollerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const titleLine = editor.raw.split('\n').findIndex((line) => line.trim().startsWith('# '));
  const isTitleShown = note.blocks.some((block) => block.attrsLine && /^\s*# /.test(block.text));

  const showTitle = () => {
    setSheet(null);
    const lines = editor.raw.split('\n');
    lines.splice(titleLine, 0, '/text headline');
    editor.replace(lines.join('\n'));
    scrollerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const changePage = (key: keyof PageLook, value: string) =>
    editor.apply([{ type: 'pageAttrs', section: 0, patch: { [key]: value === '1' || value === 'off' ? null : value } }]);

  const changeDescription = (id: string, alt: string) => {
    setSheet(null);
    const block = note.blocks.find((b) => b.id === id);
    if (block) editor.apply([{ type: 'text', id, text: patchPictureLine(block.text, {}, { alt }) }]);
  };

  const notePictures = () => {
    const urls = [parsedDoc.backdropAssets, parsedDoc.depthSplitAssets].flat().map(({ url, alt }) => ({ url, alt }));
    const placed = note.blocks.flatMap((b) => (b.kind === 'picture' ? [readPicture(b.text)!] : [])).map(({ url, alt }) => ({ url, alt }));
    const unique = new Map([...urls, ...placed].map((picture) => [picture.url, picture]));
    return [...unique.values()].flatMap(({ url, alt }) => {
      const src = photos.src(url);
      return src ? [{ url, alt, src }] : [];
    });
  };

  const renderSheet = () => {
    const close = () => setSheet(null);
    switch (sheet?.kind) {
      case 'add':
        return (
          <AddSheet
            canShowTitle={titleLine !== -1 && !isTitleShown}
            onPicture={() => setSheet({ kind: 'picture', use: { to: 'add', beforeId: placeInView() } })}
            onText={addText}
            onMask={addMask}
            onShowTitle={showTitle}
            onClose={close}
          />
        );
      case 'pages':
        return <PagesSheet page={page} onChange={changePage} onClose={close} />;
      case 'describe':
        return (
          <BottomSheet title="Describe the picture" onClose={close}>
            <SheetField label="Description" action="Save" initial={pictureById(sheet.id)?.alt} canBeEmpty onDone={(alt) => changeDescription(sheet.id, alt)} />
          </BottomSheet>
        );
      case 'picture': {
        const { use } = sheet;
        return (
          <PictureSheet
            title={use.to === 'add' ? 'Add a picture' : use.to === 'swap' ? 'Choose a picture' : 'Fill the letters with'}
            startsWithAddress={sheet.startsWithAddress}
            suggestions={use.to === 'fill' ? notePictures() : []}
            onFile={(file) => chooseFile(use, file)}
            onAddress={(url) => chooseAddress(use, url)}
            onClose={close}
          />
        );
      }
      default:
        return null;
    }
  };

  // ------------------------------------------------------------------------------------------ View

  const variables = {
    ...Object.fromEntries(SWATCHES.map((name) => [`--swatch-${name}`, swatch(name, palette)])),
    ...photos.cssVariables,
    '--page': palette.canvasBg,
    '--drop-cap-color': palette.mode === 'night' ? '#A2B1C6' : '#996C42',
  } as React.CSSProperties;

  return (
    <div className="contents" data-theme={isDarkPage(palette) ? 'night' : 'day'} style={variables}>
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
        isCropping={selected?.isCropping ?? false}
        gridGuide={gridGuide}
        onToggleRawEdit={() => {
          setSelected(null);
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

      {notice && (
        <div role="status" aria-live="polite" className="mote-notice" data-place={notice.place}>
          {notice.text}
        </div>
      )}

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

      {renderSheet()}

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
          onWiden={dial.widen}
          onClose={closeDial}
        />
      )}
    </div>
  );
};
