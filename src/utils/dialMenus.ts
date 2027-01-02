/**
 * What the dial offers for text, as plain data, and what each choice changes. The menus for
 * pictures, shapes and the page are in pictureMenus.
 */

import { angleLabel, angleText, readAngle } from './angles';
import { AttrPatch, attrList, attrMap } from './attrs';
import { ANGLE_KEYS, STYLE_KEYS, STYLE_NAMES, StyleName } from './directives';
import { parseFill } from './fills';
import { getHeadingLevel } from './inlineMarkdown';
import { Block, NoteOp } from './noteModel';
import { ShapeName } from './pictures';
import { WORD_KEYS, plainText, rangeStyle, turnedRange } from './richText';
import { NumberKey, ResolvedText, StyleSheet, TextAlign, TextLook, clampLook } from './styles';

export interface DialItem {
  id: string;
  label: string;
  value?: string; // The current choice, named above the dial
  checked?: boolean; // One of several, and this is the one in use
  stays?: boolean; // A step that is likely to be repeated, so the dial stays open
  live?: boolean; // Circling around the dial changes the value
  options?: DialItem[];
}

export interface DialMenu {
  title: string;
  hub: string;
  spacing?: boolean; // Sliding sideways right after the hold changes the spacing
  items: DialItem[];
}

/** Things a choice can ask for besides changing the note. */
export type DialCommand =
  | 'fill'
  | 'widen'
  | 'narrow'
  | 'inside'
  | 'snap'
  | 'from-phone'
  | 'from-address'
  | 'describe'
  | 'add-picture'
  | 'words'
  | 'layout'
  | 'angle'
  | `add-${ShapeName}`;

export interface DialResult {
  ops?: NoteOp[];
  command?: DialCommand;
  notice?: string; // Said on the page
}

export const STYLE_LABELS: Record<StyleName, string> = {
  headline: 'Headline',
  intro: 'Intro',
  body: 'Body',
  quote: 'Pull quote',
  caption: 'Caption',
  byline: 'Byline',
};

export const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

// ---------------------------------------------------------------------------------------------- Text

export type Scope = 'word' | 'sentence' | 'selection' | 'paragraph' | 'all';

export interface TextChoice {
  block: Block;
  look: ResolvedText;
  sheet: StyleSheet;
  scope: Scope;
  start: number; // Visible characters
  end: number;
  dropCap: boolean; // Whether the block shows one now
}

const isRange = (scope: Scope) => scope === 'word' || scope === 'sentence' || scope === 'selection';
type LookKey = Exclude<keyof TextLook, 'fills'>;
const styleOf = ({ look }: TextChoice): StyleName => look.style ?? 'body';

const HEADING_SIZES = [0, 2, 1.6, 1.3, 1.15, 1, 1];

/** Headings without a style are drawn larger than body text. The dial starts from what is shown. */
function shownLook({ block, look }: TextChoice): ResolvedText {
  const level = look.style ? 0 : getHeadingLevel(block.text);
  if (!level) return look;
  const heading = { size: Math.round(look.size * HEADING_SIZES[level]), weight: 600, lines: 1.25, align: 'left' as const };
  return { ...look, ...Object.fromEntries(Object.entries(heading).filter(([key]) => !look.own.has(key))) };
}

/** The value in use for the chosen words, paragraph or style. */
function currentValue<K extends LookKey>(choice: TextChoice, key: K): TextLook[K] {
  if (choice.scope === 'all') return choice.sheet[styleOf(choice)][key];
  const inherited = shownLook(choice)[key];
  if (!isRange(choice.scope)) return inherited;
  const own = attrMap(rangeStyle(choice.block.text, choice.start, choice.end).attrs).get(key);
  if (own === undefined || own === true) return inherited;
  return (typeof inherited === 'number' ? parseFloat(own) : own) as TextLook[K];
}

/** What the value would be without any change here, so that going back to it leaves no trace. */
function inheritedValue(choice: TextChoice, key: LookKey): string | number | null {
  if (choice.scope === 'all') return null;
  if (isRange(choice.scope)) return shownLook(choice)[key];
  // A title is only on the page with a /text line, so its changes stay written
  if (!choice.look.style && getHeadingLevel(choice.block.text) === 1) return null;
  return shownLook({ ...choice, look: { ...choice.look, ...choice.sheet[styleOf(choice)], own: new Set() } })[key];
}

const PARAGRAPH_KEYS: readonly string[] = ['lines', 'align'];

