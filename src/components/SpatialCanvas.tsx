/**
 * Z-Axis Spatial Canvas for Mote: the scrolling page, or the frame around fixed pages (PageView).
 * Coordinates Z -1 (Backdrop), Z 0 (Prose with columns, pictures and surface tension),
 * Z +0.5 (Depth Split with Cutout), and Z +1 (Overlays & Stamps).
 *
 * Only draws. Gestures and changes to the note live in PageEditor.
 */

import React, { RefObject } from 'react';
import { boxFill } from '../utils/fills';
import { Block, Section } from '../utils/noteModel';
import { ParsedDocument } from '../utils/markdownParser';
import { GAP, ROW } from '../utils/pageGrid';
import { PageLook } from '../utils/pictureMenus';
import { RippleSource } from '../utils/rippleMath';
import { SolarPalette } from '../utils/solarMath';
import { StyleSheet } from '../utils/styles';
import { Photos } from '../utils/usePhotos';
import { BackdropLayer, DepthSplitLayer, MaskedText, OverlayLayer } from './CanvasLayers';
import { PageFlow } from './PageFlow';
import { PageView } from './PageView';
import { Pages } from './usePages';
import { GridGuide } from './usePictureDrag';

interface SpatialCanvasProps {
  scrollerRef: RefObject<HTMLDivElement | null>;
  contentRef: RefObject<HTMLDivElement | null>;
  parsedDoc: ParsedDocument;
  blocks: Block[];
  rawText: string;
  sheet: StyleSheet;
  sheetOf: (block: Block) => StyleSheet; // Body text is justified in some places only
  page: PageLook;
  pages: Pages | null; // null: one page that scrolls
  sections: Section[];
  room: number; // Kept free below fixed pages, for the keyboard or a panel
  photos: Photos;
  palette: SolarPalette;
  ripples: RippleSource[];
  isTyping: boolean;
  isRawEdit: boolean;
  isLoose: boolean;
  foggedInkMode: boolean;
  isMeditationActive: boolean;
  pageSide: number;
  selectedId: string | null;
  isInside: boolean;
  gridGuide: GridGuide | null;
  onToggleRawEdit: () => void;
  onChangeRawText: (text: string) => void;
  onTextChange: (id: string, text: string) => void;
  onDone: (id: string, isGoingOn: boolean) => void;
  onChoosePicture: (id: string) => void;
  onFillSlot: (section: number) => void; // A picture for a layout that waits for one
  onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
}

/** Six columns and even rows, shown only while a picture moves. */
const GridOverlay: React.FC<{ guide: GridGuide }> = ({ guide }) => (
  <div
    aria-hidden="true"
    data-grid
    data-leaving={guide.isLeaving || undefined}
    className="page-grid"
    style={{ backgroundSize: `100% ${ROW}px`, backgroundPositionY: guide.top % ROW }}
  >
    <div style={{ left: guide.left, width: guide.width, columnGap: GAP }}>
      {Array.from({ length: 6 }, (_, i) => (
        <span key={i} />
      ))}
    </div>
  </div>
);

