/**
 * A note as a list of blocks with stable ids, on top of the paragraph split in markdownParser.
 * Ids live in memory only. Joining a note always returns its exact source.
 */

import { AttrPatch, patchAttrs } from './attrs';
import {
  StyleName,
  isPageLine,
  isTextLine,
  parseMaskLine,
  parsePictureLine,
  parseStyleLine,
  parseTextLine,
  patchMaskLine,
  patchPictureLine,
  patchTextLine,
  pictureAttrs,
  writePictureAttrs,
  writeTextAttrs,
} from './directives';
import { getHeadingLevel } from './inlineMarkdown';
import { readMark } from './layoutMarks';
import { parseMoteMarkdown, splitProseSource } from './markdownParser';
import { readPicture } from './pictures';
import { RangePatch, copyRange, joinRich, patchRange, plainText, removeRange } from './richText';

export interface Block {
  id: string;
  kind: 'text' | 'picture' | 'mask';
  attrsLine: string; // The /text line right above, with its line break, or ''
  text: string;
}

export interface Note {
  blocks: Block[];
  gaps: string[]; // Untouched source around the blocks, one more than there are blocks
}

export type NoteOp =
  | { type: 'text'; id: string; text: string }
  | { type: 'blockAttrs'; id: string; patch: AttrPatch; style?: StyleName }
  | { type: 'range'; id: string; start: number; end: number; patch: RangePatch }
  | { type: 'styleDef'; style: StyleName; patch: AttrPatch }
  | { type: 'pageAttrs'; section: number; patch: AttrPatch }
  // Without a paragraph to go before, a section says where: at its end
  | { type: 'insert'; beforeId: string | null; source: string; section?: number }
  | { type: 'move'; id: string; beforeId: string | null; section?: number }
  | { type: 'remove'; id: string }
  // At a visible character. joinText puts a paragraph at the end of the one before it
  | { type: 'split'; id: string; at: number }
  | { type: 'joinText'; id: string }
  | { type: 'mask'; ref: string; patch?: AttrPatch; words?: string }
  | { type: 'moveMask'; ref: string; by: 1 | -1 }
  | { type: 'removeMask'; ref: string }
  | { type: 'addSection'; after: number; attrs: string }
  | { type: 'joinSection'; section: number }
  // A page break right before a block. The note must have a /page line already
  | { type: 'breakSection'; beforeId: string; attrs: string }
  // Attributes exactly as written. null takes the line or the attributes away
  | { type: 'blockRaw'; id: string; raw: string | null }
  | { type: 'pageRaw'; section: number; raw: string | null };

let idCount = 0;
const newId = () => `b${++idCount}`;

export const isEmptyText = ({ kind, text }: Block) => kind === 'text' && !text.trim();

export const blockSource = (block: Block) => block.attrsLine + block.text;

export function joinNote({ blocks, gaps }: Note): string {
  // The look of a paragraph without text is not written, or it would be left as a line of its own
  return gaps[0] + blocks.map((block, i) => (isEmptyText(block) ? block.text : blockSource(block)) + gaps[i + 1]).join('');
}

function splitNote(raw: string): Note {
  const { gaps, paragraphs } = splitProseSource(raw, parseMoteMarkdown(raw).proseLineNumbers);
  const blocks = paragraphs.map((text, i): Block => {
    // The parser leaves only those mask lines that stand between the paragraphs
    const kind = parsePictureLine(text) ? 'picture' : parseMaskLine(text)?.isPlaced ? 'mask' : 'text';
    const attrsLine = kind === 'text' ? takeTextLine(gaps[i]) : '';
    gaps[i] = gaps[i].slice(0, gaps[i].length - attrsLine.length);
    return { id: '', kind, attrsLine, text };
  });
  return { blocks, gaps };
}

/** The /text line that ends a gap, with the spaces that follow it. */
function takeTextLine(gap: string): string {
  const line = gap.match(/(?:^|\n)([^\n]*\n[ \t]*)$/)?.[1];
  return line && isTextLine(line) ? line : '';
}

/** Splits source into blocks. Given the note it came from, unchanged blocks keep their ids. */
export function parseNote(raw: string, prev?: Note): Note {
  const note = splitNote(raw);
  return { ...note, blocks: reconcile(prev?.blocks ?? [], note.blocks) };
}

