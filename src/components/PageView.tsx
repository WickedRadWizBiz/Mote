/**
 * The note on fixed pages, side by side in one row. The row is laid out at the real size of the pages and
 * shrunk or enlarged as a whole, so the lines break the same on every screen and in print. Swiping is the
 * browser's own scrolling, which stops at every page.
 *
 * Only draws. Gestures and changes to the note live in PageEditor.
 */

import React, { useLayoutEffect, useRef, useState } from 'react';
import { clipTurned, turnedRect } from '../utils/angles';
import { parseTextLine } from '../utils/directives';
import { boxFill } from '../utils/fills';
import { coversFolio, foliosFor, noteTitle } from '../utils/folios';
import { layoutOf, needsPicture } from '../utils/layouts';
import { ParsedDocument, readMask } from '../utils/markdownParser';
import { Block, Section } from '../utils/noteModel';
import { outlineAt, turnedOutline } from '../utils/outline';
import { CAPTION_GAP, Obstacle, PAGE, PAGE_GRID, STEP, WRAP_PAD, pageRect } from '../utils/pageFlow';
import { Rect } from '../utils/pageGrid';
import { readPage } from '../utils/pictureMenus';
import { Picture, readPicture } from '../utils/pictures';
import { SolarPalette } from '../utils/solarMath';
import { StyleSheet, resolveText } from '../utils/styles';
import { Photos } from '../utils/usePhotos';
import { BackdropLayer, DepthSplitLayer, MaskRole, MaskedText, OverlayLayer } from './CanvasLayers';
import { hasDropCap } from './PageFlow';
import { PageFolio } from './PageFolio';
import { PaperRect, PictureBlock } from './PictureBlock';
import { FlowText, SectionFlow } from './SectionFlow';
import { TextBlock } from './TextBlock';
import { useOutlines } from './useOutlines';
import { Pages } from './usePages';
import { GridGuide } from './usePictureDrag';

interface PageViewProps {
  pages: Pages;
  sections: Section[];
  blocks: Block[]; // Of the whole note
  parsedDoc: ParsedDocument;
  sheetOf: (block: Block) => StyleSheet;
  letters: number; // Of the body style
  guides: string;
  isFogged: boolean;
  photos: Photos;
  palette: SolarPalette;
  selectedId: string | null;
  isInside: boolean;
  gridGuide: GridGuide | null;
  room: number; // Kept free below the page, for the keyboard or a panel
  header: React.ReactNode;
  onTextChange: (id: string, text: string) => void;
  onDone: (id: string, isGoingOn: boolean) => void;
  onChoosePicture: (id: string) => void;
  onFillSlot: (section: number) => void;
}

const BAR = 56;
const BELOW = 12;
const TRIM = 5; // Taken off the paper at its outer edges on the screen, so that pages stand apart
const CAPTION_ROOM = 24; // Less than this below a picture is no place for its caption
const LEAST_SLOT = 130;
const STILL = { dx: 0, dy: 0, trackingBoost: 0 };

interface Placed {
  block: Block;
  picture: Picture;
  section: number;
}

/** Six columns and even rows on one page, shown only while a picture moves. */
const PaperGrid: React.FC<{ guide: GridGuide }> = ({ guide }) => (
  <div aria-hidden="true" data-grid data-leaving={guide.isLeaving || undefined} className="page-grid" style={{ backgroundSize: `100% ${PAGE.row}px` }}>
    <div style={{ left: PAGE.side, width: PAGE_GRID.width, columnGap: PAGE.gap }}>
      {Array.from({ length: 6 }, (_, i) => (
        <span key={i} />
      ))}
    </div>
  </div>
);