export const SpatialCanvas: React.FC<SpatialCanvasProps> = (props) => {
  const { parsedDoc, sheet, page, pages, palette, photos, isRawEdit, isMeditationActive } = props;
  const layer = { parsedDoc, photos };
  const { size, weight, lines, letters } = sheet.body;
  const type = { fontWeight: weight, lineHeight: lines, letterSpacing: `${letters}em` };

  const header = (
    <div data-page-tools className="flex justify-between items-center mb-4 font-mono text-xs opacity-70 hover:opacity-100 transition-opacity">
      <span className="text-[10px] uppercase tracking-wider opacity-60">
        Tap to type · Hold for the dial
      </span>
      <button
        type="button"
        onClick={props.onToggleRawEdit}
        aria-label={isRawEdit ? 'Switch to InDesign Formatted Preview' : 'Switch to Raw Markdown Editor'}
        className="px-2.5 py-1 rounded bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 uppercase tracking-widest cursor-pointer"
      >
        {isRawEdit ? 'Formatted View' : 'Raw Edit'}
      </button>
    </div>
  );

  // The scroller and its content stay the same elements for both kinds of page, because gestures listen on them
  return (
    <div
      ref={props.scrollerRef}
      onPointerDown={props.onPointerDown}
      onKeyDown={props.onKeyDown}
      tabIndex={0}
      role="region"
      aria-label="Page"
      data-fixed={pages ? '' : undefined}
      data-zoomed={pages?.isZoomed || undefined}
      className={`mote-page outline-none relative w-full h-full transition-colors duration-500 select-text ${
        pages ? 'overflow-auto overscroll-contain' : 'min-h-screen overflow-x-hidden overflow-y-auto overscroll-y-contain'
      }`}
      style={{ background: pages ? 'var(--desk)' : palette.canvasBgGradient, color: palette.inkColor }}
    >
      <div ref={props.contentRef} className="relative min-h-full">
        {pages ? (
          <PageView
            pages={pages}
            sections={props.sections}
            blocks={props.blocks}
            parsedDoc={parsedDoc}
            sheetOf={props.sheetOf}
            letters={sheet.body.letters}
            guides={page.guides}
            isFogged={props.foggedInkMode}
            photos={photos}
            palette={palette}
            selectedId={props.selectedId}
            isInside={props.isInside}
            gridGuide={props.gridGuide}
            room={props.room}
            header={header}
            onTextChange={props.onTextChange}
            onDone={props.onDone}
            onChoosePicture={props.onChoosePicture}
            onFillSlot={props.onFillSlot}
          />
        ) : (
          <>
            {page.fills.map((value, i) => (
              <div key={i} aria-hidden="true" data-page-fill className="absolute inset-0 pointer-events-none" style={boxFill(value)} />
            ))}
            {/* Grid lines that stay on the page (/page guides) */}
            {page.guides !== 'off' && <div aria-hidden="true" className="page-guides" style={{ backgroundSize: `100% ${page.guides}px` }} />}
            {props.gridGuide && <GridOverlay guide={props.gridGuide} />}

            <BackdropLayer {...layer} />
            <DepthSplitLayer {...layer} tracking={letters} />

            {/* Z 0: the active writing and publishing layer */}
            <main
              className={`relative z-20 w-full max-w-5xl mx-auto px-6 sm:px-12 pb-28 transition-all duration-500 ${
                isMeditationActive ? 'pt-64 sm:pt-60' : 'pt-14 sm:pt-16'
              }`}
              style={{ fontFamily: 'Newsreader, Georgia, serif', ...type }}
            >
              {header}

              {parsedDoc.clippedSections.map((clip, i) => (
                <MaskedText key={i} id={`top:${i}`} clip={clip} backdropSrc={photos.src(parsedDoc.backdropAssets[0]?.url ?? '')} />
              ))}

              {isRawEdit ? (
                <textarea
                  value={props.rawText}
                  onChange={(e) => props.onChangeRawText(e.target.value)}
                  rows={18}
                  aria-label="Mote document prose content"
                  placeholder="Begin typing here in silence..."
                  className="w-full bg-transparent resize-none border-none outline-none focus:outline-none focus:ring-0 p-0 selection:bg-amber-500/30"
                  style={{ fontFamily: 'Newsreader, Georgia, serif', fontSize: `${size}px`, color: palette.inkColor, ...type }}
                />
              ) : (
                <PageFlow
                  blocks={props.blocks}
                  sheet={sheet}
                  columns={page.columns}
                  isLoose={props.isLoose}
                  isFogged={props.foggedInkMode}
                  ripples={props.ripples}
                  isTyping={props.isTyping}
                  photos={photos}
                  pageSide={props.pageSide}
                  selectedId={props.selectedId}
                  isInside={props.isInside}
                  onTextChange={props.onTextChange}
                  onDone={props.onDone}
                  backdropSrc={photos.src(parsedDoc.backdropAssets[0]?.url ?? '')}
                  onChoosePicture={props.onChoosePicture}
                />
              )}
            </main>

            <OverlayLayer {...layer} palette={palette} />
          </>
        )}
      </div>
    </div>
  );
};
