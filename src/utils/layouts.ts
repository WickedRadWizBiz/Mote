/**
 * Five starter layouts. A layout is a function from a note to a note: it changes /page and /text lines
 * and the attributes of pictures, never the words or their order. What draws the page are the ordinary
 * attributes it writes; `layout:` only says which one was chosen.
 *
 * A layout first takes back what an earlier one wrote (see layoutMarks), so any layout after any other gives the
 * same as the second one alone, on the note as the person made it.
 *
 * Nothing is measured here. Sizes come from an estimate of how wide the words are.
 */

import { AttrPatch, attrList, attrMap } from './attrs';
import { StyleName, isPageLine, parsePictureLine, parseTextLine, patchPictureLine, pictureAttrs } from './directives';
import { getHeadingLevel } from './inlineMarkdown';
import { isMarked, isTakenOut, markAttrs, readMark, shortSum, takeBackAttrs } from './layoutMarks';
import { NEW_NOTE_TEXT, parseImageDirective, parseMoteMarkdown } from './markdownParser';
import { Block, Note, NoteOp, applyOp, blockAttrs, isEmptyText, joinNote, parseNote, raisePage, sameBlocks, sectionsOf } from './noteModel';
import { CAPTION_GAP, PAGE, PAGE_GRID, TEXT_HEIGHT, textWidth } from './pageFlow';
import { Picture, readPicture } from './pictures';
import { plainText } from './richText';
import { StyleSheet, resolveText, styleSheet } from './styles';

export const LAYOUTS = [
  { id: 'cover', label: 'Cover' },
  { id: 'opener', label: 'Feature opener' },
  { id: 'story', label: 'Two-column story' },
  { id: 'essay', label: 'Photo essay' },
  { id: 'quote', label: 'Quote page' },
] as const;
export type LayoutName = (typeof LAYOUTS)[number]['id'];

export const layoutLabel = (layout: LayoutName): string => LAYOUTS.find(({ id }) => id === layout)!.label;

/** The layout named in the attributes of a page, if any. */
export const layoutOf = (attrs: string): LayoutName | null => LAYOUTS.find(({ id }) => id === attrMap(attrs).get('layout'))?.id ?? null;

/** Height of a picture for its width, by address. One that is not known counts as wide. */
export type Shapes = Record<string, number | undefined>;

/** Sizes from large to small, and how tall the words may get. The first size that fits is taken. */
interface Sizes {
  sizes: number[];
  height: number;
}
const HEADLINES: Record<Exclude<LayoutName, 'quote'>, Sizes> = {
  cover: { sizes: [100, 88, 76, 66, 57, 49, 42, 36], height: 270 },
  opener: { sizes: [64, 56, 49, 43, 37, 32], height: 125 },
  story: { sizes: [68, 60, 52, 45, 39, 34], height: 130 },
  essay: { sizes: [68, 60, 52, 45, 39, 34], height: 130 },
};
/** Without a picture, the words are all there is. */
const LARGE_OPENER: Sizes = { sizes: [84, 74, 64, 56, 49, 43, 37, 32], height: 240 };
const QUOTES: Sizes = { sizes: [62, 54, 47, 41, 36, 31, 27, 24], height: 400 };

const COVER_FILL = 'sand to rose 165deg';
const QUOTE_FILL = 'sand 55%';
const STORY = 'layout:story, columns:2';

export const HEADLINE_MAX = 80; // Characters
const CAPTION_MAX = 160;
const CAPTION_BETWEEN = 90; // Below a picture between the paragraphs, where a short one may just be the text going on
export const DECK_MAX = 170; // A first paragraph this short leads into a story
const INTRO_MAX = 300;
const QUOTE_MAX = 280;

const WIDTH = PAGE_GRID.width;
const ROWS = PAGE.height / PAGE.row;
const TEXT_END = PAGE.height - PAGE.bottom;
const COLUMN = (WIDTH - PAGE_GRID.gap) / 2;
const SHORT_BODY = 12; // Rows in two columns that still leave room for a picture above them
const LAST_ROW = TEXT_END / PAGE.row; // Text ends with this one
const KICKER = 34; // The line above the headline that a mask becomes
const PAD = 18; // Between a picture and the text above or below it
const CAP_LEAST = 140; // Characters that a paragraph needs for a drop cap in the middle of a note

// -------------------------------------------------------------------------------- How much room words take

