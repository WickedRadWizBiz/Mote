/**
 * The parts of the Z-axis canvas around the prose: backdrop, depth split, masked titles and stamps.
 */

import React, { useRef, useState } from 'react';
import { boxFill, letterFill, parseFill } from '../utils/fills';
import { ClippedTextDirective, ParsedDocument } from '../utils/markdownParser';
import { MASK_NAMES } from '../utils/pictureMenus';
import { SolarPalette } from '../utils/solarMath';
import { Photos } from '../utils/usePhotos';
import { HOLD_MS, HOLD_SLOP } from './useHold';

interface LayerProps {
  parsedDoc: ParsedDocument;
  photos: Photos;
}

/** As tall as the screen, however long the note is. */
const LAYER = 'absolute inset-x-0 top-0 h-screen pointer-events-none overflow-hidden';

/** Z -1: full-bleed images, textures, ambient washes, scrims and blend modes. */
export const BackdropLayer: React.FC<LayerProps> = ({ parsedDoc, photos }) => (
  <div className={LAYER} style={{ zIndex: 1, opacity: 0.85 }}>
    {/* Full-bleed background images */}
    {parsedDoc.backdropAssets.map((asset, i) => (
      <div
        key={i}
        className="absolute inset-0 bg-cover bg-center transition-all duration-700"
        style={{
          backgroundImage: `url(${photos.src(asset.url) ?? ''})`,
          opacity: (100 - asset.dim) / 100,
          filter: asset.blur ? `blur(${asset.blur}px)` : 'none',
          mixBlendMode: asset.blendMode,
        }}
      />
    ))}

    {/* Dynamic Scrim Overlays (/scrim [top | bottom | radial]) */}
    {parsedDoc.activeScrim === 'top' && (
      <div
        className="absolute inset-x-0 top-0 h-96 pointer-events-none"
        style={{
          background: 'linear-gradient(to bottom, var(--canvas) 0%, transparent 100%)',
        }}
      />
    )}
    {parsedDoc.activeScrim === 'bottom' && (
      <div
        className="absolute inset-x-0 bottom-0 h-96 pointer-events-none"
        style={{
          background: 'linear-gradient(to top, var(--canvas) 0%, transparent 100%)',
        }}
      />
    )}
    {parsedDoc.activeScrim === 'radial' && (
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: 'radial-gradient(ellipse at 50% 40%, transparent 20%, var(--canvas) 90%)',
        }}
      />
    )}
  </div>
);

/** Z +0.5: a large title behind a photo's foreground subject. */
export const DepthSplitLayer: React.FC<LayerProps & { tracking: number }> = ({ parsedDoc, photos, tracking }) => {
  if (parsedDoc.depthSplitAssets.length === 0) return null;
  return (
    <div className="relative z-10 w-full max-w-4xl mx-auto pt-16 px-6 pointer-events-none">
      <div className="relative overflow-hidden py-10">
        <h1
          className="text-6xl sm:text-7xl font-serif font-light tracking-tight text-center select-none"
          style={{
            color: 'var(--title-behind)',
            letterSpacing: `${tracking}em`,
          }}
        >
          {parsedDoc.title}
        </h1>

        <div
          className="absolute inset-0 flex items-center justify-center opacity-85"
          style={{
            mixBlendMode: parsedDoc.activeBlend,
          }}
        >
          <div
            className="w-72 h-48 bg-cover bg-center rounded-lg shadow-2xl border border-black/10"
            style={{
              backgroundImage: `url(${photos.src(parsedDoc.depthSplitAssets[0].url) ?? ''})`,
            }}
          />
        </div>
      </div>
    </div>
  );
};

interface MaskedTextProps {
  id: string; // Which /clip or /punch line it is, see maskLine
  isBlock?: boolean; // Stands between the paragraphs
  clip: ClippedTextDirective;
  backdropSrc: string | null | undefined;
  /** At the top of a page with a layout: the name of the magazine on a cover, a line above the headline elsewhere. */
  role?: MaskRole;
}

export interface MaskRole {
  kind: 'masthead' | 'kicker';
  color: string; // Instead of the page photo, which is hard to read there
}

const ONE_LINE = 22; // A name with more letters than this may break into lines

const PAGE_PHOTO = 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1600&q=80';

