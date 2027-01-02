/** Draws one frame of the opening to a canvas. Motion and timing are in openingMotion.ts. */

import { Beam, Dust, OPENING_GLYPHS, OpeningFrame, Point, beamIntensity, beamStreak, openingDotColor } from './openingMotion';

const BEAM_BRIGHTNESS = 0.22;
const BEAM_EDGE = 0.5;
const BEAM_STOPS = 72;

/** Draws on black in CSS pixels: a soft wedge of light that fades with distance */
function drawBeam(ctx: CanvasRenderingContext2D, beam: Beam, time: number, width: number, height: number) {
  // Safari before 16.1 has no conic gradients; there the mote drifts on plain black
  if (beam.opacity === 0 || !ctx.createConicGradient) return;
  const { source, angle, reach } = beam;

  const wedge = ctx.createConicGradient(angle - BEAM_EDGE, source.x, source.y);
    for (let i = 0; i <= BEAM_STOPS; i++) {
    const offset = (i / BEAM_STOPS) * 2 * BEAM_EDGE;
    const light = beamIntensity(offset - BEAM_EDGE) * beamStreak(offset - BEAM_EDGE, time) * BEAM_BRIGHTNESS;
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

/** Adds a soft round spot of light */
function drawSpot(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, light: number) {
  const spot = ctx.createRadialGradient(x, y, 0, x, y, radius);
  for (const [at, falloff] of [[0, 1], [0.25, 0.8], [0.5, 0.37], [0.75, 0.09], [1, 0]]) {
    spot.addColorStop(at, `rgba(255, 249, 238, ${(light * falloff).toFixed(4)})`);
  }
  ctx.fillStyle = spot;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function drawDust(ctx: CanvasRenderingContext2D, dust: Dust, at: Point) {
  const color = ctx.fillStyle;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 1;
  for (const lump of dust.lumps) {
    // Blur spreads the same light over a larger spot
    const radius = Math.hypot(lump.size, dust.blur) * 1.7;
    const light = Math.min(1, dust.opacity * lump.light * 0.56 * Math.pow((lump.size * 2.2) / radius, 1.3));
    drawSpot(ctx, at.x + lump.x, at.y + lump.y, radius, light);
  }
  // A glint blooms a little past the edge, around the thick end that catches the light
  const lump = dust.lumps[6];
  if (dust.glint > 0.05) drawSpot(ctx, at.x + lump.x, at.y + lump.y, 3 + 2.5 * dust.glint, dust.opacity * dust.glint * 0.5);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = color;
}

export function drawOpening(ctx: CanvasRenderingContext2D, glyphs: Path2D[], frame: OpeningFrame, pageColor: string, dpr: number) {
  const { dot, dust, letters, fill, beam } = frame;
  const width = ctx.canvas.width / dpr;
  const height = ctx.canvas.height / dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  drawBeam(ctx, beam, frame.time, width, height);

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
  if (dust.opacity > 0) drawDust(ctx, dust, dot);
  if (dot.opacity > 0) {
    ctx.globalAlpha = dot.opacity;
    if (dot.softness > 0) {
      const color = ctx.fillStyle;
      const outer = dot.radius * (1 + 0.4 * dot.softness);
      const inner = dot.radius * (1 - 0.95 * dot.softness);
      const soft = ctx.createRadialGradient(dot.x, dot.y, inner, dot.x, dot.y, outer);
      soft.addColorStop(0, 'rgba(255, 255, 255, 1)');
      soft.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = soft;
      ctx.fillRect(dot.x - outer, dot.y - outer, outer * 2, outer * 2);
      ctx.fillStyle = color;
    } else {
      ctx.beginPath();
      ctx.arc(dot.x, dot.y, dot.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function createGlyphPaths(): Path2D[] {
  return OPENING_GLYPHS.map((g) => new Path2D(g.path));
}