/** Average widths of the letters of Newsreader, in em. */
function letterWidth(letter: string): number {
  if (/[\sfijlrt.,:;'’‘|!()[\]-]/.test(letter)) return 0.3;
  if (/[mwMW—]/.test(letter)) return 0.92;
  if (/[A-Z]/.test(letter)) return 0.74;
  if (/\p{L}|\p{N}/u.test(letter) || letter.charCodeAt(0) < 0x250) return 0.57;
  return 1; // Scripts with square letters
}

const wordWidth = (word: string) => [...word].reduce((sum, letter) => sum + letterWidth(letter), 0);

/** Lines that some words take at a size, a little too many rather than too few. */
export function estimateLines(text: string, size: number, width: number): number {
  let lines = 0;
  for (const paragraph of text.split('\n')) {
    let used = Infinity;
    for (const word of paragraph.split(/\s+/)) {
      const long = wordWidth(word) * size;
      if (used + long > width) {
        lines += Math.max(1, Math.ceil(long / width));
        used = 0;
      }
      used += long + 0.3 * size;
    }
  }
  return lines;
}

/** The largest size at which no word is broken and the words are not too tall. */
function fitSize(text: string, { sizes, height }: Sizes, width: number): number {
  const longest = Math.max(...text.split(/\s+/).map(wordWidth));
  return sizes.find((size) => longest * size <= width && estimateLines(text, size, width) * size * 1.05 <= height) ?? sizes[sizes.length - 1];
}

const SMALL = 24; // Text of this size has so many words in a line that the estimate is a little too careful
const SPACE: Partial<Record<StyleName, number>> = { headline: 12, byline: 18, intro: 18 };

function estimateHeight(blocks: Block[], sheet: StyleSheet, width: number): number {
  return blocks.reduce((sum, block, i) => {
    if (block.kind !== 'text') return sum;
    const { style, size, lines } = resolveText(sheet, block.attrsLine);
    const space = isBody(block) && blocks[i + 1] && isBody(blocks[i + 1]) ? 0 : (SPACE[style ?? 'body'] ?? 24);
    return sum + estimateLines(plainText(block.text), size, width * (size < SMALL ? 1.06 : 1)) * size * lines + space;
  }, 0);
}

// ---------------------------------------------------------------------------------------- What blocks are

export const styleOf = (block: Block) => parseTextLine(block.attrsLine).style;
export const wordsOf = (block: Block) => plainText(block.text).trim();
export const isText = (block: Block) => block.kind === 'text' && !isEmptyText(block);
export const isHeading = (block: Block) => isText(block) && !styleOf(block) && getHeadingLevel(block.text) > 0;
/** Text that nobody gave a part yet. A heading has one. A color or an alignment is not a part. */
export const isPlain = (block: Block) => isText(block) && !isHeading(block) && !isKept(block) && !['size', 'dropcap'].some((key) => parseTextLine(block.attrsLine).attrs.has(key)) && !styleOf(block);
const isBody = (block: Block) => isText(block) && (styleOf(block) ?? 'body') === 'body' && !isHeading(block);
export const isShort = (block: Block, limit: number) => wordsOf(block).length < limit && !wordsOf(block).includes('\n');
export const isByline = (block: Block) => styleOf(block) === 'byline' || (isPlain(block) && isShort(block, HEADLINE_MAX) && /^By\s+\S/.test(wordsOf(block)));
export const isQuoted = (block: Block) => isPlain(block) && wordsOf(block).length < QUOTE_MAX && /^(["“„«][^"“”„«»]+["”“»])[.,]?$/.test(wordsOf(block));
export const isSource = (block: Block) => (isPlain(block) || styleOf(block) === 'byline') && isShort(block, HEADLINE_MAX) && /^(—|–|--|By\s)\s*\S/.test(wordsOf(block));
/** Lists and quoted lines are text as it is, not a sentence to set large. */
export const isMarkedUp = (block: Block) => isListText(wordsOf(block));

export const isListText = (text: string): boolean => /^\s*([-*+•>]|\d+[.)])\s/.test(text);
const startsWithQuote = (text: string) => /^\s*["“”„«»'‘’‹›]/.test(text);
/** A drop cap needs a paragraph that starts with a letter and has some lines beside it. */
export const canHaveCap = (text: string, least: number): boolean => text.trim().length >= least && !isListText(text) && !startsWithQuote(text);

const pictureOf = (block: Block): Picture | null => (block.kind === 'picture' ? readPicture(block.text) : null);
/** Words that stand there until somebody writes. */
export const NEW_TEXT = 'Begin writing here';
export const isWaiting = (block: Block) => [NEW_NOTE_TEXT, NEW_TEXT].includes(wordsOf(block));

/** The person arranged this one in a note that arranges itself. Layouts leave it as it is. */
export const isKept = (block: Block) => attrMap(blockAttrs(block) ?? '').has('keep');
/** Photos make the layout. Shapes and stamps on top are decoration, and stay as they are. */
export const isPhoto = (block: Block) => {
  const picture = pictureOf(block);
  return picture !== null && !picture.shape && picture.layer !== 'over';
};
export const canBeCaption = (block: Block, limit: number) => styleOf(block) === 'caption' || (isPlain(block) && isShort(block, limit) && !isMarkedUp(block) && !isQuoted(block) && !isSource(block) && !isByline(block));

const NO_PLACE: AttrPatch = { page: null, row: null, col: null, span: null, rows: null, down: null, wrap: null, bleed: null };
const NO_LAYER: AttrPatch = { scrim: null, under: null, backdrop: null, z: null };
/** Pictures that reach the edge of the paper fill their frame up to its corners. */
const TO_THE_EDGE: AttrPatch = { bleed: true, fit: null, round: null, line: null };

const WIDE = 0.85; // Pictures that are higher than this for their width may show somebody's head at the top
const CUT_ABOVE = 4; // Percent of a picture that may be missing at its top

interface Spot {
  col: number;
  span: number;
  row: number;
  rows: number;
}

/** What matters in an upright picture is above its middle, so a wide frame cuts it at the bottom. */
function cropFor(shape: number | undefined, { span, rows }: Spot, isToTheEdge: boolean): string | null {
  const width = isToTheEdge && span === 6 ? PAGE.width : (span / 6) * (WIDTH + PAGE.gap) - PAGE.gap;
  const visible = (rows * PAGE.row) / width / (shape ?? 1);
  if (shape === undefined || shape < WIDE || visible > 0.92) return null;
  return `50/${Math.min(50, Math.round(CUT_ABOVE / (1 - visible)))}`;
}

// ------------------------------------------------------------------------------------- Taking a layout back

/** What a page is in its layout. The pages that a layout adds start at the block they were cut before. */
type Part = 'main' | 'before' | 'quote' | 'after' | 'page';

const ALONE = 'columns:1'; // A page line that must say something

const lineBreaks = (text: string) => text.split('\n').length - 1;

/** Puts a block after `lines` line breaks of the gap at an index, with a free line below it. */
function putBlock(note: Note, block: Block, at: number, lines: number, below: string): Note | null {
  const gap = note.gaps[at].split('\n');
  const [above, rest] = [gap.slice(0, lines).map((line) => `${line}\n`).join(''), below + gap.slice(lines).join('\n')];
  const next = { blocks: [...note.blocks.slice(0, at), block, ...note.blocks.slice(at)], gaps: [...note.gaps.slice(0, at), above, rest, ...note.gaps.slice(at + 1)] };
  return lines < gap.length && sameBlocks(parseNote(joinNote(next)), next) ? next : null;
}

/** Takes a block out, together with a free line on one side of it. */
function takeBlock(note: Note, at: number, freeLine?: 'above' | 'below'): Note {
  const [above, below] = note.gaps.slice(at);
  const gap = (freeLine === 'above' ? above.replace(/\n{1,2}$/, '') : above) + (freeLine === 'below' ? below.replace(/^\n{1,2}/, '') : below);
  return { blocks: note.blocks.filter((_, i) => i !== at), gaps: [...note.gaps.slice(0, at), gap, ...note.gaps.slice(at + 2)] };
}

const anchorOf = (block: Block | undefined) => (block ? shortSum(block.kind === 'text' ? wordsOf(block) : (parsePictureLine(block.text)?.url ?? block.text), 3) : '');

/** Where a picture stands in its section, for the way back from the place that it goes to. */
function placeOf(note: Note, section: number, id: string, to: number): string {
  const own = sectionsOf(note)[section].blocks;
  const index = own.findIndex((block) => block.id === id);
  const [above, below] = note.gaps.slice(note.blocks.indexOf(own[index]));
  const isFree = (index === 0 || above.endsWith('\n\n')) && below.startsWith('\n\n');
  return `${index}-${anchorOf(own[index - 1])}-${lineBreaks(above)}${isFree ? 'f' : ''}${to === own.length - 1 ? 'e' : ''}`;
}

/** Moves a picture to another place in its section. `place` says where it was before any other was moved. */
function sendTo(note: Note, section: number, id: string, to: number, place: string): Note {
  const own = sectionsOf(note)[section].blocks;
  const block = own.find((one) => one.id === id)!;
  const end = note.blocks.indexOf(own[0]) + to;
  const rest = takeBlock(note, note.blocks.indexOf(block), /fe?$/.test(place) ? 'below' : undefined);
  const moved =
    to < own.length - 1
      ? putBlock(rest, block, end, lineBreaks(rest.gaps[end]), '\n\n')
      : { blocks: [...rest.blocks.slice(0, end), block, ...rest.blocks.slice(end)], gaps: [...rest.gaps.slice(0, end), '\n\n', ...rest.gaps.slice(end)] };
  return moved ?? applyOp(note, { type: 'move', id, beforeId: own.filter((one) => one.id !== id)[to]?.id ?? null, section });
}

/** The blocks around a picture that a layout moved. While one of them is there, nobody moved it since. */
function neighborsOf(note: Note, id: string): [string, string] {
  const index = note.blocks.findIndex((block) => block.id === id);
  return [anchorOf(note.blocks[index - 1]), anchorOf(note.blocks[index + 1])];
}

const isWhereItWasPut = (note: Note, id: string, place: string) => {
  const put = place.split('-').slice(3);
  return neighborsOf(note, id).some((anchor, i) => anchor === put[i]);
};

/** Puts a picture back: after the same block as before, or else as far from the start. */
function moveBack(note: Note, section: number, id: string, place: string): Note {
  const [, count, anchor, lines, free, end] = place.match(/^(\d+)-(\w*)-(\d+)(f?)(e?)-/) ?? ['', '0', '', '0', '', ''];
  const own = sectionsOf(note)[section].blocks;
  const others = own.filter((block) => block.id !== id);
  const wanted = Math.min(Number(count), others.length);
  const known = anchor ? others.flatMap((block, i) => (anchorOf(block) === anchor ? [i + 1] : [])) : [0];
  const at = known.sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted))[0] ?? wanted;
  const start = note.blocks.findIndex((block) => block.id === own[0].id);
  const index = own.findIndex((block) => block.id === id);
  const moved = putBlock(takeBlock(note, start + index, end ? 'above' : 'below'), own[index], start + at, Number(lines), free && '\n\n');
  return moved ?? applyOp(note, { type: 'move', id, beforeId: others[at]?.id ?? null, section });
}

/** Lines of the source that belong to a section and are not in its blocks: [gap, line]. */
function linesOf(note: Note, section: number): [number, number][] {
  let at = -1;
  return note.gaps.flatMap((gap, i) =>
    gap.split('\n').flatMap((line, n): [number, number][] => {
      if (isPageLine(line)) at++;
      return Math.max(0, at) === section ? [[i, n]] : [];
    })
  );
}

const pageSpots = (note: Note) => note.gaps.flatMap((gap, i) => gap.split('\n').flatMap((line, n) => (isPageLine(line) ? [[i, n] as const] : [])));

function writeGap(note: Note, at: number, lines: string[]): Note {
  return { ...note, gaps: note.gaps.map((gap, i) => (i === at ? lines.join('\n') : gap)) };
}

/** Takes a page away that a layout made, with the lines it added around it. */
function joinPage(note: Note, section: number): Note {
  const added = Number(readMark(sectionsOf(note)[section].attrs)?.note.match(/\d+$/)?.[0] ?? 0);
  const [gap, line] = pageSpots(note)[section];
  const lines = note.gaps[gap].split('\n');
  const isAsMade = lines[line + 1] === '' && lines.slice(line - added, line).every((text) => text === '') && line >= added;
  const joined = writeGap(note, gap, [...lines.slice(0, line - added), ...lines.slice(line + 2)]);
  if (isAsMade && sameBlocks(parseNote(joinNote(joined)), joined)) return joined;
  return applyOp(note, { type: 'joinSection', section });
}

/** Whether a page is there only because a layout made it. One that somebody changed since is their own. */
export function isAddedPage(note: Note, i: number, part: Part): boolean {
  const attrs = sectionsOf(note)[i]?.attrs ?? '';
  const mark = readMark(attrs);
  return i > 0 && mark !== null && mark.note.replace(/\d+$/, '') === part && mark.was === null && !takeBackAttrs(attrs, 'page').isChanged && !isTakenOut(attrs, 'columns', 'page');
}

/** The section to lay out again for a page that may have come with the layout of an earlier one. */
export function layoutHead(note: Note, at: number): number {
  let head = isAddedPage(note, at, 'after') ? at - 1 : at;
  while (isAddedPage(note, head, 'page')) head--;
  return head;
}

/** Joins the pages that an earlier layout made, and takes away what it wrote and nobody changed since. */
export function takeBack(from: Note, at: number): { note: Note; section: number; numbering: AttrPatch } {
  let note = from;
  const attrsAt = (i: number) => sectionsOf(note)[i]?.attrs ?? '';
  const partOf = (i: number) => (readMark(attrsAt(i))?.note.replace(/\d+$/, '') ?? null) as Part | null;
  const isAdded = (i: number, part: Part) => isAddedPage(note, i, part);

  let [first, last] = [at, at];
  while (isAdded(first, 'page')) first--;
  if (isAdded(at, 'quote') && partOf(at - 1) === 'before') first = at - 1;
  while (isAdded(last + 1, 'page')) last++;
  if (isAdded(last + 1, 'after')) last++;
  // The pages before a quote can get a layout of their own, and then the quote stands alone
  if (partOf(at) === 'before' && isAdded(at + 1, 'quote')) note = applyOp(note, { type: 'pageAttrs', section: at + 1, patch: { was: ALONE } });

  const numbering: AttrPatch = {};
  if (first === 0) for (const key of ['numbers', 'running']) if (isMarked(attrsAt(0), key, 'page')) numbering[key] = true;

  // Before any page or picture goes: afterwards the blocks around it are others
  const isLeft = new Set(note.blocks.flatMap(({ id, kind, text }) => (kind === 'picture' && isWhereItWasPut(note, id, readMark(pictureAttrs(text) ?? '')?.note ?? '') ? [id] : [])));
  for (let i = last; i > first; i--) note = joinPage(note, i);
  const own = () => sectionsOf(note)[first].blocks;
  for (const { id, kind, text } of own()) {
    const place = kind === 'picture' ? readMark(pictureAttrs(text) ?? '')?.note : '';
    if (place && isLeft.has(id)) note = moveBack(note, first, id, place);
  }
  for (const block of own()) {
    const raw = blockAttrs(block);
    if (raw === null || !readMark(raw)) continue;
    note = applyOp(note, { type: 'blockRaw', id: block.id, raw: takeBackAttrs(raw, block.kind === 'picture' ? 'picture' : 'text').raw });
  }
  if (readMark(attrsAt(first))) {
    const { raw } = takeBackAttrs(attrsAt(first), 'page');
    const isOnly = pageSpots(note).length === 1;
    note = applyOp(note, { type: 'pageRaw', section: first, raw: raw ?? (first > 0 ? ALONE : isOnly ? null : 'fixed') });
  }
  return { note: parseNote(joinNote(note), note), section: first, numbering };
}

// ------------------------------------------------------------------------------------------- The layouts

function replaceLine(note: Note, [gap, line]: [number, number], replace: (text: string) => string): Note {
  const lines = note.gaps[gap].split('\n');
  lines[line] = replace(lines[line]);
  return parseNote(joinNote(writeGap(note, gap, lines)), note);
}

/** The picture behind the page or the title becomes one on the grid, clear and without the wash. */
export function takeInBackdrop(note: Note, section: number): Note {
  const isBackdrop = (text: string) => {
    const asset = parsePictureLine(text) && parseImageDirective(text.trim());
    return asset ? asset.plane === -1 || asset.plane === 0.5 : false;
  };
  const spot = linesOf(note, section).find(([gap, line]) => isBackdrop(note.gaps[gap].split('\n')[line]));
  if (!spot) return note;
  const patch = { ...NO_PLACE, ...NO_LAYER, depth: null, split: null, cutout: null, dim: null, blur: null, blend: null, page: '1', col: '1', span: '6', rows: '14', row: '1' };
  return replaceLine(note, spot, (text) => patchPictureLine(text, patch));
}

/** Where the title is that the page does not show, when no text stands before it on the first pages. */
export function hiddenTitle(note: Note): [gap: number, line: number] | null {
  const first = note.blocks.findIndex(isText);
  return linesOf(note, 0).find(([gap, line]) => (first < 0 || gap <= first) && /^\s*# +\S/.test(note.gaps[gap].split('\n')[line])) ?? null;
}

/** The hidden title becomes the headline. */
function showTitle(note: Note): Note {
  const spot = hiddenTitle(note);
  return !spot ? note : replaceLine(note, spot, (title) => `/text headline\n${title}`);
}

/** The first /page line speaks for the whole note. Only the title may stand above it. */
function raisePageLine(note: Note): Note {
  const [spot] = pageSpots(note);
  const isBelowTitle = spot?.[0] === 1 && getHeadingLevel(note.blocks[0].text) === 1 && !hiddenTitle(note);
  if (!spot || spot[0] === 0 || isBelowTitle) return note;
  return parseNote(joinNote(raisePage(note)), note);
}

/**
 * Lays out one section. Also says which one it is now: a quote from the middle of the text gets a page
 * between two others.
 */
export function applyLayout(from: Note, at: number, layout: LayoutName, shapes: Shapes = {}, isAuto = false): { note: Note; section: number } {
  const wasLaidOut = sectionsOf(from).some(({ attrs }) => layoutOf(attrs) !== null);
  const clean = takeBack(from, at);
  // The first /page line is there from here on, and says that the note has pages
  let note = raisePageLine(applyOp(clean.note, { type: 'pageAttrs', section: 0, patch: { fixed: true } }));
  const change = (...ops: NoteOp[]) => (note = ops.reduce(applyOp, note));
  const blocksOf = (i: number) => sectionsOf(note)[i]?.blocks ?? [];
  const texts = (i: number) => blocksOf(i).filter(isText);
  const photos = (i: number) => blocksOf(i).filter((block) => isPhoto(block) && !isKept(block));
  /** A picture that the person placed has the part of the first one, unless another comes before it. */
  const isTaken = (i: number) => {
    const first = blocksOf(i).find(isPhoto);
    return first !== undefined && isKept(first);
  };
  const leadPhoto = (i: number): [Block | undefined, Block[]] => (isTaken(i) ? [undefined, photos(i)] : [photos(i)[0], photos(i).slice(1)]);
  const sheet = () => styleSheet(parseMoteMarkdown(joinNote(note)).styleLines, false, true);

  // What stood there before, for the marks
  const origins = new Map(note.blocks.map((block) => [block.id, blockAttrs(block)]));
  const pages: { was: string | null; part?: Part; added?: number }[] = pageSpots(clean.note).length ? sectionsOf(clean.note).map(({ attrs }) => ({ was: attrs })) : [{ was: null }];
  const placeNotes = new Map<string, string>();
  /** Lines that become blocks have their attributes from the source. */
  const takeIn = (next: Note, was: (lines: string[]) => string | null) => {
    const added = next.blocks.find((block) => !origins.has(block.id));
    if (added) origins.set(added.id, was(note.gaps.join('\n').split('\n')));
    note = next;
  };
  /** The picture behind the page is the one of the layout, unless others come before it. Then it stays as it is. */
  const useBackdrop = (i: number) => {
    const next = takeInBackdrop(note, i);
    const [photo] = sectionsOf(next)[i].blocks.filter(isPhoto);
    if (next === note || origins.has(photo.id)) return;
    takeIn(next, (lines) => pictureAttrs(lines.find((line) => parsePictureLine(line)?.url === pictureOf(photo)!.url)!));
  };

  const style = (block: Block, name: StyleName, patch: AttrPatch = {}) =>
    !isKept(block) && change({ type: 'blockAttrs', id: block.id, patch, ...(styleOf(block) === name ? {} : { style: name }) });

  /** Gives text a style, and a size where nobody chose one, for this text or for all of its kind. */
  const setSize = (block: Block, name: StyleName, size: number) => {
    const isChosen = parseTextLine(block.attrsLine).attrs.has('size') || parseMoteMarkdown(joinNote(note)).styleLines.some((line) => line.style === name && attrMap(line.attrs).has('size'));
    style(block, name, isChosen ? {} : { size: String(size) });
  };

  const setPage = (i: number, name: LayoutName, part: Part, { fill, ...wanted }: AttrPatch = {}) => {
    // Columns and colors that the person chose stay in a note that arranges itself
    const isOwn = attrMap(sectionsOf(note)[i].attrs).has('keep');
    const hasFill = isOwn || attrList(sectionsOf(note)[i].attrs, 'fill').length > 0;
    const { columns = null, ...patch } = wanted;
    change({ type: 'pageAttrs', section: i, patch: { layout: name, text: null, ...(isOwn ? {} : { columns }), ...patch, ...(fill && !hasFill ? { fill } : {}) } });
    pages[i].part ??= part;
  };

  /** Everything from this block on gets pages of its own. */
  const cut = (section: number, beforeId: string, attrs: string, part: Part) => {
    const gap = note.gaps[note.blocks.findIndex(({ id }) => id === beforeId)];
    const above = gap.replace(/(^|\n)[ \t]+$/, '$1');
    const added = above.endsWith('\n\n') || (!above && note.blocks[0].id === beforeId) ? 0 : above.endsWith('\n') ? 1 : 2;
    change({ type: 'breakSection', beforeId, attrs });
    pages.splice(section + 1, 0, { was: null, part, added });
  };

  const captionOf = (i: number, photo: Block, limit = CAPTION_BETWEEN): Block | undefined => {
    const own = blocksOf(i);
    const next = own[own.findIndex(({ id }) => id === photo.id) + 1];
    return next && canBeCaption(next, limit) ? next : undefined;
  };
  /** Rows that a caption takes at a picture. */
  const captionRows = (caption: Block | undefined, width: number) => (caption ? Math.ceil((estimateHeight([caption], sheet(), width) - 24 + CAPTION_GAP) / PAGE.row) : 0);

  const place = (block: Block, spot: Spot, attrs: AttrPatch) => {
    const picture = pictureOf(block)!;
    const crop: AttrPatch = attrMap(origins.get(block.id) ?? '').has('crop') || picture.zoom > 1 ? {} : { crop: cropFor(shapes[picture.url], spot, attrs.bleed === true) };
    const at = { page: '1', row: String(spot.row), col: String(spot.col), span: String(spot.span), rows: String(spot.rows) };
    change({ type: 'blockAttrs', id: block.id, patch: { ...NO_PLACE, ...NO_LAYER } }, { type: 'blockAttrs', id: block.id, patch: { ...at, ...crop, ...attrs } });
  };
  /** Pictures without a part in the layout go back between the paragraphs, with the looks they have. */
  const release = (blocks: Block[]) => {
    for (const block of blocks) {
      const picture = pictureOf(block)!;
      if (picture.page !== null && picture.layer === 'text') change({ type: 'blockAttrs', id: block.id, patch: NO_PLACE });
    }
  };

  /** Finds the headline, or makes one of the title or of a short first line. */
  const findHead = (i: number, canUseFirstLine: boolean): { headline?: Block; byline?: Block; rest: Block[] } => {
    const known = () => {
      const all = texts(i);
      const styled = all.findIndex((block) => styleOf(block) === 'headline');
      return styled >= 0 && all.slice(0, styled).every((block) => ['byline', 'caption'].includes(styleOf(block) ?? '')) ? styled : -1;
    };
    let index = known();
    if (index < 0 && i === 0) {
      takeIn(showTitle(note), () => null);
      index = known();
    }
    const [first] = texts(i);
    const isLine = first && (isHeading(first) || (canUseFirstLine && !(isAuto && (i > 0 || isWaiting(first))) && isPlain(first) && isShort(first, HEADLINE_MAX) && !isQuoted(first) && !isMarkedUp(first) && !isByline(first)));
    if (index < 0 && isLine) {
      style(first, 'headline');
      index = 0;
    }
    if (index < 0) return { rest: texts(i) };
    const next = texts(i)[index + 1];
    const hasByline = next !== undefined && isByline(next);
    if (hasByline && !styleOf(next)) style(next, 'byline');
    const all = texts(i);
    return { headline: all[index], byline: hasByline ? all[index + 1] : undefined, rest: all.slice(index + (hasByline ? 2 : 1)) };
  };

  const sizeHeadline = (headline: Block | undefined, sizes: Sizes) => headline && setSize(headline, 'headline', fitSize(wordsOf(headline), sizes, WIDTH));

  /** Quotes between the paragraphs become pull quotes, with the name below them. */
  const styleQuotes = (i: number) =>
    texts(i).forEach((block, n, all) => {
      if (isQuoted(block)) style(block, 'quote');
      const before = all[n - 1];
      if (before && isSource(block) && isPlain(block) && (styleOf(before) === 'quote' || isQuoted(before))) style(block, 'byline');
    });
  /** Pictures have their caption right below them. */
  const styleCaptions = (i: number, limit?: number) =>
    blocksOf(i).filter(isPhoto).forEach((photo) => {
      const caption = captionOf(i, photo, limit);
      if (caption && !styleOf(caption)) style(caption, 'caption');
    });
  const capParagraph = (i: number) => {
    // The very first paragraph of a note has a drop cap anyway
    const first = texts(i).find(isBody);
    if (first && isPlain(first) && note.blocks.find(isBody)?.id !== first.id && canHaveCap(wordsOf(first), CAP_LEAST)) change({ type: 'blockAttrs', id: first.id, patch: { dropcap: true } });
  };

  const layStory = (i: number, hasHead: boolean, part: Part) => {
    const { headline, rest } = hasHead ? findHead(i, isAuto) : { headline: undefined, rest: texts(i) };
    sizeHeadline(headline, HEADLINES.story);
    setPage(i, 'story', part, { columns: '2' });
    styleCaptions(i);
    const [lead, next] = rest.map((block) => blocksOf(i).find(({ id }) => id === block.id)!);
    if (next && isPlain(lead) && isShort(lead, DECK_MAX) && !isQuoted(lead) && !isMarkedUp(lead) && isBody(next)) style(lead, 'intro');
    styleQuotes(i);
    capParagraph(i);
    // One column wide, on the last lines of the second one
    const [first, others] = leadPhoto(i);
    // Further down in the text it belongs to what is beside it there
    const isFar = (one: Block) => estimateHeight(blocksOf(i).slice(0, blocksOf(i).findIndex(({ id }) => id === one.id)).filter(isBody), sheet(), COLUMN) > TEXT_HEIGHT;
    const photo = first && isAuto && isFar(first) ? undefined : first;
    release(first && !photo ? [first, ...others] : others);
    if (!photo) return;
    const width = textWidth(0, '2');
    const shape = shapes[pictureOf(photo)!.url] ?? 1;
    const below = captionRows(captionOf(i, photo), width);
    const rows = Math.min(14, Math.max(10, Math.round((width * shape) / PAGE.row)));
    place(photo, { col: 4, span: 3, row: LAST_ROW + 1 - rows - below, rows }, { wrap: 'box' });
  };

  const goOn = (i: number, block: Block | undefined) => {
    if (!block) return;
    const isStory = sectionsOf(note).length === i + 1;
    const columns = attrMap(pages[i].was ?? '').get('columns');
    cut(i, block.id, isStory ? 'layout:story, columns:2' : `columns:${typeof columns === 'string' ? columns : '1'}`, 'after');
    if (isStory) layStory(i + 1, false, 'after');
  };

  /** A picture whose caption is somewhere in the text is needed there. */
  const coverPhoto = (i: number) => (isTaken(i) ? undefined : photos(i).find((photo) => !captionOf(i, photo)) ?? photos(i)[0]);
  const send = (i: number, moved: Block[], to: number) => {
    for (const { id } of moved) placeNotes.set(id, placeOf(note, i, id, to));
    for (const { id } of moved) note = sendTo(note, i, id, to, placeNotes.get(id)!);
  };
  const bringToFront = (i: number, photo: Block) => {
    if (blocksOf(i)[0].id !== photo.id) send(i, [photo], 0);
  };

  const layCover = (i: number, part: Part) => {
    useBackdrop(i);
    const { headline, byline } = findHead(i, true);
    sizeHeadline(headline, HEADLINES.cover);
    const photo = coverPhoto(i);
    const caption = photo && captionOf(i, photo);
    if (caption && !styleOf(caption)) style(caption, 'caption');
    if (photo) {
      bringToFront(i, photo);
      place(photo, { col: 1, span: 6, row: 1, rows: ROWS }, { ...TO_THE_EDGE, under: true, scrim: 'bottom' });
    }
    setPage(i, 'cover', part, { text: 'bottom', fill: photo || isTaken(i) ? null : [COVER_FILL] });
    const all = blocksOf(i);
    const last = Math.max(...[byline ?? headline, photo].map((block) => all.findIndex(({ id }) => id === block?.id)));
    // Shapes and stamps by the title stay with it, and so does a caption that comes right after it
    let next = last + 1;
    while (all[next] && ((all[next].kind === 'picture' && (!isPhoto(all[next]) || isKept(all[next]))) || all[next].id === caption?.id)) next++;
    const [deck, ...more] = all.slice(next);
    // One short paragraph would be lost on a page of its own
    const isDeck = deck && more.length === 0 && isText(deck) && isShort(deck, DECK_MAX) && wordsOf(deck) !== NEW_NOTE_TEXT && (isPlain(deck) || styleOf(deck) === 'intro');
    if (isDeck) style(deck, 'intro');
    else {
      release(photos(i).filter(({ id }) => id !== photo?.id));
      goOn(i, deck);
    }
  };

  /** What the line above the headline takes, where there is one. */
  const kickerOf = (i: number) => (i === 0 && parseMoteMarkdown(joinNote(note)).clippedSections.length > 0 ? KICKER : 0);

  const layOpener = (i: number, part: Part) => {
    useBackdrop(i);
    const { headline, byline, rest } = findHead(i, true);
    const [intro] = rest;
    const [photo, others] = leadPhoto(i);
    styleCaptions(i);
    const isIntro = intro && isPlain(texts(i).find(({ id }) => id === intro.id)!) && wordsOf(intro).length < INTRO_MAX && !isQuoted(intro) && !isMarkedUp(intro);
    if (isIntro) style(intro, 'intro');
    sizeHeadline(headline, photo || isTaken(i) ? HEADLINES.opener : LARGE_OPENER);
    release(others);
    if (photo) {
      const ids = [headline?.id, byline?.id, intro?.id];
      const head = estimateHeight(blocksOf(i).filter((block) => ids.includes(block.id) && !isBody(block)), sheet(), WIDTH);
      const hasBody = texts(i).some(isBody);
      const least = (shapes[pictureOf(photo)!.url] ?? 0) > 1.1 ? 14 : 9; // An upright picture has a face to show
      const most = !hasBody ? 24 : least > 9 ? 19 : 16;
      const masks = kickerOf(i);
      // A body that nearly fits below the picture gets the room it needs, so that no page is left with two lines
      const caption = captionOf(i, photo);
      const body = blocksOf(i).filter((block) => isBody(block) && block.id !== caption?.id);
      const bodyRows = Math.ceil(estimateHeight(body, sheet(), COLUMN) / 2 / PAGE.row) + 1;
      const forBody = !hasBody ? 0 : bodyRows <= SHORT_BODY ? Math.max(6, bodyRows) : 6;
      const room = Math.floor((TEXT_END - PAD - masks - head - forBody * PAGE.row) / PAGE.row) - captionRows(caption, WIDTH);
      place(photo, { col: 1, span: 6, row: 1, rows: Math.min(most, Math.max(least, room)) }, TO_THE_EDGE);
    }
    setPage(i, 'opener', part, { columns: '2' });
    styleQuotes(i);
  };

  const layEssay = (first: number, part: Part) => {
    useBackdrop(first);
    const { headline } = findHead(first, isAuto);
    sizeHeadline(headline, HEADLINES.essay);
    styleQuotes(first);
    styleCaptions(first, CAPTION_MAX);
    const all = photos(first);
    // Pages that the person took out of a photo essay still count, so that high and low go on in turn
    const isEssay = sectionsOf(note).slice(0, first).map(({ attrs }) => layoutOf(attrs) === 'essay');
    const before = isAuto ? first - 1 - isEssay.lastIndexOf(false) : 0;
    const own = isTaken(first) ? 0 : 1; // Pictures that stand on the first page
    setPage(first, 'essay', part, { text: all.length || !own ? null : 'middle' });
    // Every picture gets a page with the text up to the next one
    all.slice(own).forEach(({ id }, i) => {
      cut(first + i, id, 'columns:1', 'page');
      setPage(first + i + 1, 'essay', 'page');
    });
    all.forEach((photo, n) => {
      const i = n + 1 - own;
      const caption = captionOf(first + i, photo, CAPTION_MAX);
      const text = estimateHeight(blocksOf(first + i).filter(({ id }) => id !== caption?.id), sheet(), WIDTH) + kickerOf(first + i);
      const below = captionRows(caption, WIDTH);
      const isHigh = (before + i) % 2 === 0;
      // The text on the page takes what it needs, and the picture gets the rest
      const isUpright = (shapes[pictureOf(photo)!.url] ?? 0) > 1.1;
      let rows = text ? Math.floor((TEXT_END - (isHigh ? PAD : PAGE.top + PAD) + (isHigh ? 0 : PAGE.bottom) - text) / PAGE.row) - below : ROWS - (below ? below + 1 : 0);
      if (rows < (isUpright ? 13 : 10)) rows = essayRows(text, below, isHigh);
      place(photo, { col: 1, span: 6, row: isHigh ? 1 : ROWS + 1 - rows, rows }, TO_THE_EDGE);
    });
  };

  const layQuote = (i: number, part: Part): number => {
    useBackdrop(i);
    const captions = photos(i).map((photo) => captionOf(i, photo)?.id);
    const quote = pickQuote(texts(i).filter(({ id }) => !captions.includes(id))) ?? texts(i).find((block) => captions.includes(block.id) && isPlain(block));
    const before = quote ? blocksOf(i).slice(0, blocksOf(i).findIndex(({ id }) => id === quote.id)) : [];
    const isFirst = !before.some(isText);
    let section = i;
    if (!isFirst) {
      // The pages before the quote belong to it, unless they are part of pages that have a look already
      const isUntouched = pages.length === 1 && !attrMap(pages[0].was ?? '').has('columns');
      const [title, ...lines] = before.filter((block) => block.kind !== 'picture');
      const isHidden = i === 0 && hiddenTitle(note) !== null && styleOf(title) !== 'headline';
      const names = isHidden ? [title, ...lines] : styleOf(title) === 'headline' || isHeading(title) ? lines : null;
      const isTitle = before.filter(isPhoto).length < 2 && names !== null && names.length < 2 && names.every(isByline);
      if (isUntouched && isTitle) {
        findHead(i, true);
        const photo = before.find((block) => isPhoto(block) && !isKept(block)) ?? coverPhoto(i);
        const caption = photo && captionOf(i, photo);
        if (caption && caption.id !== quote!.id && !styleOf(caption)) style(caption, 'caption');
        if (photo) bringToFront(i, photo);
      }
      cut(i, quote!.id, 'layout:quote', 'quote');
      section = i + 1;
      pages[i].part = 'before';
      if (isUntouched) {
        const count = pages.length;
        if (isTitle) layCover(i, 'before');
        else layStory(i, true, 'before');
        section += pages.length - count;
      }
    } else if (quote) {
      // Pictures before the first words go on to the page after the quote
      const own = blocksOf(i);
      const index = own.findIndex(({ id }) => id === quote.id);
      send(i, own.slice(0, index).filter((block) => isPhoto(block) && !isKept(block)), index);
    }
    if (quote) setSize(quote, 'quote', fitSize(wordsOf(quote) === NEW_NOTE_TEXT ? LIKELY_QUOTE : wordsOf(quote), QUOTES, WIDTH / 0.86));
    setPage(section, 'quote', part, { text: 'middle', fill: [QUOTE_FILL] });
    const own = blocksOf(section);
    const index = own.findIndex(({ id }) => id === quote?.id);
    const source = own[index + 1];
    const hasSource = quote !== undefined && source !== undefined && isSource(source);
    if (hasSource && !styleOf(source)) style(source, 'byline');
    if (quote) goOn(section, own[index + (hasSource ? 2 : 1)]);
    return section;
  };

  let { section } = clean;
  if (layout === 'cover') layCover(section, 'main');
  if (layout === 'opener') layOpener(section, 'main');
  if (layout === 'story') {
    useBackdrop(section);
    layStory(section, true, 'main');
  }
  if (layout === 'essay') layEssay(section, 'main');
  if (layout === 'quote') section = layQuote(section, 'main');

  const attrs = attrMap(sectionsOf(note)[0].attrs);
  const isSaid = attrs.has('numbers') || attrs.has('running');
  if (!isSaid) change({ type: 'pageAttrs', section: 0, patch: wasLaidOut ? clean.numbering : { numbers: true, running: true } });

  pages.forEach(({ was, part, added = 0 }, i) => {
    if (part) change({ type: 'pageRaw', section: i, raw: markAttrs(was, sectionsOf(note)[i].attrs, 'page', part + (added || '')) });
  });
  for (const [id, place] of placeNotes) placeNotes.set(id, [place, ...neighborsOf(note, id)].join('-'));
  for (const block of note.blocks) {
    const [was, now] = [origins.get(block.id) ?? null, blockAttrs(block)];
    if (now === was && !placeNotes.has(block.id)) continue;
    change({ type: 'blockRaw', id: block.id, raw: markAttrs(was, now ?? '', block.kind === 'picture' ? 'picture' : 'text', placeNotes.get(block.id)) });
  }
  return { note, section };
}

/** What people write on a quote page is longer than the words that wait there. */
const LIKELY_QUOTE = 'Space on a page was never empty. It is the breath between stones, where a sentence settles.';

/** The words of a quote page: a quote, or else the first sentence that is short enough. Never a title, a name or a caption. */
function pickQuote(all: Block[]): Block | undefined {
  const canBe = all.filter((block) => isBody(block) && !isMarkedUp(block) && !isSource(block) && !isByline(block));
  return (
    all.find((block) => styleOf(block) === 'quote') ??
    all.find(isQuoted) ??
    canBe.find((block) => isPlain(block) && wordsOf(block).length < QUOTE_MAX) ??
    canBe.find(isPlain) ??
    canBe[0]
  );
}

/** Rows of a picture whose text does not fit on its page, so that the last page gets enough of it. */
function essayRows(text: number, below: number, isHigh: boolean): number {
  const page = TEXT_END - PAGE.top;
  const leftOver = (rows: number) => {
    const here = (isHigh ? TEXT_END - PAD : PAGE.height - PAGE.top - PAD) - (rows + below) * PAGE.row;
    return ((text - here) % page) / page;
  };
  return [13, 14, 12, 15, 11, 16, 10, 17, 18].find((rows) => leftOver(rows) > 0.35) ?? 13;
}

/** Whether a layout is waiting for a picture that the section does not have. */
export function needsPicture(attrs: string, blocks: Block[]): boolean {
  const layout = layoutOf(attrs);
  return (layout === 'cover' || layout === 'opener' || layout === 'essay') && !blocks.some(isPhoto);
}
