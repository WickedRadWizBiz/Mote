/**
 * The text of one section on fixed pages. It is one block in columns, as wide as all its pages, and the
 * browser breaks the lines and moves them on to the next column. Margins, pictures and drop caps are
 * cut out with invisible floats, which come first and in pairs.
 *
 * The paragraphs are the same elements as on the scrolling page. Only the floats change around them, so
 * the caret and the keyboard never notice. A paragraph may not become a box of its own, or the floats
 * no longer reach its lines.
 */

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { StyleName, parseTextLine } from '../utils/directives';
import { getHeadingLevel } from '../utils/inlineMarkdown';
import { LayoutName } from '../utils/layouts';
import { Block } from '../utils/noteModel';
import { Band, Cap, Obstacle, PAGE, STEP, TEXT_HEIGHT, TextPlace, bandsForColumn, columnBox, columnsPerPage, pageCount, roomAbove, roomBetween, textWidth } from '../utils/pageFlow';
import { GAP, ROW, rectFor } from '../utils/pageGrid';
import { readPicture } from '../utils/pictures';
import { startsTurned } from '../utils/richText';
import { StyleSheet, resolveText } from '../utils/styles';
import { headLength } from './PageFlow';
import { textBox } from './turnedText';
import { SectionLayout } from './usePages';

/** How a paragraph stands in the flow. */
export interface FlowText {
  isIndented: boolean;
  spaceBelow: number;
  capWidth: number | null; // null: no drop cap
  hasCap?: boolean; // Also when there is no room for it
}

interface SectionFlowProps {
  index: number;
  layout: LayoutName | null;
  isOverPicture: boolean; // The text stands over a picture that fills the page
  blocks: Block[]; // Without the pictures that have a place on a page
  columns: string;
  text: TextPlace;
  start: number; // Its first page in the note
  pages: number;
  placed: { page: number }[]; // Pictures that have a place, which need their page also without text
  obstacles: Obstacle[];
  sheetOf: (block: Block) => StyleSheet;
  dropCapId: string | null; // The paragraph that starts the note, see hasDropCap
  top: React.ReactNode; // Older layers at the top of the note
  children: (block: Block, text: FlowText) => React.ReactNode;
  onLayout: (index: number, layout: SectionLayout) => void;
}

interface Measured {
  head: number;
  above: number; // Kept free between the head and the text, when the text stands lower
  caps: Record<string, Cap>;
}

const MAX_PASSES = 6;
const MAX_FRAMES = 10; // With that many passes each
const LAYOUT_HEAD_PAD = 6; // Below a head that is large
const CAP_LINES = 3;
const ASCENDER = 0.6; // How high letters stand on their line, for their size, less what may touch
const BESIDE_CAP = 64; // Where less than this is left for words beside the letter, there is no drop cap

/** Older browsers can't lower a first letter without a float, and floats would send it to the last page. */
const hasInitialLetter = () => CSS.supports('initial-letter', '3') || CSS.supports('-webkit-initial-letter', '3');

const FlowSpacers = React.memo(({ columns }: { columns: Band[][] }) =>
  columns.map((bands, column) =>
    bands.map(({ height, left, right }, i) => (
      <React.Fragment key={`${column}/${i}`}>
        <div className="flow-spacer" style={{ float: 'left', clear: 'left', height, width: left }} />
        <div className="flow-spacer" style={{ float: 'right', clear: 'right', height, width: right }} />
      </React.Fragment>
    ))
  )
);

const styleOf = (block: Block): StyleName | null => parseTextLine(block.attrsLine).style;
const isPlainBody = (block: Block | undefined) => block?.kind === 'text' && (styleOf(block) ?? 'body') === 'body' && !getHeadingLevel(block.text);

const SPACE_BELOW: Record<StyleName, number> = { headline: 12, byline: 18, intro: 18, body: 24, quote: 24, caption: 24 };