/** Whether two notes have the same paragraphs, with the same looks. */
export const sameBlocks = (a: Note, b: Note) => a.blocks.length === b.blocks.length && a.blocks.every((block, i) => block.kind === b.blocks[i].kind && blockSource(block) === blockSource(b.blocks[i]));

const sameBlock = (a: Block, b: Block) => a.kind === b.kind && a.text === b.text;

/**
 * Carries ids over to text that was changed elsewhere: equal blocks at both ends, then equal text
 * in between, then the same position and kind. The rest is new.
 */
export function reconcile(prev: Block[], next: Block[]): Block[] {
  const ids: string[] = next.map(() => '');
  let start = 0;
  while (start < prev.length && start < next.length && sameBlock(prev[start], next[start])) {
    ids[start] = prev[start].id;
    start++;
  }
  let prevEnd = prev.length;
  let nextEnd = next.length;
  while (prevEnd > start && nextEnd > start && sameBlock(prev[prevEnd - 1], next[nextEnd - 1])) {
    ids[--nextEnd] = prev[--prevEnd].id;
  }

  const left = new Set(prev.slice(start, prevEnd));
  for (let i = start; i < nextEnd; i++) {
    const match = [...left].find((block) => sameBlock(block, next[i]));
    if (!match) continue;
    ids[i] = match.id;
    left.delete(match);
  }
  for (let i = start; i < nextEnd; i++) {
    const there = prev[i];
    if (ids[i] || !there || !left.has(there) || there.kind !== next[i].kind) continue;
    ids[i] = there.id;
    left.delete(there);
  }
  return next.map((block, i) => ({ ...block, id: ids[i] || newId() }));
}

/** What belongs to one paragraph only, and not to those that are split off from it. */
const OWN_LOOK: AttrPatch = { dropcap: null, turn: null, tilt: null };

const indexOf = (note: Note, id: string) => note.blocks.findIndex((block) => block.id === id);

function updateBlock(note: Note, id: string, update: (block: Block) => Block): Note {
  return { ...note, blocks: note.blocks.map((block) => (block.id === id ? update(block) : block)) };
}

function patchBlock(note: Note, id: string, patch: AttrPatch, style?: StyleName): Note {
  return changeLook(note, id, (block) => {
    if (block.kind === 'picture') return { ...block, text: patchPictureLine(block.text, patch) };
    if (block.kind === 'mask') return { ...block, text: patchMaskLine(block.text, patch) };
    let attrsLine = patchTextLine(block.attrsLine, patch, style);
    const look = parseTextLine(attrsLine);
    // "/text body" alone says nothing, except above a heading
    if (look.style === 'body' && look.attrs.size === 1 && !getHeadingLevel(block.text)) attrsLine = '';
    return { ...block, attrsLine };
  });
}

/** The attributes of a block as written, or null when it has none. */
export const blockAttrs = ({ kind, text, attrsLine }: Block): string | null => (kind === 'picture' ? pictureAttrs(text) : attrsLine ? parseTextLine(attrsLine).raw : null);

/** Unlike a new look, this may turn a title or a backdrop back into a line that is no block. */
function writeBlock(note: Note, id: string, raw: string | null): Note {
  const index = indexOf(note, id);
  const [before, block] = note.blocks.slice(Math.max(0, index - 1), index + 1);
  const isApart = !block || before.kind !== 'text' || [before, block].some(({ text }) => getHeadingLevel(text) > 0) || /\n[ \t]*\n/.test(note.gaps[index]) || note.gaps[index].split('\n').some(isPageLine);
  const changed = updateBlock(note, id, (one) => {
    if (one.kind === 'picture') return { ...one, text: writePictureAttrs(one.text, raw) };
    return { ...one, attrsLine: writeTextAttrs(one.attrsLine, raw ?? '') || (isApart ? '' : '/text body\n') };
  });
  return keepIndent(note, changed, index);
}

