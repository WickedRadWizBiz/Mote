/** A picture or a shape placed on the page: in the text, beside it, behind it or in front of it. */

import React, { useState } from 'react';
import { boxFill } from '../utils/fills';
import { CAPTION_GAP } from '../utils/pageFlow';
import { COLUMNS, GAP, PictureLayout, ROW, Rect, pictureLayout } from '../utils/pageGrid';
import { Picture } from '../utils/pictures';

/** On the screen, pictures that bleed end where the paper is cut. What is seen in them stays in its place. */
export interface PaperRect extends Rect {
  cut?: { left: number; right: number };
}

interface PictureBlockProps {
  id: string;
  picture: Picture;
  src: string | null | undefined; // null: missing, undefined: still loading
  hasTextBelow: boolean;
  usedRows: number; // Rows already taken on this side by an earlier picture of the same paragraph
  /** Fixed pages: where it stands, or that it takes the width of its column where it is written. */
  paper?: PaperRect | 'column';
  words?: number; // Height of the words that stand at its foot, px
  hasCaption?: boolean; // In a column, the text right after it belongs to it
  pageSide: number; // Space from the text to the edge of the page, for pictures that bleed
  isSelected: boolean;
  isInside: boolean; // Dragging moves the picture in its frame
  onChoose: (id: string) => void; // Another picture, when this one is missing
}

const percent = (columns: number) => `${(columns / COLUMNS) * 100}%`;
const share = (columns: number) => (columns / COLUMNS) * GAP;

/** Where the picture is inside the space its block takes. */
function boxStyle(picture: Picture, layout: PictureLayout, pageSide: number): React.CSSProperties {
  const { col, span, down, bleed } = picture;
  const touchesLeft = bleed && col <= 1;
  const touchesRight = bleed && col + span >= COLUMNS + 1;
  let left = `${percent(col - 1)} + ${share(col - 1)}px`;
  let width = `${percent(span)} + ${share(span) - GAP}px`;
  if (layout.mode === 'float' && layout.boxSpan < COLUMNS) {
    left = `${((col - layout.boxCol) / layout.boxSpan) * 100}% + ${layout.side === 'right' ? GAP : 0}px`;
    width = `${(span / layout.boxSpan) * 100}% - ${GAP}px`;
  }
  return {
    left: `calc(${left} - ${touchesLeft ? pageSide : 0}px)`,
    width: `calc(${width} + ${(touchesLeft ? pageSide : 0) + (touchesRight ? pageSide : 0)}px)`,
    height: picture.rows === null ? undefined : picture.rows * ROW,
    ...(layout.mode === 'layer' ? { position: 'absolute', top: down * ROW } : {}),
  };
}

/** The space kept free of text. Rows above the picture are given back to the text with shape-outside. */
function blockStyle(picture: Picture, layout: PictureLayout, usedRows: number): React.CSSProperties {
  if (layout.mode === 'layer') return { position: 'relative', height: 0, marginBottom: 0 };
  if (layout.mode === 'block') return { clear: 'both', marginBottom: ROW };
  const above = Math.max(0, picture.down - usedRows) * ROW;
  return {
    float: layout.side,
    clear: usedRows ? layout.side : undefined,
    width: layout.boxSpan < COLUMNS ? `calc(${percent(layout.boxSpan)} + ${share(layout.boxSpan)}px)` : '100%',
    marginTop: above,
    marginBottom: 8,
    shapeOutside: above ? `inset(${above}px 0 0 0)` : undefined,
    pointerEvents: 'none',
  };
}

const PHONE_TEXT = 342; // Width of the scrolling page on a phone, which rows are made for

/** In a column of a fixed page, a picture keeps its proportions and stands between the paragraphs. */
function columnBoxStyle({ rows, span }: Picture): React.CSSProperties {
  const width = (span / COLUMNS) * (PHONE_TEXT + GAP) - GAP;
  return { width: '100%', aspectRatio: rows === null ? undefined : `${width} / ${rows * ROW}`, maxHeight: 600 };
}

const cutStyle = ({ cut }: PaperRect) => (cut && (cut.left || cut.right) ? ({ '--cut-left': `${cut.left}px`, '--cut-right': `${cut.right}px` } as React.CSSProperties) : {});

const blendsWithPage = ({ layer, shape }: Picture) => layer === 'over' || shape !== null;

