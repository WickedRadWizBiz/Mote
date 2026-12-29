/**
 * Inline formatting inside one block of prose: **bold**, *italic* and [words :: color:rust].
 * Pure string functions. Offsets passed to patchRange count visible text only, without any marks.
 */

import { AttrPatch, isAttrList, patchAttrs } from './attrs';
import { getHeadingLevel, parseInline } from './inlineMarkdown';

export const WORD_KEYS: ReadonlySet<string> = new Set(['size', 'weight', 'letters', 'words', 'color', 'fill']);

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

/** Writes styled words. Blank lines and square brackets can't be inside the marks, so they stay outside. */
export function writeWords(text: string, attrs: string): string {
  if (!attrs) return text;
  return text
    .split(/(\n[ \t]*\n\s*|[[\]])/)
    .map((part, i) => (i % 2 || !part ? part : `[${part} :: ${attrs}]`))
    .join('');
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

/** Marks must touch the letters, so spaces at the edges and blank lines go outside them. */
function wrapEmphasis(text: string, marker: string): string {
  return text
    .split(/(\n\s*\n)/)
    .map((part) => part.replace(/^(\s*)([\s\S]*?)(\s*)$/, (_, before, inner, after) => (inner ? before + marker + inner + marker + after : before + after)))
    .join('');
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
    for (const [bold, italic] of [['**', '*'], ['**', '_'], ['__', '*'], ['__', '_']]) {
      const source = writeSegments(merged, emphasis, bold, italic);
      if (readsAs(source, merged)) return source;
    }
  }
  return null;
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

/** Puts words in at a visible place. Formatting comes along only into plain text, where marks can't collide. */
export function insertAt(text: string, at: number, words: string, formatted = words): string {
  // A letter right beside _italic_ would turn its marks into text, and beside *italic* it does not
  const isSafe = plainText(putIn(text, at, 'x', 'x')).length === plainText(text).length + 1;
  return putIn(isSafe ? text : patchRange(text, 0, plainText(text).length, {}), at, words, formatted);
}

function putIn(text: string, at: number, words: string, formatted: string): string {
  let seen = 0;
  let source = 0;
  for (const piece of splitPieces(text)) {
    source += piece.marks.length;
    for (const { text: run, open, close, bold, italic, attrs } of parseRich(piece.text)) {
      if (at <= seen + run.length) {
        const place = source + open.length + at - seen;
        const isPlain = !bold && !italic && !attrs && !piece.level;
        return text.slice(0, place) + (isPlain ? formatted : words) + text.slice(place);
      }
      seen += run.length;
      source += open.length + run.length + close.length;
    }
  }
  return text + formatted;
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
