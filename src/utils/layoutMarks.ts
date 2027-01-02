/**
 * What a layout wrote, so that another one can take back exactly that. Every line a layout changes gets
 * `by:layout.<note>.<sums>`, with a short sum of each attribute it set or removed, and `was:<attributes>` with what
 * stood there before. An attribute that no longer fits its sum was changed by the person since, on the
 * page or in Raw Edit, and is kept.
 */

import { AttrPatch, attrMap, parseAttrs, patchAttrs } from './attrs';
import { MARK_KEYS, STYLE_NAMES, isPageLine, isTextLine, pictureAttrs, writePictureAttrs } from './directives';

export type MarkedKind = 'text' | 'page' | 'picture';

export interface Mark {
  note: string; // Words of the layout itself, such as the part that a page has in it
  sums: Map<string, string>;
  was: string | null; // null: there were no attributes at all
}

/** These say one thing together: where a picture is. */
const PLACE = ['page', 'row', 'col', 'span', 'rows', 'down'];
const NO_MARK: AttrPatch = Object.fromEntries(MARK_KEYS.map((key) => [key, null]));
const NAME = 'layout';
const NAME_LENGTH = 2;
const SUM_LENGTH = 5;

/** A short sum of some text, in small letters and digits. */
export function shortSum(text: string, length: number): string {
  let sum = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) sum = Math.imul(sum ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return ((sum ^ (sum >>> 15)) >>> 0).toString(36).padStart(7, '0').slice(-length);
}

const sumOf = (unit: string, value: string | undefined) => shortSum(unit, NAME_LENGTH) + shortSum(`${unit}/${value ?? 'none'}`, SUM_LENGTH - NAME_LENGTH);

const unitOf = (key: string, kind: MarkedKind): string =>
  kind === 'text' && (STYLE_NAMES as readonly string[]).includes(key) ? 'style' : kind === 'picture' && PLACE.includes(key) ? 'place' : key;

/** What some attributes say, by the thing they say it about. */
function unitsOf(raw: string, kind: MarkedKind): Map<string, string> {
  const units = new Map<string, string[]>();
  for (const { key, value } of parseAttrs(raw)) {
    if ((MARK_KEYS as readonly string[]).includes(key)) continue;
    const unit = unitOf(key, kind);
    units.set(unit, [...(units.get(unit) ?? []), value === true ? key : `${key}:${value}`]);
  }
  return new Map([...units].map(([unit, values]) => [unit, (unit === 'place' ? values.sort() : values).join(', ')]));
}

// Commas and brackets are encoded where attributes are written. Spaces at the ends would be cut there
const encodeWas = (raw: string) => raw.replace(/%/g, '%25').replace(/^\s+|\s+$/g, (space) => [...space].map((c) => (c === '\t' ? '%09' : '%20')).join(''));
const decodeWas = (value: string) => value.replace(/%(25|20|09)/g, (_, code) => String.fromCharCode(parseInt(code, 16)));

export function readMark(raw: string): Mark | null {
  const attrs = attrMap(raw);
  const [, note, sums] = String(attrs.get('by') ?? '').match(new RegExp(`^${NAME}\\.([^.]*)\\.([a-z0-9]*)$`)) ?? [];
  if (sums === undefined) return null;
  const was = attrs.get('was');
  return {
    note,
    sums: new Map((sums.match(new RegExp(`.{${SUM_LENGTH}}`, 'g')) ?? []).map((sum) => [sum.slice(0, NAME_LENGTH), sum.slice(NAME_LENGTH)])),
    was: was === undefined ? null : was === true ? '' : decodeWas(was),
  };
}

/** Attributes without a mark. */
export const unmarked = (raw: string): string => patchAttrs(raw, NO_MARK);

