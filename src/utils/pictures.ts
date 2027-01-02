/**
 * Reads the attributes of a picture line. Older keys (under, dim, blur, blend...) keep their meaning.
 */

import { readAngle } from './angles';
import { attrList, attrMap } from './attrs';
import { hasPlace, parsePictureLine } from './directives';
import { LayerAsset, parseImageDirective } from './markdownParser';

export type PictureLayer = 'text' | 'under' | 'over';
export type PictureWrap = 'jump' | 'box' | 'outline';

/** Where a picture fades into the paper, so that text over it can be read. The same words as /scrim. */
export const SCRIMS = ['bottom', 'top', 'radial'] as const;
export type Scrim = (typeof SCRIMS)[number];

export const SHAPES = ['box', 'circle', 'line'] as const;
export type ShapeName = (typeof SHAPES)[number];

export interface Picture {
  alt: string;
  url: string;
  shape: ShapeName | null; // Drawn by the app instead of loaded: shape:box
  layer: PictureLayer;
  placed: boolean;
  col: number; // 1 to 6
  span: number; // 1 to 6
  rows: number | null; // null: as tall as the picture is
  down: number; // Rows below the top of the following paragraph
  page: number | null; // Fixed pages: where it stands, from 1 within its section. null: where it is written
  row: number; // From the top of that page, from 1
  wrap: PictureWrap;
  fit: 'cover' | 'contain';
  crop: { x: number; y: number }; // percent
  zoom: number;
  round: number | 'full';
  line: number;
  snap: boolean;
  bleed: boolean;
  turn: number; // Of the frame with everything in it, degrees
  tilt: number; // Of the picture in its frame
  scrim: Scrim | null;
  dim: number;
  blur: number;
  blend: LayerAsset['blendMode'];
  fills: string[]; // Layers over the picture or in the shape, bottom first
  isKept: boolean; // Arranged by the person in a note that arranges itself
}

/** So many columns the straight frame of a turned picture may reach past the grid. */
export const PAST_GRID = 1;

const PHOTO_URL = /^photo:([\w-]+)$/;

export const shapeUrl = (shape: ShapeName) => `shape:${shape}`;

const shapeOf = (url: string): ShapeName | null => SHAPES.find((shape) => shapeUrl(shape) === url) ?? null;

/** The id of a picture stored on this device, or null for an address. */
export function photoId(url: string): string | null {
  return url.match(PHOTO_URL)?.[1] ?? null;
}

/** Every stored picture that a note mentions, also inside words. */
export function photoIdsIn(text: string): string[] {
  return [...text.matchAll(/photo:([\w-]+)/g)].map((match) => match[1]);
}

export function readPicture(line: string): Picture | null {
  const parts = parsePictureLine(line);
  const asset = parseImageDirective(line.trim());
  if (!parts || !asset) return null;

  const attrs = attrMap(parts.attrs);
  const number = (key: string, fallback: number, min: number, max: number) => {
    const value = parseFloat(String(attrs.get(key) ?? ''));
    return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
  };
  const wrap = attrs.get('wrap');
  const [x, y] = String(attrs.get('crop') ?? '').split('/').map(parseFloat);
  const percent = (value: number) => (Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 50);
  const span = number('span', 6, 0.5, 6);
  const shape = shapeOf(parts.url);
  const turn = asset.bleed ? 0 : readAngle(attrs.get('turn')); // From edge to edge there is nothing to turn
  const past = turn ? PAST_GRID : 0;
  const isRound = attrs.has('round') ? attrs.get('round') === 'full' : shape === 'circle';

  return {
    alt: parts.alt,
    url: parts.url,
    shape,
    layer: asset.plane === -1 ? 'under' : asset.plane === 1 ? 'over' : 'text',
    placed: hasPlace(parts.attrs),
    col: number('col', 1, 1 - past, 7 + past - span),
    span,
    rows: attrs.has('rows') || shape ? number('rows', 10, 1, 200) : null,
    down: number('down', 0, 0, 500),
    page: attrs.has('page') ? Math.round(number('page', 1, 1, 999)) : null,
    row: number('row', 3, 1, 33),
    wrap: wrap === 'box' || wrap === 'outline' ? wrap : 'jump',
    fit: attrs.get('fit') === 'contain' ? 'contain' : 'cover',
    crop: { x: percent(x), y: percent(y) },
    zoom: number('zoom', 1, 1, 6),
    round: isRound ? 'full' : number('round', 0, 0, 200),
    line: number('line', shape === 'line' ? 2 : 0, 0, 24),
    snap: attrs.get('snap') !== 'off',
    bleed: asset.bleed,
    turn,
    tilt: shape ? 0 : readAngle(attrs.get('tilt')),
    scrim: SCRIMS.find((name) => name === attrs.get('scrim')) ?? null,
    dim: asset.dim,
    blur: asset.blur,
    blend: asset.blendMode,
    fills: attrList(parts.attrs, 'fill'),
    isKept: attrs.has('keep'),
  };
}
