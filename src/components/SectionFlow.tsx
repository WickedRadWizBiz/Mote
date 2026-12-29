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
import { Block } from '../utils/noteModel';
import { Band, Cap, Obstacle, PAGE, STEP, TEXT_HEIGHT, bandsForColumn, columnBox, columnsPerPage, pageCount, textWidth } from '../utils/pageFlow';
import { GAP, ROW, rectFor } from '../utils/pageGrid';
import { readPicture } from '../utils/pictures';
import { StyleSheet, resolveText } from '../utils/styles';
import { headLength } from './PageFlow';
import { SectionLayout } from './usePages';

/** How a paragraph stands in the flow. */
export interface FlowText {
  isIndented: boolean;
  spaceBelow: number;
  capWidth: number | null; // null: no drop cap
}

interface SectionFlowProps {
  index: number;
  blocks: Block[]; // Without the pictures that have a place on a page
  columns: string;
  start: number; // Its first page in the note
  pages: number;
  placed: { page: number }[]; // Pictures that have a place, which need their page also without text
  obstacles: Obstacle[];
  sheet: StyleSheet;
  dropCapId: string | null; // The paragraph that starts the note, see hasDropCap
  top: React.ReactNode; // Older layers at the top of the note
  children: (block: Block, text: FlowText) => React.ReactNode;
  onLayout: (index: number, layout: SectionLayout) => void;
}

interface Measured {
  head: number;
  caps: Record<string, Cap>;
}

const MAX_PASSES = 6;
const MAX_HEAD = TEXT_HEIGHT - 5 * ROW; // Leaves some lines for the text below it
const CAP_LINES = 3;
const CAP_GAP = 8;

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
function flowText(blocks: Block[], at: number, sheet: StyleSheet, capWidth: number | null): FlowText {
  const [before, block, after] = [blocks[at - 1], blocks[at], blocks[at + 1]];
  const { align } = resolveText(sheet, block.attrsLine);
  const isBody = isPlainBody(block);
  const isHeading = getHeadingLevel(block.text) > 0 && !styleOf(block);
  return {
    isIndented: isBody && isPlainBody(before) && capWidth === null && (align === 'left' || align === 'justify'),
    spaceBelow: isBody && isPlainBody(after) ? 0 : isHeading ? 6 : SPACE_BELOW[styleOf(block) ?? 'body'],
    capWidth,
  };
}

/** The part of a paragraph that is drawn as a drop cap: its first letter with the quotes before it. */
function firstLetter(el: HTMLElement): { cap: DOMRect; next: DOMRect } | null {
  const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, (node) => (node.parentElement!.classList.contains('md-mark') ? NodeFilter.FILTER_SKIP : NodeFilter.FILTER_ACCEPT)).nextNode();
  const length = text?.nodeValue?.match(/^[\s\p{P}]*[\p{L}\p{N}]/u)?.[0].length;
  if (!text || !length) return null;
  const range = document.createRange();
  range.setStart(text, 0);
  range.setEnd(text, length);
  const cap = range.getBoundingClientRect();
  range.setStart(text, length);
  range.setEnd(text, Math.min(text.nodeValue!.length, length + 1));
  return { cap, next: range.getClientRects()[0] ?? cap };
}

