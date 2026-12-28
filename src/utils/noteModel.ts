/**
 * A note as a list of blocks with stable ids, on top of the paragraph split in markdownParser.
 * Ids live in memory only. Joining a note always returns its exact source.
 */

import { AttrPatch, attrMap, patchAttrs } from './attrs';
import {
  StyleName,
  isPageLine,
  isTextLine,
  parsePictureLine,
  parseStyleLine,
  parseTextLine,
  patchPictureLine,
  patchTextLine,
} from './directives';
import { getHeadingLevel } from './inlineMarkdown';
import { parseMoteMarkdown, splitProseSource } from './markdownParser';
import { RangePatch, patchRange } from './richText';

export interface Block {
  id: string;
  kind: 'text' | 'picture';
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
  | { type: 'insert'; beforeId: string | null; source: string }
  | { type: 'move'; id: string; beforeId: string | null }
  | { type: 'remove'; id: string };

let idCount = 0;
const newId = () => `b${++idCount}`;

export const blockSource = (block: Block) => block.attrsLine + block.text;

export function joinNote({ blocks, gaps }: Note): string {
  return gaps[0] + blocks.map((block, i) => blockSource(block) + gaps[i + 1]).join('');
}

function splitNote(raw: string): Note {
  const { gaps, paragraphs } = splitProseSource(raw, parseMoteMarkdown(raw).proseLineNumbers);
  const blocks = paragraphs.map((text, i): Block => {
    const isPicture = parsePictureLine(text) !== null;
    const attrsLine = isPicture ? '' : takeTextLine(gaps[i]);
    gaps[i] = gaps[i].slice(0, gaps[i].length - attrsLine.length);
    return { id: '', kind: isPicture ? 'picture' : 'text', attrsLine, text };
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

const indexOf = (note: Note, id: string) => note.blocks.findIndex((block) => block.id === id);

function updateBlock(note: Note, id: string, update: (block: Block) => Block): Note {
  return { ...note, blocks: note.blocks.map((block) => (block.id === id ? update(block) : block)) };
}

function patchBlock(note: Note, id: string, patch: AttrPatch, style?: StyleName): Note {
  const changed = updateBlock(note, id, (block) => {
    if (block.kind === 'picture') return { ...block, text: patchPictureLine(block.text, patch) };
    let attrsLine = patchTextLine(block.attrsLine, patch, style);
    const look = parseTextLine(attrsLine);
    // "/text body" alone says nothing, except above a heading
    if (look.style === 'body' && look.attrs.size === 1 && !getHeadingLevel(block.text)) attrsLine = '';
    return { ...block, attrsLine };
  });
  // The /text line may have been all that kept this paragraph apart from the one above
  if (splitNote(joinNote(changed)).blocks.length === note.blocks.length) return changed;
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

function insertBlocks(note: Note, beforeId: string | null, source: string): Note {
  const index = beforeId === null ? note.blocks.length : indexOf(note, beforeId);
  if (index === -1) return note;
  const above = joinNote({ blocks: note.blocks.slice(0, index), gaps: note.gaps.slice(0, index + 1) });
  const below = joinNote({ blocks: note.blocks.slice(index), gaps: ['', ...note.gaps.slice(index + 1)] });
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

function moveBlock(note: Note, id: string, beforeId: string | null): Note {
  const index = indexOf(note, id);
  if (index === -1 || id === beforeId) return note;
  if ((note.blocks[index + 1]?.id ?? null) === beforeId) return note; // Already there
  const without = removeBlock(note, id);
  const moved = insertBlocks(without, beforeId, blockSource(note.blocks[index]));
  if (moved.blocks.length !== note.blocks.length) return note;

  // Everything but the moved block keeps its order, so every id is known
  const at = beforeId === null ? without.blocks.length : indexOf(without, beforeId);
  const ids = without.blocks.map((block) => block.id);
  ids.splice(at, 0, id);
  return { ...moved, blocks: moved.blocks.map((block, i) => ({ ...block, id: ids[i] })) };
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
      return patchLayout(note, findLines(note, isPageLine)[op.section], '/page', op.patch);
    case 'insert':
      return insertBlocks(note, op.beforeId, op.source);
    case 'move':
      return moveBlock(note, op.id, op.beforeId);
    case 'remove':
      return removeBlock(note, op.id);
  }
}

/**
 * Reads the note again after typing in one block. If that made several paragraphs, the new ones take
 * over its look, except that a headline or byline is followed by plain text.
 */
export function settleNote(note: Note, id: string): Note {
  const block = note.blocks[indexOf(note, id)];
  if (!block?.attrsLine) return parseNote(joinNote(note), note);
  if (!block.text.trim()) return parseNote(joinNote(updateBlock(note, id, (b) => ({ ...b, attrsLine: '' }))), note);

  const next = parseNote(joinNote(note), note);
  const { style } = parseTextLine(block.attrsLine);
  const extra = next.blocks.length - note.blocks.length;
  if (extra <= 0 || style === 'headline' || style === 'byline') return next;

  const first = indexOf(note, id);
  const attrsLine = patchTextLine(block.attrsLine, { dropcap: null }); // A drop cap starts one paragraph only
  const blocks = next.blocks.map((b, i) =>
    i > first && i <= first + extra && b.kind === 'text' && !b.attrsLine && !getHeadingLevel(b.text) ? { ...b, attrsLine } : b
  );
  return parseNote(joinNote({ ...next, blocks }), next);
}

/** Attributes of a page section, merged over nothing: section 0 is the whole note. */
export function pageAttrs(pageLines: string[], section = 0): Map<string, string | true> {
  return attrMap(pageLines[section]?.replace(/^\/page\s+/, '') ?? '');
}
