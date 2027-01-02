/**
 * The note on fixed pages, side by side in one row. The row is laid out at the real size of the pages and
 * shrunk or enlarged as a whole, so the lines break the same on every screen and in print. Swiping is the
 * browser's own scrolling, which stops at every page.
 *
 * Only draws. Gestures and changes to the note live in PageEditor.
 */

import React, { useLayoutEffect } from 'react';
import { boxFill } from '../utils/fills';
import { ParsedDocument, readMask } from '../utils/markdownParser';
import { Block, Section } from '../utils/noteModel';
import { Obstacle, PAGE, PAGE_GRID, pageRect } from '../utils/pageFlow';
import { Rect } from '../utils/pageGrid';
import { readPage } from '../utils/pictureMenus';
import { Picture, readPicture } from '../utils/pictures';
import { SolarPalette } from '../utils/solarMath';
import { StyleSheet, resolveText } from '../utils/styles';
import { Photos } from '../utils/usePhotos';
import { BackdropLayer, DepthSplitLayer, MaskedText, OverlayLayer } from './CanvasLayers';
import { hasDropCap } from './PageFlow';
import { PictureBlock } from './PictureBlock';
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
}

const BAR = 56;
const BELOW = 12;
const TRIM = 5; // Taken off the paper at its outer edges on the screen, so that pages stand apart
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
  const { view, fit, starts, layouts, total } = pages;
  const { scale, perView, spread, side, top } = fit;

  // --------------------------------------------------------------------------------- Pictures

  const pictures: Placed[] = sections.flatMap(({ blocks: own }, section) =>
    own.flatMap((block) => (block.kind === 'picture' ? [{ block, picture: readPicture(block.text)!, section }] : []))
  );
  const placed = pictures.filter(({ picture }) => picture.page !== null);
  const placeOf = (picture: Picture) => ({ ...picture, rows: picture.rows ?? 10 });
  const framed = ({ picture }: Placed) => {
    const { width, height } = pageRect(placeOf(picture), picture.bleed);
    return { picture, src: photos.src(picture.url), width, height };
  };
  const inText = placed.filter(({ picture }) => picture.layer === 'text');
  const outlineOf = useOutlines(inText.filter(({ picture }) => picture.wrap === 'outline').map(framed));
  const obstaclesOf = (section: number): Obstacle[] =>
    inText
      .filter((item) => item.section === section)
      .map((item) => ({
        page: item.picture.page! - 1,
        rect: pageRect(placeOf(item.picture), item.picture.bleed),
        wrap: item.picture.wrap,
        outline: item.picture.wrap === 'outline' ? outlineOf(framed(item)) : undefined,
      }));

  /** Bleeding pictures end where the paper is cut on the screen. */
  const trims = (page: number) => ({ left: page % perView === 0 ? TRIM : 0, right: page % perView === perView - 1 || page === total - 1 ? TRIM : 0 });
  const onStrip = (page: number, { x, y, width, height }: Rect): Rect => {
    const { left, right } = trims(page);
    const [from, to] = [Math.max(x, x < PAGE.side ? left : 0), Math.min(x + width, PAGE.width - (x + width > PAGE.width - PAGE.side ? right : 0))];
    return { x: page * PAGE.width + from, y, width: to - from, height };
  };

  const drawPicture = ({ block, picture }: Placed, paper: Rect | 'column') => (
    <PictureBlock
      key={block.id}
      id={block.id}
      picture={picture}
      src={photos.src(picture.url)}
      hasTextBelow={false}
      usedRows={0}
      paper={paper}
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
      return [{ item, page, rect: pageRect(placeOf(item.picture), item.picture.bleed) }];
    }
    const spot = isLoose(item) ? layouts[item.section].loose[item.block.id] : undefined;
    return spot ? [{ item, page: starts[item.section] + spot.page - 1, rect: spot.rect }] : [];
  });

  // ------------------------------------------------------------------------------------- Text

  const backdropSrc = photos.src(parsedDoc.backdropAssets[0]?.url ?? '');
  const lastId = blocks[blocks.length - 1]?.id;
  const capBlock = blocks.find((block) => block.kind === 'text' && hasDropCap(blocks, block, { ...resolveText(sheetOf(block), block.attrsLine), dropCap: null }));

  const drawBlock = (section: number) => (block: Block, flow: FlowText) => {
    if (block.kind === 'mask') {
      return (
        <div key={block.id} className="page-block">
          <MaskedText id={block.id} isBlock clip={readMask(block.text)!} palette={palette} backdropSrc={backdropSrc} />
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

  const hasTop = parsedDoc.clippedSections.length > 0 || parsedDoc.depthSplitAssets.length > 0;
  const topLayers = !hasTop ? null : (
    <>
      {parsedDoc.depthSplitAssets.length > 0 && (
        <div className="page-block page-depth">
          <DepthSplitLayer parsedDoc={parsedDoc} palette={palette} photos={photos} tracking={props.letters} />
        </div>
      )}
      {parsedDoc.clippedSections.map((clip, i) => (
        <div key={i} className="page-block">
          <MaskedText id={`top:${i}`} clip={clip} palette={palette} backdropSrc={backdropSrc} />
        </div>
      ))}
    </>
  );

  // Page breaks may only move together with the row, never on their own
  useLayoutEffect(() => {
    if (pages.current >= total) pages.goTo(total - 1, true);
  }, [total]);

  const spreads = Array.from({ length: Math.ceil(total / perView) }, (_, i) => i);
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

      <div data-strip className="pages-strip" style={{ left: side, top, width: total * PAGE.width, height: PAGE.height, transform: `scale(${scale})`, '--scale': scale } as React.CSSProperties}>
        {spreads.map((i) => {
          const pagesHere = Math.min(perView, total - i * perView);
          return <div key={i} className="paper-shadow" style={{ left: i * perView * PAGE.width + TRIM, width: pagesHere * PAGE.width - 2 * TRIM }} />;
        })}
        {sections.flatMap(({ attrs, blocks: own }, section) => {
          const look = readPage(attrs);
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
                data-side={perView === 1 ? undefined : page % 2 === 0 ? 'left' : 'right'}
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
          <BackdropLayer parsedDoc={parsedDoc} palette={palette} photos={photos} />
        </div>

        {sections.map(({ attrs, blocks: own }, section) => (
          <SectionFlow
            key={section}
            index={section}
            blocks={own.filter((block) => !placed.some((item) => item.block.id === block.id))}
            columns={readPage(attrs).columns}
            start={starts[section]}
            pages={layouts[section].pages}
            placed={placed.filter((item) => item.section === section).map(({ picture }) => ({ page: picture.page! - 1 }))}
            obstacles={obstaclesOf(section)}
            sheetOf={sheetOf}
            dropCapId={capBlock?.id ?? null}
            top={section === 0 ? topLayers : null}
            onLayout={pages.report}
          >
            {drawBlock(section)}
          </SectionFlow>
        ))}

        {free.map(({ item, page, rect }) => drawPicture(item, onStrip(page, rect)))}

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
