/** A picture or a shape placed on the page: in the text, beside it, behind it or in front of it. */

import React, { useEffect, useRef, useState } from 'react';
import { shares, turnPoint } from '../utils/angles';
import { boxFill } from '../utils/fills';
import { CAPTION_GAP } from '../utils/pageFlow';
import { COLUMNS, GAP, PictureLayout, ROOM_ABOVE, ROW, Rect, pictureLayout } from '../utils/pageGrid';
import { pictureParts } from '../utils/pictureMenus';
import { Picture } from '../utils/pictures';
import { useTurnHandle } from './useTurnHandle';

/** On the screen, pictures that bleed end where the paper is cut. What is seen in them stays in its place. */
export interface PaperRect extends Rect {
  page: number;
  cut?: { left: number; right: number };
  clip?: string; // A turned picture ends at the edge of its page, too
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

/** The width and height of a frame on the scrolling page, for calc(). A picture without rows is as tall as it is. */
const widthOf = ({ span }: Picture) => `((var(--column) + ${GAP}px) * ${span / COLUMNS} - ${GAP}px)`;
const heightOf = (picture: Picture, ratio: number) => (picture.rows === null ? `(${widthOf(picture)} * ${ratio})` : `${picture.rows * ROW}px`);

/** How much further a turned frame reaches than the straight one, on each side and above and below. */
function overhang(picture: Picture, ratio: number): { x: string; y: string } {
  const { cos, sin } = shares(picture.turn);
  const [w, h] = [widthOf(picture), heightOf(picture, ratio)];
  return { x: `(${w} * ${(cos - 1) / 2} + ${h} * ${sin / 2})`, y: `(${w} * ${sin / 2} + ${h} * ${(cos - 1) / 2})` };
}

const TURNED_PAD = 12; // Between a turned frame and the text around it

/** Room for a turned frame in the text of the scrolling page. The lines follow its sides. */
function turnedBlockStyle(picture: Picture, layout: PictureLayout, above: number, ratio: number): React.CSSProperties {
  const over = overhang(picture, ratio);
  if (layout.mode === 'block') return { clear: 'both', display: 'flow-root', marginBottom: ROW };
  const top = `max(${above}px, ${over.y} - ${ROOM_ABOVE}px)`;
  const own = { marginTop: `calc(${top})`, marginBottom: `calc(8px + ${over.y})` };
  if (layout.boxSpan === COLUMNS) return { ...own, shapeOutside: `inset(max(0px, ${top} - ${over.y} - 6px) 0 0 0)` };

  const isLeft = layout.side === 'left';
  const [w, h] = [widthOf(picture), heightOf(picture, ratio)];
  const left = isLeft ? `(var(--column) + ${GAP}px) * ${(picture.col - 1) / COLUMNS}` : `${over.x} + ${GAP}px`;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => {
    // From the middle to a corner, as shares of the width and the height
    const [across, down] = [turnPoint({ x, y: 0 }, { x: 0, y: 0 }, picture.turn), turnPoint({ x: 0, y }, { x: 0, y: 0 }, picture.turn)];
    const reach = (a: number, b: number) => `(${w} / 2 + ${TURNED_PAD}px) * ${a.toFixed(5)} + (${h} / 2 + ${TURNED_PAD}px) * ${b.toFixed(5)}`;
    return `calc(${left} + ${w} / 2 + ${reach(across.x, down.x)}) calc(${top} + ${h} / 2 + ${reach(across.y, down.y)})`;
  });
  return { ...own, [isLeft ? 'marginRight' : 'marginLeft']: `calc(${over.x})`, shapeOutside: `polygon(${corners.join(', ')})` };
}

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
function blockStyle(picture: Picture, layout: PictureLayout, usedRows: number, ratio: number): React.CSSProperties {
  if (layout.mode === 'layer') return { position: 'relative', height: 0, marginBottom: 0 };
  const above = Math.max(0, picture.down - usedRows) * ROW;
  const turned = picture.turn ? turnedBlockStyle(picture, layout, above, ratio) : {};
  if (layout.mode === 'block') return { clear: 'both', marginBottom: ROW, ...turned };
  return {
    float: layout.side,
    clear: usedRows ? layout.side : undefined,
    width: layout.boxSpan < COLUMNS ? `calc(${percent(layout.boxSpan)} + ${share(layout.boxSpan)}px)` : '100%',
    marginTop: above,
    marginBottom: 8,
    shapeOutside: above ? `inset(${above}px 0 0 0)` : undefined,
    pointerEvents: 'none',
    ...turned,
  };
}

