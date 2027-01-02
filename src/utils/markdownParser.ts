/**
 * Markdown & Z-Axis Spatial Layout Parser for Mote
 * Handles 4-plane Z-axis parsing, inline media attributes, slash commands (/clip, /punch, /scrim, /blend),
 * and InDesign column layout threading.
 */

import { attrList } from './attrs';
import { StyleLine, hasPlace, isPageLine, isTextLine, parseMaskLine, parsePictureLine, parseStyleLine } from './directives';
import { getHeadingLevel } from './inlineMarkdown';
import { plainText } from './richText';

export type ZPlane = -1 | 0 | 0.5 | 1;

export interface LayerAsset {
  id: string;
  url: string;
  alt: string;
  plane: ZPlane;
  bleed: boolean;
  dim: number; // 0 - 100 opacity reduction
  blur: number; // blur px
  blendMode: 'normal' | 'difference' | 'multiply' | 'screen' | 'overlay';
  scrim: 'none' | 'top' | 'bottom' | 'radial';
  depthSubjectCutout?: string; // For Z +0.5 depth split foreground subject
}

export interface ClippedTextDirective {
  text: string;
  mode: 'clip' | 'punch';
  sourceUrl?: string;
  sourceGradient?: string;
  panX: number; // percentage pan
  panY: number;
  scale: number;
  fills?: string[]; // Layers in the letters or on the card, bottom first
}

export interface ParsedDocument {
  title: string;
  isUntitled: boolean;
  proseMarkdown: string;
  proseLineNumbers: number[]; // Source line of each line in proseMarkdown
  backdropAssets: LayerAsset[]; // Z -1
  depthSplitAssets: LayerAsset[]; // Z +0.5
  overlayAssets: LayerAsset[]; // Z +1
  clippedSections: ClippedTextDirective[];
  activeScrim: 'none' | 'top' | 'bottom' | 'radial';
  activeBlend: 'normal' | 'difference' | 'multiply' | 'screen' | 'overlay';
  styleLines: StyleLine[]; // /style lines in order
  pageLines: string[]; // /page lines in order
}

/**
 * Parses image tag shorthand:
 * ![alt text :: under, bleed, dim:40, blur:8, blend:mult](url)
 * or ![alt text :: depth, cutout:url](url)
 * or ![alt text :: over, dim:20](url)
 */
export function parseImageDirective(line: string): LayerAsset | null {
  const picture = parsePictureLine(line);
  if (!picture) return null;

  const { alt, url } = picture;
  const directives = picture.attrs ? picture.attrs.split(',').map(s => s.trim().toLowerCase()) : [];

  let plane: ZPlane = 0;
  let bleed = false;
  let dim = 0;
  let blur = 0;
  let blendMode: LayerAsset['blendMode'] = 'normal';
  let scrim: LayerAsset['scrim'] = 'none';
  let depthSubjectCutout: string | undefined = undefined;

  for (const dir of directives) {
    if (dir === 'under' || dir === 'backdrop' || dir === 'z:-1') plane = -1;
    else if (dir === 'depth' || dir === 'split' || dir === 'z:0.5') plane = 0.5;
    else if (dir === 'over' || dir === 'overlay' || dir === 'z:1') plane = 1;
    else if (dir === 'bleed') bleed = true;
    else if (dir.startsWith('dim:')) {
      const val = parseInt(dir.replace('dim:', ''), 10);
      if (!isNaN(val)) dim = Math.min(100, Math.max(0, val));
    } else if (dir.startsWith('blur:')) {
      const val = parseInt(dir.replace('blur:', ''), 10);
      if (!isNaN(val)) blur = Math.max(0, val);
    } else if (dir.startsWith('blend:')) {
      const b = dir.replace('blend:', '');
      if (b === 'diff' || b === 'difference') blendMode = 'difference';
      else if (b === 'mult' || b === 'multiply') blendMode = 'multiply';
      else if (b === 'screen') blendMode = 'screen';
      else if (b === 'overlay') blendMode = 'overlay';
    } else if (dir.startsWith('cutout:')) {
      depthSubjectCutout = dir.replace('cutout:', '');
    }
  }

  return {
    id: `asset-${Math.random().toString(36).substring(2, 9)}`,
    url,
    alt,
    plane,
    bleed,
    dim,
    blur,
    blendMode,
    scrim,
    depthSubjectCutout,
  };
}

/** What a /clip or /punch line shows. */
export function readMask(line: string): ClippedTextDirective | null {
  const mask = parseMaskLine(line);
  return mask && { text: mask.words || 'SURFACE TENSION', mode: mask.mode, panX: 50, panY: 50, scale: 100, fills: attrList(mask.attrs, 'fill') };
}

const DEFAULT_TITLE = 'Untitled Mote';
/** The first words of a new note, which wait to be written over. */
export const NEW_NOTE_TEXT = 'Begin your thought here...';

/**
 * Title shown in the document list: the first `# ` heading, or else the headline, without its formatting marks.
 */