/** Line spacing and alignment always belong to the whole paragraph. */
const scopeFor = (choice: TextChoice, key: string): TextChoice =>
  PARAGRAPH_KEYS.includes(key) && isRange(choice.scope) ? { ...choice, scope: 'paragraph' } : choice;

function patchLook(choice: TextChoice, patch: AttrPatch): NoteOp {
  const { block, scope, start, end } = choice;
  if (scope === 'all') return { type: 'styleDef', style: styleOf(choice), patch };
  if (scope === 'paragraph') return { type: 'blockAttrs', id: block.id, patch };
  return { type: 'range', id: block.id, start, end, patch: { attrs: patch } };
}

function setLook(choice: TextChoice, key: LookKey, value: string | number): NoteOp {
  const target = scopeFor(choice, key);
  return patchLook(target, { [key]: inheritedValue(target, key) === value ? null : String(value) });
}

export const round = (value: number, digits: number) => Number(value.toFixed(digits));

/** A value after some steps around the dial. */
function stepped(choice: TextChoice, key: NumberKey, steps: number): number {
  const from = currentValue(scopeFor(choice, key), key);
  const step = { size: Math.max(1, Math.round(from * 0.04)), weight: 100, lines: 0.05, letters: 0.01, words: 0.02 }[key];
  return round(clampLook(key, from + steps * step), 2);
}

const LIVE_KEYS: Record<string, NumberKey> = { size: 'size', spacing: 'lines' };

/** Circling on Size or Spacing. */
export function liveText(choice: TextChoice, item: string, steps: number): { value: string; ops: NoteOp[] } {
  const key = LIVE_KEYS[item];
  const value = stepped(choice, key, steps);
  return { value: String(value), ops: [setLook(choice, key, value)] };
}

const SPACING = {
  letters: { label: 'Letters', pixels: 6 },
  words: { label: 'Words', pixels: 5 },
  lines: { label: 'Lines', pixels: 10 },
} as const;
export type SpacingKey = keyof typeof SPACING;

const chosenWords = ({ block, start, end }: TextChoice) => plainText(block.text).slice(start, end);
const isOneWord = (choice: TextChoice) => isRange(choice.scope) && !/\s/.test(chosenWords(choice).trim());

/** What a drag on the selected text changes: sideways the letters of one word or the space between several, up and down the lines. */
export function spacingFor(choice: TextChoice, axis: 'x' | 'y'): SpacingKey | null {
  if (axis === 'y') return isOneWord(choice) ? null : 'lines';
  return isOneWord(choice) ? 'letters' : 'words';
}

/** The spacing after a drag of so many pixels. */
export function dragSpacing(choice: TextChoice, key: SpacingKey, distance: number): { label: string; ops: NoteOp[] } {
  const value = stepped(choice, key, Math.trunc(distance / SPACING[key].pixels));
  return { label: `${SPACING[key].label} · ${value}`, ops: [setLook(choice, key, value)] };
}

const PLACES = ['left', 'center', 'right'] as const;

/** Alignment some steps to the right, or to the left when negative. Justified text starts from the far side. */
export function shiftAlign(choice: TextChoice, steps: number): { align: TextAlign; ops: NoteOp[] } {
  const now = currentValue(scopeFor(choice, 'align'), 'align');
  if (steps === 0) return { align: now, ops: [] };
  const from = now === 'justify' ? (steps > 0 ? 0 : 2) : PLACES.indexOf(now);
  const align = PLACES[Math.min(2, Math.max(0, from + steps))];
  return { align, ops: [setLook(choice, 'align', align)] };
}

/** What turns: the frame with everything in it, or what is in it while the frame stays straight. */
export type AnglePart = 'frame' | 'inside';
export const ANGLE_KEY = { frame: 'turn', inside: 'tilt' } as const;

/** Chosen words have no frame, so for them there is only one angle. */
export const hasAngleParts = (choice: TextChoice): boolean => !isRange(choice.scope);

export function textAngle(choice: TextChoice, part: AnglePart): number {
  if (!isRange(choice.scope)) return choice.look[ANGLE_KEY[part]];
  const { start, end } = turnedRange(choice.block.text, choice.start, choice.end);
  return readAngle(attrMap(rangeStyle(choice.block.text, start, end).attrs).get('turn'));
}

/** Turns the chosen words, or the paragraph. Words that were turned together stay together. */
export function turnText(choice: TextChoice, part: AnglePart, degrees: number): NoteOp {
  const { block, start, end } = choice;
  if (!isRange(choice.scope)) return { type: 'blockAttrs', id: block.id, patch: { [ANGLE_KEY[part]]: angleText(degrees) } };
  return { type: 'range', id: block.id, ...turnedRange(block.text, start, end), patch: { attrs: { turn: angleText(degrees) } } };
}