const PHONE_TEXT = 342; // Width of the scrolling page on a phone, which rows are made for

/** In a column of a fixed page, a picture keeps its proportions and stands between the paragraphs. A turned one gets as large as the column allows. */
function columnBoxStyle({ rows, span, turn }: Picture, ratio: number): React.CSSProperties {
  const width = (span / COLUMNS) * (PHONE_TEXT + GAP) - GAP;
  const style = { width: '100%', aspectRatio: rows === null ? undefined : `${width} / ${rows * ROW}`, maxHeight: 600 };
  if (!turn) return style;
  const { cos, sin } = shares(turn);
  const tall = rows === null ? ratio : (rows * ROW) / width;
  const share = Math.min(1, 1 / (cos + tall * sin), 1 / Math.max(tall, 0.01));
  return { ...style, width: `${share * 100}%`, margin: `${share * 50 * (sin + tall * (cos - 1))}% auto` };
}

const cutStyle = ({ cut }: PaperRect) => (cut && (cut.left || cut.right) ? ({ '--cut-left': `${cut.left}px`, '--cut-right': `${cut.right}px` } as React.CSSProperties) : {});

const blendsWithPage = ({ layer, shape }: Picture) => layer === 'over' || shape !== null;

const cutLeft = 'var(--cut-left, 0px)';
const fullWidth = `(100cqw + ${cutLeft} + var(--cut-right, 0px))`;

function frameStyle(picture: Picture, isPlaced: boolean, ratio: number, clip: string | undefined): React.CSSProperties {
  return {
    // On a fixed page, the head of a section lies over the empty top of its columns, and pictures lie over the head
    zIndex: picture.layer === 'under' ? -1 : picture.layer === 'over' ? 10 : isPlaced ? 2 : undefined,
    borderRadius: picture.round === 'full' ? '50%' : picture.round || undefined,
    opacity: picture.dim ? (100 - picture.dim) / 100 : undefined,
    // Shapes and pictures in front of the text blend with it, other pictures with the paper
    mixBlendMode: blendsWithPage(picture) ? picture.blend : undefined,
    isolation: blendsWithPage(picture) ? undefined : 'isolate',
    background: picture.blend !== 'normal' && !blendsWithPage(picture) ? 'var(--page)' : undefined,
    clipPath: clip,
    // The picture in it is sized from the frame, which must not wait for the picture then
    ...(picture.tilt ? { containerType: 'size', aspectRatio: picture.rows === null ? `1 / ${ratio}` : undefined } : {}),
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
    ...(picture.tilt ? tiltStyle(picture) : {}),
  };
}

/**
 * A tilted picture fills the straight box that its frame would need at the opposite angle. So it covers the
 * frame and is no larger than that takes. A picture that is shown whole keeps its size.
 */
