/**
 * Fills: what lies in letters, over pictures, in shapes and behind the page. Every layer is one
 * `fill:` attribute that a person can read, bottom layer first:
 *   fill:rust   fill:sand to rose 160deg   fill:texture linen 40%   fill:photo:k3f9a2 60%
 */

import { photoId } from './pictures';
import { SWATCHES, SwatchName } from './styles';

export const TEXTURES = ['paper', 'linen', 'grain', 'halftone'] as const;
export type TextureName = (typeof TEXTURES)[number];

export type FillKind = 'color' | 'gradient' | 'texture' | 'photo';

/** opacity in percent */
export type Fill = { opacity: number } & (
  | { kind: 'color'; color: SwatchName }
  | { kind: 'gradient'; from: SwatchName; to: SwatchName; angle: number }
  | { kind: 'texture'; texture: TextureName }
  | { kind: 'photo'; url: string }
);

export const DEFAULT_ANGLE = 160;

/** Good pairs to start from. They are saved as their two colors, so they follow the theme. */
export const GRADIENTS: { label: string; from: SwatchName; to: SwatchName; angle: number }[] = [
  { label: 'Dawn', from: 'sand', to: 'rose', angle: 160 },
  { label: 'Ember', from: 'bronze', to: 'rust', angle: 135 },
  { label: 'Meadow', from: 'sage', to: 'sand', angle: 160 },
  { label: 'Shore', from: 'sky', to: 'sand', angle: 180 },
  { label: 'Dusk', from: 'sky', to: 'rose', angle: 160 },
  { label: 'Forest', from: 'moss', to: 'ink', angle: 135 },
];

const isSwatch = (name: string): name is SwatchName => (SWATCHES as readonly string[]).includes(name);
const isTexture = (name: string): name is TextureName => (TEXTURES as readonly string[]).includes(name);

/** Reads one `fill:` value. Whatever is not a color, gradient or texture is the address of a picture. */
export function parseFill(value: string): Fill {
  const [, what, percent] = value.trim().match(/^([\s\S]*?)(?:\s+(\d{1,3})%)?$/)!;
  const opacity = percent === undefined ? 100 : Math.min(100, Number(percent));
  if (isSwatch(what)) return { kind: 'color', color: what, opacity };

  const texture = what.match(/^texture (\w+)$/)?.[1];
  if (texture && isTexture(texture)) return { kind: 'texture', texture, opacity };

  const [, from, to, angle] = what.match(/^(\w+) to (\w+)(?: (\d{1,3})deg)?$/) ?? [];
  if (from && isSwatch(from) && isSwatch(to)) return { kind: 'gradient', from, to, angle: angle ? Number(angle) % 360 : DEFAULT_ANGLE, opacity };

  return { kind: 'photo', url: what, opacity };
}

function describe(fill: Fill): string {
  switch (fill.kind) {
    case 'color':
      return fill.color;
    case 'gradient':
      return `${fill.from} to ${fill.to} ${fill.angle}deg`;
    case 'texture':
      return `texture ${fill.texture}`;
    case 'photo':
      return fill.url.trim().replace(/\s/g, '%20');
  }
}

export function writeFill(fill: Fill): string {
  return fill.opacity === 100 ? describe(fill) : `${describe(fill)} ${fill.opacity}%`;
}

// ----------------------------------------------------------------------------------------------- CSS

export interface CssLayer {
  image: string;
  size: string;
  repeat: string;
}

const swatchVar = (name: SwatchName) => `var(--swatch-${name})`;

const mixed = (name: SwatchName, opacity: number) => (opacity === 100 ? swatchVar(name) : `color-mix(in srgb, ${swatchVar(name)} ${opacity}%, transparent)`);

