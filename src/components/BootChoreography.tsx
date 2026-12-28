/**
 * Opening: a mote of dust drifts through a beam of light, settles as the period in "Mote.",
 * and the view flies into it until it becomes the page. See utils/openingMotion.ts.
 */

import React, { useEffect, useRef } from 'react';
import { SolarPalette } from '../utils/solarMath';
import { Beam, OPENING_GLYPHS, OpeningFrame, beamIntensity, openingDotColor, openingFrame } from '../utils/openingMotion';

interface BootChoreographyProps {
  palette: SolarPalette;
  onComplete: () => void;
  autostart?: boolean;
}

const SKIP_FADE_SEC = 0.3;
/** Longest step per frame, so a busy first second slows the opening instead of skipping it */
const MAX_STEP_SEC = 0.05;

const BEAM_BRIGHTNESS = 0.24;
const BEAM_EDGE = 0.42;
const BEAM_STOPS = 24;

/** Draws on black in CSS pixels: a soft wedge of light that fades with distance */
function drawBeam(ctx: CanvasRenderingContext2D, beam: Beam, width: number, height: number) {
  // Safari before 16.1 has no conic gradients; there the mote drifts on plain black
  if (beam.opacity === 0 || !ctx.createConicGradient) return;
  const { source, angle, reach } = beam;

  const wedge = ctx.createConicGradient(angle - BEAM_EDGE, source.x, source.y);
  const edge = beamIntensity(BEAM_EDGE);
  for (let i = 0; i <= BEAM_STOPS; i++) {
    const offset = (i / BEAM_STOPS) * 2 * BEAM_EDGE;
    const light = Math.max(0, beamIntensity(offset - BEAM_EDGE) - edge) * BEAM_BRIGHTNESS;
    wedge.addColorStop(offset / (2 * Math.PI), `rgba(255, 246, 230, ${light.toFixed(4)})`);
  }
  wedge.addColorStop(1, 'rgba(255, 246, 230, 0)');
  ctx.globalAlpha = beam.opacity;
  ctx.fillStyle = wedge;
  ctx.fillRect(0, 0, width, height);

  const falloff = ctx.createRadialGradient(source.x, source.y, 0, source.x, source.y, reach);
  falloff.addColorStop(0, 'rgba(0, 0, 0, 0)');
  falloff.addColorStop(0.35, 'rgba(0, 0, 0, 0.15)');
  falloff.addColorStop(1, 'rgba(0, 0, 0, 1)');
  ctx.globalAlpha = 1;
  ctx.fillStyle = falloff;
  ctx.fillRect(0, 0, width, height);
}

function drawFrame(ctx: CanvasRenderingContext2D, glyphs: Path2D[], frame: OpeningFrame, pageColor: string, dpr: number) {
  const { dot, letters, fill, beam } = frame;
  const width = ctx.canvas.width / dpr;
  const height = ctx.canvas.height / dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  drawBeam(ctx, beam, width, height);

  ctx.fillStyle = openingDotColor(pageColor, fill);
  letters.forEach((letter, i) => {
    if (letter.opacity === 0) return;
    const { x, y } = OPENING_GLYPHS[i].pathOrigin;
    const scale = letter.scale * dpr;
    ctx.globalAlpha = letter.opacity;
    ctx.setTransform(scale, 0, 0, scale, letter.x * dpr - x * scale, letter.y * dpr - y * scale);
    ctx.fill(glyphs[i]);
  });

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (dot.haze > 0) {
    const glowRadius = dot.radius * 5;
    const glow = ctx.createRadialGradient(dot.x, dot.y, 0, dot.x, dot.y, glowRadius);
    glow.addColorStop(0, 'rgba(255, 250, 240, 0.45)');
    glow.addColorStop(0.4, 'rgba(255, 250, 240, 0.12)');
    glow.addColorStop(1, 'rgba(255, 250, 240, 0)');
    ctx.globalAlpha = dot.opacity * dot.haze;
    ctx.fillStyle = glow;
    ctx.fillRect(dot.x - glowRadius, dot.y - glowRadius, glowRadius * 2, glowRadius * 2);
    ctx.fillStyle = openingDotColor(pageColor, fill);
  }
  ctx.globalAlpha = dot.opacity;
  ctx.beginPath();
  ctx.ellipse(dot.x, dot.y, dot.radius, dot.radius * dot.squash, dot.rotation, 0, Math.PI * 2);
  ctx.fill();
}

export const BootChoreography: React.FC<BootChoreographyProps> = ({
  palette,
  onComplete,
  autostart = false,
}) => {
  const overlayRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const skipRef = useRef(false);

  // The app re-renders while the opening plays; read the latest props without restarting it
  const latest = useRef({ palette, onComplete });
  latest.current = { palette, onComplete };

  useEffect(() => {
    if (autostart) {
      latest.current.onComplete();
      return;
    }

    const overlay = overlayRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!overlay || !canvas || !ctx) {
      latest.current.onComplete();
      return;
    }

    skipRef.current = false;
    const glyphs = OPENING_GLYPHS.map((g) => new Path2D(g.path));
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let elapsed = 0;
    let skipElapsed = 0;
    let previous: number | null = null;
    let request = 0;

    const tick = (now: number) => {
      const step = previous === null ? 0 : Math.min((now - previous) / 1000, MAX_STEP_SEC);
      previous = now;

      // A skip freezes the picture and fades it out
      if (skipRef.current) skipElapsed += step;
      else elapsed += step;

      const width = overlay.clientWidth;
      const height = overlay.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const pixelWidth = Math.round(width * dpr);
      const pixelHeight = Math.round(height * dpr);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }

      const frame = openingFrame(elapsed, width, height, reducedMotion);
      const skipVeil = Math.max(0, 1 - skipElapsed / SKIP_FADE_SEC);
      drawFrame(ctx, glyphs, frame, latest.current.palette.canvasBg, dpr);
      overlay.style.opacity = String(frame.veil * skipVeil);

      if (frame.done || skipVeil === 0) {
        latest.current.onComplete();
        return;
      }
      request = requestAnimationFrame(tick);
    };
    request = requestAnimationFrame(tick);

    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== ' ' && e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault();
      skipRef.current = true;
    };
    window.addEventListener('keydown', handleKey);

    return () => {
      cancelAnimationFrame(request);
      window.removeEventListener('keydown', handleKey);
    };
  }, [autostart]);

  if (autostart) return null;

  return (
    <div
      ref={overlayRef}
      role="button"
      tabIndex={0}
      aria-label="Skip the opening"
      onClick={() => { skipRef.current = true; }}
      className="fixed inset-0 z-[100] cursor-pointer select-none overflow-hidden outline-none"
    >
      <canvas ref={canvasRef} className="block w-full h-full bg-black" />
    </div>
  );
};