/** Spaces before a paragraph stay right before it when a /text line comes or goes. */
function keepIndent(from: Note, to: Note, index: number): Note {
  const [old, now] = [from.blocks[index]?.attrsLine, to.blocks[index]?.attrsLine];
  if (old === undefined || !old === !now) return to;
  const indent = (old || to.gaps[index]).match(/(?:^|\n)([ \t]*)$/)?.[1];
  if (!indent) return to;
  const gap = old ? to.gaps[index] + indent : to.gaps[index].slice(0, -indent.length);
  return { blocks: to.blocks.map((block, i) => (i === index && now ? { ...block, attrsLine: now + indent } : block)), gaps: to.gaps.map((text, i) => (i === index ? gap : text)) };
}

function changeLook(note: Note, id: string, change: (block: Block) => Block): Note {
  const changed = keepIndent(note, updateBlock(note, id, change), indexOf(note, id));
  // The /text line may have been all that kept this paragraph apart from the one above
  const paragraphs = (n: Note) => splitNote(joinNote(n)).blocks.length;
  if (paragraphs(changed) >= paragraphs(note)) return changed;
  return updateBlock(note, id, (block) => ({ ...block, attrsLine: '/text body\n' }));
}

interface LineSpot {
  gap: number;
  line: number;
}

/** Layout lines live in the gaps between blocks. */
function findLines(note: Note, matches: (line: string) => boolean): LineSpot[] {
  return note.gaps.flatMap((text, gap) => text.split('\n').flatMap((content, line) => (matches(content) ? [{ gap, line }] : [])));
}

/** Changes the attributes after the head ("/page" or "/style body"). An empty line is removed. */
function patchLineAt(note: Note, { gap, line }: LineSpot, head: string, patch: AttrPatch): Note {
  const lines = note.gaps[gap].split('\n');
  const [before] = lines[line].match(new RegExp(`^\\s*${head.replace(' ', '\\s+')}\\s*`, 'i'))!;
  const attrs = patchAttrs(lines[line].slice(before.length), patch);
  lines.splice(line, 1, ...(attrs ? [before + attrs] : []));
  return { ...note, gaps: note.gaps.map((text, i) => (i === gap ? lines.join('\n') : text)) };
}

/** Changes a /page line. One of several must not vanish, or the ones after it would mean something else. */
function patchPageLine(note: Note, section: number, patch: AttrPatch): Note {
  const spots = findLines(note, isPageLine);
  const changed = patchLayout(note, spots[section], '/page', patch);
  if (spots.length < 2 || findLines(changed, isPageLine).length === spots.length) return changed;
  return patchLayout(note, spots[section], '/page', { ...patch, columns: '1' });
}

/** The line of the first section can go when it is the only one. */
function writePageLine(note: Note, section: number, raw: string | null): Note {
  const spot = findLines(note, isPageLine)[section];
  if (!spot) return note;
  const lines = note.gaps[spot.gap].split('\n');
  lines.splice(spot.line, 1, ...(raw === null ? [] : [lines[spot.line].replace(/^(\s*\/page\s+).*$/, (_, before) => before + raw)]));
  return { ...note, gaps: note.gaps.map((text, i) => (i === spot.gap ? lines.join('\n') : text)) };
}

function patchLayout(note: Note, spot: LineSpot | undefined, head: string, patch: AttrPatch): Note {
  if (spot) return patchLineAt(note, spot, head, patch);
  const attrs = patchAttrs('', patch);
  return attrs ? addLayoutLine(note, `${head} ${attrs}`) : note;
}

/** Below the title and the layout lines that follow it, or at the very top without a title. */
function addLayoutLine(note: Note, line: string): Note {
  const isTitle = (text: string) => text.trim().startsWith('# ');
  const isLayout = (text: string) => isPageLine(text) || parseStyleLine(text) !== null;
  const titleBlock = note.blocks.findIndex((block) => block.attrsLine && getHeadingLevel(block.text) === 1);
  const spot = findLines(note, isTitle)[0] ?? (titleBlock === -1 ? null : { gap: titleBlock + 1, line: 0 });
  if (!spot) return { ...note, gaps: [`${line}\n${note.gaps[0]}`, ...note.gaps.slice(1)] };

  const lines = note.gaps[spot.gap].split('\n');
  let at = spot.line + 1;
  while (at < lines.length && isLayout(lines[at])) at++;
  lines.splice(at, 0, line);
  return { ...note, gaps: note.gaps.map((text, i) => (i === spot.gap ? lines.join('\n') : text)) };
}