/** Paragraphs that follow each other are told apart by an indent, everything else by a free line. */
function flowText(blocks: Block[], at: number, sheetOf: SectionFlowProps['sheetOf'], capWidth: number | null): FlowText {
  const [before, block, after] = [blocks[at - 1], blocks[at], blocks[at + 1]];
  const { align, turn, tilt } = resolveText(sheetOf(block), block.attrsLine);
  const isTurned = turn !== 0 || tilt !== 0;
  const isBody = isPlainBody(block);
  const isHeading = getHeadingLevel(block.text) > 0 && !styleOf(block);
  return {
    isIndented: !isTurned && isBody && isPlainBody(before) && (capWidth === null || capWidth < 0) && (align === 'left' || align === 'justify'),
    spaceBelow: isBody && isPlainBody(after) ? (isTurned ? ROW / 2 : 0) : isHeading ? 6 : SPACE_BELOW[styleOf(block) ?? 'body'],
    // In the box of a turned paragraph, the lines give way to the letter by themselves
    capWidth: capWidth === null ? null : isTurned ? 0 : capWidth < 0 ? null : capWidth,
    hasCap: capWidth !== null && !isTurned,
  };
}

// What browsers draw as the first letter: the quotes before it and the marks right after it belong to it
const FIRST_LETTER = /^[\s\p{P}]*(?:[\p{L}\p{N}]\p{M}*|\S)[\p{Ps}\p{Pe}\p{Pi}\p{Pf}\p{Po}]*/u;

/** Where the text goes on after a drop cap. */
function afterCap(el: HTMLElement): DOMRect | null {
  const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, (node) => (node.parentElement!.classList.contains('md-mark') ? NodeFilter.FILTER_SKIP : NodeFilter.FILTER_ACCEPT)).nextNode();
  const length = text?.nodeValue?.match(FIRST_LETTER)?.[0].length;
  if (!text || !length) return null;
  const range = document.createRange();
  range.setStart(text, Math.min(length, text.nodeValue!.length - 1));
  range.setEnd(text, Math.min(length + 1, text.nodeValue!.length));
  return range.getClientRects()[0] ?? null;
}

/** The room of a drop cap: 0 until it is measured, less than that when it has none. */
const capRoom = (cap: Cap | undefined) => (!cap ? 0 : cap.height > 0 ? cap.width : -1);

/** Where the text after a picture behind or over it begins. A paragraph starts higher than its first line when a head or a picture is above it. */
function lineAfter(el: HTMLElement, scale: number): { left: number; top: number } {
  let next = el.nextElementSibling;
  while (next?.matches('[data-loose]')) next = next.nextElementSibling;
  if (!next?.matches('.mote-text')) return (next ?? el).getBoundingClientRect();
  const range = document.createRange();
  range.selectNodeContents(next);
  // The box of a drop cap is not on the line it begins
  const line = (next.matches('.page-cap') ? afterCap(next as HTMLElement) : null) ?? [...range.getClientRects()].find(({ width }) => width > 0);
  if (!line) return next.getClientRects()[0] ?? next.getBoundingClientRect();
  const lineHeight = parseFloat(getComputedStyle(next).lineHeight) * scale;
  return { left: line.left, top: line.top + line.height / 2 - lineHeight / 2 };
}

/** Paragraphs with lines that a picture makes shorter. */
function besidePictures(flow: HTMLElement, bands: Band[][], boxWidth: number): string[] {
  const box = flow.getBoundingClientRect();
  const scale = box.width / flow.offsetWidth;
  const short = bands.map((column) => {
    let y = 0;
    return column.flatMap(({ height, left, right }) => {
      const from = y;
      y += height;
      const isShort = left < boxWidth && (left > PAGE.side || right > PAGE.side);
      return isShort ? [[from, y]] : [];
    });
  });
  return [...flow.querySelectorAll<HTMLElement>('.mote-text[data-block]')].flatMap((el) => {
    const isBeside = [...textBox(el).getClientRects()].some((part) => {
      const [top, bottom] = [(part.top - box.top) / scale, (part.bottom - box.top) / scale];
      return short[Math.floor((part.left - box.left) / scale / boxWidth + 0.02)]?.some(([from, to]) => from < bottom - 1 && to > top + 1);
    });
    return isBeside ? [el.dataset.block!] : [];
  });
}

const tails = new Map<string, boolean>();

