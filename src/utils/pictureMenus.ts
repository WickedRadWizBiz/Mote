/**
 * What the dial offers for pictures, shapes, large words and the page, and what each choice changes.
 */

import { angleLabel, angleText, turnedRect } from './angles';
import { AttrPatch, attrList, attrMap } from './attrs';
import { ANGLE_KEY, AnglePart, DialItem, DialMenu, DialResult, capital, fillLabel, none, round } from './dialMenus';
import { patchPictureLine } from './directives';
import { isAutoOn, lookOf } from './autoLayout';
import { LayoutName, layoutLabel, layoutOf } from './layouts';
import { ClippedTextDirective } from './markdownParser';
import { PagePlace, TextPlace, bandsForColumn, columnBox, columnsPerPage, pagePlaceFor, pageRect, PAGE } from './pageFlow';
import { NoteOp } from './noteModel';
import { COLUMNS, Grid, Place, ROW, Rect, placeFor, rectFor } from './pageGrid';
import { Picture, SCRIMS, SHAPES, ShapeName, shapeUrl } from './pictures';

export interface PictureChoice {
  id: string;
  line: string; // As written in the note
  picture: Picture;
  grid: Grid;
  height: number; // As shown, px
  paper?: Paper; // On fixed pages only
}

/** Where a picture is shown on its fixed page. */
export interface Paper {
  page: number; // Within the section, from 1
  rect: Rect;
  columns: string;
}

const NO_LAYER = none(['under', 'over', 'backdrop', 'overlay', 'z', 'depth', 'split']);

/** The place as attributes. */
export function placePatch({ col, span, rows, down, page, row }: Place): AttrPatch {
  const place = { col: String(col), span: String(span), rows: String(rows), down: down ? String(down) : null };
  return page === undefined ? place : { ...place, page: String(page), row: String(row), down: null };
}

const onPaper = (choice: PictureChoice): choice is PictureChoice & { paper: Paper } => choice.paper !== undefined;

/** The place on the fixed page. A picture that was in a column stays where it is shown. */
export function paperPlace({ picture, paper }: PictureChoice & { paper: Paper }): PagePlace & Place {
  const { page, col, span, row } = picture;
  if (page !== null) return { col, span, rows: picture.rows ?? Math.max(2, Math.round(paper.rect.height / ROW)), row, page, down: 0 };
  return { ...pagePlaceFor(paper.rect, true), page: paper.page, down: 0 };
}

function placeOf(choice: PictureChoice): Place {
  if (onPaper(choice)) return paperPlace(choice);
  const { picture, height } = choice;
  return { col: picture.col, span: picture.span, rows: picture.rows ?? Math.max(2, Math.round(height / ROW)), down: picture.down };
}

/** Whether a picture on a fixed page covers its columns from side to side, so that no text fits beside it. */
function coversColumns(place: PagePlace, columns: string, turn: number): boolean {
  const rect = turnedRect(pageRect(place), turn);
  return Array.from({ length: columnsPerPage(columns) }, (_, i) => i).every((column) => {
    const { width } = columnBox(column, columns);
    return bandsForColumn(column, columns, [{ page: 0, rect: { ...rect, y: 0, height: PAGE.height }, wrap: 'box' }])[0].left >= width;
  });
}

/** Exactly where a picture is shown on its page. A picture that was in a column has its place from now on. */
function shownPlace({ picture, paper }: PictureChoice & { paper: Paper }): PagePlace & Place {
  const rows = picture.rows ?? round(paper.rect.height / ROW, 2);
  if (picture.page !== null) return { col: picture.col, span: picture.span, rows, row: picture.row, page: picture.page, down: 0 };
  return { ...pagePlaceFor(paper.rect, false), page: paper.page, down: 0 };
}

/** Text beside a picture on a fixed page. The picture stays as it is. */
function paperWrap(choice: PictureChoice & { paper: Paper }, wrap: Picture['wrap']): DialResult {
  const place = shownPlace(choice);
  return {
    ops: [{ type: 'blockAttrs', id: choice.id, patch: { ...NO_LAYER, ...placePatch(place), wrap } }],
    ...(coversColumns(place, choice.paper.columns, choice.picture.turn) ? { notice: 'No room for text beside it. Make it narrower' } : {}),
  };
}

/** Room for text beside the picture on the scrolling page. A wide one becomes half as wide, on the right. */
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
  if (onPaper(choice)) {
    const place = paperPlace(choice);
    return { snap: null, ...(choice.picture.page === null ? {} : placePatch({ ...place, ...pagePlaceFor(pageRect(place), true) })) };
  }
  return { snap: null, ...placePatch(placeFor(rectFor(placeOf(choice), choice.grid), choice.grid, true)) };
}

/** Which parts of a picture can turn: a shape has no inside, and from edge to edge the frame stays as it is. */
export const pictureParts = ({ shape, bleed }: Picture): AnglePart[] => (shape ? (bleed ? [] : ['frame']) : bleed ? ['inside'] : ['frame', 'inside']);

export const pictureAngle = (picture: Picture, part: AnglePart): number => picture[ANGLE_KEY[part]];

export const turnPicture = (id: string, part: AnglePart, degrees: number): NoteOp => ({ type: 'blockAttrs', id, patch: { [ANGLE_KEY[part]]: angleText(degrees) } });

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