/** Cuts the source in two: before a block, or before a line in the gap above it. */
function cutNote(note: Note, index: number, line?: number): { above: string; below: string } {
  const lines = note.gaps[index].split('\n');
  const [head, tail] = line === undefined ? [note.gaps[index], ''] : [lines.slice(0, line).map((text) => `${text}\n`).join(''), lines.slice(line).join('\n')];
  return {
    above: joinNote({ blocks: note.blocks.slice(0, index), gaps: [...note.gaps.slice(0, index), head] }),
    below: joinNote({ blocks: note.blocks.slice(index), gaps: [tail, ...note.gaps.slice(index + 1)] }),
  };
}

/** Where a section ends: before the next /page line, or at the end of the note. */
function sectionEnd(note: Note, section: number): { index: number; line?: number } {
  const next = findLines(note, isPageLine)[section + 1];
  return next ? { index: next.gap, line: next.line } : { index: note.blocks.length };
}

function insertBlocks(note: Note, beforeId: string | null, source: string, section?: number): Note {
  const isAtEnd = beforeId === null && section !== undefined;
  const { index, line } = isAtEnd ? sectionEnd(note, section) : { index: beforeId === null ? note.blocks.length : indexOf(note, beforeId), line: undefined };
  if (index === -1) return note;
  const { above, below } = cutNote(note, index, line);
  const lead = !above || above.endsWith('\n\n') ? '' : above.endsWith('\n') ? '\n' : '\n\n';
  return parseNote(above + lead + source + (below ? '\n\n' : '') + below, note);
}

function removeBlock(note: Note, id: string): Note {
  const index = indexOf(note, id);
  if (index === -1) return note;
  const [before, after] = [note.gaps[index], note.gaps[index + 1]];
  const isLast = index === note.blocks.length - 1;
  const gap = isLast && !after.trim() ? before.replace(/\n+$/, '') + after : before.endsWith('\n\n') ? before + after.replace(/^\n{1,2}/, '') : before + after;
  return {
    blocks: note.blocks.filter((block) => block.id !== id),
    gaps: [...note.gaps.slice(0, index), gap, ...note.gaps.slice(index + 2)],
  };
}

function moveBlock(note: Note, id: string, beforeId: string | null, section?: number): Note {
  const index = indexOf(note, id);
  if (index === -1 || id === beforeId) return note;
  const isAtEnd = beforeId === null && section !== undefined;
  if (!isAtEnd && (note.blocks[index + 1]?.id ?? null) === beforeId) return note; // Already there
  const without = removeBlock(note, id);
  const moved = insertBlocks(without, beforeId, blockSource(note.blocks[index]), section);
  if (moved.blocks.length !== note.blocks.length) return note;

  // Everything but the moved block keeps its order, so every id is known
  const at = isAtEnd ? sectionEnd(without, section).index : beforeId === null ? without.blocks.length : indexOf(without, beforeId);
  const ids = without.blocks.map((block) => block.id);
  ids.splice(at, 0, id);
  return { ...moved, blocks: moved.blocks.map((block, i) => ({ ...block, id: ids[i] })) };
}

/** A new /page line at the end of a section, which starts an empty page there. */
function addSection(note: Note, after: number, attrs: string): Note {
  const { index, line } = sectionEnd(note, after);
  const { above, below } = cutNote(note, index, line);
  const lead = !above || above.endsWith('\n\n') ? '' : above.endsWith('\n') ? '\n' : '\n\n';
  return parseNote(`${above}${lead}/page ${attrs}\n${below ? '\n' : ''}${below}`, note);
}

/**
 * A new section that starts with this block. The first /page line speaks for the whole note, so it must
 * stay the first one: when it is written further down, it goes to the top.
 */
function breakSection(from: Note, beforeId: string, attrs: string): Note {
  const index = indexOf(from, beforeId);
  const first = findLines(from, isPageLine)[0];
  if (index === -1 || !first) return from;
  const note = first.gap > index ? raisePage(from) : from;
  const { above, below } = cutNote(note, index);
  const [, lines, indent] = above.match(/^(|[^]*\n)([ \t]+)$/) ?? ['', above, '']; // Spaces belong to the paragraph after them
  const lead = !lines || lines.endsWith('\n\n') ? '' : lines.endsWith('\n') ? '\n' : '\n\n';
  return parseNote(`${lines}${lead}/page ${attrs}\n\n${indent}${below}`, note);
}