/** Whether the first letter reaches into the line below it, as Q does with its tail. */
function hasTail(el: HTMLElement): boolean {
  const letter = el.textContent?.match(FIRST_LETTER)?.[0].trim();
  if (!letter) return false;
  const { fontFamily, fontStyle, fontSize, lineHeight } = getComputedStyle(el);
  const key = [letter, fontFamily, fontStyle, fontSize, lineHeight].join();
  const known = tails.get(key);
  if (known !== undefined) return known;
  const pen = document.createElement('canvas').getContext('2d')!;
  pen.font = `${fontStyle} 400 100px ${fontFamily}`;
  const capital = pen.measureText('H').actualBoundingBoxAscent;
  const [size, line] = [parseFloat(fontSize), parseFloat(lineHeight)];
  const height = (CAP_LINES - 1) * line + (capital / 100) * size;
  const tail = (pen.measureText(letter).actualBoundingBoxDescent / capital) * height;
  tails.set(key, tail > line - ASCENDER * size);
  return tails.get(key)!;
}

const widths = new Map<string, number>();

/**
 * How wide a drop cap is with the space after it. Browsers cut the letter to its ink, which only shows
 * in where the text goes on, so a copy is measured beside no other text.
 */
function widthOfCap(el: HTMLElement): number {
  const { fontSize, lineHeight, fontWeight, fontStyle, letterSpacing } = el.style;
  const key = [fontSize, lineHeight, fontWeight, fontStyle, letterSpacing, el.dataset.editing, el.innerHTML.slice(0, 80)].join();
  const known = widths.get(key);
  if (known !== undefined) return known;
  const probe = document.createElement('div');
  probe.className = 'page-flow cap-probe';
  const copy = el.cloneNode(true) as HTMLElement;
  for (const name of ['data-block', 'contenteditable', 'tabindex']) copy.removeAttribute(name);
  copy.classList.add('page-cap');
  copy.style.setProperty('--cap', '0.5px'); // Its margin is then 0
  copy.style.textAlign = 'left';
  copy.style.textIndent = '0';
  probe.append(copy);
  el.closest('.page-section')!.append(probe);
  const [box, next] = [probe.getBoundingClientRect(), afterCap(copy)];
  const width = next ? Math.floor((next.left - box.left) / (box.width / probe.offsetWidth)) : 0;
  probe.remove();
  if (widths.size > 200) widths.clear();
  widths.set(key, width);
  return width;
}

