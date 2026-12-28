/**
 * The one attribute grammar of Mote, shared by pictures, /text, /style, /page and styled words:
 * comma-separated `name` or `key:value`. Unknown attributes are kept byte for byte.
 */

export interface Attr {
  key: string;
  value: string | true;
  raw: string;
}

/** A value sets the attribute, true writes the bare name, null removes it. */
export type AttrPatch = Record<string, string | true | null>;

const encodeValue = (value: string) => value.replace(/[\r\n]+/g, ' ').replace(/,/g, '%2C').replace(/\]/g, '%5D');
const decodeValue = (value: string) => value.replace(/%2C/gi, ',').replace(/%5D/gi, ']');

export function parseAttrs(raw: string): Attr[] {
  return raw
    .split(',')
    .filter((part) => part.trim())
    .map((part) => {
      const colon = part.indexOf(':');
      if (colon === -1) return { key: part.trim().toLowerCase(), value: true, raw: part };
      return { key: part.slice(0, colon).trim().toLowerCase(), value: decodeValue(part.slice(colon + 1).trim()), raw: part };
    });
}

/** Attributes as a lookup. When a key is repeated, the last one counts. */
export function attrMap(raw: string): Map<string, string | true> {
  return new Map(parseAttrs(raw).map(({ key, value }) => [key, value]));
}

export function writeAttr(key: string, value: string | true): string {
  return value === true ? key : `${key}:${encodeValue(value)}`;
}

/** Rewrites only the attributes named in the patch. Every other part keeps its exact text. */
export function patchAttrs(raw: string, patch: AttrPatch): string {
  const lead = raw.match(/^\s*/)![0];
  const trail = raw.trim() ? raw.match(/\s*$/)![0] : '';
  const pending = new Map(Object.entries(patch));
  const parts: string[] = [];

  for (const attr of parseAttrs(raw)) {
    if (!(attr.key in patch)) {
      parts.push(attr.raw);
      continue;
    }
    const value = pending.get(attr.key);
    pending.delete(attr.key);
    if (value === undefined || value === null) continue; // Removed, or a repeat of one already written
    const [before, after] = [attr.raw.match(/^\s*/)![0], attr.raw.match(/\s*$/)![0]];
    parts.push(before + writeAttr(attr.key, value) + after);
  }
  for (const [key, value] of pending) {
    if (value !== null) parts.push(`${parts.length ? ' ' : ''}${writeAttr(key, value)}`);
  }

  const joined = parts.join(',').trim();
  return joined ? lead + joined + trail : '';
}

const ATTR_SHAPE = /^\s*[a-z][\w-]*(:\s*\S.*)?\s*$/i;

/** True when every part reads as an attribute and at least one is known. Anything else is prose. */
export function isAttrList(raw: string, known: ReadonlySet<string>): boolean {
  const parts = raw.split(',');
  return parts.every((part) => ATTR_SHAPE.test(part)) && parseAttrs(raw).some(({ key }) => known.has(key));
}