/** Text follows an outline on fixed pages only. On the scrolling page it is shown as Beside. */
function wrapItem({ wrap, layer, page, isKept }: Picture, hasOutline: boolean): DialItem {
  // On a fixed page, a picture has text beside it only once it has a place
  const shown = hasOutline ? (page === null ? 'jump' : wrap) : wrap === 'outline' ? 'box' : wrap;
  const option = (id: string, label: string, name: Picture['wrap']): DialItem => ({ id, label, checked: layer === 'text' && shown === name });
  return {
    id: 'wrap',
    label: 'Wrap',
    value: { jump: 'Above and below', box: 'Beside', outline: 'Outline' }[shown],
    options: [option('beside', 'Beside', 'box'), ...(hasOutline ? [option('outline', 'Outline', 'outline')] : []), option('jump', 'Above and below', 'jump'), ...(isKept ? [{ id: 'again', label: 'Arrange again' }] : [])],
  };
}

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
      // Those in use are named above, which leaves room for the rest
      ...(isLine ? [] : corners.filter(({ checked }) => picture.shape || !checked)),
      { id: 'line', label: isLine ? 'Thickness' : 'Line', value: line, stays: true },
      ...(pictureParts(picture).length ? [{ id: 'angle', label: 'Angle', value: angleLabel(picture.turn || picture.tilt) }] : []),
      { id: 'snap', label: 'Snap', value: picture.snap ? 'On' : 'Off' },
      ...(picture.shape ? [] : [{ id: 'scrim', label: 'Soft edge', value: picture.scrim ? SCRIM_LABELS[picture.scrim] : 'Off', stays: true }]),
    ],
  };
}

/** Off, then fading at the bottom, the top and all around. */
const nextScrim = ({ scrim }: Picture) => SCRIMS[scrim === null ? 0 : SCRIMS.indexOf(scrim) + 1] ?? null;
const SCRIM_LABELS = { bottom: 'Bottom', top: 'Top', radial: 'All around' } as const;

export const SHAPE_CHOICES = SHAPES.map((id) => ({ id, label: capital(id) }));

export function pictureMenu({ picture, paper }: PictureChoice): DialMenu {
  const { shape } = picture;
  if (shape) {
    const kinds = SHAPE_CHOICES.map((choice) => ({ ...choice, checked: choice.id === shape }));
    return {
      title: picture.alt || 'Shape',
      hub: 'Shape',
      items: [
        fillItem(picture),
        wrapItem(picture, paper !== undefined),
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
      wrapItem(picture, paper !== undefined),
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
      return onPaper(choice) ? paperWrap(choice, 'box') : patch({ ...NO_LAYER, ...besidePatch(choice), wrap: 'box' });
    case 'wrap/outline':
      return onPaper(choice) ? paperWrap(choice, 'outline') : patch({ ...NO_LAYER, ...besidePatch(choice), wrap: 'outline' });
    case 'wrap/again':
      return patch({ ...NO_LAYER, ...none(['keep', 'page', 'row', 'col', 'span', 'rows', 'down', 'wrap', 'bleed', 'turn', 'scrim']) });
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
    case 'frame/scrim':
      return patch({ scrim: nextScrim(picture) });
    case 'frame/angle':
      return { command: 'angle' };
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

/** Where a new shape goes: in the middle of a text column or of a page. */
export function shapePlace(shape: ShapeName, grid: Grid): Place {
  const places = { box: { col: 2, span: 4, rows: 6 }, circle: { col: 3, span: 2, rows: 4 }, line: { col: 1, span: 6, rows: 2 } };
  const place = { ...places[shape], down: 0 };
  if (shape === 'circle') place.rows = round(rectFor(place, grid).width / ROW, 2);
  return place;
}

/** The line for a new shape. */
export function newShape(shape: ShapeName, grid: Grid, place = shapePlace(shape, grid)): string {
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

/** What stands at the bottom of every page. */
export const NUMBER_CHOICES = [
  { id: 'off', label: 'Off' },
  { id: 'numbers', label: 'Number' },
  { id: 'running', label: 'With title' },
];

export interface PageLook {
  layout: LayoutName | null;
  text: TextPlace;
  numbers: string;
  columns: string;
  guides: string;
  fills: string[]; // Layers behind everything, bottom first
  auto: boolean; // The note arranges itself
  look: LayoutName | null; // The layout that the person chose in such a note
  fixed: boolean; // Pages of one size instead of one that scrolls
}

export function readPage(raw: string): PageLook {
  const attrs = attrMap(raw);
  const known = (choices: { id: string }[], key: string, fallback: string) => {
    const value = attrs.get(key);
    return choices.find(({ id }) => id === value)?.id ?? fallback;
  };
  const text = attrs.get('text');
  const isOn = (key: string) => attrs.has(key) && attrs.get(key) !== 'off';
  return {
    layout: layoutOf(raw),
    text: text === 'middle' || text === 'bottom' ? text : 'top',
    numbers: isOn('running') ? 'running' : isOn('numbers') ? 'numbers' : 'off',
    columns: known(COLUMN_CHOICES, 'columns', '1'),
    guides: known(GUIDE_CHOICES, 'guides', 'off'),
    fills: attrList(raw, 'fill'),
    auto: isAutoOn(raw),
    look: lookOf(raw),
    fixed: attrs.has('fixed'),
  };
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
      { id: 'layout', label: 'Layout', value: page.layout ? layoutLabel(page.layout) : 'None' },
    ],
  };
}

/** Columns and fills belong to a section, the rest to the whole note. */
export function pickPage(item: string, option: string, section = 0): DialResult {
  if (item === 'picture') return { command: 'add-picture' };
  if (item === 'shape') return { command: `add-${option as ShapeName}` };
  if (item === 'fill' || item === 'layout') return { command: item };
  if (item === 'numbers') {
    const patch = { numbers: option === 'off' ? null : true, running: option === 'running' ? true : null } as const;
    return { ops: [{ type: 'pageAttrs', section: 0, patch }] };
  }
  const isDefault = option === '1' || option === 'off';
  return { ops: [{ type: 'pageAttrs', section: item === 'columns' ? section : 0, patch: { [item]: isDefault ? null : option } }] };
}