/**
 * Writes the lines of a gap that a /page line was taken out of. With no blank lines around it, that line was all that kept the
 * paragraphs above and below apart.
 */
function withoutPageLine(note: Note, at: number, lines: string[]): Note {
  const write = (gap: string): Note => ({ ...note, gaps: note.gaps.map((text, i) => (i === at ? gap : text)) });
  const rest = write(lines.join('\n'));
  // A /text line would do so, too, but may go later
  const isApart = at === 0 || at === note.blocks.length || /\n[ \t]*\n/.test(rest.gaps[at]);
  return isApart && sameBlocks(parseNote(joinNote(rest)), parseNote(joinNote(note))) ? rest : write(`\n\n${lines.join('\n').replace(/^\n+/, '')}`);
}

/** Puts the first /page line at the very top, as it speaks for the whole note. */
export function raisePage(note: Note): Note {
  const [first] = findLines(note, isPageLine);
  if (!first || first.gap === 0) return note;
  const lines = note.gaps[first.gap].split('\n');
  const [line] = lines.splice(first.line, 1);
  const rest = withoutPageLine(note, first.gap, lines);
  return { ...rest, gaps: rest.gaps.map((gap, i) => (i === 0 ? `${line}\n${gap}` : gap)) };
}

/** Takes the page break away, so that the text goes on where the section before it ends. */
function joinSection(note: Note, section: number): Note {
  const spot = findLines(note, isPageLine)[section];
  if (section < 1 || !spot) return note;
  const lines = note.gaps[spot.gap].split('\n');
  // What follows the last line break of a gap is no blank line, but the start of the paragraph
  const hasBlankBelow = lines[spot.line + 1] === '' && (spot.line + 2 < lines.length || spot.gap === note.blocks.length);
  lines.splice(spot.line, lines[spot.line - 1] === '' && hasBlankBelow ? 2 : 1);
  return parseNote(joinNote(withoutPageLine(note, spot.gap, lines)), note);
}

/** A picture that stands beside, behind or over the paragraph after it, and is placed from its top. */
function isAttached(note: Note, index: number): boolean {
  const block = note.blocks[index];
  const picture = block?.kind === 'picture' ? readPicture(block.text) : null;
  if (!picture || (picture.layer === 'text' && picture.wrap === 'jump')) return false;
  return note.blocks.slice(index + 1).some(({ kind }) => kind === 'text');
}

/** The nearest place at or above this one that does not part a picture from its paragraph. */
export function freePlace(note: Note, beforeId: string | null): string | null {
  let index = beforeId === null ? note.blocks.length : indexOf(note, beforeId);
  while (index > 0 && isAttached(note, index - 1)) index--;
  return note.blocks[index]?.id ?? null;
}

/** Masks at the top are "top:0", "top:1"… in the order they are written. The others are blocks. */
const topMask = (ref: string) => ref.match(/^top:(\d+)$/)?.[1];
const topMasks = (note: Note) => findLines(note, (line) => parseMaskLine(line) !== null);

/** The /clip or /punch line that a mask on the page comes from. */
export function maskLine(note: Note, ref: string): string | null {
  const at = topMask(ref);
  const spot = at === undefined ? null : topMasks(note)[Number(at)];
  if (spot) return note.gaps[spot.gap].split('\n')[spot.line];
  return note.blocks.find(({ id, kind }) => id === ref && kind === 'mask')?.text ?? null;
}

/** Writes another line in place of a mask at the top. null takes it out. */
function replaceTopMask(note: Note, at: number, text: string | null): Note {
  const spot = topMasks(note)[at];
  if (!spot) return note;
  const lines = note.gaps[spot.gap].split('\n');
  const isBetweenBlanks = lines[spot.line - 1] === '' && lines[spot.line + 1] === '';
  lines.splice(spot.line, text === null && isBetweenBlanks ? 2 : 1, ...(text === null ? [] : [text]));
  return { ...note, gaps: note.gaps.map((gap, i) => (i === spot.gap ? lines.join('\n') : gap)) };
}

