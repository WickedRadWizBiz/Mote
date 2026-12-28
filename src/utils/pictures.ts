/**
 * Reads the attributes of a picture line. Older keys (under, dim, blur, blend...) keep their meaning.
 */

import { attrMap } from './attrs';
import { hasPlace, parsePictureLine } from './directives';
import { LayerAsset, parseImageDirective } from './markdownParser';

export type PictureLayer = 'text' | 'under' | 'over';
export type PictureWrap = 'jump' | 'box' | 'outline';

export interface Picture {
  alt: string;
  url: string;
  layer: PictureLayer;
  placed: boolean;
  col: number; // 1 to 6
  span: number; // 1 to 6
  rows: number | null; // null: as tall as the picture is
  down: number; // Rows below the top of the following paragraph
  wrap: PictureWrap;
  fit: 'cover' | 'contain';
  crop: { x: number; y: number }; // percent
  zoom: number;
  round: number | 'full';
  line: number;
  snap: boolean;
  bleed: boolean;
  dim: number;
  blur: number;
  blend: LayerAsset['blendMode'];
}

const PHOTO_URL = /^photo:([\w-]+)$/;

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

  return {
    alt: parts.alt,
    url: parts.url,
    layer: asset.plane === -1 ? 'under' : asset.plane === 1 ? 'over' : 'text',
    placed: hasPlace(parts.attrs),
    col: number('col', 1, 1, 7 - span),
    span,
    rows: attrs.has('rows') ? number('rows', 10, 1, 200) : null,
    down: number('down', 0, 0, 500),
    wrap: wrap === 'box' || wrap === 'outline' ? wrap : 'jump',
    fit: attrs.get('fit') === 'contain' ? 'contain' : 'cover',
    crop: { x: percent(x), y: percent(y) },
    zoom: number('zoom', 1, 1, 6),
    round: attrs.get('round') === 'full' ? 'full' : number('round', 0, 0, 200),
    line: number('line', 0, 0, 24),
    snap: attrs.get('snap') !== 'off',
    bleed: asset.bleed,
    dim: asset.dim,
    blur: asset.blur,
    blend: asset.blendMode,
  };
}
