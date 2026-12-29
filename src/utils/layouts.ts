/**
 * Five starter layouts. A layout is a function from a note to a note: it changes /page and /text lines
 * and the attributes of pictures, never the words or their order. What draws the page are the ordinary
 * attributes it writes; `layout:` only says which one was chosen.
 *
 * Nothing is measured here. Sizes come from an estimate of how wide the words are.
 */

import { AttrPatch, attrList, attrMap, patchAttrs } from './attrs';
import { StyleName, isPageLine, parsePictureLine, parseTextLine, patchPictureLine } from './directives';
import { getHeadingLevel } from './inlineMarkdown';
import { NEW_NOTE_TEXT, parseImageDirective, parseMoteMarkdown } from './markdownParser';
import { Block, Note, NoteOp, applyOp, isEmptyText, joinNote, parseNote, sectionsOf } from './noteModel';
import { PAGE, PAGE_GRID, textWidth } from './pageFlow';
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

const HEADLINE_MAX = 80; // Characters
const CAPTION_MAX = 160;
const CAPTION_BETWEEN = 90; // Below a picture between the paragraphs, where a short one may just be the text going on
const DECK_MAX = 170; // A first paragraph this short leads into a story
const INTRO_MAX = 300;
const QUOTE_MAX = 280;

const WIDTH = PAGE_GRID.width;
const ROWS = PAGE.height / PAGE.row;
const TEXT_END = PAGE.height - PAGE.bottom;
const LAST_ROW = TEXT_END / PAGE.row; // Text ends with this one
const KICKER = 34; // The line above the headline that a mask becomes
const PAD = 18; // Between a picture and the text above or below it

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

const SPACE: Partial<Record<StyleName, number>> = { headline: 12, byline: 18, intro: 18 };

function estimateHeight(blocks: Block[], sheet: StyleSheet, width: number): number {
  return blocks.reduce((sum, block) => {
    if (block.kind !== 'text') return sum;
    const { style, size, lines } = resolveText(sheet, block.attrsLine);
    return sum + estimateLines(plainText(block.text), size, width) * size * lines + (SPACE[style ?? 'body'] ?? 24);
  }, 0);
}

// ---------------------------------------------------------------------------------------- What blocks are

