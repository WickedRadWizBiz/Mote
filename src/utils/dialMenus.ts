/**
 * What the dial offers for text, pictures and the page, as plain data, and what each choice changes.
 */

import { AttrPatch } from './attrs';
import { STYLE_KEYS, STYLE_NAMES, StyleName } from './directives';
import { getHeadingLevel } from './inlineMarkdown';
import { Block, NoteOp } from './noteModel';
import { COLUMNS, Grid, Place, ROW, placeFor, rectFor } from './pageGrid';
import { Picture } from './pictures';
import { WORD_KEYS, plainText, rangeStyle } from './richText';
import { NumberKey, ResolvedText, SWATCHES, StyleSheet, SwatchName, TextAlign, TextLook, clampLook } from './styles';

export interface DialItem {
  id: string;
  label: string;
  value?: string; // The current choice, named above the dial
  checked?: boolean; // One of several, and this is the one in use
  swatch?: SwatchName;
  stays?: boolean; // A step that is likely to be repeated, so the dial stays open
  live?: boolean; // Circling around the dial changes the value
  options?: DialItem[];
}

export interface DialMenu {
  title: string;
  hub: string;
  scoped?: boolean; // Tapping the hub widens what is changed
  items: DialItem[];
}

/** Things a choice can ask for besides changing the note. */
export type DialCommand = 'fill' | 'move-inside' | 'from-phone' | 'from-address' | 'describe' | 'add-picture';

export interface DialResult {
  ops?: NoteOp[];
  command?: DialCommand;
}

export const STYLE_LABELS: Record<StyleName, string> = {
  headline: 'Headline',
  intro: 'Intro',
  body: 'Body',
  quote: 'Pull quote',
  caption: 'Caption',
  byline: 'Byline',
};

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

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
function currentValue<K extends keyof TextLook>(choice: TextChoice, key: K): TextLook[K] {
  if (choice.scope === 'all') return choice.sheet[styleOf(choice)][key];
  const inherited = shownLook(choice)[key];
  if (!isRange(choice.scope)) return inherited;
  const own = rangeStyle(choice.block.text, choice.start, choice.end).attrs.get(key);
  if (own === undefined || own === true) return inherited;
  return (typeof inherited === 'number' ? parseFloat(own) : own) as TextLook[K];
}

