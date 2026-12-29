/**
 * Inline formatting inside one block of prose: **bold**, *italic* and [words :: color:rust].
 * Pure string functions. Offsets passed to patchRange count visible text only, without any marks.
 */

import { AttrPatch, attrMap, isAttrList, patchAttrs } from './attrs';
import { getHeadingLevel, parseInline } from './inlineMarkdown';

export const WORD_KEYS: ReadonlySet<string> = new Set(['size', 'weight', 'letters', 'words', 'color', 'fill', 'turn']);

export interface RichRun {
  text: string;
  bold: boolean;
  italic: boolean;
  attrs: string; // Attributes of the [words :: attrs] around the text, or ''
  open: string; // Source marks right before the text
  close: string; // Source marks right after it
}

export type RichNode =
  | { kind: 'text'; text: string }
  | { kind: 'bold' | 'italic'; marker: string; children: RichNode[] }
  | { kind: 'words'; attrs: string; children: RichNode[] };

interface Mark {
  start: number;
  end: number;
  kind: 'bold' | 'italic' | 'words';
  marker: string;
  attrs: string;
}

const WORDS = /\[((?:(?!\n[ \t]*\n)[^[\]])+) :: ([^[\]\n]*)\]/g;
const ITALIC = /(?<!\*)\*(?![\s*])((?:(?!\n\s*\n)[^*])*?[^\s*])\*(?!\*)|(?<![\p{L}\p{N}_])_(?![\s_])((?:(?!\n\s*\n)[\s\S])*?[^\s_])_(?![\p{L}\p{N}_])/gu;
const BLANK = '\0';

export function isWordAttrs(attrs: string): boolean {
  return isAttrList(attrs, WORD_KEYS);
}

function findWords(text: string): Mark[] {
  const marks: Mark[] = [];
  for (const match of text.matchAll(WORDS)) {
    const end = match.index + match[0].length;
    const isPicture = text[match.index - 1] === '!' && text[end] === '(';
    if (isPicture || !isWordAttrs(match[2])) continue;
    marks.push({ start: match.index, end, kind: 'words', marker: '[', attrs: match[2] });
  }
  return marks;
}

/** Replaces source marks with same-length filler, so later patterns neither match nor cross them. */
function mask(text: string, start: number, end: number): string {
  return text.slice(0, start) + BLANK.repeat(end - start) + text.slice(end);
}

const nests = (a: Mark, b: Mark) => a.end <= b.start || b.end <= a.start || (a.start <= b.start && b.end <= a.end) || (b.start <= a.start && a.end <= b.end);

function findMarks(text: string): Mark[] {
  const marks = findWords(text);
  let masked = text;
  for (const { start, end, attrs } of marks) {
    masked = mask(masked, start, start + 1);
    masked = mask(masked, end - attrs.length - 5, end);
  }

  const add = (start: number, end: number, kind: Mark['kind'], marker: string) => {
    const mark = { start, end, kind, marker, attrs: '' };
    if (!marks.every((other) => nests(mark, other))) return;
    marks.push(mark);
    masked = mask(mask(masked, start, start + marker.length), end - marker.length, end);
  };

  let at = 0;
  for (const segment of parseInline(masked)) {
    const length = segment.text.length + 2 * segment.marker.length;
    if (segment.bold) add(at, at + length, 'bold', segment.marker);
    at += length;
  }
  for (const match of masked.matchAll(ITALIC)) {
    add(match.index, match.index + match[0].length, 'italic', match[0][0]);
  }
  // Outer marks first
  return marks.sort((a, b) => a.start - b.start || b.end - a.end);
}

/** Splits text into nested formatting. Nothing of the source is lost. */
export function parseNodes(text: string): RichNode[] {
  const marks = findMarks(text);
  let next = 0;

  const read = (from: number, to: number): RichNode[] => {
    const nodes: RichNode[] = [];
    let at = from;
    while (next < marks.length && marks[next].start < to) {
      const { start, end, kind, marker, attrs } = marks[next++];
      if (start > at) nodes.push({ kind: 'text', text: text.slice(at, start) });
      nodes.push(
        kind === 'words'
          ? { kind, attrs, children: read(start + 1, end - attrs.length - 5) }
          : { kind, marker, children: read(start + marker.length, end - marker.length) }
      );
      at = end;
    }
    if (at < to) nodes.push({ kind: 'text', text: text.slice(at, to) });
    return nodes;
  };

  return read(0, text.length);
}