const styleOf = (block: Block) => parseTextLine(block.attrsLine).style;
const wordsOf = (block: Block) => plainText(block.text).trim();
const isText = (block: Block) => block.kind === 'text' && !isEmptyText(block);
/** Text that nobody gave a look yet. A heading has one. */
const isPlain = (block: Block) => isText(block) && !block.attrsLine && !getHeadingLevel(block.text);
const isBody = (block: Block) => isText(block) && (styleOf(block) ?? 'body') === 'body' && !getHeadingLevel(block.text);
const isShort = (block: Block, limit: number) => wordsOf(block).length < limit && !wordsOf(block).includes('\n');
const isByline = (block: Block) => styleOf(block) === 'byline' || (isPlain(block) && isShort(block, HEADLINE_MAX) && /^By\s+\S/.test(wordsOf(block)));
const isQuoted = (block: Block) => isPlain(block) && wordsOf(block).length < QUOTE_MAX && /^(["“„«][^"“”„«»]+["”“»])[.,]?$/.test(wordsOf(block));
const isSource = (block: Block) => (isPlain(block) || styleOf(block) === 'byline') && isShort(block, HEADLINE_MAX) && /^(—|–|--|By\s)\s*\S/.test(wordsOf(block));

const pictureOf = (block: Block): Picture | null => (block.kind === 'picture' ? readPicture(block.text) : null);
/** Photos make the layout. Shapes and stamps on top are decoration, and stay as they are. */
const isPhoto = (block: Block) => {
  const picture = pictureOf(block);
  return picture !== null && !picture.shape && picture.layer !== 'over';
};

const NO_PLACE: AttrPatch = { page: null, row: null, col: null, span: null, rows: null, down: null, wrap: null, bleed: null, scrim: null, under: null, backdrop: null, z: null };
const PORTRAIT_CROP = '50/35'; // In a wide frame, what matters in an upright picture is above its middle

function placePatch(picture: Picture, shape: number | undefined, place: { col: number; span: number; row: number; rows: number }, attrs: AttrPatch): AttrPatch {
  const width = (place.span / 6) * (WIDTH + PAGE.gap) - PAGE.gap;
  const isCutAbove = shape !== undefined && shape > 1.1 && (place.rows * PAGE.row) / width < shape * 0.8;
  const isOwnCrop = picture.zoom > 1 || (`${picture.crop.x}/${picture.crop.y}` !== '50/50' && `${picture.crop.x}/${picture.crop.y}` !== PORTRAIT_CROP);
  return {
    page: '1',
    row: String(place.row),
    col: String(place.col),
    span: String(place.span),
    rows: String(place.rows),
    ...(isOwnCrop ? {} : { crop: isCutAbove ? PORTRAIT_CROP : null }),
    ...attrs,
  };
}

/** Pictures that reach the edge of the paper fill their frame up to its corners. */
const TO_THE_EDGE: AttrPatch = { bleed: true, fit: null, round: null, line: null };

// ------------------------------------------------------------------------------------- Taking a layout back

const STYLES_SIZED: Partial<Record<StyleName, number[]>> = {
  headline: [...Object.values(HEADLINES), LARGE_OPENER].flatMap(({ sizes }) => sizes),
  quote: QUOTES.sizes,
};

/** A size that a layout wrote, and not the person. */
function hasLayoutSize(block: Block): boolean {
  const { style, attrs } = parseTextLine(block.attrsLine);
  return style !== null && (STYLES_SIZED[style]?.includes(Number(attrs.get('size'))) ?? false);
}

/** The attributes of a page without what a layout wrote. */
function ownAttrs(attrs: string): AttrPatch {
  const fills = attrList(attrs, 'fill');
  const isLayoutFill = layoutOf(attrs) !== null && fills.length === 1 && [COVER_FILL, QUOTE_FILL].includes(fills[0]);
  return { layout: null, text: null, columns: null, ...(isLayoutFill ? { fill: null } : {}) };
}

const isLikeStory = (attrs: string) => patchAttrs(attrs, {}).replace(/\s/g, '') === STORY.replace(/\s/g, '');

/** Joins the pages that an earlier layout made, and takes away what it wrote. */
function takeBack(from: Note, at: number): { note: Note; section: number } {
  let [note, section] = [from, at];
  const layoutAt = (i: number) => layoutOf(sectionsOf(note)[i]?.attrs ?? '');
  const change = (op: NoteOp) => (note = applyOp(note, op));
  const old = layoutAt(section);
  if (!old) return { note, section };

  if (old === 'essay') {
    while (section > 0 && layoutAt(section - 1) === 'essay') section--;
    while (layoutAt(section + 1) === 'essay') change({ type: 'joinSection', section: section + 1 });
  }
  // The rest of the text after a cover or a quote, as long as nobody changed how its page looks
  const next = sectionsOf(note)[section + 1];
  if ((old === 'cover' || old === 'quote') && next && isLikeStory(next.attrs)) change({ type: 'joinSection', section: section + 1 });

  for (const block of sectionsOf(note)[section].blocks) {
    if (hasLayoutSize(block)) change({ type: 'blockAttrs', id: block.id, patch: { size: null } });
    if (/^\s*\/text\s+dropcap\s*$/.test(block.attrsLine)) change({ type: 'blockAttrs', id: block.id, patch: { dropcap: null } });
  }
  return { note, section };
}

// ------------------------------------------------------------------------------------------- The layouts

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

function replaceLine(note: Note, [gap, line]: [number, number], replace: (text: string) => string): Note {
  const lines = note.gaps[gap].split('\n');
  lines[line] = replace(lines[line]);
  return parseNote(joinNote({ ...note, gaps: note.gaps.map((text, i) => (i === gap ? lines.join('\n') : text)) }), note);
}

/** Pictures behind the first page or the title become pictures on the grid, clear and without the wash. */
function takeInBackdrops(from: Note, section: number): Note {
  let note = from;
  const isBackdrop = (text: string) => {
    const asset = parsePictureLine(text) && parseImageDirective(text.trim());
    return asset ? asset.plane === -1 || asset.plane === 0.5 : false;
  };
  for (;;) {
    const spot = linesOf(note, section).find(([gap, line]) => isBackdrop(note.gaps[gap].split('\n')[line]));
    if (!spot) return note;
    const patch = { ...NO_PLACE, depth: null, split: null, cutout: null, dim: null, blur: null, blend: null, page: '1', col: '1', span: '6', rows: '14', row: '1' };
    note = replaceLine(note, spot, (text) => patchPictureLine(text, patch));
  }
}

/** The hidden title becomes the headline when nothing stands before it. */
function showTitle(note: Note): Note {
  const lines = note.gaps[0].split('\n');
  const at = lines.findIndex((line) => line.trim().startsWith('# '));
  return at < 0 || !lines[at].trim().slice(2).trim() ? note : replaceLine(note, [0, at], (title) => `/text headline\n${title}`);
}

/**
 * Lays out one section. Also says which one it is now: a quote from the middle of the text gets a page
 * between two others.
 */
export function applyLayout(from: Note, at: number, layout: LayoutName, shapes: Shapes = {}): { note: Note; section: number } {
  const wasLaidOut = sectionsOf(from).some(({ attrs }) => layoutOf(attrs) !== null);
  let { note, section } = takeBack(from, at);
  const change = (...ops: NoteOp[]) => (note = ops.reduce(applyOp, note));
  const blocksOf = (i = section) => sectionsOf(note)[i]?.blocks ?? [];
  const texts = (i = section) => blocksOf(i).filter(isText);
  const photos = (i = section) => blocksOf(i).filter(isPhoto);
  const sheet = () => styleSheet(parseMoteMarkdown(joinNote(note)).styleLines, false, true);
  const style = (block: Block, name: StyleName, patch: AttrPatch = {}) =>
    change({ type: 'blockAttrs', id: block.id, patch, ...(styleOf(block) === name ? {} : { style: name }) });

  /** Gives text a style, and a size where nobody chose one. */
  const setSize = (block: Block, name: StyleName, size: number) =>
    style(block, name, parseTextLine(block.attrsLine).attrs.has('size') ? {} : { size: String(size) });

  const setPage = (i: number, patch: AttrPatch) => {
    const { attrs } = sectionsOf(note)[i];
    const own = ownAttrs(attrs);
    const hasFill = attrList(attrs, 'fill').length > 0 && own.fill === undefined;
    const { fill = null, ...rest } = patch;
    change({ type: 'pageAttrs', section: i, patch: { ...own, ...rest, ...(hasFill ? {} : { fill }) } });
  };

  const place = (block: Block, spot: { col: number; span: number; row: number; rows: number }, attrs: AttrPatch) => {
    const picture = pictureOf(block)!;
    const patches = [NO_PLACE, placePatch(picture, shapes[picture.url], spot, attrs)];
    change(...patches.map((patch): NoteOp => ({ type: 'blockAttrs', id: block.id, patch })));
  };
  /** Pictures without a part in the layout go back between the paragraphs. */
  const release = (blocks: Block[]) => {
    for (const { id, text } of blocks) {
      const isLayoutCrop = /crop:50\/35\b/.test(text);
      if (readPicture(text)!.page !== null) change({ type: 'blockAttrs', id, patch: { ...NO_PLACE, ...(isLayoutCrop ? { crop: null } : {}) } });
    }
  };

  /** Finds the headline, or makes one of the title or of a short first line. */
  const findHead = (canUseFirstLine: boolean): { headline?: Block; byline?: Block; rest: Block[] } => {
    const known = () => {
      const all = texts();
      const styled = all.findIndex((block) => styleOf(block) === 'headline');
      return styled >= 0 && all.slice(0, styled).every((block) => ['byline', 'caption'].includes(styleOf(block) ?? '')) ? styled : -1;
    };
    let index = known();
    if (index < 0 && section === 0) {
      note = showTitle(note);
      index = known();
    }
    const [first] = texts();
    const isLine = first && ((!first.attrsLine && getHeadingLevel(first.text) > 0) || (canUseFirstLine && isPlain(first) && isShort(first, HEADLINE_MAX) && !isQuoted(first)));
    if (index < 0 && isLine) {
      style(first, 'headline');
      index = 0;
    }
    if (index < 0) return { rest: texts() };
    const next = texts()[index + 1];
    const hasByline = next !== undefined && isByline(next);
    if (hasByline && !next.attrsLine) style(next, 'byline');
    const all = texts();
    return { headline: all[index], byline: hasByline ? all[index + 1] : undefined, rest: all.slice(index + (hasByline ? 2 : 1)) };
  };

  const sizeHeadline = (headline: Block | undefined, sizes: Sizes) => headline && setSize(headline, 'headline', fitSize(wordsOf(headline), sizes, WIDTH));

  /** Quotes between the paragraphs become pull quotes, with the name below them. */
  const styleQuotes = (i = section) =>
    texts(i).forEach((block, n, all) => {
      if (isQuoted(block)) style(block, 'quote');
      const before = all[n - 1];
      if (before && isSource(block) && isPlain(block) && (styleOf(before) === 'quote' || isQuoted(before))) style(block, 'byline');
    });
  /** Pictures between the paragraphs have their caption right below them. */
  const styleCaptions = (i = section) =>
    blocksOf(i).forEach((block, n, all) => {
      const before = all[n - 1];
      if (before && isPhoto(before) && pictureOf(before)!.page === null && isPlain(block) && isShort(block, CAPTION_BETWEEN)) style(block, 'caption');
    });

  const layStory = (i: number, hasHead: boolean) => {
    const { headline, rest } = hasHead ? findHead(false) : { headline: undefined, rest: texts(i) };
    sizeHeadline(headline, HEADLINES.story);
    setPage(i, { layout: 'story', columns: '2' });
    const [lead, next] = rest;
    if (next && isPlain(lead) && isShort(lead, DECK_MAX) && !isQuoted(lead) && isBody(next)) style(lead, 'intro');
    styleQuotes(i);
    // The very first paragraph of a note has a drop cap anyway
    const first = texts(i).find(isBody);
    const isNoteStart = first && note.blocks.find(isBody)?.id === first.id;
    if (first && !isNoteStart && isPlain(first) && wordsOf(first).length > 140) change({ type: 'blockAttrs', id: first.id, patch: { dropcap: true } });
    // One column wide, on the last lines of the second one
    const [photo, ...others] = photos(i);
    release(others);
    if (!photo) return;
    const shape = shapes[pictureOf(photo)!.url] ?? 1;
    const rows = Math.min(14, Math.max(10, Math.round((textWidth(0, '2') * shape) / PAGE.row)));
    place(photo, { col: 4, span: 3, row: LAST_ROW + 1 - rows, rows }, { wrap: 'box', dim: null });
    styleCaptions(i);
  };

  /** Everything from this block on gets pages of its own: a story, unless the note goes on after it. */
  const breakBefore = (block: Block | undefined, oldAttrs: string) => {
    if (!block) return;
    const isLast = sectionsOf(note).length === section + 1;
    const old = attrMap(oldAttrs).get('columns');
    const isStory = isLast || layoutOf(oldAttrs) !== null;
    change({ type: 'breakSection', beforeId: block.id, attrs: isStory ? STORY : `columns:${typeof old === 'string' ? old : '1'}` });
    if (isStory) layStory(section + 1, false);
  };

  // The first /page line is there from here on, and says that the note has pages
  const { attrs: oldAttrs } = sectionsOf(note)[section];
  change({ type: 'pageAttrs', section: 0, patch: { fixed: true } });
  if (layout !== 'quote') note = takeInBackdrops(note, section);

  if (layout === 'cover') {
    const { headline, byline } = findHead(true);
    sizeHeadline(headline, HEADLINES.cover);
    const [photo, ...others] = photos();
    const firstText = byline ?? headline;
    const [first] = blocksOf();
    if (photo && first && first.id !== photo.id) change({ type: 'move', id: photo.id, beforeId: first.id });
    if (photo) place(photo, { col: 1, span: 6, row: 1, rows: ROWS }, { ...TO_THE_EDGE, under: true, scrim: 'bottom' });
    release(others);
    setPage(section, { layout, text: 'bottom', fill: photo ? null : [COVER_FILL] });
    const all = blocksOf();
    const last = Math.max(all.findIndex(({ id }) => id === firstText?.id), all.findIndex(({ id }) => id === photo?.id));
    const [deck, ...more] = all.slice(last + 1);
    // One short paragraph would be lost on a page of its own
    if (deck && more.length === 0 && isText(deck) && isShort(deck, DECK_MAX) && wordsOf(deck) !== NEW_NOTE_TEXT && (isPlain(deck) || styleOf(deck) === 'intro')) style(deck, 'intro');
    else breakBefore(deck, oldAttrs);
  }

  if (layout === 'opener') {
    const { headline, byline, rest } = findHead(true);
    const [intro] = rest;
    if (intro && isPlain(intro) && wordsOf(intro).length < INTRO_MAX && !isQuoted(intro)) style(intro, 'intro');
    const [photo, ...others] = photos();
    sizeHeadline(headline, photo ? HEADLINES.opener : LARGE_OPENER);
    release(others);
    if (photo) {
      const ids = [headline?.id, byline?.id, intro?.id];
      const head = estimateHeight(blocksOf().filter((block) => ids.includes(block.id) && !isBody(block)), sheet(), WIDTH);
      const hasBody = texts().some(isBody);
      const masks = section === 0 && parseMoteMarkdown(joinNote(note)).clippedSections.length > 0 ? KICKER : 0;
      const rows = Math.min(hasBody ? 16 : 18, Math.max(9, Math.floor((TEXT_END - PAD - masks - head - 6 * PAGE.row) / PAGE.row)));
      place(photo, { col: 1, span: 6, row: 1, rows }, TO_THE_EDGE);
    }
    setPage(section, { layout, columns: '2' });
    styleQuotes();
    styleCaptions();
  }

  if (layout === 'story') layStory(section, true);

  if (layout === 'essay') {
    const { headline } = findHead(false);
    sizeHeadline(headline, HEADLINES.essay);
    styleQuotes();
    const all = photos();
    setPage(section, { layout, text: all.length ? null : 'bottom' });
    // Every picture gets a page with the text up to the next one
    for (const { id } of all.slice(1)) change({ type: 'breakSection', beforeId: id, attrs: 'layout:essay' });
    all.forEach((photo, i) => {
      const own = blocksOf(section + i);
      const next = own[own.findIndex(({ id }) => id === photo.id) + 1];
      if (next && isPlain(next) && wordsOf(next).length < CAPTION_MAX) style(next, 'caption');
      const height = estimateHeight(blocksOf(section + i), sheet(), WIDTH);
      const isHigh = i % 2 === 0;
      const isLong = height > TEXT_END - PAD - 13 * PAGE.row;
      const taken = isLong ? 13 : Math.ceil((PAGE.top + height + (height ? 0 : -PAGE.top)) / PAGE.row);
      const rows = isHigh && height ? Math.min(25, ROWS - 1 - taken) : ROWS - taken;
      place(photo, { col: 1, span: 6, row: isHigh ? 1 : ROWS + 1 - rows, rows }, TO_THE_EDGE);
    });
  }

  if (layout === 'quote') {
    const all = texts();
    const quote =
      all.find((block) => styleOf(block) === 'quote') ??
      all.find(isQuoted) ??
      all.find((block) => isPlain(block) && !isSource(block) && !isByline(block) && wordsOf(block).length < QUOTE_MAX) ??
      all.find((block) => isPlain(block) && !isSource(block) && !isByline(block)) ??
      all[0];
    const isFirst = !quote || all[0].id === quote.id;
    if (quote && !isFirst) {
      change({ type: 'breakSection', beforeId: quote.id, attrs: 'layout:quote' });
      section++;
    } else if (quote) {
      note = takeInBackdrops(note, section);
      // Pictures before the first words go on to the page after the quote
      const own = blocksOf();
      const next = own[own.findIndex(({ id }) => id === quote.id) + 1];
      for (const photo of own.slice(0, own.findIndex(({ id }) => id === quote.id)).filter(isPhoto)) {
        change({ type: 'move', id: photo.id, beforeId: next?.id ?? null, ...(next ? {} : { section }) });
      }
    }
    if (quote) setSize(quote, 'quote', fitSize(wordsOf(quote), QUOTES, WIDTH / 0.86));
    setPage(section, { layout, text: 'middle', fill: [QUOTE_FILL] });
    const own = blocksOf();
    const index = own.findIndex(({ id }) => id === quote?.id);
    const source = own[index + 1];
    const hasSource = source !== undefined && isSource(source);
    if (hasSource && isPlain(source)) style(source, 'byline');
    if (quote) breakBefore(blocksOf()[index + (hasSource ? 2 : 1)], oldAttrs);
    // The pages before the quote stay laid out as they were. Without a layout yet, they belong to it: as a cover when only the title and a name are there
    const isUntouched = sectionsOf(from).length === 1 && !attrMap(oldAttrs).has('columns');
    const isTitle = !isFirst && texts(section - 1).every((block) => styleOf(block) === 'headline' || isByline(block));
    const old = layoutOf(oldAttrs) ?? (!isUntouched ? null : isTitle ? 'cover' : 'story');
    if (!isFirst && old) {
      const pages = sectionsOf(note).length;
      note = applyLayout(note, section - 1, old, shapes).note;
      section += sectionsOf(note).length - pages;
    }
  }

  const { attrs } = sectionsOf(note)[0];
  const isSaid = attrMap(attrs).has('numbers') || attrMap(attrs).has('running');
  if (!wasLaidOut && !isSaid) change({ type: 'pageAttrs', section: 0, patch: { numbers: true, running: true } });
  return { note, section };
}

/** Whether a layout is waiting for a picture that the section does not have. */
export function needsPicture(attrs: string, blocks: Block[]): boolean {
  const layout = layoutOf(attrs);
  return (layout === 'cover' || layout === 'opener' || layout === 'essay') && !blocks.some(isPhoto);
}