export const SectionFlow: React.FC<SectionFlowProps> = (props) => {
  const { index, blocks, columns, start, pages, obstacles, sheet, top, onLayout } = props;
  const flowRef = useRef<HTMLDivElement | null>(null);
  const headRef = useRef<HTMLDivElement | null>(null);
  const [measured, setMeasured] = useState<Measured>({ head: 0, caps: {} });
  const passes = useRef(0);

  // Headline, byline and intro run across all columns, and so do the older layers above them
  const isSplit = columnsPerPage(columns) > 1;
  const wanted = isSplit ? headLength(blocks) : 0;
  const headKey = [columns, ...blocks.slice(0, wanted).map((block) => block.id + styleOf(block))].join();
  const [tall, setTall] = useState({ key: '', headed: 0 }); // A head with more in it than one page can hold
  const headed = tall.key === headKey ? tall.headed : wanted;
  const [head, rest] = [blocks.slice(0, headed), blocks.slice(headed)];
  const hasHead = isSplit && (headed > 0 || top !== null);

  // One page more than needed, so that typing on to a new page finds its margins there already
  const count = columnsPerPage(columns) * (pages + 1);
  const { x: offset, width: boxWidth } = columnBox(0, columns);
  const headHeight = hasHead ? measured.head : 0;
  const key = JSON.stringify([columns, count, obstacles, headHeight, measured.caps]);
  const bands = useMemo(
    () => Array.from({ length: count }, (_, i) => bandsForColumn(i, columns, obstacles, headHeight, Object.values(measured.caps))),
    [key]
  );
  const headBands = useMemo(() => [bandsForColumn(0, '1', obstacles)], [key]);

  // Runs after every change, before anything is painted
  useLayoutEffect(() => {
    const flow = flowRef.current!;
    const box = flow.getBoundingClientRect();
    const scale = box.width / flow.offsetWidth;
    const columnAt = (left: number) => Math.floor((left - box.left) / scale / boxWidth + 0.02);

    const tooLow = [...(headRef.current?.querySelectorAll<HTMLElement>(':scope > [data-block]') ?? [])].findIndex((el) => (el.getBoundingClientRect().bottom - box.top) / scale > MAX_HEAD);
    if (tooLow >= 0) return setTall({ key: headKey, headed: tooLow });

    const lastHead = headRef.current?.lastElementChild;
    const headEnd = lastHead ? (lastHead.getBoundingClientRect().bottom - box.top) / scale + parseFloat(getComputedStyle(lastHead).marginBottom) : 0;
    const next: Measured = { head: Math.min(MAX_HEAD + ROW, Math.ceil(headEnd / ROW) * ROW), caps: {} };

    for (const el of flow.querySelectorAll<HTMLElement>('.page-cap')) {
      const letter = firstLetter(el);
      if (!letter) continue;
      const lineHeight = parseFloat(getComputedStyle(el).lineHeight);
      const middle = (letter.next.top + letter.next.height / 2 - box.top) / scale;
      next.caps[el.dataset.block!] = {
        column: columnAt(letter.next.left),
        // From the first line into the last one, but not past them, or the blocks above and below give way too
        y: Math.max(0, Math.ceil((middle - lineHeight / 2) / STEP - 0.1) * STEP),
        height: Math.round((CAP_LINES * lineHeight) / STEP) * STEP - 2 * STEP,
        width: Math.floor(letter.cap.width / scale + 0.01) + CAP_GAP,
      };
    }

    const layout: SectionLayout = { pages: 1, loose: {} };
    for (const el of flow.querySelectorAll<HTMLElement>('[data-loose]')) {
      const { left, top: y } = el.getBoundingClientRect();
      const column = columnAt(left);
      const { page, x, left: inset } = columnBox(column, columns);
      const picture = readPicture(blocks.find(({ id }) => id === el.dataset.loose)!.text)!;
      const { col, span, down } = picture;
      const rect = rectFor({ col, span, down, rows: picture.rows ?? 10 }, { width: textWidth(column, columns), gap: GAP, row: ROW });
      const from = PAGE.top + Math.round((y - box.top) / scale) + rect.y;
      layout.loose[el.dataset.loose!] = { page: page + 1, rect: { ...rect, x: x + inset + rect.x, y: Math.max(0, Math.min(PAGE.height - rect.height, from)) } };
    }

    const parts = flow.lastElementChild?.matches('.flow-spacer') ? null : flow.lastElementChild?.getClientRects();
    const ends = parts?.length ? columnAt(parts[parts.length - 1].left) + 1 : 0;
    layout.pages = pageCount(ends, columns, props.placed);

    // Every pass can move the lines once more. After a few it has to be good enough.
    if (passes.current >= MAX_PASSES) return;
    const isSame = JSON.stringify(next) === JSON.stringify(measured);
    if (!isSame || layout.pages !== pages) {
      if (passes.current++ === 0) requestAnimationFrame(() => (passes.current = 0));
    }
    if (!isSame) setMeasured(next);
    onLayout(index, layout);
  });

  // Fonts and pictures change the lines when they arrive
  const [, setLoaded] = useState(0);
  useEffect(() => {
    const loaded = () => setLoaded((times) => times + 1);
    document.fonts.addEventListener('loadingdone', loaded);
    document.fonts.ready.then(loaded);
    return () => document.fonts.removeEventListener('loadingdone', loaded);
  }, []);

  const capWidth = (block: Block) => {
    const { dropCap } = resolveText(sheet, block.attrsLine);
    const hasCap = block.kind === 'text' && (dropCap ?? block.id === props.dropCapId);
    return hasCap && hasInitialLetter() ? (measured.caps[block.id]?.width ?? 0) : null;
  };

  return (
    <div data-section-flow={index} className="page-section" style={{ left: start * PAGE.width }} onLoadCapture={() => setLoaded((times) => times + 1)}>
      {hasHead && (
        <div ref={headRef} className="page-flow" style={{ top: PAGE.top, width: PAGE.width }}>
          <FlowSpacers columns={headBands} />
          {top}
          {head.map((block, i) => props.children(block, flowText(blocks, i, sheet, null)))}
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
        {rest.map((block, i) => props.children(block, flowText(blocks, headed + i, sheet, capWidth(block))))}
      </div>
    </div>
  );
};
