/**
 * The layout lines of a note: /text, /style, /page and picture lines.
 * A line that only looks like one ("/page is a word") is ordinary prose.
 */

import { AttrPatch, attrMap, isAttrList, parseAttrs, patchAttrs } from './attrs';

export const STYLE_NAMES = ['headline', 'intro', 'body', 'quote', 'caption', 'byline'] as const;
export type StyleName = (typeof STYLE_NAMES)[number];

export const STYLE_KEYS = ['size', 'weight', 'lines', 'letters', 'words', 'align', 'color', 'fill'] as const;
/** How a block stands on the page. It belongs to the place and not to the style, so another style keeps it. */
export const ANGLE_KEYS = ['turn', 'tilt'] as const;
const TEXT_KEYS: ReadonlySet<string> = new Set([...STYLE_NAMES, ...STYLE_KEYS, ...ANGLE_KEYS, 'dropcap', 'keep']);
/** What a layout notes about its own changes, see layoutMarks. Alone they say nothing. */
export const MARK_KEYS = ['by', 'was'] as const;
const PAGE_KEYS: ReadonlySet<string> = new Set(['columns', 'guides', 'fixed', 'layout', 'text', 'numbers', 'running', 'fill', 'auto', 'look', 'held', 'keep']);
const PLACE_KEYS = ['col', 'span', 'rows', 'page'];

const isStyleName = (name: string): name is StyleName => (STYLE_NAMES as readonly string[]).includes(name);

/** The part after "/name ", or null when the line starts differently. */
function argument(line: string, name: string): string | null {
  return line.match(new RegExp(`^\\s*/${name}[ \\t]+(.*?)\\s*$`))?.[1] ?? null;
}

export function isTextLine(line: string): boolean {
  const raw = argument(line, 'text');
  return raw !== null && isAttrList(raw, TEXT_KEYS);
}

export function isPageLine(line: string): boolean {
  const raw = argument(line, 'page');
  return raw !== null && isAttrList(raw, PAGE_KEYS);
}

export interface StyleLine {
  style: StyleName;
  attrs: string;
}

export function parseStyleLine(line: string): StyleLine | null {
  const [, name, attrs] = argument(line, 'style')?.match(/^(\S+)\s*(.*)$/) ?? [];
  if (!name || !isStyleName(name.toLowerCase())) return null;
  if (attrs && !isAttrList(attrs, new Set(parseAttrs(attrs).map(({ key }) => key)))) return null;
  return { style: name.toLowerCase() as StyleName, attrs };
}

export function isLayoutLine(line: string): boolean {
  return isTextLine(line) || isPageLine(line) || parseStyleLine(line) !== null;
}

export interface TextLook {
  style: StyleName | null; // null: no style named, so body, or today's look for a heading
  attrs: Map<string, string | true>;
  raw: string; // The same attributes as written
}

/** Reads the /text line of a block, or '' when it has none. */
export function parseTextLine(line: string): TextLook {
  const raw = argument(line, 'text') ?? '';
  const attrs = attrMap(raw);
  const style = [...attrs.keys()].find(isStyleName) ?? null;
  return { style, attrs, raw };
}

/** Changes a /text line, with its line break. Returns '' when nothing is left to say. */
export function patchTextLine(line: string, patch: AttrPatch, style?: StyleName): string {
  let raw = argument(line, 'text') ?? '';
  if (style) {
    raw = patchAttrs(raw, Object.fromEntries(STYLE_NAMES.map((name) => [name, null])));
    raw = raw ? `${style}, ${raw}` : style;
  }
  return writeTextAttrs(line, patchAttrs(raw, patch));
}

const saysNothing = (raw: string) => parseAttrs(raw).every(({ key }) => (MARK_KEYS as readonly string[]).includes(key));

/** Puts other attributes on a /text line, with its line break. */
export function writeTextAttrs(line: string, raw: string): string {
  if (saysNothing(raw)) return '';
  return line ? line.replace(/^(\s*\/text[ \t]+).*?(\s*)$/s, (_, before, after) => before + raw + after) : `/text ${raw}\n`;
}