/** The layers in the letters, bottom first. Without any, it is the plain color. */
export function textFills(choice: TextChoice): string[] {
  const look = choice.scope === 'all' ? choice.sheet[styleOf(choice)] : choice.look;
  const inherited = look.fills.length ? look.fills : [look.color];
  if (!isRange(choice.scope)) return inherited;
  const own = rangeStyle(choice.block.text, choice.start, choice.end).attrs;
  const [fills, color] = [attrList(own, 'fill'), attrList(own, 'color')];
  return fills.length ? fills : color.length ? color : inherited;
}

/** A single plain color stays the short `color:`. Anything more is written as layers. */
export function setTextFills(choice: TextChoice, values: string[]): NoteOp {
  const only = values.length === 1 ? parseFill(values[0]) : null;
  if (only?.kind !== 'color' || only.opacity < 100) return patchLook(choice, { color: null, fill: values });
  const above = isRange(choice.scope) ? choice.look : choice.sheet[styleOf(choice)];
  const isInherited = choice.scope !== 'all' && !above.fills.length && above.color === only.color;
  return patchLook(choice, { color: isInherited ? null : only.color, fill: null });
}

/** The layers in a word or two, for the label on the dial. */
export function fillLabel(values: string[]): string {
  if (values.length !== 1) return values.length ? `${values.length} layers` : 'None';
  const fill = parseFill(values[0]);
  return capital(fill.kind === 'color' ? fill.color : fill.kind === 'texture' ? fill.texture : fill.kind);
}

export const none = (keys: Iterable<string>): AttrPatch => Object.fromEntries([...keys].map((key) => [key, null]));

function visibleLength(block: Block): number {
  return plainText(block.text).length;
}

/** Bold and italic are marks in the text, so for a paragraph they go around all of it. */
function markRange(choice: TextChoice): { start: number; end: number } {
  return isRange(choice.scope) ? choice : { start: 0, end: visibleLength(choice.block) };
}

function clearText(choice: TextChoice): NoteOp[] {
  const { block, scope } = choice;
  const words: NoteOp = { type: 'range', id: block.id, ...pick(markRange(choice)), patch: { bold: false, italic: false, attrs: none(WORD_KEYS) } };
  if (scope === 'all') return [patchLook(choice, none(STYLE_KEYS))];
  if (scope === 'paragraph') return [words, patchLook(choice, none([...STYLE_KEYS, ...ANGLE_KEYS, 'dropcap']))];
  return [words];
}

const pick = ({ start, end }: { start: number; end: number }) => ({ start, end });

function toggleMark(choice: TextChoice, mark: 'bold' | 'italic'): NoteOp {
  if (choice.scope === 'all' && mark === 'bold') {
    return setLook(choice, 'weight', choice.sheet[styleOf(choice)].weight >= 600 ? 400 : 700);
  }
  const { start, end } = markRange(choice);
  const isOn = rangeStyle(choice.block.text, start, end)[mark];
  return { type: 'range', id: choice.block.id, start, end, patch: { [mark]: !isOn } };
}

export function scopeLabel(choice: TextChoice): string {
  return choice.scope === 'all' ? `All ${STYLE_LABELS[styleOf(choice)]}` : capital(choice.scope);
}

/** One word has no space between words, so it can offer Reset instead. */
function spacingOptions(choice: TextChoice): DialItem[] {
  const steps = (id: 'lines' | 'letters' | 'words', way: 'wider' | 'closer') => ({ id: `${id}-${way}`, label: `${SPACING[id].label} ${way}`, stays: true });
  const reset = { id: 'reset', label: 'Reset', stays: true };
  return isOneWord(choice)
    ? [steps('lines', 'wider'), steps('letters', 'wider'), reset, steps('letters', 'closer'), steps('lines', 'closer')]
    : [steps('lines', 'wider'), steps('words', 'wider'), steps('letters', 'wider'), steps('letters', 'closer'), steps('words', 'closer'), steps('lines', 'closer')];
}

