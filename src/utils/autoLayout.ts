/**
 * Notes that arrange themselves. `auto` on the first /page line turns it on: after every change, each part
 * of the note gets the layout that fits what is in it. The rules are in `chooseLook`, the drawing in layouts.
 *
 * What a person arranges stays. That piece gets `keep`, and its pages keep the layout they have (`held`), so
 * that nothing else jumps. To stop a whole page instead, `autoArrange` only has to skip sections with `held`.
 */

import { attrMap } from './attrs';
import { Note, NoteOp, applyOp, joinNote, parseNote, sectionOf, sectionsOf } from './noteModel';
import {
  DECK_MAX,
  HEADLINE_MAX,
  LAYOUTS,
  LayoutName,
  Shapes,
  applyLayout,
  canBeCaption,
  hiddenTitle,
  isAddedPage,
  isByline,
  isHeading,
  isKept,
  isMarkedUp,
  isPhoto,
  isPlain,
  isQuoted,
  isShort,
  isSource,
  isText,
  isWaiting,
  layoutHead,
  layoutOf,
  styleOf,
  takeBack,
  takeInBackdrop,
  wordsOf,
} from './layouts';

/** Characters that make text long: two columns without a picture, and more than goes with one picture. */
const LONG_TEXT = 450;

export const isAutoOn = (attrs: string): boolean => ![undefined, 'off'].includes(attrMap(attrs).get('auto') as string | undefined);
/** Turned on at some time. What a person arranges is noted from then on, also while it is off. */
const hasAuto = (note: Note) => attrMap(sectionsOf(note)[0].attrs).has('auto');

const named = (attrs: string, key: 'look' | 'held') => LAYOUTS.find(({ id }) => id === attrMap(attrs).get(key))?.id ?? null;
export const lookOf = (attrs: string): LayoutName | null => named(attrs, 'look');

/** The layout for a section without any, or null for a plain page. */
export function chooseLook(note: Note, section: number): LayoutName | null {
  const { attrs, blocks } = sectionsOf(note)[section];
  const chosen = named(attrs, 'look') ?? named(attrs, 'held');
  if (chosen) return chosen;

  const hasBackdrop = takeInBackdrop(note, section) !== note;
  const photos = blocks.filter(isPhoto).length + (hasBackdrop ? 1 : 0);
  const isCaption = (i: number) => i > 0 && isPhoto(blocks[i - 1]) && canBeCaption(blocks[i], 90);
  const texts = blocks.filter((block, i) => isText(block) && !isWaiting(block) && !isCaption(i));

  const [first] = texts;
  const isFirstTitle = first !== undefined && (styleOf(first) === 'headline' || isHeading(first) || (section === 0 && isPlain(first) && isShort(first, HEADLINE_MAX) && !isQuoted(first) && !isMarkedUp(first) && !isByline(first)));
  const hasTitle = isFirstTitle || (section === 0 && hiddenTitle(note) !== null);
  const rest = texts.slice(isFirstTitle ? 1 : 0).filter((block, i) => i > 0 || !isByline(block));
  const length = rest.reduce((sum, block) => sum + wordsOf(block).length, 0);

  const isQuote = (block: (typeof rest)[number]) => isQuoted(block) || styleOf(block) === 'quote';
  if (photos < 2 && rest.filter(isQuote).length === 1 && rest.every((block) => isQuote(block) || isSource(block))) return 'quote';
  if (photos === 0) return length >= LONG_TEXT ? 'story' : null;
  if (photos === 1 && hasTitle && rest.length < 2 && length < DECK_MAX && !rest.some(isMarkedUp)) return 'cover';
  if (length <= LONG_TEXT * photos) return 'essay';
  const firstPhoto = blocks.findIndex(isPhoto);
  return hasBackdrop || blocks.indexOf(rest[0]) > firstPhoto ? 'opener' : 'story';
}