// Nothing but the picture, up to the bracket that closes its address. Brackets inside come in pairs.
const PICTURE_LINE = /^(\s*!\[)((?:(?!\]\().)*)(\]\()((?:[^()\n]|\((?:[^()\n]|\([^()\n]*\))*\))*)(\)\s*)$/;

export interface PictureLine {
  alt: string;
  attrs: string;
  url: string;
}

/** A line that holds one picture and nothing else. */
export function parsePictureLine(line: string): PictureLine | null {
  const match = line.match(PICTURE_LINE);
  if (!match || !match[4].trim()) return null;
  const [alt, attrs = ''] = match[2].split('::');
  return { alt: alt.trim(), attrs, url: match[4].trim() };
}

/** Changes a picture line. Attributes that are not named stay byte for byte. */
export function patchPictureLine(line: string, patch: AttrPatch, next: { alt?: string; url?: string } = {}): string {
  const match = line.match(PICTURE_LINE);
  if (!match) return line;
  const [, open, config, middle, url, close] = match;
  const [alt, ...rest] = config.split('::');
  const cleanAlt = next.alt?.replace(/::|[[\]]/g, ' ').replace(/\s+/g, ' ').trim();
  const cleanUrl = next.url?.trim().replace(/\s/g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29');
  const attrs = patchAttrs(rest.join('::'), patch);
  const label = cleanAlt === undefined ? alt : rest.length || attrs ? `${cleanAlt} ` : cleanAlt;
  let text = label;
  if (attrs) text = rest.length ? `${label}::${attrs}` : `${label.trimEnd()} :: ${attrs}`;
  else if (rest.length) text = label.trimEnd();
  return open + text + middle + (cleanUrl ?? url) + close;
}

/** The attributes of a picture exactly as written, or null when it has none. */
export const pictureAttrs = (line: string): string | null => {
  const [, , config] = line.match(PICTURE_LINE) ?? [];
  const at = config?.indexOf('::') ?? -1;
  return at < 0 ? null : config.slice(at + 2);
};

/** Puts other attributes on a picture line. */
export function writePictureAttrs(line: string, raw: string | null): string {
  return line.replace(PICTURE_LINE, (_, open, config: string, middle, url, close) => {
    const [label] = config.split('::');
    const hadSome = config !== label;
    return open + (raw === null ? label.trimEnd() : hadSome ? `${label}::${raw}` : `${label.trimEnd()} ::${/^\s/.test(raw) ? '' : ' '}${raw}`) + middle + url + close;
  });
}

const MASK_KEYS: ReadonlySet<string> = new Set(['here', 'fill']);

/** Large words that show a photo (/clip) or are cut out of a card (/punch). */
export interface MaskLine {
  mode: 'clip' | 'punch';
  words: string;
  attrs: string;
  isPlaced: boolean; // Stands where it is written instead of at the top of the page
}

export function parseMaskLine(line: string): MaskLine | null {
  const [, mode, rest] = line.match(/^\s*\/(clip|punch)(.*?)\s*$/) ?? [];
  if (!mode) return null;
  const [, words, attrs] = rest.match(/^(.*?)\s*::(.*)$/) ?? [];
  const hasAttrs = attrs !== undefined && isAttrList(attrs, MASK_KEYS);
  return { mode: mode as MaskLine['mode'], words: (hasAttrs ? words : rest).trim(), attrs: hasAttrs ? attrs.trim() : '', isPlaced: hasAttrs && attrMap(attrs).has('here') };
}

/** Changes a mask line. What is not named stays as written. */
export function patchMaskLine(line: string, patch: AttrPatch, words?: string): string {
  const mask = parseMaskLine(line);
  if (!mask) return line;
  const attrs = patchAttrs(mask.attrs, patch);
  const next = words?.replace(/::/g, ' ').replace(/\s+/g, ' ').trim() ?? mask.words;
  return `/${mask.mode} ${next}${attrs ? ` :: ${attrs}` : ''}`;
}

/** Behind or in front pictures without a place keep filling the whole page, as in older notes. */
export function hasPlace(attrs: string): boolean {
  const map = attrMap(attrs);
  return PLACE_KEYS.some((key) => map.has(key));
}