/** /clip shows a photo inside the letters, /punch cuts them out of a card. Dragging pans the photo. */
export const MaskedText: React.FC<MaskedTextProps> = ({ id, isBlock, clip, backdropSrc, role }) => {
  const [pan, setPan] = useState({ x: 50, y: 50 });
  const start = useRef<{ clientX: number; clientY: number; panX: number; panY: number; at: number; isPanning: boolean } | null>(null);
  const fills = clip.fills ?? [];
  const plain = clip.mode === 'clip' && fills.length === 0 ? (role?.color ?? null) : null;
  const letters = role?.kind === 'masthead' && clip.text.length <= ONE_LINE ? clip.text.length : Math.max(...clip.text.split(/\s+/).map((word) => word.length));
  const canPan = clip.mode === 'clip' && !plain && (fills.length === 0 || parseFill(fills[0]).kind === 'photo');

  const handlePanStart = (e: React.PointerEvent) => {
    if (!e.isPrimary || e.button !== 0 || !canPan) return;
    start.current = { clientX: e.clientX, clientY: e.clientY, panX: pan.x, panY: pan.y, at: e.timeStamp, isPanning: false };
  };
  const handlePanMove = (e: React.PointerEvent) => {
    if (!start.current) return;
    const { clientX, clientY, panX, panY, at, isPanning } = start.current;
    if (!isPanning) {
      if (Math.hypot(e.clientX - clientX, e.clientY - clientY) <= HOLD_SLOP) return;
      if (e.timeStamp - at >= HOLD_MS) return handlePanEnd(); // The press became a hold
      e.currentTarget.setPointerCapture(e.pointerId);
      start.current.isPanning = true;
    }
    const clamp = (value: number) => Math.max(0, Math.min(100, value));
    setPan({ x: clamp(panX + ((e.clientX - clientX) / 250) * 100), y: clamp(panY + ((e.clientY - clientY) / 250) * 100) });
  };
  const handlePanEnd = () => {
    start.current = null;
  };

  return (
    <div
      data-mask={id}
      data-block={isBlock ? id : undefined}
      data-role={role?.kind}
      role="button"
      aria-haspopup="menu"
      aria-label={`${MASK_NAMES[clip.mode]}: ${clip.text}`}
      tabIndex={0}
      className="mote-mask my-8 text-center relative group outline-none"
      style={{ '--mask-letters': letters } as React.CSSProperties}
      onPointerDown={handlePanStart}
      onPointerMove={handlePanMove}
      onPointerUp={handlePanEnd}
      onPointerCancel={handlePanEnd}
    >
      <div className="mask-note text-[10px] font-mono tracking-widest uppercase opacity-40 mb-1 select-none">
        {clip.mode === 'clip' ? canPan ? 'Live /clip (drag to pan texture inside glyphs)' : 'Live /clip' : 'Live /punch (stencil knockout window)'}
      </div>

      {clip.mode === 'clip' ? (
        <div
          className="mask-words text-5xl sm:text-7xl font-serif font-black tracking-widest uppercase inline-block cursor-grab active:cursor-grabbing transition-transform duration-75 select-text"
          style={plain ? { color: plain } : {
            ...(fills.length > 0 ? letterFill(fills) : { backgroundImage: `url(${backdropSrc || PAGE_PHOTO})` }),
            ...(canPan ? { backgroundPosition: `${pan.x}% ${pan.y}%` } : {}),
            ...(canPan && fills.length < 2 ? { backgroundSize: '200%' } : {}),
            backgroundClip: 'text',
            WebkitBackgroundClip: 'text',
            color: 'var(--swatch-ink)', // Below a texture. The letters themselves are see-through
            WebkitTextFillColor: 'transparent',
            textShadow: '0 2px 16px rgba(0,0,0,0.06)',
          }}
        >
          {clip.text}
        </div>
      ) : (
        <div
          className="mask-card relative inline-block px-10 py-6 rounded-xl border border-black/10 shadow-lg overflow-hidden select-text"
          style={{
            background: 'var(--mask-card)',
          }}
        >
          {fills.map((value, i) => (
            <span key={i} className="fill-layer" style={boxFill(value)} />
          ))}
          <div
            className="mask-words relative text-4xl sm:text-6xl font-serif font-extrabold tracking-widest uppercase"
            style={{
              color: 'var(--canvas)',
              mixBlendMode: 'difference',
            }}
          >
            {clip.text}
          </div>
        </div>
      )}
    </div>
  );
};

/** Z +1: the monogram, and stamps floating above the prose. */
export const OverlayLayer: React.FC<LayerProps & { palette: SolarPalette; hasStamp?: boolean }> = ({ parsedDoc, palette, photos, hasStamp = true }) => (
  <div
    className={LAYER}
    style={{
      zIndex: 30,
      opacity: 0.65,
    }}
  >
    {hasStamp && (
      <div data-stamp className="absolute top-12 right-12 opacity-40 hover:opacity-90 transition-opacity">
        <div
          className="w-16 h-16 rounded-full border border-current flex items-center justify-center font-serif text-xs italic tracking-widest select-none rotate-12"
          style={{ color: palette.accentColor }}
        >
          MOTE · 1.0
        </div>
      </div>
    )}

    {parsedDoc.overlayAssets.map((asset, i) => (
      <div
        key={i}
        className="absolute bottom-20 right-16 w-32 h-32 bg-contain bg-no-repeat pointer-events-none"
        style={{
          backgroundImage: `url(${photos.src(asset.url) ?? ''})`,
          opacity: (100 - asset.dim) / 100,
        }}
      />
    ))}
  </div>
);