/** Arranges the whole note. Doing it again changes nothing. */
export function autoArrange(from: Note, shapes: Shapes = {}): Note {
  let note = from;
  if (!note.blocks.some((block) => isPhoto(block) && isKept(block))) {
    // Nothing is held anymore, and pages that were only kept apart for a picture go back to the others
    for (let section = sectionsOf(note).length - 1; section >= 0; section--) {
      const attrs = attrMap(sectionsOf(note)[section].attrs);
      if (attrs.has('split') && !attrs.has('keep') && !attrs.has('look')) note = applyOp(note, { type: 'joinSection', section });
      else if (attrs.has('held')) note = applyOp(note, { type: 'pageAttrs', section, patch: { held: null, split: null } });
    }
    note = parseNote(joinNote(note), note);
  }
  for (let at = 0; at < sectionsOf(note).length; at++) {
    // The pages before a quote go with it
    const from = isAddedPage(note, at + 1, 'quote') ? at + 1 : at;
    const clean = takeBack(note, from);
    const look = chooseLook(clean.note, clean.section);
    const laid = look ? applyLayout(note, from, look, shapes, true) : clean;
    note = laid.note;
    at = laid.section;
    while (isAddedPage(note, at + 1, 'page') || isAddedPage(note, at + 1, 'after')) at++;
  }
  return parseNote(joinNote(note), note);
}

const PLACING = ['page', 'row', 'col', 'span', 'rows', 'down', 'wrap', 'bleed', 'turn', 'under', 'over', 'fit', 'round', 'line', 'snap'];
/** Without the mark of a layout, what stands there is the person's own. */
const KEEP = { keep: true, by: null, was: null } as const;

/** Changes that a person makes by hand, with a note on each piece that it stays like this from now on. */
export function keepChanges(note: Note, ops: NoteOp[]): NoteOp[] {
  if (!hasAuto(note)) return ops;
  return ops.flatMap((op): NoteOp[] => {
    if (op.type === 'pageAttrs') return 'columns' in op.patch || 'fill' in op.patch ? [{ ...op, patch: { ...op.patch, keep: true } }] : [op];
    if (op.type !== 'blockAttrs' || 'keep' in op.patch) return [op];
    const block = note.blocks.find(({ id }) => id === op.id);
    if (block?.kind === 'text') {
      // Any other style counts for the layout as it is, and the layout may still size it
      if (op.style === 'body' || 'dropcap' in op.patch) return [{ ...op, patch: { ...op.patch, ...KEEP } }];
      return op.style ? [{ ...op, patch: { ...op.patch, keep: null } }] : [op];
    }
    if (!block || !isPhoto(block) || !PLACING.some((key) => key in op.patch)) return [op];
    // A drag may take it to another page, and that is the one to hold
    const move = ops.find((other) => other.type === 'move' && other.id === op.id);
    const section = move?.type !== 'move' ? sectionOf(note, op.id) : (move.section ?? (move.beforeId ? sectionOf(note, move.beforeId) : sectionsOf(note).length - 1));
    const sections = sectionsOf(note);
    const isAdded = (at: number) => isAddedPage(note, at, 'page') || isAddedPage(note, at, 'after');
    const held = [...new Set([section, layoutHead(note, section)])].flatMap((at): NoteOp[] => {
      const layout = layoutOf(sections[at].attrs);
      return layout ? [{ type: 'pageAttrs', section: at, patch: { held: layout, ...(isAdded(at) ? { split: true } : {}) } }] : [];
    });
    return [...held, { ...op, patch: { ...op.patch, ...KEEP } }];
  });
}

/** Turns it on or off. Off leaves everything as it stands. */
export const switchAuto = (isOn: boolean): NoteOp => ({ type: 'pageAttrs', section: 0, patch: isOn ? { auto: true, fixed: true } : { auto: 'off' } });

/** The person's choice of a layout for a section, or null to leave it to the rules again. */
export const chooseFor = (note: Note, section: number, look: LayoutName | null): NoteOp => ({ type: 'pageAttrs', section: layoutHead(note, section), patch: { look, held: null } });
