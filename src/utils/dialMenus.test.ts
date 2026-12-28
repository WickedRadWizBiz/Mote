import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PictureChoice, Scope, TextChoice, liveText, pageMenu, pickPage, pickPicture, pickText, pictureMenu, readPage, scopeLabel, textMenu,
} from './dialMenus';
import { parseMoteMarkdown } from './markdownParser';
import { NoteOp, applyOp, joinNote, parseNote } from './noteModel';
import { readPicture } from './pictures';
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

test('no dial offers more than six choices', () => {
  const picture: PictureChoice = { id: 'b1', picture: readPicture('![a](u)')!, height: 240, grid: { width: 342, gap: 12, row: 24 } };
  for (const menu of [textMenu(choose('One two', 'word', 0, 3)), pictureMenu(picture), pageMenu(readPage(new Map()))]) {
    for (const items of [menu.items, ...menu.items.flatMap((item) => (item.options ? [item.options] : []))]) assert.ok(items.length <= 6);
  }
});

test('the same choice writes to the words, the paragraph or the style', () => {
  assert.equal(picked('One two', 'word', 'color/rust', 0, 3), '[One :: color:rust] two');
  assert.equal(picked('One two', 'paragraph', 'color/rust'), '/text color:rust\nOne two');
  assert.equal(picked('One two', 'all', 'color/rust'), '/style body color:rust\nOne two');
  assert.equal(scopeLabel(choose('/text quote\nOne', 'all')), 'All Pull quote');
});

test('alignment and line spacing belong to the paragraph', () => {
  assert.equal(picked('One two', 'word', 'align/center', 0, 3), '/text align:center\nOne two');
  assert.equal(picked('One two', 'word', 'spacing/lines-wider', 0, 3), '/text lines:1.7\nOne two');
});

test('going back to what the style says leaves no trace', () => {
  assert.equal(picked('/text color:rust\nOne', 'paragraph', 'color/ink'), 'One');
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

test('picture choices write short attributes and take them away again', () => {
  const pick = (attrs: string, path: string) => {
    const line = `![a :: ${attrs}](u)`;
    const choice = { id: 'b1', picture: readPicture(line)!, height: 336, grid: { width: 342, gap: 12, row: 24 } };
    const [item, option] = path.split('/');
    return after(line, pickPicture(choice, item, option).ops);
  };
  assert.equal(pick('col:1, span:6, rows:14', 'wrap/beside'), '![a :: col:4, span:3, rows:7, wrap:box](u)');
  assert.equal(pick('col:1, span:3, rows:9', 'layer/under'), '![a :: col:1, span:3, rows:9, under](u)');
  assert.equal(pick('col:1, span:3, rows:9, backdrop', 'layer/text'), '![a :: col:1, span:3, rows:9](u)');
  assert.equal(pick('col:1, span:3, dim:80', 'look/fade'), '![a :: col:1, span:3](u)');
  assert.equal(pick('col:1, span:3, blend:mult', 'look/blend'), '![a :: col:1, span:3, blend:screen](u)');
  assert.equal(pick('col:1, span:3, rows:9', 'frame/circle'), '![a :: col:1, span:3, rows:6.88, round:full](u)');
  assert.equal(pick('col:1, span:3', 'fit/bigger'), '![a :: col:1, span:3, zoom:1.15](u)');
});

test('page choices write the /page line', () => {
  assert.equal(after('# T\n\nOne', pickPage('columns', '62/38').ops), '# T\n/page columns:62/38\n\nOne');
  assert.equal(after('# T\n/page columns:2, fixed\n\nOne', pickPage('columns', '1').ops), '# T\n/page fixed\n\nOne');
});