export function getDocumentTitle(raw: string): string {
  const { title, isUntitled } = parseMoteMarkdown(raw);
  return plainText((isUntitled && raw.match(/^\/text headline\b.*\r?\n(?!\/[a-z])(?:#+ +)?(\S.*)$/m)?.[1]) || title);
}

/**
 * Parses raw markdown document content and isolates Z-axis planes & directives.
 */
export function parseMoteMarkdown(rawText: string): ParsedDocument {
  const lines = rawText.split('\n');
  const backdropAssets: LayerAsset[] = [];
  const depthSplitAssets: LayerAsset[] = [];
  const overlayAssets: LayerAsset[] = [];
  const clippedSections: ClippedTextDirective[] = [];
  const cleanProseLines: string[] = [];
  const proseLineNumbers: number[] = [];
  const styleLines: StyleLine[] = [];
  const pageLines: string[] = [];

  let activeScrim: ParsedDocument['activeScrim'] = 'none';
  let activeBlend: ParsedDocument['activeBlend'] = 'normal';
  let title: string | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Title detection
    if (trimmed.startsWith('# ') && title === null) {
      title = trimmed.replace('# ', '').trim();
      // A /text line right above makes the title a visible block as well
      if (i === 0 || !isTextLine(lines[i - 1])) continue;
    }

    // Layout lines: /text, /style and /page
    const styleLine = parseStyleLine(line);
    if (styleLine) styleLines.push(styleLine);
    if (isPageLine(line)) pageLines.push(trimmed);
    if (styleLine || isPageLine(line) || isTextLine(line)) continue;

    // Slash command: /scrim [top | bottom | radial]
    if (trimmed.startsWith('/scrim')) {
      const scrimType = trimmed.replace('/scrim', '').trim().toLowerCase();
      if (scrimType === 'top' || scrimType === 'bottom' || scrimType === 'radial') {
        activeScrim = scrimType;
      } else if (scrimType === 'none' || scrimType === 'off') {
        activeScrim = 'none';
      }
      continue;
    }

    // Slash command: /blend [diff | mult | screen | normal]
    if (trimmed.startsWith('/blend')) {
      const blendType = trimmed.replace('/blend', '').trim().toLowerCase();
      if (blendType === 'diff' || blendType === 'difference') activeBlend = 'difference';
      else if (blendType === 'mult' || blendType === 'multiply') activeBlend = 'multiply';
      else if (blendType === 'screen') activeBlend = 'screen';
      else if (blendType === 'overlay') activeBlend = 'overlay';
      else activeBlend = 'normal';
      continue;
    }

    // Slash command: /clip {text} or /punch {text}
    const mask = parseMaskLine(line);
    if (mask && !mask.isPlaced) {
      clippedSections.push(readMask(line)!);
      continue;
    }

    // Image directive check
    const asset = parseImageDirective(trimmed);
    const isPlaced = hasPlace(parsePictureLine(trimmed)?.attrs ?? '');
    if (asset && !(isPlaced && asset.plane !== 0.5)) {
      if (asset.plane === -1) {
        backdropAssets.push(asset);
        continue;
      } else if (asset.plane === 0.5) {
        depthSplitAssets.push(asset);
        continue;
      } else if (asset.plane === 1) {
        overlayAssets.push(asset);
        continue;
      }
    }

    cleanProseLines.push(line);
    proseLineNumbers.push(i);
  }

  return {
    title: title ?? DEFAULT_TITLE,
    isUntitled: title === null,
    proseMarkdown: cleanProseLines.join('\n'),
    proseLineNumbers,
    backdropAssets,
    depthSplitAssets,
    overlayAssets,
    clippedSections,
    activeScrim,
    activeBlend,
    styleLines,
    pageLines,
  };
}

/**
 * A document split into its prose paragraphs and the untouched source around them
 * (title, directives, blank lines). gaps has one more entry than paragraphs.
 */
export interface ProseSource {
  gaps: string[];
  paragraphs: string[];
}

/**
 * Splits raw text so that one paragraph can be edited without disturbing the rest.
 * A directive in the middle of a paragraph moves to just before that paragraph.
 */
export function splitProseSource(rawText: string, proseLineNumbers: number[]): ProseSource {
  const lines = rawText.split('\n');
  const isProse = new Set(proseLineNumbers);

  // Group prose lines into paragraphs, separated by empty lines. Heading, picture and mask lines stand
  // alone, and a /text or /page line ends the paragraph above it.
  const groups: number[][] = [];
  let group: number[] = [];
  for (const n of proseLineNumbers) {
    const standsAlone = getHeadingLevel(lines[n]) > 0 || parsePictureLine(lines[n]) !== null || parseMaskLine(lines[n]) !== null;
    if (group.length > 0 && lines.slice(group[group.length - 1] + 1, n).some((line) => isTextLine(line) || isPageLine(line))) {
      groups.push(group);
      group = [];
    }
    if (lines[n] !== '' && !standsAlone) {
      group.push(n);
      continue;
    }
    if (group.length > 0) groups.push(group);
    group = [];
    if (standsAlone) groups.push([n]);
  }
  if (group.length > 0) groups.push(group);

  const gaps: string[] = [];
  const paragraphs: string[] = [];
  let gap = '';
  let nextLine = 0;

  for (const numbers of groups) {
    const block = numbers.map((n) => lines[n]).join('\n');
    const text = block.trim();
    if (!text) continue; // Whitespace-only lines stay in the gap

    const first = numbers[0];
    const last = numbers[numbers.length - 1];
    const between = lines.slice(nextLine, first);
    const inside = lines.slice(first, last + 1).filter((_, i) => !isProse.has(first + i));
    // A /text line only counts right above its paragraph, so nothing may move in between
    const textLine = inside.length > 0 && between.length > 0 && isTextLine(between[between.length - 1]) ? between.splice(-1) : [];
    gap += [...between, ...inside, ...textLine].map((line) => `${line}\n`).join('');

    const textStart = block.indexOf(text);
    gaps.push(gap + block.slice(0, textStart));
    paragraphs.push(text);

    gap = block.slice(textStart + text.length) + (last < lines.length - 1 ? '\n' : '');
    nextLine = last + 1;
  }

  gaps.push(gap + lines.slice(nextLine).join('\n'));
  return { gaps, paragraphs };
}

export function joinProseSource({ gaps, paragraphs }: ProseSource): string {
  return gaps[0] + paragraphs.map((text, i) => text + gaps[i + 1]).join('');
}