/** What the value would be without any change here, so that going back to it leaves no trace. */
function inheritedValue(choice: TextChoice, key: keyof TextLook): string | number | null {
  if (choice.scope === 'all') return null;
  if (isRange(choice.scope)) return shownLook(choice)[key];
  return choice.look.style || !getHeadingLevel(choice.block.text) ? choice.sheet[styleOf(choice)][key] : null;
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

function setLook(choice: TextChoice, key: keyof TextLook, value: string | number): NoteOp {
  const target = scopeFor(choice, key);
  return patchLook(target, { [key]: inheritedValue(target, key) === value ? null : String(value) });
}

const round = (value: number, digits: number) => Number(value.toFixed(digits));

/** A value after some steps around the dial. */
function stepped(choice: TextChoice, key: NumberKey, steps: number): number {
  const from = currentValue(scopeFor(choice, key), key);
  const step = { size: Math.max(1, Math.round(from * 0.04)), weight: 100, lines: 0.05, letters: 0.01 }[key];
  return round(clampLook(key, from + steps * step), 2);
}

const LIVE_KEYS: Record<string, NumberKey> = { size: 'size', spacing: 'lines' };

/** Circling on Size or Spacing. */
export function liveText(choice: TextChoice, item: string, steps: number): { value: string; ops: NoteOp[] } {
  const key = LIVE_KEYS[item];
  const value = stepped(choice, key, steps);
  return { value: String(value), ops: [setLook(choice, key, value)] };
}

const none = (keys: Iterable<string>): AttrPatch => Object.fromEntries([...keys].map((key) => [key, null]));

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
  if (scope === 'paragraph') return [words, patchLook(choice, none([...STYLE_KEYS, 'fill', 'dropcap']))];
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

export function textMenu(choice: TextChoice): DialMenu {
  const { look, block } = choice;
  const range = markRange(choice);
  const marks = rangeStyle(block.text, range.start, range.end);
  const align = currentValue(scopeFor(choice, 'align'), 'align');
  const color = currentValue(choice, 'color');
  const hasFill = isRange(choice.scope) ? marks.attrs.has('fill') : look.fill !== null;
  const isHeading = !look.style && getHeadingLevel(block.text) > 0;
  const aligns: TextAlign[] = ['left', 'center', 'right', 'justify'];
  const words = plainText(block.text).slice(choice.start, choice.end);

  return {
    title: isRange(choice.scope) ? `“${words.length > 24 ? `${words.slice(0, 22)}…` : words}”` : scopeLabel(choice),
    hub: scopeLabel(choice),
    scoped: true,
    items: [
      {
        id: 'style',
        label: 'Style',
        value: isHeading ? 'Heading' : STYLE_LABELS[styleOf(choice)],
        options: STYLE_NAMES.map((name) => ({ id: name, label: STYLE_LABELS[name], checked: !isHeading && name === styleOf(choice) })),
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
        options: [
          { id: 'lines-wider', label: 'Lines wider', stays: true },
          { id: 'letters-wider', label: 'Letters wider', stays: true },
          { id: 'reset', label: 'Reset', stays: true },
          { id: 'letters-closer', label: 'Letters closer', stays: true },
          { id: 'lines-closer', label: 'Lines closer', stays: true },
        ],
      },
      {
        id: 'align',
        label: 'Align',
        value: capital(align),
        options: aligns.map((name) => ({ id: name, label: capital(name), checked: name === align })),
      },
      {
        id: 'color',
        label: 'Color',
        value: capital(color),
        options: SWATCHES.map((name) => ({ id: name, label: capital(name), swatch: name, checked: name === color })),
      },
      {
        id: 'effects',
        label: 'Effects',
        options: [
          { id: 'bold', label: 'Bold', checked: marks.bold },
          { id: 'italic', label: 'Italic', checked: marks.italic },
          { id: 'dropcap', label: 'Drop cap', checked: choice.dropCap },
          { id: 'fill', label: 'Picture fill', checked: hasFill },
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
    case 'effects/fill': {
      const hasFill = isRange(choice.scope) ? rangeStyle(block.text, choice.start, choice.end).attrs.has('fill') : choice.look.fill !== null;
      return hasFill ? { ops: [fillText(choice, null)] } : { command: 'fill' };
    }
    case 'effects/clear':
      return { ops: clearText(choice) };
  }
  if (item === 'style') {
    // A style brings its whole look, so changes made over the old one go
    return { ops: [{ type: 'blockAttrs', id: block.id, patch: none(STYLE_KEYS), style: option as StyleName }] };
  }
  return { ops: [setLook(choice, item as 'align' | 'color', option)] };
}

/** Puts a picture inside the letters. */
export function fillText(choice: TextChoice, url: string | null): NoteOp {
  return patchLook(choice.scope === 'all' ? { ...choice, scope: 'paragraph' } : choice, { fill: url });
}

// ------------------------------------------------------------------------------------------- Picture

export interface PictureChoice {
  id: string;
  picture: Picture;
  grid: Grid;
  height: number; // As shown, px
}

const NO_LAYER = none(['under', 'over', 'backdrop', 'overlay', 'z', 'depth', 'split']);

/** The place as attributes. */
export function placePatch({ col, span, rows, down }: Place): AttrPatch {
  return { col: String(col), span: String(span), rows: String(rows), down: down ? String(down) : null };
}

const placeOf = ({ picture, height }: PictureChoice): Place => ({
  col: picture.col,
  span: picture.span,
  rows: picture.rows ?? Math.max(2, Math.round(height / ROW)),
  down: picture.down,
});

/** Room for text beside the picture. A wide one becomes half as wide, on the right. */
function besidePatch(choice: PictureChoice): AttrPatch {
  const place = placeOf(choice);
  if (Math.max(place.col - 1, COLUMNS + 1 - place.col - place.span) >= 2) return placePatch(place);
  const before = rectFor(place, choice.grid);
  const after = rectFor({ ...place, col: 4, span: 3 }, choice.grid);
  return placePatch(placeFor({ ...after, height: (before.height * after.width) / before.width }, choice.grid, true));
}

/** Rows that make the frame exactly square, so that Circle is a circle. */
function squarePatch(choice: PictureChoice): AttrPatch {
  const place = placeOf(choice);
  return placePatch({ ...place, rows: round(rectFor(place, choice.grid).width / ROW, 2) });
}

const FADES = [0, 20, 40, 60, 80];
const BLURS = [0, 2, 4, 8, 16];
const BLENDS = [
  { id: null, name: 'normal', label: 'None' },
  { id: 'mult', name: 'multiply', label: 'Multiply' },
  { id: 'screen', name: 'screen', label: 'Screen' },
  { id: 'overlay', name: 'overlay', label: 'Overlay' },
  { id: 'diff', name: 'difference', label: 'Difference' },
] as const;

/** The next larger value, and back to the start after the last. */
const cycle = (values: number[], now: number) => String(values.find((value) => value > now) ?? 0);
const orNone = (value: string) => (value === '0' ? null : value);

export function pictureMenu({ picture }: PictureChoice): DialMenu {
  const blend = BLENDS.find(({ name }) => name === picture.blend)!;
  const layers = { text: 'In text', under: 'Behind', over: 'In front' };
  const frame = picture.round === 'full' ? 'Circle' : picture.round ? 'Rounded' : 'Square';
  return {
    title: picture.alt || 'Picture',
    hub: 'Picture',
    items: [
      {
        id: 'fit',
        label: 'Fit',
        value: picture.fit === 'contain' ? 'Whole' : 'Fill',
        options: [
          { id: 'cover', label: 'Fill', checked: picture.fit === 'cover' },
          { id: 'contain', label: 'Whole', checked: picture.fit === 'contain' },
          { id: 'bigger', label: 'Bigger', stays: true },
          { id: 'move', label: 'Move inside' },
          { id: 'smaller', label: 'Smaller', stays: true },
          { id: 'reset', label: 'Reset' },
        ],
      },
      {
        id: 'wrap',
        label: 'Wrap',
        value: picture.wrap === 'jump' ? 'Above and below' : 'Beside',
        options: [
          { id: 'beside', label: 'Beside', checked: picture.layer === 'text' && picture.wrap !== 'jump' },
          { id: 'jump', label: 'Above and below', checked: picture.layer === 'text' && picture.wrap === 'jump' },
        ],
      },
      {
        id: 'layer',
        label: 'Layer',
        value: layers[picture.layer],
        options: (['text', 'over', 'under'] as const).map((id) => ({ id, label: layers[id], checked: picture.layer === id })),
      },
      {
        id: 'look',
        label: 'Look',
        options: [
          { id: 'fade', label: 'Fade', value: picture.dim ? `${picture.dim}%` : 'Off', stays: true },
          { id: 'blur', label: 'Blur', value: picture.blur ? String(picture.blur) : 'Off', stays: true },
          { id: 'reset', label: 'Reset' },
          { id: 'blend', label: 'Blend', value: blend.label, stays: true },
        ],
      },
      {
        id: 'frame',
        label: 'Frame',
        value: frame,
        options: [
          { id: 'square', label: 'Square', checked: frame === 'Square' },
          { id: 'rounded', label: 'Rounded', checked: frame === 'Rounded' },
          { id: 'line', label: 'Line', value: picture.line ? 'On' : 'Off', stays: true },
          { id: 'circle', label: 'Circle', checked: frame === 'Circle' },
        ],
      },
      {
        id: 'swap',
        label: 'Swap',
        options: [
          { id: 'phone', label: 'From phone' },
          { id: 'address', label: 'From address' },
          { id: 'remove', label: 'Remove' },
          { id: 'describe', label: 'Describe' },
        ],
      },
    ],
  };
}

export function pickPicture(choice: PictureChoice, item: string, option: string): DialResult {
  const { id, picture } = choice;
  const patch = (attrs: AttrPatch): DialResult => ({ ops: [{ type: 'blockAttrs', id, patch: attrs }] });
  const zoom = (value: number) => {
    const next = round(Math.min(6, Math.max(1, value)), 2);
    return patch({ zoom: next === 1 ? null : String(next) });
  };
  switch (`${item}/${option}`) {
    case 'fit/cover':
      return patch({ fit: null });
    case 'fit/contain':
      return patch({ fit: 'contain', zoom: null, crop: null });
    case 'fit/bigger':
      return zoom(picture.zoom * 1.15);
    case 'fit/smaller':
      return zoom(picture.zoom / 1.15);
    case 'fit/reset':
      return patch(none(['fit', 'zoom', 'crop']));
    case 'fit/move':
      return { command: 'move-inside' };
    case 'wrap/beside':
      return patch({ ...NO_LAYER, ...besidePatch(choice), wrap: 'box' });
    case 'wrap/jump':
      return patch({ ...NO_LAYER, wrap: null });
    case 'layer/text':
      return patch(NO_LAYER);
    case 'layer/under':
    case 'layer/over':
      return patch({ ...NO_LAYER, ...placePatch(placeOf(choice)), [option]: true });
    case 'look/fade':
      return patch({ dim: orNone(cycle(FADES, picture.dim)) });
    case 'look/blur':
      return patch({ blur: orNone(cycle(BLURS, picture.blur)) });
    case 'look/blend':
      return patch({ blend: BLENDS[(BLENDS.findIndex(({ name }) => name === picture.blend) + 1) % BLENDS.length].id });
    case 'look/reset':
      return patch(none(['dim', 'blur', 'blend']));
    case 'frame/square':
      return patch({ round: null });
    case 'frame/rounded':
      return patch({ round: '12' });
    case 'frame/circle':
      return patch({ ...squarePatch(choice), round: 'full' });
    case 'frame/line':
      return patch({ line: picture.line ? null : '2' });
    case 'swap/phone':
      return { command: 'from-phone' };
    case 'swap/address':
      return { command: 'from-address' };
    case 'swap/describe':
      return { command: 'describe' };
    case 'swap/remove':
      return { ops: [{ type: 'remove', id }] };
  }
  return {};
}

// ---------------------------------------------------------------------------------------------- Page

export const COLUMN_CHOICES = [
  { id: '1', label: 'One' },
  { id: '2', label: 'Two' },
  { id: '3', label: 'Three' },
  { id: '62/38', label: '62 / 38' },
];

export const GUIDE_CHOICES = [
  { id: 'off', label: 'Off' },
  { id: '16', label: 'Fine' },
  { id: '24', label: 'Medium' },
  { id: '32', label: 'Wide' },
];

export interface PageLook {
  columns: string;
  guides: string;
}

export function readPage(attrs: Map<string, string | true>): PageLook {
  const known = (choices: { id: string }[], key: string, fallback: string) => {
    const value = attrs.get(key);
    return choices.find(({ id }) => id === value)?.id ?? fallback;
  };
  return { columns: known(COLUMN_CHOICES, 'columns', '1'), guides: known(GUIDE_CHOICES, 'guides', 'off') };
}

export function pageMenu(page: PageLook): DialMenu {
  const group = (id: 'columns' | 'guides', label: string, choices: { id: string; label: string }[]): DialItem => ({
    id,
    label,
    value: choices.find((choice) => choice.id === page[id])!.label,
    options: choices.map((choice) => ({ ...choice, checked: choice.id === page[id] })),
  });
  return {
    title: 'Page',
    hub: 'Page',
    items: [{ id: 'picture', label: 'Picture' }, group('columns', 'Columns', COLUMN_CHOICES), group('guides', 'Grid', GUIDE_CHOICES)],
  };
}

export function pickPage(item: string, option: string): DialResult {
  if (item === 'picture') return { command: 'add-picture' };
  const isDefault = option === '1' || option === 'off';
  return { ops: [{ type: 'pageAttrs', section: 0, patch: { [item]: isDefault ? null : option } }] };
}
