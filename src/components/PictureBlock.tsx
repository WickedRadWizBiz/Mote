/** A picture placed on the page: in the text, beside it, behind it or in front of it. */

import React, { useState } from 'react';
import { COLUMNS, GAP, PictureLayout, ROW, pictureLayout } from '../utils/pageGrid';
import { Picture } from '../utils/pictures';

interface PictureBlockProps {
  id: string;
  picture: Picture;
  src: string | null | undefined; // null: missing, undefined: still loading
  hasTextBelow: boolean;
  usedRows: number; // Rows already taken on this side by an earlier picture of the same paragraph
  pageSide: number; // Space from the text to the edge of the page, for pictures that bleed
  isSelected: boolean;
  isCropping: boolean;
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

function frameStyle(picture: Picture): React.CSSProperties {
  return {
    zIndex: picture.layer === 'under' ? -1 : picture.layer === 'over' ? 10 : undefined,
    borderRadius: picture.round === 'full' ? '50%' : picture.round || undefined,
    opacity: picture.dim ? (100 - picture.dim) / 100 : undefined,
    // In front of the text the picture blends with it, otherwise with the paper
    mixBlendMode: picture.layer === 'over' ? picture.blend : undefined,
    isolation: picture.layer === 'over' ? undefined : 'isolate',
    background: picture.blend !== 'normal' && picture.layer !== 'over' ? 'var(--page)' : undefined,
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
    mixBlendMode: picture.layer === 'over' ? undefined : picture.blend,
  };
}

export const PictureBlock: React.FC<PictureBlockProps> = ({
  id,
  picture,
  src,
  hasTextBelow,
  usedRows,
  pageSide,
  isSelected,
  isCropping,
  onChoose,
}) => {
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);
  const isMissing = src === null || (src !== undefined && src === brokenSrc);
  const layout = pictureLayout(picture, hasTextBelow);

  return (
    <div data-block={id} className="picture" style={blockStyle(picture, layout, usedRows)}>
      <div className="picture-box" style={boxStyle(picture, layout, pageSide)}>
        <div
          data-picture={id}
          role="button"
          aria-pressed={isSelected}
          aria-label={`Picture: ${picture.alt || 'no description'}`}
          tabIndex={0}
          className="picture-frame"
          data-missing={isMissing || undefined}
          style={frameStyle(picture)}
        >
          {isMissing ? (
            <span className="picture-missing">
              <span>{picture.alt ? `“${picture.alt}” is not on this device` : 'Picture not found'}</span>
              <button type="button" onClick={() => onChoose(id)}>
                Choose picture
              </button>
            </span>
          ) : (
            src && <img src={src} alt={picture.alt} draggable={false} style={imageStyle(picture)} onError={() => setBrokenSrc(src)} />
          )}
          {/* Drawn on top, so the line follows the corners and never moves the picture */}
          {picture.line > 0 && <span className="picture-line" style={{ borderWidth: picture.line }} />}
        </div>
        {isSelected && !isMissing && (
          <div data-select={id} className="picture-select" data-cropping={isCropping || undefined}>
            {!isCropping && (
              <>
                <span data-handle="left" className="picture-handle" />
                <span data-handle="right" className="picture-handle" />
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
