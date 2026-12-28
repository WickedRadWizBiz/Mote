/**
 * The six text styles, how a note changes them, and the color swatches that follow the theme.
 */

import { attrMap } from './attrs';
import { StyleLine, StyleName, parseTextLine } from './directives';
import { SolarPalette } from './solarMath';

export const SWATCHES = ['ink', 'muted', 'bronze', 'rust', 'moss', 'paper'] as const;
export type SwatchName = (typeof SWATCHES)[number];
export type TextAlign = 'left' | 'center' | 'right' | 'justify';

export interface TextLook {
  size: number; // px
  weight: number;
  lines: number; // Line height, as a multiple of the size
  letters: number; // em
  align: TextAlign;
  color: SwatchName;
}

export interface ResolvedText extends TextLook {
  style: StyleName | null; // The style named in the note, if any
  italic: boolean;
  dropCap: boolean | null; // null: not said, so only the first body paragraph gets one
  fill: string | null; // Picture inside the letters
  own: Set<string>; // What the block sets itself, over its style
}

export type StyleSheet = Record<StyleName, TextLook>;

export const LIMITS = {
  size: [10, 120],
  weight: [200, 800],
  lines: [0.9, 2.4],
  letters: [-0.06, 0.3],
} as const;
export type NumberKey = keyof typeof LIMITS;

const DEFAULTS: StyleSheet = {
  headline: { size: 46, weight: 500, lines: 1.08, letters: -0.02, align: 'left', color: 'ink' },
  intro: { size: 23, weight: 400, lines: 1.42, letters: 0, align: 'left', color: 'ink' },
  body: { size: 19, weight: 400, lines: 1.65, letters: 0.02, align: 'justify', color: 'ink' },
  quote: { size: 30, weight: 400, lines: 1.25, letters: -0.005, align: 'left', color: 'bronze' },
  caption: { size: 15, weight: 400, lines: 1.45, letters: 0.01, align: 'left', color: 'muted' },
  byline: { size: 15, weight: 500, lines: 1.5, letters: 0.03, align: 'left', color: 'muted' },
};

const ALIGNS: readonly string[] = ['left', 'center', 'right', 'justify'];

export function clampLook(key: NumberKey, value: number): number {
  const [min, max] = LIMITS[key];
  return Math.min(max, Math.max(min, value));
}

/** Reads the attributes that are valid and ignores the rest, which stay in the note. */
export function readLook(attrs: Map<string, string | true>): Partial<TextLook> {
  const look: Partial<TextLook> = {};
  for (const key of Object.keys(LIMITS) as NumberKey[]) {
    const value = parseFloat(String(attrs.get(key) ?? ''));
    if (Number.isFinite(value)) look[key] = clampLook(key, value);
  }
  const align = attrs.get('align');
  if (typeof align === 'string' && ALIGNS.includes(align)) look.align = align as TextAlign;
  const color = attrs.get('color');
  if (typeof color === 'string' && (SWATCHES as readonly string[]).includes(color)) look.color = color as SwatchName;
  return look;
}

/** The styles of a note. In narrow lines body text is not justified, unless the note says so. */
export function styleSheet(styleLines: StyleLine[], isLoose = false): StyleSheet {
  const sheet = { ...DEFAULTS, body: { ...DEFAULTS.body, align: isLoose ? 'left' : DEFAULTS.body.align } } as StyleSheet;
  for (const { style, attrs } of styleLines) sheet[style] = { ...sheet[style], ...readLook(attrMap(attrs)) };
  return sheet;
}

/** The look of one block: its style, then its own changes. */
export function resolveText(sheet: StyleSheet, attrsLine: string): ResolvedText {
  const { style, attrs } = parseTextLine(attrsLine);
  const own = readLook(attrs);
  const dropCap = attrs.get('dropcap');
  const fill = attrs.get('fill');
  return {
    ...sheet[style ?? 'body'],
    ...own,
    style,
    italic: style === 'quote',
    dropCap: dropCap === undefined ? null : dropCap !== 'off',
    fill: typeof fill === 'string' ? fill : null,
    own: new Set(Object.keys(own)),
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
};

const NIGHT: typeof DAY = {
  muted: '#A3ACBA',
  bronze: '#DDB07F',
  rust: '#EB9A7E',
  moss: '#B4C488',
  paper: '#FFFBF3', // Meant for text on pictures, so it is light in both
};

export function swatch(name: SwatchName, palette: SolarPalette): string {
  return name === 'ink' ? palette.inkColor : (isDarkPage(palette) ? NIGHT : DAY)[name];
}