/** A tile of brown specks on nothing, drawn by the browser itself. */
function noiseTile(filter: string, side: number, opacity: number): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}"><filter id="f" x="0" y="0" width="100%" height="100%">${filter}</filter>` +
    `<rect width="100%" height="100%" filter="url(#f)" opacity="${opacity / 100}"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const NOISE: Record<Exclude<TextureName, 'halftone'>, { side: number; filter: string }> = {
  paper: {
    side: 320,
    filter:
      '<feTurbulence type="fractalNoise" baseFrequency=".05 .07" numOctaves="5" seed="4" stitchTiles="stitch"/>' +
      '<feDiffuseLighting lighting-color="#fff" surfaceScale="1.5" diffuseConstant="1.05"><feDistantLight azimuth="50" elevation="62"/></feDiffuseLighting>' +
      '<feColorMatrix values="0 0 0 0 .16  0 0 0 0 .1  0 0 0 0 .05  -4 0 0 0 3.85"/>',
  },
  linen: {
    side: 260,
    filter:
      '<feTurbulence type="fractalNoise" baseFrequency=".014 .7" numOctaves="2" seed="3" stitchTiles="stitch" result="a"/>' +
      '<feTurbulence type="fractalNoise" baseFrequency=".7 .014" numOctaves="2" seed="8" stitchTiles="stitch" result="b"/>' +
      '<feComposite in="a" in2="b" operator="arithmetic" k2=".5" k3=".5"/>' +
      '<feColorMatrix values="0 0 0 0 .16  0 0 0 0 .1  0 0 0 0 .05  4.5 0 0 0 -1.9"/>',
  },
  grain: {
    side: 200,
    filter:
      '<feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed="6" stitchTiles="stitch"/>' +
      '<feColorMatrix values="4 0 0 0 -1.6  4 0 0 0 -1.6  4 0 0 0 -1.7  0 0 0 0 .6"/>',
  },
};

function textureLayer(texture: TextureName, opacity: number): CssLayer {
  if (texture === 'halftone') {
    const dot = mixed('ink', Math.round(opacity * 0.8));
    return { image: `radial-gradient(circle at center, ${dot} 24%, transparent 30%)`, size: '7px 7px', repeat: 'repeat' };
  }
  const { side, filter } = NOISE[texture];
  return { image: noiseTile(filter, side, opacity), size: `${side}px ${side}px`, repeat: 'repeat' };
}

/** A picture address as a CSS image. Stored photos go through a custom property set on the page. */
export function cssImage(url: string, fallback = 'none'): string {
  const id = photoId(url);
  return id === null ? `url("${url.replace(/["\\\n]/g, encodeURIComponent)}")` : `var(--photo-${id}, ${fallback})`;
}

/** A layer with its opacity in the image itself, for letters, where layers have no opacity of their own. */
function cssLayer(fill: Fill, fallback?: string): CssLayer {
  const whole = { size: 'cover', repeat: 'no-repeat' };
  switch (fill.kind) {
    case 'color': {
      const color = mixed(fill.color, fill.opacity);
      return { image: `linear-gradient(${color}, ${color})`, ...whole };
    }
    case 'gradient':
      return { image: `linear-gradient(${fill.angle}deg, ${mixed(fill.from, fill.opacity)}, ${mixed(fill.to, fill.opacity)})`, ...whole };
    case 'texture':
      return textureLayer(fill.texture, fill.opacity);
    case 'photo': {
      const image = cssImage(fill.url, fallback);
      const faded = `-webkit-cross-fade(linear-gradient(transparent, transparent), ${image}, ${fill.opacity}%)`;
      return { image: fill.opacity === 100 ? image : faded, ...whole };
    }
  }
}

export interface BackgroundStyle {
  backgroundImage: string;
  backgroundSize: string;
  backgroundRepeat: string;
  backgroundPosition: string;
  opacity?: number;
}

const background = (layers: CssLayer[]): BackgroundStyle => ({
  backgroundImage: layers.map(({ image }) => image).join(', '),
  backgroundSize: layers.map(({ size }) => size).join(', '),
  backgroundRepeat: layers.map(({ repeat }) => repeat).join(', '),
  backgroundPosition: 'center',
});

/** One layer over a picture, in a shape or behind the page. */
export function boxFill(value: string): BackgroundStyle {
  const fill = parseFill(value);
  return { ...background([cssLayer({ ...fill, opacity: 100 })]), opacity: fill.opacity / 100 };
}

/** All layers of some text, to be cut out along its letters. Textures are see-through, so color stays below them. */
export function letterFill(values: string[]): BackgroundStyle {
  const base = { image: 'linear-gradient(currentColor, currentColor)', size: 'cover', repeat: 'no-repeat' };
  const layers = values.map((value) => cssLayer(parseFill(value), base.image));
  if (parseFill(values[0]).kind === 'texture') layers.unshift(base);
  return background(layers.reverse());
}