function frameStyle(picture: Picture, isPlaced: boolean): React.CSSProperties {
  return {
    // On a fixed page, the head of a section lies over the empty top of its columns, and pictures lie over the head
    zIndex: picture.layer === 'under' ? -1 : picture.layer === 'over' ? 10 : isPlaced ? 2 : undefined,
    borderRadius: picture.round === 'full' ? '50%' : picture.round || undefined,
    opacity: picture.dim ? (100 - picture.dim) / 100 : undefined,
    // Shapes and pictures in front of the text blend with it, other pictures with the paper
    mixBlendMode: blendsWithPage(picture) ? picture.blend : undefined,
    isolation: blendsWithPage(picture) ? undefined : 'isolate',
    background: picture.blend !== 'normal' && !blendsWithPage(picture) ? 'var(--page)' : undefined,
  };
}

function imageStyle(picture: Picture): React.CSSProperties {
  const point = `${picture.crop.x}% ${picture.crop.y}%`;
  return {
    height: picture.rows === null ? 'auto' : '100%',
    objectFit: picture.fit,
    objectPosition: point,
    transform: picture.zoom > 1 ? `scale(${picture.zoom})` : undefined,
    transformOrigin: point,
    filter: picture.blur ? `blur(${picture.blur}px)` : undefined,
    mixBlendMode: blendsWithPage(picture) ? undefined : picture.blend,
  };
}

const Fills: React.FC<{ values: string[] }> = ({ values }) => (
  <>
    {values.map((value, i) => (
      <span key={i} className="fill-layer" style={boxFill(value)} />
    ))}
  </>
);

/** A shape without any fill still shows its outline, or nobody could find it again. */
const Shape: React.FC<{ picture: Picture }> = ({ picture: { shape, fills, line } }) => {
  if (shape !== 'line') return fills.length > 0 ? <Fills values={fills} /> : line > 0 ? null : <span className="picture-line" style={{ borderWidth: 1.5 }} />;
  return (
    <span className="shape-line">
      <span style={{ '--thickness': `${line}px` } as React.CSSProperties}>
        <Fills values={fills.length > 0 ? fills : ['ink']} />
      </span>
    </span>
  );
};

export const PictureBlock: React.FC<PictureBlockProps> = ({
  id,
  picture,
  src,
  hasTextBelow,
  usedRows,
  paper,
  words,
  hasCaption,
  pageSide,
  isSelected,
  isInside,
  onChoose,
}) => {
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);
  const { shape } = picture;
  const isMissing = !shape && (src === null || (src !== undefined && src === brokenSrc));
  const layout = pictureLayout(picture, hasTextBelow);
  const [outer, box] =
    paper === undefined
      ? [blockStyle(picture, layout, usedRows), boxStyle(picture, layout, pageSide)]
      : paper === 'column'
        ? [hasCaption ? { marginBottom: CAPTION_GAP, breakAfter: 'avoid' as const } : { marginBottom: ROW }, columnBoxStyle(picture)]
        : [{ position: 'absolute' as const, left: paper.x, top: paper.y, width: paper.width, height: paper.height, ...cutStyle(paper) }, { height: '100%' }];

  return (
    <div data-block={id} className={paper === 'column' ? 'picture page-block' : 'picture'} style={outer}>
      <div className="picture-box" data-layer={picture.layer} style={box}>
        <div
          data-picture={id}
          role="button"
          aria-pressed={isSelected}
          aria-label={`${shape ? 'Shape' : 'Picture'}: ${picture.alt || 'no description'}`}
          tabIndex={0}
          className="picture-frame"
          data-shape={shape ?? undefined}
          data-missing={isMissing || undefined}
          style={frameStyle(picture, typeof paper === 'object')}
        >
          {shape && <Shape picture={picture} />}
          {isMissing ? (
            <span className="picture-missing">
              <span>{picture.alt ? `“${picture.alt}” is not on this device` : 'Picture not found'}</span>
              <button type="button" onClick={() => onChoose(id)}>
                Choose picture
              </button>
            </span>
          ) : (
            !shape && src && <img src={src} alt={picture.alt} draggable={false} style={imageStyle(picture)} onError={() => setBrokenSrc(src)} />
          )}
          {!shape && !isMissing && <Fills values={picture.fills} />}
          {picture.scrim && !shape && !isMissing && <span className="picture-scrim" data-scrim={picture.scrim} style={words ? ({ '--words': `${words}px` } as React.CSSProperties) : undefined} />}
          {/* Drawn on top, so the line follows the corners and never moves the picture */}
          {picture.line > 0 && shape !== 'line' && <span className="picture-line" style={{ borderWidth: picture.line }} />}
        </div>
        {isSelected && !isMissing && (
          <div data-select={id} className="picture-select" data-inside={isInside || undefined}>
            <span data-handle="left" className="picture-handle" />
            <span data-handle="right" className="picture-handle" />
          </div>
        )}
      </div>
    </div>
  );
};