export const SectionFlow: React.FC<SectionFlowProps> = (props) => {
  const { index, blocks, columns, start, pages, obstacles, sheetOf, top, onLayout } = props;
  const flowRef = useRef<HTMLDivElement | null>(null);
  const headRef = useRef<HTMLDivElement | null>(null);
  const [measured, setMeasured] = useState<Measured>({ head: 0, above: 0, caps: {} });
  const passes = useRef(0);
  const frames = useRef(0);
  const full = useRef(''); // Text that has no room to stand lower
  const [, setLoaded] = useState(0);

  // Headline, byline and intro run across all columns, and so do the older layers above them
  const isSplit = columnsPerPage(columns) > 1;
  // On a single column the head only helps browsers balance its lines, which they don't when a band ends right below
  const wanted = isSplit || (props.layout === 'essay' && props.text === 'top') ? headLength(blocks) : 0;
  const isAllHead = isSplit && !blocks.slice(wanted).some(({ kind }) => kind === 'text');
  const headKey = [columns, isAllHead, ...blocks.slice(0, wanted).map((block) => block.id + styleOf(block))].join();
  const [tall, setTall] = useState({ key: '', headed: 0 }); // A head with more in it than one page can hold
  const headed = tall.key === headKey ? tall.headed : wanted;
  const maxHead = TEXT_HEIGHT - (isAllHead ? 0 : isSplit ? 5 : 1) * ROW; // Leaves some lines for the text below it, if there is any
  const [head, rest] = [blocks.slice(0, headed), blocks.slice(headed)];
  // Text at the bottom goes down alone
  const hasHead = headed > 0 || (top !== null && (isSplit || props.text !== 'top'));

  // One page more than needed, so that typing on to a new page finds its margins there already
  const count = columnsPerPage(columns) * (pages + 1);
  const { x: offset, width: boxWidth } = columnBox(0, columns);
  const headHeight = (hasHead ? measured.head : 0) + (props.text === 'top' ? 0 : measured.above);
  const key = JSON.stringify([columns, count, obstacles, headHeight, measured.head, measured.caps]);
  const bands = useMemo(
    () => Array.from({ length: count }, (_, i) => bandsForColumn(i, columns, obstacles, headHeight, Object.values(measured.caps))),
    [key]
  );
  // Only what the head reaches: browsers don't balance the lines of a headline when a band begins below them
  const headBands = useMemo(() => [bandsForColumn(0, '1', obstacles.filter(({ rect }) => rect.y < PAGE.top + measured.head))], [key]);

  // Runs after every change, before anything is painted
  useLayoutEffect(() => {
    const flow = flowRef.current!;
    const box = flow.getBoundingClientRect();
    const scale = box.width / flow.offsetWidth;
    const anyColumnAt = (left: number) => Math.max(0, Math.floor((left - box.left) / scale / boxWidth + 0.02));
    const columnAt = (left: number) => Math.min(count - 1, anyColumnAt(left));

    const tooLow = [...(headRef.current?.querySelectorAll<HTMLElement>(':scope > :is([data-block], .turned-text)') ?? [])].findIndex((el) => (el.getBoundingClientRect().bottom - box.top) / scale > maxHead);
    if (tooLow >= 0) return setTall({ key: headKey, headed: tooLow });

    const lastHead = headRef.current?.lastElementChild;
    const headEnd = lastHead ? (lastHead.getBoundingClientRect().bottom - box.top) / scale + parseFloat(getComputedStyle(lastHead).marginBottom) + (props.layout ? LAYOUT_HEAD_PAD : 0) : 0;
    const next: Measured = { head: Math.min(maxHead + ROW, Math.ceil(headEnd / ROW) * ROW), above: 0, caps: {} };

    for (const el of flow.querySelectorAll<HTMLElement>('[data-cap]')) {
      const after = afterCap(el);
      if (!after) continue;
      const column = columnAt(after.left);
      const width = widthOfCap(el);
      const lineHeight = parseFloat(getComputedStyle(el).lineHeight);
      const middle = (after.top + after.height / 2 - box.top) / scale;
      // From within the first line into the last one, but not past them, or the blocks above and below give way too, and then a cap above
      const y = Math.max(0, Math.ceil((middle - lineHeight / 2) / STEP - 0.1) * STEP) + STEP;
      const height = Math.round(((CAP_LINES + (hasTail(el) ? 1 : 0)) * lineHeight) / STEP) * STEP - 3 * STEP;
      const hasRoom = roomBetween(bandsForColumn(column, columns, obstacles), boxWidth, y - STEP, y + height) - width >= BESIDE_CAP;
      next.caps[el.dataset.block!] = hasRoom ? { column, y, height, width } : { column, y: 0, height: 0, width: 0 };
    }

    const layout: SectionLayout = { pages: 1, loose: {}, beside: isSplit || obstacles.length === 0 ? [] : besidePictures(flow, bands.map((_, i) => bandsForColumn(i, columns, obstacles)), boxWidth) };
    for (const el of flow.parentElement!.querySelectorAll<HTMLElement>('[data-loose]')) {
      const isInHead = !flow.contains(el);
      const { left, top: y } = lineAfter(el, scale);
      const column = columnAt(left);
      const { page, x, left: inset } = columnBox(isInHead ? 0 : column, isInHead ? '1' : columns);
      const picture = readPicture(blocks.find(({ id }) => id === el.dataset.loose)!.text)!;
      const { col, span, down } = picture;
      const width = isInHead ? textWidth(0, '1') : textWidth(column, columns);
      const rect = rectFor({ col, span, down, rows: picture.rows ?? 10 }, { width, gap: GAP, row: ROW });
      const from = PAGE.top + Math.round((y - box.top) / scale) + rect.y;
      layout.loose[el.dataset.loose!] = { page: page + 1, rect: { ...rect, x: x + inset + rect.x, y: Math.max(0, Math.min(PAGE.height - rect.height, from)) } };
    }

    const last = flow.lastElementChild?.matches('[data-too-large]') ? flow.lastElementChild.firstElementChild : flow.lastElementChild;
    const parts = last?.matches('.flow-spacer') ? null : last?.getClientRects();
    // Text without a page yet goes on in more columns to the right, so that a long note is there at once
    const ends = parts?.length ? anyColumnAt(parts[parts.length - 1].left) + 1 : 0;
    layout.pages = pageCount(ends, columns, props.placed);

    if (props.text !== 'top' && parts?.length) {
      const words = JSON.stringify([headKey, props.text, obstacles, blocks.map(({ attrsLine, text }) => attrsLine + text)]);
      const height = (parts[parts.length - 1].bottom - box.top) / scale - headHeight;
      // Beside pictures the text may need more lines further down. Then it stays at the top
      if (ends > 1 && measured.above > 0) full.current = words;
      if (ends === 1 && full.current !== words) next.above = roomAbove(TEXT_HEIGHT - next.head - height, props.text);
      if (next.above > 0) layout.free = { y: PAGE.top + next.head, height: next.above };
    }

    if (props.layout) {
      const right = box.left + PAGE.width * scale - 1;
      const own = [...flow.querySelectorAll('.mote-text')].flatMap((el) => [...textBox(el as HTMLElement).getClientRects()]).filter(({ left }) => left < right);
      const end = Math.max(next.head, ...own.map(({ bottom }) => (bottom - box.top) / scale));
      if (TEXT_HEIGHT - end > ROW) layout.low = { y: Math.round(PAGE.top + end), height: Math.round(TEXT_HEIGHT - end) };
    }

    // Every pass can move the lines once more. After a few they go on in the next frame, and after some of those it has to be good enough.
    if (passes.current >= MAX_PASSES) {
      if (layout.pages > pages || frames.current++ < MAX_FRAMES) requestAnimationFrame(() => setLoaded((times) => times + 1)); // No text may be left without a page
      return;
    }
    const isSame = JSON.stringify(next) === JSON.stringify(measured);
    if (!isSame || layout.pages !== pages) {
      if (passes.current++ === 0) requestAnimationFrame(() => (passes.current = 0));
    } else frames.current = 0;
    if (!isSame) setMeasured(next);
    onLayout(index, layout);
  });

  // Fonts and pictures change the lines when they arrive
  useEffect(() => {
    const loaded = () => {
      widths.clear();
      tails.clear();
      setLoaded((times) => times + 1);
    };
    document.fonts.addEventListener('loadingdone', loaded);
    document.fonts.ready.then(loaded);
    return () => document.fonts.removeEventListener('loadingdone', loaded);
  }, []);

  const capWidth = (block: Block) => {
    const { dropCap } = resolveText(sheetOf(block), block.attrsLine);
    const hasCap = block.kind === 'text' && (dropCap ?? block.id === props.dropCapId) && !startsTurned(block.text);
    return hasCap && hasInitialLetter() ? capRoom(measured.caps[block.id]) : null;
  };

  return (
    <div data-section-flow={index} data-layout={props.layout ?? undefined} data-over={props.isOverPicture || undefined} className="page-section" style={{ left: start * PAGE.width, '--aside': `${isSplit ? PAGE.gap : PAGE.side - 4}px` } as React.CSSProperties} onLoadCapture={() => setLoaded((times) => times + 1)}>
      {hasHead && (
        <div ref={headRef} className="page-flow page-head" style={{ top: PAGE.top, width: PAGE.width }}>
          <FlowSpacers columns={headBands} />
          {top}
          {head.map((block, i) => props.children(block, flowText(blocks, i, sheetOf, null)))}
        </div>
      )}
      <div
        ref={flowRef}
        data-flow={index}
        data-flow-columns={count}
        className="page-flow"
        style={{ left: offset, top: PAGE.top, width: boxWidth * count, height: TEXT_HEIGHT, columnCount: count }}
      >
        <FlowSpacers columns={bands} />
        {!hasHead && top}
        {rest.map((block, i) => props.children(block, flowText(blocks, headed + i, sheetOf, capWidth(block))))}
      </div>
    </div>
  );
};