/** Past the next paragraph, together with the pictures that belong to it. */
function moveMask(note: Note, ref: string, by: 1 | -1): Note {
  const at = topMask(ref);
  const line = maskLine(note, ref);
  if (!line) return note;
  if (at !== undefined) {
    if (by < 0 || note.blocks.length === 0) return note;
    const rest = replaceTopMask(note, Number(at), null);
    let next = 1;
    while (next < rest.blocks.length && isAttached(rest, next - 1)) next++;
    return insertBlocks(rest, rest.blocks[next]?.id ?? null, patchMaskLine(line, { here: true }));
  }
  const index = indexOf(note, ref);
  const others = removeBlock(note, ref);
  let place = index + by;
  while (place > 0 && place < others.blocks.length && isAttached(others, place - 1)) place += by;
  if (place < 0 || place > others.blocks.length) return note;
  return moveBlock(note, ref, others.blocks[place]?.id ?? null);
}

function changeMask(note: Note, ref: string, patch: AttrPatch, words?: string): Note {
  const line = maskLine(note, ref);
  if (!line) return note;
  const text = patchMaskLine(line, patch, words);
  const at = topMask(ref);
  return at === undefined ? updateBlock(note, ref, (block) => ({ ...block, text })) : replaceTopMask(note, Number(at), text);
}

export function applyOp(note: Note, op: NoteOp): Note {
  switch (op.type) {
    case 'text':
      return updateBlock(note, op.id, (block) => ({ ...block, text: op.text }));
    case 'blockAttrs':
      return patchBlock(note, op.id, op.patch, op.style);
    case 'range':
      return updateBlock(note, op.id, (block) => ({ ...block, text: patchRange(block.text, op.start, op.end, op.patch) }));
    case 'styleDef':
      return patchLayout(note, findLines(note, (line) => parseStyleLine(line)?.style === op.style).at(-1), `/style ${op.style}`, op.patch);
    case 'pageAttrs':
      return patchPageLine(note, op.section, op.patch);
    case 'insert':
      return insertBlocks(note, op.beforeId, op.source, op.section);
    case 'move':
      return moveBlock(note, op.id, op.beforeId, op.section);
    case 'addSection':
      return addSection(note, op.after, op.attrs);
    case 'joinSection':
      return joinSection(note, op.section);
    case 'breakSection':
      return breakSection(note, op.beforeId, op.attrs);
    case 'blockRaw':
      return writeBlock(note, op.id, op.raw);
    case 'pageRaw':
      return writePageLine(note, op.section, op.raw);
    case 'remove':
      return removeBlock(note, op.id);
    case 'split':
      return splitText(note, op.id, op.at);
    case 'joinText':
      return joinText(note, op.id);
    case 'mask':
      return changeMask(note, op.ref, op.patch ?? {}, op.words);
    case 'moveMask':
      return moveMask(note, op.ref, op.by);
    case 'removeMask':
      return topMask(op.ref) === undefined ? removeBlock(note, op.ref) : replaceTopMask(note, Number(topMask(op.ref)), null);
  }
}