function flatten(nodes: RichNode[], style = { bold: false, italic: false, attrs: '' }): RichRun[] {
  return nodes.flatMap((node) => {
    if (node.kind === 'text') return [{ ...style, text: node.text, open: '', close: '' }];
    const isWords = node.kind === 'words';
    const runs = flatten(node.children, isWords ? { ...style, attrs: node.attrs } : { ...style, [node.kind]: true });
    runs[0].open = (isWords ? '[' : node.marker) + runs[0].open;
    runs[runs.length - 1].close += isWords ? ` :: ${node.attrs}]` : node.marker;
    return runs;
  });
}

/** The same as a flat list: open + text + close of every run, joined, is the input. */
export function parseRich(text: string): RichRun[] {
  return flatten(parseNodes(text));
}

export interface TextPiece {
  level: number; // Heading level, 0 for ordinary text
  marks: string; // The # marks of a heading line
  text: string;
}

/** Heading lines stand alone, everything between them is one piece. Joined, the pieces are the input. */
export function splitPieces(text: string): TextPiece[] {
  const pieces: TextPiece[] = [];
  for (const line of text.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    const level = getHeadingLevel(line);
    const last = pieces[pieces.length - 1];
    if (level) {
      const marks = line.match(/^\s*#+\s+/)![0];
      pieces.push({ level, marks, text: line.slice(marks.length) });
    } else if (last && !last.level) last.text += line;
    else pieces.push({ level: 0, marks: '', text: line });
  }
  return pieces;
}

const visible = (runs: { text: string }[]) => runs.map((run) => run.text).join('');

/** What the reader sees: no #, *, _ or [ :: ] marks. */
export function plainText(text: string): string {
  return splitPieces(text).map((piece) => visible(parseRich(piece.text))).join('');
}

/** A mark to write at a place in a text. */
export interface Insert {
  at: number;
  mark: string;
}

/** The marks around every part of a text between the separators. Parts without letters have none, and spaces at the edges stay outside on request. */
function around(text: string, separators: RegExp, open: string, close: string, isTight: boolean): Insert[] {
  let at = 0;
  return text.split(separators).flatMap((part, i) => {
    const from = at + (isTight ? part.length - part.trimStart().length : 0);
    at += part.length;
    const to = at - (isTight ? part.length - part.trimEnd().length : 0);
    return i % 2 || from >= to ? [] : [{ at: from, mark: open }, { at: to, mark: close }];
  });
}

/** Blank lines and square brackets can't be inside [words :: attrs], so they stay outside. */
export const wordMarks = (text: string, attrs: string): Insert[] => around(text, /(\n[ \t]*\n\s*|[[\]])/, '[', ` :: ${attrs}]`, false);

/** Marks must touch the letters, so spaces at the edges and blank lines go outside them. */
export const emphasisMarks = (text: string, marker: string): Insert[] => around(text, /(\n\s*\n)/, marker, marker, true);

function putMarks(text: string, inserts: Insert[]): string {
  return inserts.reduceRight((out, { at, mark }) => out.slice(0, at) + mark + out.slice(at), text);
}

/** Writes styled words. */
export const writeWords = (text: string, attrs: string) => (attrs ? putMarks(text, wordMarks(text, attrs)) : text);
const wrapEmphasis = (text: string, marker: string) => putMarks(text, emphasisMarks(text, marker));

/** Turns a place in the source into one that counts visible text only. */
export function visibleAt(text: string, offset: number): number {
  let [seen, source] = [0, 0];
  for (const piece of splitPieces(text)) {
    source += piece.marks.length;
    for (const { text: run, open, close } of parseRich(piece.text)) {
      source += open.length;
      seen += Math.max(0, Math.min(run.length, offset - source));
      source += run.length + close.length;
    }
  }
  return seen;
}

type Segment = Pick<RichRun, 'text' | 'bold' | 'italic' | 'attrs'>;

const sameStyle = (a: Segment, b: Segment) => a.bold === b.bold && a.italic === b.italic && a.attrs === b.attrs;

function mergeSegments(segments: Segment[]): Segment[] {
  const merged: Segment[] = [];
  for (const { text, bold, italic, attrs } of segments) {
    const last = merged[merged.length - 1];
    if (!text) continue;
    if (last && sameStyle(last, { text, bold, italic, attrs })) last.text += text;
    else merged.push({ text, bold, italic, attrs });
  }
  return merged;
}

type Emphasis = (segments: Segment[], bold: string, italic: string) => string;

/** Bold around italic, which reads best when a whole phrase is bold. */
const nested: Emphasis = (segments, bold, italic) => {
  let out = '';
  for (let i = 0; i < segments.length; ) {
    let end = i;
    while (end < segments.length && segments[end].bold === segments[i].bold) end++;
    const inner = segments.slice(i, end).map((s) => (s.italic ? wrapEmphasis(s.text, italic) : s.text)).join('');
    out += segments[i].bold ? wrapEmphasis(inner, bold) : inner;
    i = end;
  }
  return out;
};

const separate: Emphasis = (segments, bold, italic) =>
  segments
    .map(({ text, bold: isBold, italic: isItalic }) => {
      const inner = isItalic ? wrapEmphasis(text, italic) : text;
      return isBold ? wrapEmphasis(inner, bold) : inner;
    })
    .join('');

function writeSegments(segments: Segment[], emphasis: Emphasis, bold: string, italic: string): string {
  let out = '';
  for (let i = 0; i < segments.length; ) {
    let end = i;
    while (end < segments.length && segments[end].attrs === segments[i].attrs) end++;
    out += writeWords(emphasis(segments.slice(i, end), bold, italic), segments[i].attrs);
    i = end;
  }
  return out;
}

const isBlank = (text: string) => !text.trim();

/** Same letters, and every letter has the style it should. Spaces and brackets may lose theirs. */
function readsAs(source: string, wanted: Segment[]): boolean {
  const runs = parseRich(source);
  if (visible(runs) !== visible(wanted)) return false;
  const letters = (segments: Segment[]) =>
    segments.flatMap((s) => [...s.text].map((char) => (isBlank(char) || /[[\]]/.test(char) ? '' : `${s.bold}${s.italic}${s.attrs}`)));
  const [a, b] = [letters(runs), letters(wanted)];
  return a.every((style, i) => style === b[i]);
}

function serialize(segments: Segment[]): string | null {
  const merged = mergeSegments(segments);
  for (const emphasis of [nested, separate]) {
    for (const [bold, italic] of MARKERS) {
      const source = writeSegments(merged, emphasis, bold, italic);
      if (readsAs(source, merged)) return source;
    }
  }
  return mixMarkers(merged);
}

const MARKERS = [['**', '*'], ['**', '_'], ['__', '*'], ['__', '_']];
const MOST_MIXED = 24;

/**
 * Formatting that touches or stands inside words may need bold around italic in one place and italic around
 * bold in the next, with other markers. Goes along the text and keeps the ways that read well so far.
 */
function mixMarkers(segments: Segment[]): string | null {
  let out = '';
  for (let from = 0; from < segments.length; ) {
    let to = from;
    while (to < segments.length && segments[to].attrs === segments[from].attrs) to++;
    const best = mixGroup(segments.slice(from, to).map((segment) => ({ ...segment, attrs: '' })));
    if (best === null) return null;
    out += writeWords(best, segments[from].attrs);
    from = to;
  }
  return readsAs(out, segments) ? out : null;
}

function mixGroup(segments: Segment[]): string | null {
  const ways: Set<string>[] = segments.map(() => new Set<string>());
  ways.push(new Set());
  ways[0].add('');
  segments.forEach((first, at) => {
    for (const before of [...ways[at]].slice(0, MOST_MIXED)) {
      for (const outer of ['bold', 'italic'] as const) {
        let last = at;
        while (last < segments.length && segments[last][outer] === first[outer]) last++;
        for (const end of new Set([last, at + 1])) {
          const part = segments.slice(at, end);
          const next = segments[end]?.text[0] ?? '';
          for (const [bold, italic] of MARKERS) {
            const [around, within] = outer === 'bold' ? [bold, italic] : [italic, bold];
            const inner = part.map((s) => (s[outer === 'bold' ? 'italic' : 'bold'] ? wrapEmphasis(s.text, within) : s.text)).join('');
            const source = before + (first[outer] ? wrapEmphasis(inner, around) : inner);
            // What follows decides, too: a letter right after _words_ makes the marks part of the text
            const isPlain = end < segments.length && !isFormatted(segments[end]);
            const seen = [...segments.slice(0, end), ...(isPlain ? [{ ...segments[end], text: next }] : [])];
            if (readsAs(source + (isPlain ? next : ''), seen)) ways[end].add(source);
          }
        }
      }
    }
  });
  return [...ways[segments.length]][0] ?? null;
}

export interface RangePatch {
  bold?: boolean;
  italic?: boolean;
  attrs?: AttrPatch;
}

function restyle(run: Segment, patch: RangePatch): Segment {
  // Without one known attribute the marks would read as prose, so they go
  const attrs = patch.attrs ? patchAttrs(run.attrs, patch.attrs) : run.attrs;
  return {
    text: run.text,
    bold: patch.bold ?? run.bold,
    italic: patch.italic ?? run.italic,
    attrs: isWordAttrs(attrs) ? attrs : '',
  };
}

/** Rewrites only the top-level formatting that the range touches. A null patch removes the range. */
function patchPiece(text: string, start: number, end: number, patch: RangePatch | null): string {
  const groups = parseNodes(text).map((node) => flatten([node]));
  let at = 0;
  let touched: Segment[] = [];
  let source = '';
  let out = '';
  /** A run in up to three parts, with the change in the middle one. */
  const styled = (run: Segment, runAt: number): Segment[] => {
    const cut = (n: number) => Math.max(0, Math.min(run.text.length, n - runAt));
    const [from, to] = [cut(start), cut(end)];
    const middle = patch ? [restyle({ ...run, text: run.text.slice(from, to) }, patch)] : [];
    return [{ ...run, text: run.text.slice(0, from) }, ...middle, { ...run, text: run.text.slice(to) }];
  };
  const flush = () => {
    if (touched.length) out += serialize(touched) ?? source;
    [touched, source] = [[], ''];
  };
  for (const group of groups) {
    const raw = group.map((run) => run.open + run.text + run.close).join('');
    const length = visible(group).length;
    if (at + length <= start || at >= end) {
      flush();
      out += raw;
    } else {
      for (const run of group) {
        touched.push(...styled(run, at));
        at += run.text.length;
      }
      source += raw;
      continue;
    }
    at += length;
  }
  flush();

  // New marks can run into others right beside them. Then the whole piece is written again.
  at = 0;
  const wanted = groups.flat().flatMap((run) => {
    at += run.text.length;
    return styled(run, at - run.text.length);
  });
  return readsAs(out, wanted) ? out : (serialize(wanted) ?? (patch ? text : visible(wanted)));
}

/** Styles the visible characters from start to end. Source outside the touched words stays as it is. */
export function patchRange(text: string, start: number, end: number, patch: RangePatch): string {
  let at = 0;
  return splitPieces(text)
    .map((piece) => {
      const length = visible(parseRich(piece.text)).length;
      const patched = patchPiece(piece.text, start - at, end - at, patch);
      at += length;
      return piece.marks + patched;
    })
    .join('');
}

/** Takes out the visible characters from start to end, and marks that would be left without letters. */
export function removeRange(text: string, start: number, end: number): string {
  let at = 0;
  return splitPieces(text)
    .map((piece) => {
      const length = visible(parseRich(piece.text)).length;
      const [from, to] = [start - at, end - at];
      at += length;
      if (to <= 0 || from >= length) return piece.marks + piece.text;
      const rest = from <= 0 && to >= length ? '' : patchPiece(piece.text, from, to, null);
      return isBlank(rest) ? rest : piece.marks + rest;
    })
    .join('');
}

/** The visible characters from start to end with their formatting. */
export function copyRange(text: string, start: number, end: number): string {
  return removeRange(removeRange(text, end, plainText(text).length), 0, start);
}

/** The runs of a piece with other words put in at a visible place, in the look that is there. */
function putInRuns(runs: Segment[], at: number, words: string): Segment[] {
  let seen = 0;
  let isDone = false;
  return runs.flatMap((run) => {
    const cut = at - seen;
    seen += run.text.length;
    if (isDone || cut > run.text.length) return [run];
    isDone = true;
    return [{ ...run, text: run.text.slice(0, cut) + words + run.text.slice(cut) }];
  });
}

/** Puts words in at a visible place. In formatted text they take over its look, and marks end before a blank line and begin again after it. */
export function insertAt(text: string, at: number, words: string, formatted = words): string {
  // A letter right beside _italic_ would turn its marks into text, and beside *italic* it does not
  const isSafe = plainText(putIn(text, at, 'x', 'x').join('')).length === plainText(text).length + 1;
  const base = isSafe ? text : patchRange(text, 0, plainText(text).length, {});
  const [before, put, after] = putIn(base, at, words, formatted);

  let seen = 0;
  let out = '';
  for (const piece of splitPieces(base)) {
    const runs = parseRich(piece.text);
    const length = visible(runs).length;
    if (at > seen + length) {
      seen += length;
      out += piece.marks + piece.text;
      continue;
    }
    // Only here can the new words run into marks
    const pieceEnd = out.length + piece.marks.length + piece.text.length;
    const wanted = putInRuns(runs, at - seen, words);
    const now = (before + put + after).slice(out.length + piece.marks.length, pieceEnd + put.length);
    if (put !== words || !runs.some(isFormatted) || readsAs(now, wanted)) break;
    const written = serialize(wanted);
    return written === null ? before + put + after : out + piece.marks + written + base.slice(pieceEnd);
  }
  return before + put + after;
}

const isFormatted = ({ bold, italic, attrs }: Omit<Segment, 'text'>) => bold || italic || attrs !== '';

/** The source before a visible place, what goes there and the source after it. Formatting comes along only into plain text, where marks can't collide. */
function putIn(text: string, at: number, words: string, formatted: string): [before: string, put: string, after: string] {
  let seen = 0;
  let source = 0;
  for (const piece of splitPieces(text)) {
    source += piece.marks.length;
    for (const run of parseRich(piece.text)) {
      if (at <= seen + run.text.length) {
        const place = source + run.open.length + at - seen;
        return [text.slice(0, place), isFormatted(run) || piece.level ? words : formatted, text.slice(place)];
      }
      seen += run.text.length;
      source += run.open.length + run.text.length + run.close.length;
    }
  }
  return [text, formatted, ''];
}

/** Two texts as one. Where both have the same look at the seam, one pair of marks holds them. */
export function joinRich(a: string, b: string): string {
  const [left, right] = [splitPieces(a), splitPieces(b)];
  const [last, first] = [left.pop(), right.shift()];
  if (!last || !first || first.level || last.text.endsWith('\n')) return a + b;
  const groups = (text: string) => parseNodes(text).map((node) => flatten([node]));
  const [before, after] = [groups(last.text), groups(first.text)];
  const raw = (some: RichRun[][]) => some.flat().map((run) => run.open + run.text + run.close).join('');

  const runs = before.flat();
  const isSpaced = runs.length > 1 && isBlank(runs[runs.length - 1].text);
  const [from, to] = [runs[runs.length - (isSpaced ? 2 : 1)], after[0]?.[0]];
  if (!from || !to) return a + b;
  const shared = { bold: from.bold && to.bold, italic: from.italic && to.italic, attrs: from.attrs === to.attrs ? from.attrs : '' };
  const wanted = [...runs, ...after.flat()];

  // As much of the source as possible stays as it is
  const most = Math.max(before.length, after.length);
  for (let count = !isFormatted(shared) ? 0 : isSpaced ? 2 : 1; count <= most || count <= 2; count++) {
    const cut = Math.max(0, before.length - count);
    const near = before.slice(cut).flat();
    if (isSpaced && near.length > 1) near.push({ ...near.pop()!, ...shared });
    const seam = count ? serialize([...near, ...after.slice(0, count).flat()]) : '';
    const joined = seam === null ? null : raw(before.slice(0, cut)) + seam + raw(after.slice(count));
    if (joined !== null && readsAs(joined, wanted)) {
      return [...left, { ...last, text: joined }, ...right].map((piece) => piece.marks + piece.text).join('');
    }
  }
  return a + b;
}

/** Whether the first words are turned. They stand in a box of their own, so they have no drop cap. */
export const startsTurned = (text: string): boolean => attrMap(parseRich(splitPieces(text)[0]?.text ?? '')[0]?.attrs ?? '').has('turn');

/** The words from start to end without the spaces around them, with all words that were turned together with them. */
export function turnedRange(text: string, start: number, end: number): { start: number; end: number } {
  const turns = splitPieces(text).flatMap((piece) => parseRich(piece.text).flatMap((run) => Array<string>(run.text.length).fill(String(attrMap(run.attrs).get('turn') ?? ''))));
  const letters = plainText(text);
  let [from, to] = [start, Math.min(end, letters.length)];
  while (from < to && isBlank(letters[from])) from++;
  while (to > from && isBlank(letters[to - 1])) to--;
  while (from > 0 && turns[from] && turns[from - 1] === turns[from]) from--;
  while (to < letters.length && turns[to - 1] && turns[to] === turns[to - 1]) to++;
  return { start: from, end: to };
}

/** What the range has in common, for showing the current choice. */
export function rangeStyle(text: string, start: number, end: number): { bold: boolean; italic: boolean; attrs: string } {
  let at = 0;
  const inside: RichRun[] = [];
  for (const piece of splitPieces(text)) {
    for (const run of parseRich(piece.text)) {
      if (at < end && at + run.text.length > start && !isBlank(run.text)) inside.push(run);
      at += run.text.length;
    }
  }
  return {
    bold: inside.length > 0 && inside.every((run) => run.bold),
    italic: inside.length > 0 && inside.every((run) => run.italic),
    attrs: inside[0]?.attrs ?? '',
  };
}
