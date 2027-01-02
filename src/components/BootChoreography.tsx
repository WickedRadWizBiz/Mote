/**
 * Opening: a mote of dust drifts through a beam of light, settles as the period in "Mote.",
 * and the view flies into it until it becomes the page. See utils/openingMotion.ts.
 */

import React, { useEffect, useRef } from 'react';
import { SolarPalette } from '../utils/solarMath';
import { createGlyphPaths, drawOpening } from '../utils/openingDrawing';
import { openingFrame } from '../utils/openingMotion';

interface BootChoreographyProps {
  palette: SolarPalette;
  onComplete: () => void;
  autostart?: boolean;
}

const SKIP_FADE_SEC = 0.3;
/** Longest step per frame, so a busy first second slows the opening instead of skipping it */
const MAX_STEP_SEC = 0.05;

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
    const glyphs = createGlyphPaths();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let elapsed = 0;
    let skipElapsed = 0;
    let previous: number | null = null;
    let request = 0;

    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== ' ' && e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault();
      skipRef.current = true;
    };
    window.addEventListener('keydown', handleKey);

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
      drawOpening(ctx, glyphs, frame, latest.current.palette.canvasBg, dpr);
      overlay.style.opacity = String(frame.veil * skipVeil);

      if (frame.done || skipVeil === 0) {
        window.removeEventListener('keydown', handleKey);
        latest.current.onComplete();
        return;
      }
      request = requestAnimationFrame(tick);
    };
    request = requestAnimationFrame(tick);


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
