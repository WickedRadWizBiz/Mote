import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AnglePart, Scope, TextChoice, dragSpacing, fillLabel, hasAngleParts, liveText, pickText, scopeLabel, setTextFills, shiftAlign, spacingFor, textAngle, textFills, textMenu, turnText,
} from './dialMenus';
import { parseMoteMarkdown } from './markdownParser';
import { NoteOp, applyOp, joinNote, parseNote } from './noteModel';
import { plainText } from './richText';
import { resolveText, styleSheet } from './styles';

function choose(raw: string, scope: Scope, start = 0, end?: number): TextChoice {
  const block = parseNote(raw).blocks[0];
  const sheet = styleSheet(parseMoteMarkdown(raw).styleLines);
  const look = resolveText(sheet, block.attrsLine);
  return { block, look, sheet, scope, start, end: end ?? plainText(block.text).length, dropCap: look.dropCap ?? true };
}

const after = (raw: string, ops: NoteOp[] = []) => {
  const note = parseNote(raw);
  const [id] = note.blocks.map((b) => b.id);
  return joinNote(ops.map((op) => ('id' in op ? { ...op, id } : op)).reduce(applyOp, note));
};
const picked = (raw: string, scope: Scope, path: string, start = 0, end?: number) => {
  const [item, option] = path.split('/');
  return after(raw, pickText(choose(raw, scope, start, end), item, option).ops);
};

const filled = (raw: string, scope: Scope, values: string[], start = 0, end?: number) => after(raw, [setTextFills(choose(raw, scope, start, end), values)]);

test('the text dial never offers more than six choices', () => {
  for (const menu of [textMenu(choose('One two', 'word', 0, 3)), textMenu(choose('One two', 'paragraph')), textMenu(choose('One two', 'all'))]) {
    for (const items of [menu.items, ...menu.items.flatMap((item) => (item.options ? [item.options] : []))]) assert.ok(items.length <= 6);
  }
});

test('the same choice writes to the words, the paragraph or the style', () => {
  assert.equal(filled('One two', 'word', ['rust'], 0, 3), '[One :: color:rust] two');
  assert.equal(filled('One two', 'paragraph', ['rust']), '/text color:rust\nOne two');
  assert.equal(filled('One two', 'all', ['rust']), '/style body color:rust\nOne two');
  assert.equal(picked('One two', 'all', 'size/bigger'), '/style body size:20\nOne two');
  assert.equal(scopeLabel(choose('/text quote\nOne', 'all')), 'All Pull quote');
});

test('alignment and line spacing belong to the paragraph', () => {
  assert.equal(picked('One two', 'word', 'align/center', 0, 3), '/text align:center\nOne two');
  assert.equal(picked('One two', 'word', 'spacing/lines-wider', 0, 3), '/text lines:1.7\nOne two');
});

test('going back to what the style says leaves no trace', () => {
  assert.equal(filled('/text color:rust\nOne', 'paragraph', ['ink']), 'One');
  assert.equal(filled('/text fill:rust, fill:texture linen\nOne', 'paragraph', []), 'One');
  assert.equal(filled('/style body fill:rust 50%\n/text size:20\nOne', 'paragraph', ['ink']), '/style body fill:rust 50%\n/text size:20, color:ink\nOne');
  assert.equal(picked('[One :: size:24] two', 'word', 'size/reset', 0, 3), 'One two');
  assert.equal(picked('/style body size:24\nOne', 'all', 'size/reset'), 'One');
});

test('a new style replaces changes made over the old one, and keeps the drop cap', () => {
  assert.equal(picked('/text body, size:24, dropcap, x-new:1\nOne', 'word', 'style/quote'), '/text quote, dropcap, x-new:1\nOne');
});