/** Enter: what follows the cursor becomes the next paragraph. It may be empty until typing is over. */
function splitText(note: Note, id: string, at: number): Note {
  const index = indexOf(note, id);
  const block = note.blocks[index];
  if (block?.kind !== 'text') return note;
  const length = plainText(block.text).length;
  const { style } = parseTextLine(block.attrsLine);
  // What stands out is followed by plain text
  const isOver = style === 'headline' || style === 'byline' || (at >= length && style !== null && style !== 'body');
  const attrsLine = !block.attrsLine || isOver ? '' : patchTextLine(block.attrsLine, OWN_LOOK);
  const put = (parts: Block[]): Note => ({
    blocks: [...note.blocks.slice(0, index), ...parts, ...note.blocks.slice(index + 1)],
    gaps: [...note.gaps.slice(0, index + 1), '\n\n', ...note.gaps.slice(index + 1)],
  });
  // At the start, the whole paragraph stays what it is and an empty one comes above it
  if (at <= 0 && length > 0) return put([{ id: newId(), kind: 'text', attrsLine, text: '' }, block]);

  const above = removeRange(block.text, at, length);
  const below = at >= length ? '' : copyRange(block.text, at, length).replace(/^#{1,6}\s+/, '');
  const space = below.match(/^\s*/)![0];
  return put([{ ...block, text: above + space }, { id: newId(), kind: 'text', attrsLine, text: below.slice(space.length) }]);
}

/** The paragraph right before a block, when nothing but blank lines is between them. */
export function textBefore(note: Note, id: string): Block | null {
  const index = indexOf(note, id);
  const before = note.blocks[index - 1];
  return before?.kind === 'text' && note.blocks[index].kind === 'text' && !note.gaps[index].trim() ? before : null;
}

function joinText(note: Note, id: string): Note {
  const [index, before] = [indexOf(note, id), textBefore(note, id)];
  if (!before) return note;
  if (isEmptyText(before)) return { blocks: note.blocks.filter((block) => block !== before), gaps: note.gaps.filter((_, i) => i !== index) };
  // Spaces that ended the first paragraph are part of the gap once the note was read again
  const text = joinRich(before.text + note.gaps[index].match(/^[ \t]*/)![0], note.blocks[index].text.replace(/^#{1,6}\s+/, ''));
  const joined = updateBlock(note, before.id, (block) => ({ ...block, text }));
  return { blocks: joined.blocks.filter((block) => block.id !== id), gaps: note.gaps.filter((_, i) => i !== index) };
}

/**
 * Reads the note again after typing in one block. If that made several paragraphs, the new ones take
 * over its look, except that a headline or byline is followed by plain text, and so is what a layout styled.
 */
export function settleNote(from: Note, id: string, isTyping?: boolean): Note {
  // A paragraph that was just started is not in the source yet, and the note is read once typing is over
  const empty = from.blocks.filter(isEmptyText);
  if (isTyping !== false && empty.some((block) => isTyping || block.id !== id)) return from;
  const isBesideText = (note: Note, one: Block) => {
    const next = note.blocks[indexOf(note, one.id) + 1];
    return textBefore(note, one.id) !== null || (next !== undefined && textBefore(note, next.id) !== null);
  };
  const note = empty.reduce((rest, one) => (isBesideText(rest, one) ? removeBlock(rest, one.id) : rest), from);
  const block = note.blocks[indexOf(note, id)];
  if (!block?.attrsLine) return parseNote(joinNote(note), note);
  if (!block.text.trim()) return parseNote(joinNote(updateBlock(note, id, (b) => ({ ...b, attrsLine: '' }))), note);

  const next = parseNote(joinNote(note), note);
  const { style, raw } = parseTextLine(block.attrsLine);
  const extra = next.blocks.length - note.blocks.length;
  if (extra <= 0 || style === 'headline' || style === 'byline' || (style !== 'body' && readMark(raw) !== null)) return next;

  const first = indexOf(note, id);
  const attrsLine = patchTextLine(block.attrsLine, OWN_LOOK);
  const blocks = next.blocks.map((b, i) =>
    i > first && i <= first + extra && b.kind === 'text' && !b.attrsLine && !getHeadingLevel(b.text) ? { ...b, attrsLine } : b
  );
  return parseNote(joinNote({ ...next, blocks }), next);
}

/** Attributes of a page section as written. Section 0 is the whole note. */
export function pageAttrs(pageLines: string[], section = 0): string {
  return pageLines[section]?.replace(/^\/page\s+/, '') ?? '';
}

export interface Section {
  attrs: string; // Of its /page line
  blocks: Block[];
}

/** The first /page line speaks for the whole note. Each later one starts a section on a new page. */
export function sectionsOf({ blocks, gaps }: Note): Section[] {
  const sections: Section[] = [{ attrs: '', blocks: [] }];
  let isFirst = true;
  gaps.forEach((gap, i) => {
    for (const line of gap.split('\n').filter(isPageLine)) {
      const attrs = pageAttrs([line.trim()]);
      if (isFirst) sections[0].attrs = attrs;
      else sections.push({ attrs, blocks: [] });
      isFirst = false;
    }
    if (blocks[i]) sections[sections.length - 1].blocks.push(blocks[i]);
  });
  return sections;
}

/** The section a block is in, or 0. */
export const sectionOf = (note: Note, id: string): number => Math.max(0, sectionsOf(note).findIndex(({ blocks }) => blocks.some((block) => block.id === id)));