function tiltStyle({ tilt, fit, zoom, crop }: Picture): React.CSSProperties {
  const { cos, sin } = fit === 'contain' ? { cos: 1, sin: 0 } : shares(tilt);
  return {
    width: `calc(${fullWidth} * ${cos} + 100cqh * ${sin})`,
    height: `calc(${fullWidth} * ${sin} + 100cqh * ${cos})`,
    marginLeft: `calc(${fullWidth} * ${(1 - cos) / 2} - 100cqh * ${sin / 2} - ${cutLeft})`,
    marginTop: `calc(100cqh * ${(1 - cos) / 2} - ${fullWidth} * ${sin / 2})`,
    // It zooms about the point that is in view, and turns about its middle
    transform: `translate(${50 - crop.x}%, ${50 - crop.y}%) rotate(${tilt}deg) translate(${crop.x - 50}%, ${crop.y - 50}%) scale(${zoom})`,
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
  // Without a network it was only out of reach
  useEffect(() => {
    if (brokenSrc === null) return;
    const retry = () => setBrokenSrc(null);
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [brokenSrc]);
  const layout = pictureLayout(picture, hasTextBelow);
  const [ratio, setRatio] = useState(1); // Height to width of the picture itself
  const boxRef = useRef<HTMLDivElement | null>(null);
  const canTurn = isSelected && !isMissing && pictureParts(picture).includes(isInside ? 'inside' : 'frame');
  const turnHandle = useTurnHandle(boxRef, canTurn, picture);
  const [outer, box] =
    paper === undefined
      ? [blockStyle(picture, layout, usedRows, ratio), boxStyle(picture, layout, pageSide)]
      : paper === 'column'
        ? [hasCaption ? { marginBottom: CAPTION_GAP, breakAfter: 'avoid' as const } : { marginBottom: ROW }, columnBoxStyle(picture, ratio)]
        : [{ position: 'absolute' as const, left: paper.x, top: paper.y, width: paper.width, height: paper.height, ...cutStyle(paper) }, { height: '100%' }];

  // Between the paragraphs of the scrolling page, a turned frame keeps the lines above and below away
  const over = paper === undefined && picture.turn && layout.mode === 'block' ? `calc${overhang(picture, ratio).y}` : null;

  return (
    <div data-block={id} data-on-page={typeof paper === 'object' ? paper.page : undefined} className={paper === 'column' ? 'picture page-block' : 'picture'} style={outer}>
      <div
        ref={boxRef}
        className="picture-box"
        data-layer={picture.layer}
        data-turned={picture.turn ? '' : undefined}
        style={picture.turn ? ({ ...box, ...(over ? { marginBlock: over } : {}), '--turn': `${picture.turn}deg` } as React.CSSProperties) : box}
      >
        <div
          data-picture={id}
          role="button"
          aria-pressed={isSelected}
          aria-label={`${shape ? 'Shape' : 'Picture'}: ${picture.alt || 'no description'}`}
          tabIndex={0}
          className="picture-frame"
          data-shape={shape ?? undefined}
          data-missing={isMissing || undefined}
          style={frameStyle(picture, typeof paper === 'object', ratio, typeof paper === 'object' ? paper.clip : undefined)}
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
            !shape &&
            src && (
              <img
                src={src}
                alt={picture.alt}
                draggable={false}
                style={imageStyle(picture)}
                onLoad={(e) => setRatio(e.currentTarget.naturalHeight / e.currentTarget.naturalWidth || 1)}
                onError={() => setBrokenSrc(src)}
              />
            )
          )}
          {!shape && !isMissing && <Fills values={picture.fills} />}
          {picture.scrim && !shape && !isMissing && <span className="picture-scrim" data-scrim={picture.scrim} style={words ? ({ '--words': `${words}px` } as React.CSSProperties) : undefined} />}
          {/* Drawn on top, so the line follows the corners and never moves the picture */}
          {picture.line > 0 && shape !== 'line' && <span className="picture-line" style={{ borderWidth: picture.line }} />}
        </div>
        {isSelected && !isMissing && (
          <div data-select={id} className="picture-select" data-inside={isInside || undefined}>
            <span className="picture-grip" />
            <span data-handle="left" className="picture-handle" />
            <span data-handle="right" className="picture-handle" />
            {canTurn && (
              <span
                data-handle="turn"
                data-side={turnHandle.side}
                data-inset={turnHandle.inset === null ? undefined : ''}
                data-pans={turnHandle.pans || undefined}
                className="picture-handle"
                style={turnHandle.inset === null ? undefined : ({ '--inset': `${turnHandle.inset}px` } as React.CSSProperties)}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
};