/** The attributes that a layout wrote in place of others, with its mark. */
export function markAttrs(before: string | null, after: string, kind: MarkedKind, note = ''): string {
  const [old, now] = [unitsOf(before ?? '', kind), unitsOf(after, kind)];
  const changed = [...new Set([...old.keys(), ...now.keys()])].filter((unit) => old.get(unit) !== now.get(unit));
  if (changed.length === 0 && !note) return after;
  const sums = changed.map((unit) => sumOf(unit, now.get(unit))).join('');
  return patchAttrs(unmarked(after), { by: `${NAME}.${note}.${sums}`, was: before === null ? null : encodeWas(before) || true });
}

/** Whether an attribute still stands as a layout wrote it. */
export function isMarked(raw: string, key: string, kind: MarkedKind): boolean {
  const unit = unitOf(key, kind);
  const now = unitsOf(raw, kind).get(unit);
  return now !== undefined && isAsWritten(readMark(raw), unit, now);
}

/** Whether a layout wrote an attribute that the person took out since. */
export function isTakenOut(raw: string, key: string, kind: MarkedKind): boolean {
  const unit = unitOf(key, kind);
  const [sum, none] = [readMark(raw)?.sums.get(shortSum(unit, NAME_LENGTH)), sumOf(unit, undefined).slice(NAME_LENGTH)];
  return sum !== undefined && sum !== none && !unitsOf(raw, kind).has(unit);
}

const isAsWritten = (mark: Mark | null, unit: string, value: string | undefined) => {
  const sum = sumOf(unit, value);
  return mark?.sums.get(sum.slice(0, NAME_LENGTH)) === sum.slice(NAME_LENGTH);
};

/**
 * The attributes that stood there before a layout, with what the person changed since. null when there
 * were none. Without a mark, nothing changes.
 */
export function takeBackAttrs(raw: string, kind: MarkedKind): { raw: string | null; isChanged: boolean } {
  const mark = readMark(raw);
  if (!mark) return { raw, isChanged: false };
  const before = mark.was ?? '';
  const [old, now] = [unitsOf(before, kind), unitsOf(raw, kind)];
  const changed = [...new Set([...now.keys(), ...old.keys()])].filter((unit) => old.get(unit) !== now.get(unit) && !isAsWritten(mark, unit, now.get(unit)));
  if (changed.length === 0) return { raw: mark.was, isChanged: false };

  const patch: AttrPatch = {};
  for (const unit of changed) {
    const keys = [...parseAttrs(before), ...parseAttrs(raw)].map(({ key }) => key).filter((key) => unitOf(key, kind) === unit);
    for (const key of keys) {
      const values = parseAttrs(raw).flatMap((attr) => (attr.key === key ? [attr.value] : []));
      patch[key] = values.length === 0 ? null : values.length === 1 ? values[0] : values.map(String);
    }
  }
  const style = kind === 'text' ? STYLE_NAMES.find((name) => patch[name]) : undefined;
  if (style) delete patch[style];
  const next = patchAttrs(before, patch);
  const all = style ? [style, next].filter(Boolean).join(', ') : next;
  return { raw: all && kind === 'picture' && mark.was === null ? ` ${all}` : all || null, isChanged: true };
}

/** The same without a mark, but with a `by` or `was` of the person whose place it took. */
function withoutMark(raw: string): string {
  const before = parseAttrs(readMark(raw)?.was ?? '');
  const patch: AttrPatch = {};
  for (const key of MARK_KEYS) {
    const values = before.flatMap((attr) => (attr.key === key ? [attr.value] : []));
    if (values.length > 0) patch[key] = values.length === 1 ? values[0] : values.map(String);
  }
  return patchAttrs(unmarked(raw), patch);
}

/** A note for other apps: the same to the letter, but without what layouts noted for each other. */
export function withoutMarks(raw: string): string {
  const clean = (line: string) => {
    const attrs = pictureAttrs(line);
    if (attrs !== null) return readMark(attrs) ? writePictureAttrs(line, withoutMark(attrs) || null) : line;
    if (!isTextLine(line) && !isPageLine(line)) return line;
    const [, head, own, end] = line.match(/^(\s*\/\w+[ \t]+)(.*?)(\s*)$/)!;
    return readMark(own) ? head + withoutMark(own) + end : line;
  };
  return raw.split('\n').map(clean).join('\n');
}