export function textMenu(choice: TextChoice): DialMenu {
  const { look, block } = choice;
  const range = markRange(choice);
  const marks = rangeStyle(block.text, range.start, range.end);
  const align = currentValue(scopeFor(choice, 'align'), 'align');
  const isHeading = !look.style && getHeadingLevel(block.text) > 0;
  const aligns: TextAlign[] = ['left', 'center', 'right', 'justify'];
  const words = chosenWords(choice);
  // On the style in use, the choice is all of its text
  const styleLabel = (name: StyleName) => (!isHeading && choice.scope !== 'all' && name === styleOf(choice) ? `All ${STYLE_LABELS[name]}` : STYLE_LABELS[name]);

  return {
    title: isRange(choice.scope) ? `“${words.length > 24 ? `${words.slice(0, 22)}…` : words}”` : scopeLabel(choice),
    hub: scopeLabel(choice),
    spacing: true,
    items: [
      {
        id: 'style',
        label: 'Style',
        value: isHeading ? 'Heading' : STYLE_LABELS[styleOf(choice)],
        options: STYLE_NAMES.map((name) => ({ id: name, label: styleLabel(name), checked: !isHeading && name === styleOf(choice) })),
      },
      {
        id: 'size',
        label: 'Size',
        value: String(round(currentValue(choice, 'size'), 1)),
        live: true,
        options: [
          { id: 'bigger', label: 'Bigger', stays: true },
          { id: 'bolder', label: 'Bolder', stays: true },
          { id: 'reset', label: 'Reset', stays: true },
          { id: 'lighter', label: 'Lighter', stays: true },
          { id: 'smaller', label: 'Smaller', stays: true },
        ],
      },
      {
        id: 'spacing',
        label: 'Spacing',
        value: String(round(currentValue(scopeFor(choice, 'lines'), 'lines'), 2)),
        live: true,
        options: spacingOptions(choice),
      },
      {
        id: 'align',
        label: 'Align',
        value: capital(align),
        options: [
          ...aligns.map((name): DialItem => ({ id: name, label: capital(name), checked: name === align })),
          ...(choice.scope === 'all' ? [] : [{ id: 'angle', label: 'Angle', value: angleLabel(textAngle(choice, 'frame')) }]),
        ],
      },
      {
        id: 'fill',
        label: 'Fill',
        value: fillLabel(textFills(choice)),
      },
      {
        id: 'effects',
        label: 'Effects',
        options: [
          { id: 'bold', label: 'Bold', checked: marks.bold },
          { id: 'italic', label: 'Italic', checked: marks.italic },
          { id: 'dropcap', label: 'Drop cap', checked: choice.dropCap },
          { id: 'clear', label: 'Clear' },
        ],
      },
    ],
  };
}

export function pickText(choice: TextChoice, item: string, option: string): DialResult {
  const { block } = choice;
  const step = (key: NumberKey, steps: number) => ({ ops: [setLook(choice, key, stepped(choice, key, steps))] });
  switch (`${item}/${option}`) {
    case 'size/bigger':
      return step('size', 1);
    case 'size/smaller':
      return step('size', -1);
    case 'size/bolder':
      return step('weight', 1);
    case 'size/lighter':
      return step('weight', -1);
    case 'size/reset':
      return { ops: [patchLook(choice, none(['size', 'weight']))] };
    case 'spacing/lines-wider':
      return step('lines', 1);
    case 'spacing/lines-closer':
      return step('lines', -1);
    case 'spacing/letters-wider':
      return step('letters', 1);
    case 'spacing/letters-closer':
      return step('letters', -1);
    case 'spacing/words-wider':
      return step('words', 2);
    case 'spacing/words-closer':
      return step('words', -2);
    case 'spacing/reset':
      return { ops: [patchLook(choice, none(['letters'])), patchLook(scopeFor(choice, 'lines'), none(['lines']))] };
    case 'effects/bold':
    case 'effects/italic':
      return { ops: [toggleMark(choice, option as 'bold' | 'italic')] };
    case 'effects/dropcap': {
      // The first body paragraph has a drop cap unless told otherwise
      const patch = { dropcap: choice.dropCap ? (choice.look.dropCap ? null : 'off') : choice.look.dropCap === false ? null : true } as const;
      return { ops: [{ type: 'blockAttrs', id: block.id, patch }] };
    }
    case 'align/angle':
      return { command: 'angle' };
    case 'effects/clear':
      return { ops: clearText(choice) };
  }
  if (item === 'fill') return { command: 'fill' };
  if (item === 'style') {
    const isHeading = !choice.look.style && getHeadingLevel(block.text) > 0;
    if (!isHeading && option === styleOf(choice)) return { command: choice.scope === 'all' ? 'narrow' : 'widen' };
    // A style brings its whole look, so changes made over the old one go
    return { ops: [{ type: 'blockAttrs', id: block.id, patch: none(STYLE_KEYS), style: option as StyleName }] };
  }
  return { ops: [setLook(choice, 'align', option)] };
}