export const PageView: React.FC<PageViewProps> = (props) => {
  const { pages, sections, blocks, parsedDoc, sheetOf, photos, palette, selectedId } = props;
  const { view, fit, starts, layouts, total, lead } = pages;
  const { scale, perView, spread, side, top } = fit;

  // --------------------------------------------------------------------------------- Pictures

  const [tallness, setTallness] = useState<Record<string, number>>({}); // Of the captions below pictures
  const captionsRef = useRef<Record<string, HTMLElement | null>>({});
  const pictures: Placed[] = sections.flatMap(({ blocks: own }, section) =>
    own.flatMap((block) => (block.kind === 'picture' ? [{ block, picture: readPicture(block.text)!, section }] : []))
  );
  const placed = pictures.filter(({ picture }) => picture.page !== null);
  const placeOf = (picture: Picture) => ({ ...picture, rows: picture.rows ?? 10 });
  const frameOf = (picture: Picture) => pageRect(placeOf(picture), picture.bleed);
  /** What it covers: a turned picture needs another box than its straight frame. */
  const coverOf = (picture: Picture) => turnedRect(frameOf(picture), picture.turn, picture.round === 'full');
  const framed = ({ picture }: Placed) => {
    const { width, height } = frameOf(picture);
    return { picture, src: photos.src(picture.url), width, height };
  };
  const inText = placed.filter(({ picture }) => picture.layer === 'text');
  const maskOf = useOutlines(inText.filter(({ picture }) => picture.wrap === 'outline').map(framed));
  /** In a layout, a caption right after a picture that has a place stands below it, or above it at the bottom of the page. */
  const captions = sections.flatMap(({ attrs, blocks: own }, section) =>
    !layoutOf(attrs)
      ? []
      : inText.flatMap((item) => {
          const block = item.section === section ? own[own.indexOf(item.block) + 1] : undefined;
          if (block?.kind !== 'text' || parseTextLine(block.attrsLine).style !== 'caption') return [];
          const { x, width } = frameOf(item.picture);
          const { y, height } = coverOf(item.picture);
          const [left, right] = [Math.max(x, PAGE.side), Math.min(x + width, PAGE.width - PAGE.side)];
          const isAbove = y + height > PAGE.height - PAGE.bottom - CAPTION_ROOM;
          const tall = tallness[block.id] ?? 0;
          const rect = { x: left, y: isAbove ? y - CAPTION_GAP - tall : y + height + CAPTION_GAP, width: right - left, height: tall };
          return [{ item, block, section, isAbove, rect }];
        })
  );
  const captionObstacles = (of: number): Obstacle[] =>
    captions
      .filter(({ section, rect }) => section === of && rect.height > 0)
      .map(({ item: { picture }, rect }) => ({ page: picture.page! - 1, rect, wrap: picture.wrap === 'jump' ? 'jump' : 'box', isAtTop: picture.bleed && picture.row === 1 && picture.span === 6 }));
  // Its lines are known once it is drawn
  useLayoutEffect(() => {
    const next = Object.fromEntries(captions.map(({ block }) => [block.id, Math.ceil((captionsRef.current[block.id]?.offsetHeight ?? 0) / STEP) * STEP]));
    if (JSON.stringify(next) !== JSON.stringify(tallness)) setTallness(next);
  });

  const obstaclesOf = (section: number): Obstacle[] => [...captionObstacles(section), ...picturesInText(section)];
  const picturesInText = (section: number): Obstacle[] =>
    inText
      .filter((item) => item.section === section)
      .map((item) => {
        const { page, wrap, turn, bleed, row, span } = item.picture;
        const [frame, rect] = [frameOf(item.picture), coverOf(item.picture)];
        const own = { page: page! - 1, rect, wrap, isAtTop: bleed && row === 1 && span === 6 };
        const mask = wrap === 'outline' ? maskOf(framed(item)) : undefined;
        if (mask) return { ...own, ...outlineAt(mask, frame, turn, rect, WRAP_PAD) };
        // Text beside a turned frame follows its sides
        if (turn && wrap !== 'jump') return { ...own, rect: turnedRect(frame, turn), wrap: 'outline', outline: turnedOutline(frame.width, frame.height, turn, WRAP_PAD) };
        return own;
      });

  /** Bleeding pictures end where the paper is cut on the screen. */
  const isLeft = (page: number) => (page + lead) % perView === 0;
  const isRight = (page: number) => (page + lead) % perView === perView - 1;
  const trims = (page: number) => ({ left: isLeft(page) || page === 0 ? TRIM : 0, right: isRight(page) || page === total - 1 ? TRIM : 0 });
  const onStrip = (page: number, rect: Rect, turn: number): PaperRect => {
    const { x, y, width, height } = rect;
    const { left, right } = trims(page);
    if (turn) return { ...rect, page, x: page * PAGE.width + x, clip: clipTurned(rect, turn, { x: left, y: 0, width: PAGE.width - left - right, height: PAGE.height }) };
    const [from, to] = [Math.max(x, x < PAGE.side ? left : 0), Math.min(x + width, PAGE.width - (x + width > PAGE.width - PAGE.side ? right : 0))];
    return { page, x: page * PAGE.width + from, y, width: to - from, height, cut: { left: from - x, right: x + width - to } };
  };

  /** How far up the words reach over a picture, for the paper to rise just as far. */
  const wordsOver = (section: number): number | undefined => {
    const { free: room } = layouts[section];
    return room && PAGE.height - room.y - room.height;
  };

  const hasCaption = (section: number, block: Block) => {
    const next = sections[section].blocks[sections[section].blocks.indexOf(block) + 1];
    return layoutOf(sections[section].attrs) !== null && next?.kind === 'text' && parseTextLine(next.attrsLine).style === 'caption';
  };

  const drawPicture = ({ block, picture, section }: Placed, paper: PaperRect | 'column') => (
    <PictureBlock
      key={block.id}
      id={block.id}
      picture={picture}
      src={photos.src(picture.url)}
      hasTextBelow={false}
      usedRows={0}
      paper={paper}
      hasCaption={paper === 'column' && hasCaption(section, block)}
      words={picture.scrim === 'bottom' ? wordsOver(section) : undefined}
      pageSide={0}
      isSelected={block.id === selectedId}
      isInside={block.id === selectedId && props.isInside}
      onChoose={props.onChoosePicture}
    />
  );

  /** Behind or over the text, pictures without a place stand where the paragraph after them starts. */
  const isLoose = ({ picture }: Placed) => picture.page === null && picture.layer !== 'text';
  const free = pictures.flatMap((item) => {
    if (item.picture.page !== null) {
      const page = starts[item.section] + item.picture.page - 1;
      return [{ item, page, rect: frameOf(item.picture) }];
    }
    const spot = isLoose(item) ? layouts[item.section].loose[item.block.id] : undefined;
    return spot ? [{ item, page: starts[item.section] + spot.page - 1, rect: spot.rect }] : [];
  });

  // --------------------------------------------------------------------------- Layouts and page numbers

  const looks = sections.map(({ attrs }) => readPage(attrs));
  const [{ layout: firstLayout }] = looks;
  const isOverPicture = (section: number) => looks[section].layout === 'cover' && placed.some((item) => item.section === section && item.picture.layer === 'under');
  const folios = foliosFor(
    sections,
    layouts.map((one) => one.pages),
    noteTitle(parsedDoc, blocks),
    (page) => free.some((item) => item.page === page && item.item.picture.layer !== 'over' && coversFolio(turnedRect(item.rect, item.item.picture.turn)))
  );

  /** Where a layout waits for a picture: in the free room of the page, or else at its lower edge, near the thumb. It is never saved or printed. */
  const slots = sections.flatMap(({ attrs, blocks: own }, section) => {
    if (!needsPicture(attrs, own)) return [];
    const { free, low } = layouts[section];
    const isAbove = looks[section].text === 'bottom';
    const room = isAbove ? free : low;
    const isFrame = room !== undefined && room.height >= LEAST_SLOT;
    const edge = PAGE.height + (low && low.height >= PAGE.row ? -8 : 8); // Over the edge only where the text ends at the last line
    const [y, end] = !isFrame ? [PAGE.height - PAGE.bottom, edge] : isAbove ? [room.y, room.y + room.height - 24] : [room.y + 24, room.y + room.height];
    return [{ section, isFrame, rect: { x: PAGE.side, y, width: PAGE_GRID.width, height: end - y } }];
  });

  // ------------------------------------------------------------------------------------- Text

  const backdropSrc = photos.src(parsedDoc.backdropAssets[0]?.url ?? '');
  const lastId = blocks[blocks.length - 1]?.id;
  const noteStart = blocks.find((block) => block.kind === 'text' && hasDropCap(blocks, block, { ...resolveText(sheetOf(block), block.attrsLine), dropCap: null }, firstLayout !== null));

  const drawBlock = (section: number) => (block: Block, flow: FlowText) => {
    if (block.kind === 'mask') {
      return (
        <div key={block.id} className="page-block">
          <MaskedText id={block.id} isBlock clip={readMask(block.text)!} backdropSrc={backdropSrc} />
        </div>
      );
    }
    if (block.kind === 'picture') {
      const item = { block, picture: readPicture(block.text)!, section };
      return isLoose(item) ? <div key={block.id} data-loose={block.id} /> : drawPicture(item, 'column');
    }
    return (
      <TextBlock
        key={block.id}
        id={block.id}
        text={block.text}
        look={resolveText(sheetOf(block), block.attrsLine)}
        hasDropCap={false}
        flow={flow}
        isLoose={false}
        isFogged={props.isFogged && block.id !== lastId}
        drift={STILL}
        onTextChange={props.onTextChange}
        onDone={props.onDone}
      />
    );
  };

  const maskRole: MaskRole | undefined =
    firstLayout === 'cover' ? { kind: 'masthead', color: 'var(--swatch-ink)' } : firstLayout ? { kind: 'kicker', color: 'var(--swatch-bronze)' } : undefined;
  const hasTop = parsedDoc.clippedSections.length > 0 || parsedDoc.depthSplitAssets.length > 0;
  const topLayers = !hasTop ? null : (
    <>
      {parsedDoc.depthSplitAssets.length > 0 && (
        <div className="page-block page-depth">
          <DepthSplitLayer parsedDoc={parsedDoc} photos={photos} tracking={props.letters} />
        </div>
      )}
      {parsedDoc.clippedSections.map((clip, i) => (
        <div key={i} className="page-block">
          <MaskedText id={`top:${i}`} clip={clip} backdropSrc={backdropSrc} role={maskRole} />
        </div>
      ))}
    </>
  );

  // Page breaks may only move together with the row, never on their own
  useLayoutEffect(() => {
    if (pages.current >= total) pages.goTo(total - 1, true);
  }, [total]);

  const spreads = Array.from({ length: Math.ceil((total + lead) / perView) }, (_, i) => i);
  const height = PAGE.height * scale;
  // While the pages are larger, the room below stays the same, or they would move when the keyboard goes
  const room = pages.isZoomed ? Math.max(props.room, view.height / 2) : props.room;

  return (
    <div className="pages" style={{ width: 2 * side + spreads.length * spread, height: pages.isSideways && !pages.isZoomed ? view.height : top + height + BELOW + BAR + room }}>
      <div className="pages-header" style={{ width: Math.min(view.width, Math.max(spread, 340)), left: Math.max(0, (view.width - Math.max(spread, 340)) / 2), paddingTop: view.inset + 10 }}>
        {props.header}
      </div>
      {spreads.map((i) => (
        <div key={i} className="pages-stop" style={{ left: side + i * spread, width: spread }} />
      ))}

      <div data-strip className="pages-strip" style={{ left: side + (lead * spread) / perView, top, width: total * PAGE.width, height: PAGE.height, transform: `scale(${scale})`, '--scale': scale } as React.CSSProperties}>
        {spreads.map((i) => {
          const [from, to] = [Math.max(0, i * perView - lead), Math.min(total, (i + 1) * perView - lead)];
          return <div key={i} className="paper-shadow" style={{ left: from * PAGE.width + TRIM, width: (to - from) * PAGE.width - 2 * TRIM }} />;
        })}
        {sections.flatMap(({ blocks: own }, section) => {
          const look = looks[section];
          return Array.from({ length: layouts[section].pages }, (_, i) => {
            const page = starts[section] + i;
            const { left, right } = trims(page);
            return (
              <div
                key={page}
                data-paper={page}
                data-section={section}
                data-page={i + 1}
                data-columns={look.columns}
                data-side={perView === 1 || (page === 0 && lead === 1) ? undefined : isLeft(page) ? 'left' : 'right'}
                data-is-last={page === total - 1 || undefined}
                className="paper"
                style={{ left: page * PAGE.width + left, width: PAGE.width - left - right }}
              >
                {look.fills.map((value, n) => (
                  <div key={n} aria-hidden="true" data-page-fill className="absolute inset-0 pointer-events-none" style={boxFill(value)} />
                ))}
                {props.guides !== 'off' && <div aria-hidden="true" className="page-guides" style={{ backgroundSize: `100% ${props.guides}px` }} />}
                {own.length === 0 && <span className="paper-empty">Tap to write</span>}
              </div>
            );
          });
        })}

        <div className="paper-layer" style={{ zIndex: -2 }}>
          {/* A wash without a picture under it would only make the first page of a layout look stained */}
          {(parsedDoc.backdropAssets.length > 0 || !firstLayout) && <BackdropLayer parsedDoc={parsedDoc} photos={photos} />}
        </div>

        {folios.map((folio, page) => folio && <PageFolio key={page} folio={folio} index={page} />)}

        {sections.map(({ blocks: own }, section) => (
          <SectionFlow
            key={section}
            index={section}
            layout={looks[section].layout}
            isOverPicture={isOverPicture(section)}
            text={looks[section].text}
            blocks={own.filter((block) => ![...placed.map((item) => item.block), ...captions.map((caption) => caption.block)].includes(block))}
            columns={looks[section].columns}
            start={starts[section]}
            pages={layouts[section].pages}
            placed={placed.filter((item) => item.section === section).map(({ picture }) => ({ page: picture.page! - 1 }))}
            obstacles={obstaclesOf(section)}
            sheetOf={sheetOf}
            dropCapId={noteStart?.id ?? null}
            top={section === 0 ? topLayers : null}
            onLayout={pages.report}
          >
            {drawBlock(section)}
          </SectionFlow>
        ))}

        {free.map(({ item, page, rect }) => drawPicture(item, onStrip(page, rect, item.picture.turn)))}

        {captions.map(({ block, section, item, isAbove, rect }) => (
          <div
            key={block.id}
            data-caption={item.block.id}
            ref={(el) => {
              captionsRef.current[block.id] = el;
            }}
            className="page-flow page-caption"
            style={{ left: (starts[section] + item.picture.page! - 1) * PAGE.width + rect.x, width: rect.width, ...(isAbove ? { bottom: PAGE.height - rect.y - rect.height } : { top: rect.y }) }}
          >
            {drawBlock(section)(block, { isIndented: false, spaceBelow: 0, capWidth: null })}
          </div>
        ))}

        {slots.map(({ section, isFrame, rect }) => (
          <div key={section} data-slot={isFrame ? 'frame' : 'line'} className="page-slot" style={{ left: starts[section] * PAGE.width + rect.x, top: rect.y, width: rect.width, height: rect.height }}>
            <button type="button" onClick={() => props.onFillSlot(section)}>
              Add picture
            </button>
          </div>
        ))}

        <div className="paper-layer" style={{ zIndex: 12 }}>
          <OverlayLayer parsedDoc={parsedDoc} palette={palette} photos={photos} hasStamp={false} />
        </div>
        {props.gridGuide?.page !== undefined && (
          <div className="paper-layer" style={{ left: props.gridGuide.page * PAGE.width, zIndex: 11 }}>
            <PaperGrid guide={props.gridGuide} />
          </div>
        )}
      </div>
    </div>
  );
};