test('bold and italic switch on and off', () => {
  assert.equal(picked('One two', 'paragraph', 'effects/bold'), '**One two**');
  assert.equal(picked('**One two**', 'paragraph', 'effects/bold'), 'One two');
  assert.equal(picked('One two', 'word', 'effects/italic', 4, 7), 'One *two*');
  assert.equal(picked('/text quote, color:rust\n**One** [two :: size:30]', 'paragraph', 'effects/clear'), '/text quote\nOne two');
});

test('the drop cap of the first paragraph can be removed and come back', () => {
  assert.equal(picked('One', 'word', 'effects/dropcap'), '/text dropcap:off\nOne');
  assert.equal(picked('/text dropcap:off\nOne', 'word', 'effects/dropcap'), 'One');
});

test('circling counts from the saved size, larger for headings', () => {
  assert.equal(liveText(choose('One', 'word', 0, 3), 'size', 5).value, '24');
  assert.equal(liveText(choose('## One', 'paragraph'), 'size', 0).value, '30');
  assert.equal(after('One', liveText(choose('One', 'word', 0, 3), 'spacing', -2).ops), '/text lines:1.55\nOne');
  assert.equal(liveText(choose('One', 'word', 0, 3), 'size', 900).value, '120');
});

test('layers in the letters are read and written bottom first', () => {
  const stack = ['rust', 'texture linen 40%', 'https://a.b/c,d.jpg 60%'];
  const saved = '/text fill:rust, fill:texture linen 40%, fill:https://a.b/c%2Cd.jpg 60%\nOne two';
  assert.equal(filled('One two', 'paragraph', stack), saved);
  assert.deepEqual(textFills(choose(saved, 'paragraph')), stack);
  assert.deepEqual(textFills(choose(saved, 'word', 0, 3)), stack);
  assert.equal(filled('One two', 'word', ['ink', 'texture grain 60%'], 0, 3), '[One :: fill:ink, fill:texture grain 60%] two');
  assert.deepEqual(textFills(choose('/text quote\nOne', 'paragraph')), ['bronze']);
  assert.deepEqual([fillLabel(stack), fillLabel(['rust']), fillLabel(['sand to rose']), fillLabel([])], ['3 layers', 'Rust', 'Gradient', 'None']);
});

test('the style in use offers all of its text', () => {
  const labels = (scope: Scope) => textMenu(choose('/text quote\nOne', scope)).items[0].options!.map(({ label }) => label);
  assert.ok(labels('word').includes('All Pull quote'));
  assert.ok(!labels('all').includes('All Pull quote'));
  assert.equal(pickText(choose('/text quote\nOne', 'word', 0, 3), 'style', 'quote').command, 'widen');
  assert.equal(pickText(choose('/text quote\nOne', 'all'), 'style', 'quote').command, 'narrow');
  assert.equal(pickText(choose('## One', 'paragraph'), 'style', 'body').command, undefined);
});

test('dragging sideways spaces the letters of a word and the words of anything longer', () => {
  const [word, more] = [choose('One two', 'word', 0, 3), choose('One two', 'selection', 0, 7)];
  assert.deepEqual([spacingFor(word, 'x'), spacingFor(more, 'x'), spacingFor(word, 'y'), spacingFor(more, 'y')], ['letters', 'words', null, 'lines']);
  assert.equal(after('One two', dragSpacing(word, 'letters', 30).ops), '[One :: letters:0.07] two');
  assert.equal(after('One two', dragSpacing(more, 'words', 25).ops), '[One two :: words:0.1]');
  assert.equal(after('One two', dragSpacing(more, 'lines', -20).ops), '/text lines:1.55\nOne two');
  assert.equal(after('[One :: letters:0.07] two', dragSpacing(choose('[One :: letters:0.07] two', 'word', 0, 3), 'letters', -30).ops), 'One two');
  assert.equal(dragSpacing(word, 'letters', 5).label, 'Letters · 0.02');
});

