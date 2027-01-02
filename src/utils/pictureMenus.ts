/**
 * What the dial offers for pictures, shapes, large words and the page, and what each choice changes.
 */

import { AttrPatch, attrList, attrMap } from './attrs';
import { DialItem, DialMenu, DialResult, capital, fillLabel, none, round } from './dialMenus';
import { patchPictureLine } from './directives';
import { ClippedTextDirective } from './markdownParser';
import { COLUMNS, Grid, Place, ROW, placeFor, rectFor } from './pageGrid';
import { Picture, SHAPES, ShapeName, shapeUrl } from './pictures';

export interface PictureChoice {
  id: string;
  line: string; // As written in the note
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
const THICKNESS = [1, 2, 4, 8, 16];

/** The next larger value, and back to the start after the last. */
const cycle = (values: number[], now: number) => String(values.find((value) => value > now) ?? 0);
const orNone = (value: string) => (value === '0' ? null : value);

/** Snapping off keeps the place. On again, the picture goes to the nearest place on the grid. */
export function snapPatch(choice: PictureChoice): AttrPatch {
  if (choice.picture.snap) return { snap: 'off' };
  return { snap: null, ...placePatch(placeFor(rectFor(placeOf(choice), choice.grid), choice.grid, true)) };
}

const fitItem = ({ fit }: Picture): DialItem => ({
  id: 'fit',
  label: 'Fit',
  value: fit === 'contain' ? 'Whole' : 'Fill frame',
  options: [
    { id: 'cover', label: 'Fill frame', checked: fit === 'cover' },
    { id: 'contain', label: 'Whole', checked: fit === 'contain' },
    { id: 'bigger', label: 'Bigger', stays: true },
    { id: 'move', label: 'Move inside' },
    { id: 'smaller', label: 'Smaller', stays: true },
    { id: 'reset', label: 'Reset' },
  ],
});

const wrapItem = ({ wrap, layer }: Picture): DialItem => ({
  id: 'wrap',
  label: 'Wrap',
  value: wrap === 'jump' ? 'Above and below' : 'Beside',
  options: [
    { id: 'beside', label: 'Beside', checked: layer === 'text' && wrap !== 'jump' },
    { id: 'jump', label: 'Above and below', checked: layer === 'text' && wrap === 'jump' },
  ],
});

const LAYERS = { text: 'In text', over: 'In front', under: 'Behind' } as const;

function layerItem(picture: Picture): DialItem {
  const blend = BLENDS.find(({ name }) => name === picture.blend)!;
  const blur: DialItem = { id: 'blur', label: 'Blur', value: picture.blur ? String(picture.blur) : 'Off', stays: true };
  return {
    id: 'layer',
    label: 'Layer',
    value: LAYERS[picture.layer],
    options: [
      ...(['text', 'over', 'under'] as const).map((id) => ({ id, label: LAYERS[id], checked: picture.layer === id })),
      { id: 'fade', label: 'Fade', value: picture.dim ? `${picture.dim}%` : 'Off', stays: true },
      ...(picture.shape ? [] : [blur]),
      { id: 'blend', label: 'Blend', value: blend.label, stays: true },
    ],
  };
}

const fillItem = ({ fills }: Picture): DialItem => ({ id: 'fill', label: 'Fill', value: fillLabel(fills) });

function frameItem(picture: Picture): DialItem {
  const frame = picture.round === 'full' ? 'Circle' : picture.round ? 'Rounded' : 'Square';
  const isLine = picture.shape === 'line';
  const line = isLine ? `${picture.line}px` : picture.line ? 'On' : 'Off';
  const corners: DialItem[] = ['Square', 'Rounded', 'Circle'].map((label) => ({ id: label.toLowerCase(), label, checked: label === frame }));
  return {
    id: 'frame',
    label: 'Frame',
    value: isLine ? line : frame,
    options: [
      ...(isLine ? [] : corners),
      { id: 'line', label: isLine ? 'Thickness' : 'Line', value: line, stays: true },
      { id: 'snap', label: 'Snap', value: picture.snap ? 'On' : 'Off' },
    ],
  };
}

export const SHAPE_CHOICES = SHAPES.map((id) => ({ id, label: capital(id) }));

export function pictureMenu({ picture }: PictureChoice): DialMenu {
  const { shape } = picture;
  if (shape) {
    const kinds = SHAPE_CHOICES.map((choice) => ({ ...choice, checked: choice.id === shape }));
    return {
      title: picture.alt || 'Shape',
      hub: 'Shape',
      items: [
        fillItem(picture),
        wrapItem(picture),
        layerItem(picture),
        frameItem(picture),
        { id: 'shape', label: 'Shape', value: capital(shape), options: [...kinds, { id: 'remove', label: 'Remove' }, { id: 'describe', label: 'Describe' }] },
      ],
    };
  }
  return {
    title: picture.alt || 'Picture',
    hub: 'Picture',
    items: [
      fitItem(picture),
      wrapItem(picture),
      layerItem(picture),
      fillItem(picture),
      frameItem(picture),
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
  const zoom = (value: number) => patch({ zoom: zoomText(value) });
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
      return { command: 'inside' };
    case 'wrap/beside':
      return patch({ ...NO_LAYER, ...besidePatch(choice), wrap: 'box' });
    case 'wrap/jump':
      return patch({ ...NO_LAYER, wrap: null });
    case 'layer/text':
      return patch(NO_LAYER);
    case 'layer/under':
    case 'layer/over':
      return patch({ ...NO_LAYER, ...placePatch(placeOf(choice)), [option]: true });
    case 'layer/fade':
      return patch({ dim: orNone(cycle(FADES, picture.dim)) });
    case 'layer/blur':
      return patch({ blur: orNone(cycle(BLURS, picture.blur)) });
    case 'layer/blend':
      return patch({ blend: BLENDS[(BLENDS.findIndex(({ name }) => name === picture.blend) + 1) % BLENDS.length].id });
    case 'fill/':
      return { command: 'fill' };
    case 'frame/square':
      return patch({ round: picture.shape === 'circle' ? '0' : null });
    case 'frame/rounded':
      return patch({ round: '12' });
    case 'frame/circle':
      return patch({ ...squarePatch(choice), round: picture.shape === 'circle' ? null : 'full' });
    case 'frame/line':
      if (picture.shape === 'line') return patch({ line: String(THICKNESS.find((px) => px > picture.line) ?? THICKNESS[0]) });
      return patch({ line: picture.line ? null : '2' });
    case 'frame/snap':
      return { command: 'snap' };
    case 'shape/box':
    case 'shape/circle':
    case 'shape/line':
      return { ops: [{ type: 'text', id, text: reshape(choice, option as ShapeName) }] };
    case 'swap/phone':
      return { command: 'from-phone' };
    case 'swap/address':
      return { command: 'from-address' };
    case 'swap/describe':
    case 'shape/describe':
      return { command: 'describe' };
    case 'swap/remove':
    case 'shape/remove':
      return { ops: [{ type: 'remove', id }] };
  }
  return {};
}

/** Zoom as an attribute, from the whole picture to six times as large. */
export function zoomText(value: number): string | null {
  const zoom = round(Math.min(6, Math.max(1, value)), 2);
  return zoom === 1 ? null : String(zoom);
}

/** Another shape in the same place. The name goes along unless it was changed. */
function reshape(choice: PictureChoice, shape: ShapeName): string {
  const { picture, line } = choice;
  const patch = { round: null, line: null, ...(shape === 'circle' ? squarePatch(choice) : {}) };
  const hasOwnName = picture.alt !== capital(picture.shape ?? 'box');
  return patchPictureLine(line, patch, { url: shapeUrl(shape), ...(hasOwnName ? {} : { alt: capital(shape) }) });
}

/** The line for a new shape in the middle of a text column. */
export function newShape(shape: ShapeName, grid: Grid): string {
  const places = { box: { col: 2, span: 4, rows: 6 }, circle: { col: 3, span: 2, rows: 4 }, line: { col: 1, span: 6, rows: 2 } };
  const place = { ...places[shape], down: 0 };
  if (shape === 'circle') place.rows = round(rectFor(place, grid).width / ROW, 2);
  const fill = shape === 'line' ? null : 'sand';
  return patchPictureLine(`![${capital(shape)}](${shapeUrl(shape)})`, { ...placePatch(place), fill });
}

// --------------------------------------------------------------------------------------- Large words

export const MASK_NAMES = { clip: 'Photo text', punch: 'Cut-out text' } as const;

export function maskMenu({ text, mode, fills = [] }: ClippedTextDirective): DialMenu {
  return {
    title: text,
    hub: MASK_NAMES[mode],
    items: [
      { id: 'words', label: 'Words' },
      { id: 'fill', label: 'Fill', value: fills.length > 0 ? fillLabel(fills) : mode === 'clip' ? 'Page photo' : 'Card' },
      {
        id: 'move',
        label: 'Move',
        options: [
          { id: 'up', label: 'Up' },
          { id: 'down', label: 'Down' },
        ],
      },
      { id: 'remove', label: 'Remove' },
    ],
  };
}

export function pickMask(ref: string, item: string, option: string): DialResult {
  if (item === 'words' || item === 'fill') return { command: item };
  if (item === 'remove') return { ops: [{ type: 'removeMask', ref }] };
  return { ops: [{ type: 'moveMask', ref, by: option === 'up' ? -1 : 1 }] };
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
  fills: string[]; // Layers behind everything, bottom first
}

export function readPage(raw: string): PageLook {
  const attrs = attrMap(raw);
  const known = (choices: { id: string }[], key: string, fallback: string) => {
    const value = attrs.get(key);
    return choices.find(({ id }) => id === value)?.id ?? fallback;
  };
  return { columns: known(COLUMN_CHOICES, 'columns', '1'), guides: known(GUIDE_CHOICES, 'guides', 'off'), fills: attrList(raw, 'fill') };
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
    items: [
      { id: 'picture', label: 'Picture' },
      { id: 'shape', label: 'Shape', options: SHAPE_CHOICES },
      { id: 'fill', label: 'Fill', value: fillLabel(page.fills) },
      group('columns', 'Columns', COLUMN_CHOICES),
      group('guides', 'Grid', GUIDE_CHOICES),
    ],
  };
}

export function pickPage(item: string, option: string): DialResult {
  if (item === 'picture') return { command: 'add-picture' };
  if (item === 'shape') return { command: `add-${option as ShapeName}` };
  if (item === 'fill') return { command: 'fill' };
  const isDefault = option === '1' || option === 'off';
  return { ops: [{ type: 'pageAttrs', section: 0, patch: { [item]: isDefault ? null : option } }] };
}
