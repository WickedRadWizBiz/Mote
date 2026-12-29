/**
 * The six text styles, how a note changes them, and the color swatches that follow the theme.
 */

import { readAngle } from './angles';
import { attrList, attrMap } from './attrs';
import { StyleLine, StyleName, parseTextLine } from './directives';
import { SolarPalette } from './solarMath';

/** The first five are readable as text on the page. The rest are for fills and for text on pictures. */
export const INKS = ['ink', 'muted', 'bronze', 'rust', 'moss'] as const;
export const SWATCHES = [...INKS, 'paper', 'sand', 'rose', 'sage', 'sky'] as const;
export type SwatchName = (typeof SWATCHES)[number];
export type TextAlign = 'left' | 'center' | 'right' | 'justify';

export interface TextLook {
  size: number; // px
  weight: number;
  lines: number; // Line height, as a multiple of the size
  letters: number; // em
  words: number; // em, added between words
  align: TextAlign;
  color: SwatchName;
  fills: string[]; // Layers inside the letters, bottom first, which take the place of the color
}

export interface ResolvedText extends TextLook {
  style: StyleName | null; // The style named in the note, if any
  italic: boolean;
  dropCap: boolean | null; // null: not said, so only the first body paragraph gets one
  own: Set<string>; // What the block sets itself, over its style
  turn: number; // Of the whole block, degrees
  tilt: number; // Of the words inside their column
}

export type StyleSheet = Record<StyleName, TextLook>;

export const LIMITS = {
  size: [10, 120],
  weight: [200, 800],
  lines: [0.9, 2.4],
  letters: [-0.06, 0.3],
  words: [-0.2, 2],
} as const;
export type NumberKey = keyof typeof LIMITS;

const DEFAULTS: StyleSheet = {
  headline: { size: 46, weight: 500, lines: 1.08, letters: -0.02, words: 0, align: 'left', color: 'ink', fills: [] },
  intro: { size: 23, weight: 400, lines: 1.42, letters: 0, words: 0, align: 'left', color: 'ink', fills: [] },
  body: { size: 19, weight: 400, lines: 1.65, letters: 0.02, words: 0, align: 'justify', color: 'ink', fills: [] },
  quote: { size: 30, weight: 400, lines: 1.25, letters: -0.005, words: 0, align: 'left', color: 'bronze', fills: [] },
  caption: { size: 15, weight: 400, lines: 1.45, letters: 0.01, words: 0, align: 'left', color: 'muted', fills: [] },
  byline: { size: 15, weight: 500, lines: 1.5, letters: 0.03, words: 0, align: 'left', color: 'muted', fills: [] },
};

/** On fixed pages the type is set like a magazine: body lines stand on the 24px rows of the page. */
const PAGE_DEFAULTS: StyleSheet = {
  headline: { ...DEFAULTS.headline, lines: 1.05 },
  intro: { ...DEFAULTS.intro, size: 21, lines: 1.35 },
  body: { ...DEFAULTS.body, size: 19, lines: 24 / 19, letters: 0 },
  quote: { ...DEFAULTS.quote, size: 27, lines: 1.2 },
  caption: { ...DEFAULTS.caption, size: 14, lines: 1.3 },
  byline: { ...DEFAULTS.byline, size: 14 },
};

const ALIGNS: readonly string[] = ['left', 'center', 'right', 'justify'];

export function clampLook(key: NumberKey, value: number): number {
  const [min, max] = LIMITS[key];
  return Math.min(max, Math.max(min, value));
}

/** Reads the attributes that are valid and ignores the rest, which stay in the note. */
export function readLook(raw: string): Partial<TextLook> {
  const attrs = attrMap(raw);
  const look: Partial<TextLook> = {};
  for (const key of Object.keys(LIMITS) as NumberKey[]) {
    const value = parseFloat(String(attrs.get(key) ?? ''));
    if (Number.isFinite(value)) look[key] = clampLook(key, value);
  }
  const align = attrs.get('align');
  if (typeof align === 'string' && ALIGNS.includes(align)) look.align = align as TextAlign;
  const color = attrs.get('color');
  if (typeof color === 'string' && (SWATCHES as readonly string[]).includes(color)) look.color = color as SwatchName;
  // A plain color takes the place of layers from further up, and the other way round
  const fills = attrList(raw, 'fill');
  if (fills.length || look.color) look.fills = fills;
  return look;
}

/** The styles of a note. In columns and beside pictures body text is not justified, unless the note says so. */
export function styleSheet(styleLines: StyleLine[], isLoose = false, isFixed = false): StyleSheet {
  const defaults = isFixed ? PAGE_DEFAULTS : DEFAULTS;
  const sheet = { ...defaults, body: { ...defaults.body, align: isLoose ? 'left' : defaults.body.align } } as StyleSheet;
  for (const { style, attrs } of styleLines) sheet[style] = { ...sheet[style], ...readLook(attrs) };
  return sheet;
}

/** The look of one block: its style, then its own changes. */
export function resolveText(sheet: StyleSheet, attrsLine: string): ResolvedText {
  const { style, attrs, raw } = parseTextLine(attrsLine);
  const own = readLook(raw);
  const dropCap = attrs.get('dropcap');
  return {
    ...sheet[style ?? 'body'],
    ...own,
    style,
    italic: style === 'quote',
    dropCap: dropCap === undefined ? null : dropCap !== 'off',
    own: new Set(Object.keys(own)),
    turn: readAngle(attrs.get('turn')),
    tilt: readAngle(attrs.get('tilt')),
  };
}

/** Relative luminance of a #rrggbb color. */
export function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export const isDarkPage = (palette: SolarPalette) => luminance(palette.canvasBg) < 0.2;

const DAY: Record<Exclude<SwatchName, 'ink'>, string> = {
  muted: '#5C5249',
  bronze: '#7A4F28',
  rust: '#93361F',
  moss: '#48542A',
  paper: '#FFFBF3',
  sand: '#E6CFA9',
  rose: '#E3B7A4',
  sage: '#BCC5A0',
  sky: '#AFC3CB',
};

const NIGHT: typeof DAY = {
  muted: '#A3ACBA',
  bronze: '#DDB07F',
  rust: '#EB9A7E',
  moss: '#B4C488',
  paper: '#FFFBF3', // Meant for text on pictures, so it is light in both
  sand: '#6B5638',
  rose: '#6E4440',
  sage: '#4A5738',
  sky: '#34495C',
};

export function swatch(name: SwatchName, palette: SolarPalette): string {
  return name === 'ink' ? palette.inkColor : (isDarkPage(palette) ? NIGHT : DAY)[name];
}