test('two fingers move the alignment one place at a time', () => {
  const shift = (raw: string, steps: number) => shiftAlign(choose(raw, 'paragraph'), steps).align;
  const at = (align: string) => `/text align:${align}\nOne`;
  assert.deepEqual([1, 2, 5].map((n) => shift(at('left'), n)), ['center', 'right', 'right']);
  assert.deepEqual([-1, -2].map((n) => shift(at('right'), n)), ['center', 'left']);
  assert.deepEqual([1, 2, -1, -2].map((n) => shift('One', n)), ['center', 'right', 'center', 'left']);
  assert.deepEqual(shiftAlign(choose('One', 'paragraph'), 0).ops, []);
  assert.equal(after('One', shiftAlign(choose('One', 'paragraph'), 2).ops), '/text align:right\nOne');
});

test('angles are set on the paragraph with or in its frame, and on words', () => {
  const turned = (raw: string, scope: Scope, part: AnglePart, degrees: number, start = 0, end?: number) => after(raw, [turnText(choose(raw, scope, start, end), part, degrees)]);
  assert.equal(turned('Space.', 'paragraph', 'frame', -4), '/text turn:-4\nSpace.');
  assert.equal(turned('/text quote, turn:-4\nSpace.', 'paragraph', 'inside', 7.34), '/text quote, turn:-4, tilt:7.3\nSpace.');
  assert.equal(turned('/text turn:-4\nSpace.', 'paragraph', 'frame', 0), 'Space.');
  assert.equal(turned('Every single evening.', 'word', 'frame', -8, 5, 12), 'Every [single :: turn:-8] evening.'); // Not the space before it
  assert.equal(textAngle(choose('/text turn:-4, tilt:9\nSpace.', 'paragraph'), 'inside'), 9);
  assert.deepEqual([hasAngleParts(choose('Space.', 'paragraph')), hasAngleParts(choose('Space.', 'word'))], [true, false]);
});

test('words that were turned together turn on together', () => {
  const raw = 'Every [single evening :: turn:-8] it does.';
  assert.equal(textAngle(choose(raw, 'word', 6, 12), 'frame'), -8);
  assert.equal(after(raw, [turnText(choose(raw, 'word', 6, 12), 'frame', 15)]), 'Every [single evening :: turn:15] it does.');
  assert.equal(after(raw, [turnText(choose(raw, 'word', 13, 20), 'frame', 0)]), 'Every single evening it does.');
});

test('Angle is on the dial for words and paragraphs, but not for all text of a style', () => {
  const options = (scope: Scope) => textMenu(choose('/text turn:-4\nSpace here.', scope)).items.find(({ id }) => id === 'align')!.options!;
  assert.equal(options('paragraph').find(({ id }) => id === 'angle')!.value, '−4°');
  assert.ok(options('word').some(({ id }) => id === 'angle'));
  assert.ok(!options('all').some(({ id }) => id === 'angle'));
  assert.deepEqual(pickText(choose('Space.', 'paragraph'), 'align', 'angle'), { command: 'angle' });
});

test('Clear makes the text straight, another style leaves it as it stands', () => {
  assert.equal(picked('/text quote, turn:-4, tilt:3\nSpace [was :: turn:8] here.', 'paragraph', 'effects/clear'), '/text quote\nSpace was here.');
  assert.match(picked('/text quote, turn:-4\nSpace.', 'paragraph', 'style/caption'), /^\/text caption, turn:-4\n/);
});

test('going back to how a heading looks without a style leaves no trace either', () => {
  const steps = (raw: string, item: string, by: number) => after(raw, liveText(choose(raw, 'paragraph'), item, by).ops);
  for (const item of ['size', 'spacing']) assert.equal(steps(steps('## One', item, 3), item, -3), '## One');
  assert.equal(picked('/text align:center\n## One', 'paragraph', 'align/left'), '## One');
  assert.equal(picked('/style body align:center\n\n/text align:center\n## One', 'paragraph', 'align/left').split('\n\n')[1], '## One');
  // Without a /text line a title would leave the page
  assert.equal(picked('/text align:center\n# One', 'paragraph', 'align/left'), '/text align:left\n# One');
});
