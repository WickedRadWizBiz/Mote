import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attrMap } from './attrs';
import { SAMPLE_DOCUMENTS } from '../data/sampleDocuments';
import { getDocumentTitle, parseMoteMarkdown } from './markdownParser';
import { Note, NoteOp, applyOp, blockSource, freePlace, joinNote, pageAttrs, parseNote, sectionOf, sectionsOf, settleNote } from './noteModel';
import { parseRich, plainText } from './richText';

const EXAMPLE = `# The quiet of stone
/style body size:19, lines:1.65
/style quote size:30, color:rust
/page columns:2

/text headline
## The quiet *of stone*

/text byline
By Mara Lind

/text body, dropcap, align:left
The morning sun creeps over the [basalt ledge :: color:rust, size:24] without a sound.

![Quarry at dawn :: col:4, span:3, rows:10, down:2, wrap:box, round:12](photo:k3f9a2)

/text quote
Space was never empty.`;

const ids = (note: Note) => note.blocks.map((block) => block.id);
const texts = (note: Note) => note.blocks.map((block) => block.text);
const op = (raw: string, make: (id: string[]) => NoteOp) => {
  const note = parseNote(raw);
  return joinNote(applyOp(note, make(ids(note))));
};

test('joining a parsed note returns its exact source', () => {
  const cases = [
    ...SAMPLE_DOCUMENTS.map((doc) => doc.content),
    EXAMPLE,
    '# T\n/scrim top\n\n/clip X\n\nOne.\n\nTwo\nlines.',
    '# T\n\nOne.\n\n# Two\n\n![a](u)\n\n/clip X\n\nTail.\n',
    '\n\n  One. \n\n\n \n\nTwo.\n\n',
    '# T\nIntro\n## Sub\nBody\nmore\n### Next\n#### Last',
    'One\n/text quote\nTwo\n![p :: col:1](u)\nThree\n/text body',
    '/text headline\n# Title',
    '  /text quote  \n  Two',
    '# T',
    '',
  ];
  for (const raw of cases) assert.equal(joinNote(parseNote(raw)), raw);
});

test('a note is read into blocks with their /text line', () => {
  const note = parseNote(EXAMPLE);
  assert.deepEqual(note.blocks.map((b) => [b.kind, b.attrsLine]), [
    ['text', '/text headline\n'],
    ['text', '/text byline\n'],
    ['text', '/text body, dropcap, align:left\n'],
    ['picture', ''],
    ['text', '/text quote\n'],
  ]);
  const parsed = parseMoteMarkdown(EXAMPLE);
  assert.deepEqual(parsed.styleLines.map((line) => line.style), ['body', 'quote']);
  assert.equal(attrMap(pageAttrs(parsed.pageLines)).get('columns'), '2');
  assert.deepEqual([...attrMap(pageAttrs(['/page fixed, running:My title'])).keys()], ['fixed', 'running']);
});

test('lines that only look like layout stay prose', () => {
  for (const raw of ['/page is a word', '/text me later', '/style guides matter', '/style body text is long', '/pages columns:2', '/text']) {
    assert.deepEqual(texts(parseNote(raw)), [raw]);
  }
});

test('/text ends the paragraph above it and only counts on the line right before its block', () => {
  const note = parseNote('One\n/text quote\nTwo\n\n/text quote\n\nThree');
  assert.deepEqual(note.blocks.map((b) => [b.text, b.attrsLine]), [['One', ''], ['Two', '/text quote\n'], ['Three', '']]);
});

test('the title is hidden unless a /text line sits right above it', () => {
  assert.deepEqual(texts(parseNote('# Title\n\nBody')), ['Body']);
  const shown = '/text headline\n# Title\n\nBody';
  assert.deepEqual(texts(parseNote(shown)), ['# Title', 'Body']);
  assert.equal(getDocumentTitle(shown), 'Title');
  assert.equal(getDocumentTitle('# The *quiet* [stone :: color:rust]'), 'The quiet stone');
});

test('placed pictures leave the layer lists, unplaced ones stay there', () => {
  const raw = '![a :: under](u)\n![b :: under, col:1, span:6](u)\n![c :: over, page:2](u)\n![d :: over](u)\n![e :: depth, col:1](u)';
  const parsed = parseMoteMarkdown(raw);
  assert.deepEqual(parsed.backdropAssets.map((a) => a.alt), ['a']);
  assert.deepEqual(parsed.overlayAssets.map((a) => a.alt), ['d']);
  assert.deepEqual(parsed.depthSplitAssets.map((a) => a.alt), ['e']);
  assert.deepEqual(parseNote(raw).blocks.map((b) => b.kind), ['picture', 'picture']);
});

test('each change rewrites only its own lines', () => {
  const quote = '/text quote\nSpace was never empty.';
  assert.equal(op(EXAMPLE, (id) => ({ type: 'text', id: id[1], text: 'By Ada' })), EXAMPLE.replace('By Mara Lind', 'By Ada'));
  assert.equal(op(EXAMPLE, (id) => ({ type: 'blockAttrs', id: id[2], patch: { align: 'center' } })), EXAMPLE.replace('align:left', 'align:center'));
  assert.equal(op(EXAMPLE, (id) => ({ type: 'blockAttrs', id: id[3], patch: { col: '1', down: null } })), EXAMPLE.replace('col:4', 'col:1').replace(' down:2,', ''));
  assert.equal(op(EXAMPLE, (id) => ({ type: 'blockAttrs', id: id[4], patch: {}, style: 'caption' })), EXAMPLE.replace(quote, quote.replace('/text quote', '/text caption')));
  assert.equal(op(EXAMPLE, (id) => ({ type: 'range', id: id[4], start: 0, end: 5, patch: { bold: true } })), EXAMPLE.replace('Space', '**Space**'));
  assert.equal(op(EXAMPLE, () => ({ type: 'styleDef', style: 'quote', patch: { size: '34' } })), EXAMPLE.replace('size:30', 'size:34'));
  assert.equal(op(EXAMPLE, () => ({ type: 'pageAttrs', section: 0, patch: { columns: null } })), EXAMPLE.replace('/page columns:2\n', ''));
  assert.equal(op(EXAMPLE, (id) => ({ type: 'remove', id: id[4] })), EXAMPLE.replace(`\n\n${quote}`, ''));
});

test('new layout lines go below the title', () => {
  const add = (raw: string) => op(raw, () => ({ type: 'pageAttrs', section: 0, patch: { columns: '2' } }));
  assert.equal(add('# T\n/scrim top\n\nOne'), '# T\n/page columns:2\n/scrim top\n\nOne');
  assert.equal(add('# T\n/style body size:20\n\nOne'), '# T\n/style body size:20\n/page columns:2\n\nOne');
  assert.equal(add('# T'), '# T\n/page columns:2');
  assert.equal(add('One'), '/page columns:2\nOne');
  assert.equal(add('/text headline\n# T\n\nOne'), '/text headline\n# T\n/page columns:2\n\nOne');
  assert.equal(add('/text headline\n# T'), '/text headline\n# T\n/page columns:2');
});

test('a /text line comes and goes without joining paragraphs', () => {
  const style = (raw: string, i: number, patch: Extract<NoteOp, { type: 'blockAttrs' }>) => op(raw, (id) => ({ ...patch, id: id[i] }));
  const to = (name: 'quote' | 'body') => ({ type: 'blockAttrs' as const, id: '', patch: {}, style: name });
  assert.equal(style('One\n\nTwo', 1, to('quote')), 'One\n\n/text quote\nTwo');
  assert.equal(style('One\n\n/text quote\nTwo', 1, to('body')), 'One\n\nTwo');
  assert.equal(style('One\n/text quote\nTwo', 1, to('body')), 'One\n/text body\nTwo');
  assert.equal(style('## Sub', 0, to('body')), '/text body\n## Sub');
  assert.equal(style('## Sub', 0, { type: 'blockAttrs', id: '', patch: { color: 'rust' } }), '/text color:rust\n## Sub');
});

test('insert, move and remove keep every id and undo each other', () => {
  const raw = '# T\n\nOne\n\nTwo\n\nThree';
  const note = parseNote(raw);
  const [one, two, three] = ids(note);

  const added = applyOp(note, { type: 'insert', beforeId: two, source: '![p :: col:1](u)' });
  assert.equal(joinNote(added), '# T\n\nOne\n\n![p :: col:1](u)\n\nTwo\n\nThree');
  const picture = ids(added)[1];
  assert.deepEqual(ids(added), [one, picture, two, three]);
  assert.equal(joinNote(applyOp(added, { type: 'remove', id: picture })), raw);

  const moved = applyOp(added, { type: 'move', id: picture, beforeId: null });
  assert.deepEqual(ids(moved), [one, two, three, picture]);
  assert.equal(joinNote(moved), '# T\n\nOne\n\nTwo\n\nThree\n\n![p :: col:1](u)');
  assert.equal(joinNote(applyOp(moved, { type: 'move', id: picture, beforeId: two })), joinNote(added));
  assert.equal(applyOp(added, { type: 'move', id: picture, beforeId: two }), added);
  assert.equal(joinNote(applyOp(parseNote(''), { type: 'insert', beforeId: null, source: 'Hi' })), 'Hi');
});

test('moving one of two equal blocks keeps their ids apart', () => {
  const note = parseNote('Same\n\nOther\n\nSame');
  const [first, other, last] = ids(note);
  assert.deepEqual(ids(applyOp(note, { type: 'move', id: first, beforeId: null })), [other, last, first]);
});

test('ids survive edits from elsewhere', () => {
  const note = parseNote('One\n\nTwo\n\nThree');
  const [one, two, three] = ids(note);
  assert.deepEqual(ids(parseNote('One\n\nTwo changed\n\nThree', note)), [one, two, three]);
  assert.deepEqual(ids(parseNote('Three\n\nTwo\n\nOne', note)), [three, two, one]);
  const longer = ids(parseNote('One\n\nNew\n\nTwo\n\nThree', note));
  assert.deepEqual([longer[0], longer[2], longer[3]], [one, two, three]);
  assert.ok(!ids(note).includes(longer[1]));
  assert.notDeepEqual(ids(parseNote('One\n\nTwo\n\nThree')), ids(note));
});

test('typing a blank line splits a block, and the new paragraph keeps the look', () => {
  const typed = (raw: string, text: string) => {
    const note = parseNote(raw);
    const [id] = ids(note);
    const settled = settleNote(applyOp(note, { type: 'text', id, text }), id);
    assert.equal(ids(settled)[0], id);
    return joinNote(settled);
  };
  assert.equal(typed('/text quote, color:rust\nOne\n\nEnd', 'One\n\nTwo'), '/text quote, color:rust\nOne\n\n/text quote, color:rust\nTwo\n\nEnd');
  assert.equal(typed('/text body, dropcap, size:20\nOne', 'One\n\nTwo'), '/text body, dropcap, size:20\nOne\n\n/text body, size:20\nTwo');
  assert.equal(typed('/text headline\nOne', 'One\n\nTwo'), '/text headline\nOne\n\nTwo');
});

test('emptying a block removes its /text line', () => {
  const note = parseNote('One\n\n/text quote\nTwo\n\nThree');
  const id = ids(note)[1];
  const settled = settleNote(applyOp(note, { type: 'text', id, text: '' }), id);
  assert.deepEqual(settled.blocks.map((b) => [b.text, b.attrsLine]), [['One', ''], ['Three', '']]);
});

test('a new look on a paragraph that holds a blank line keeps its /text line', () => {
  const note = parseNote('/text quote, color:rust\nStone.\n\nTail.');
  const [id] = ids(note);
  const typed = applyOp(note, { type: 'text', id, text: 'Stone.\n\nMore' });
  const next = applyOp(typed, { type: 'blockAttrs', id, patch: { align: 'center' } });
  assert.equal(joinNote(next), '/text quote, color:rust, align:center\nStone.\n\nMore\n\nTail.');
});

const WRAPPED = '![a :: col:4, span:3, wrap:box](u)';

test('nothing new goes between a wrapped picture and its paragraph', () => {
  const note = parseNote(`One.\n\n${WRAPPED}\n\nTwo.\n\n![b](v)\n\nThree.`);
  const [, picture, two, , three] = ids(note);
  assert.equal(freePlace(note, two), picture);
  assert.equal(freePlace(note, three), three);
  assert.equal(freePlace(note, null), null);
});

test('large words change, move past whole paragraphs, and go', () => {
  const raw = `# T\n/clip SEA\n/punch LIGHT\n\nOne.\n\n${WRAPPED}\n\nTwo.`;
  const note = parseNote(raw);
  assert.equal(joinNote(applyOp(note, { type: 'mask', ref: 'top:1', words: 'DARK :: x' })), raw.replace('LIGHT', 'DARK x'));
  assert.equal(joinNote(applyOp(note, { type: 'mask', ref: 'top:0', patch: { fill: ['rust'] } })), raw.replace('SEA', 'SEA :: fill:rust'));
  assert.equal(joinNote(applyOp(note, { type: 'removeMask', ref: 'top:0' })), raw.replace('/clip SEA\n', ''));

  let moved = applyOp(note, { type: 'moveMask', ref: 'top:0', by: 1 });
  const step = (by: 1 | -1) => (moved = applyOp(moved, { type: 'moveMask', ref: moved.blocks.find((b) => b.kind === 'mask')!.id, by }));
  const first = `# T\n/punch LIGHT\n\nOne.\n\n/clip SEA :: here\n\n${WRAPPED}\n\nTwo.`;
  assert.equal(joinNote(moved), first);
  assert.deepEqual(parseMoteMarkdown(first).clippedSections.map(({ text }) => text), ['LIGHT']);
  assert.match(joinNote(step(1)), /Two\.\n\n\/clip SEA :: here$/);
  assert.equal(joinNote(step(-1)).trimEnd(), first);
  assert.match(joinNote(step(-1)), /\/clip SEA :: here\n\nOne\./);
  assert.equal(joinNote(step(-1)), joinNote(moved));
  assert.ok(!joinNote(applyOp(moved, { type: 'removeMask', ref: moved.blocks[0].id })).includes('SEA'));
  assert.equal(parseMoteMarkdown('/clip A :: B').clippedSections[0].text, 'A :: B');
});

const PAGES = '# T\n/page fixed, columns:2\n\nOne.\n\n![a :: page:1, col:1, span:3, row:4, rows:6](u)\n\nTwo.\n\n/page columns:1, fill:sand\n\nThree.\n\n![b](v)\n';
const sectionTexts = (raw: string) => sectionsOf(parseNote(raw)).map(({ attrs, blocks }) => [attrs, ...blocks.map((b) => b.text)]);

test('each /page line after the first starts a section with its own look', () => {
  assert.deepEqual(sectionTexts(PAGES), [
    ['fixed, columns:2', 'One.', '![a :: page:1, col:1, span:3, row:4, rows:6](u)', 'Two.'],
    ['columns:1, fill:sand', 'Three.', '![b](v)'],
  ]);
  assert.deepEqual(sectionTexts('One.'), [['', 'One.']]);
  assert.deepEqual(sectionTexts('One.\n/page columns:1\nTwo.\n/page columns:2\n'), [['columns:1', 'One.', 'Two.'], ['columns:2']]);
  const note = parseNote(PAGES);
  assert.deepEqual(note.blocks.map(({ id }) => sectionOf(note, id)), [0, 0, 0, 1, 1]);
  assert.equal(joinNote(note), PAGES);
});

test('fixed pages can be turned on and off without a trace', () => {
  const set = (raw: string, fixed: boolean) => joinNote(applyOp(parseNote(raw), { type: 'pageAttrs', section: 0, patch: { fixed: fixed || null } }));
  for (const raw of ['# T\n\nOne.', 'One.', '# T\n/page columns:2\n\nOne.', '# T\n/page columns:2\n\nOne.\n\n/page columns:1\n\nTwo.\n']) {
    assert.match(set(raw, true), /\/page (columns:2, )?fixed/);
    assert.equal(set(set(raw, true), false), raw);
  }
  // The first of several lines has to stay, or the second one would become the first
  assert.equal(set('/page fixed\nOne.\n\n/page columns:2\n\nTwo.', false), '/page columns:1\nOne.\n\n/page columns:2\n\nTwo.');
});

test('a page is added after its section, and joined to the one before', () => {
  const note = parseNote(PAGES);
  const added = applyOp(note, { type: 'addSection', after: 0, attrs: 'columns:2' });
  assert.deepEqual(sectionTexts(joinNote(added)).map((section) => section.length - 1), [3, 0, 2]);
  assert.deepEqual(ids(added), ids(note));
  assert.equal(joinNote(applyOp(added, { type: 'joinSection', section: 1 })), PAGES);
  const joined = applyOp(note, { type: 'joinSection', section: 1 });
  assert.equal(sectionsOf(joined).length, 1);
  assert.deepEqual(ids(joined), ids(note));
  assert.equal(applyOp(note, { type: 'joinSection', section: 0 }), note);
  assert.equal(joinNote(applyOp(parseNote('/page fixed\nOne.'), { type: 'addSection', after: 0, attrs: 'columns:1' })), '/page fixed\nOne.\n\n/page columns:1\n');
});

test('blocks go to the end of a section', () => {
  const note = parseNote(PAGES);
  const wrote = applyOp(note, { type: 'insert', beforeId: null, section: 0, source: 'New.' });
  assert.deepEqual(sectionTexts(joinNote(wrote))[0].slice(-2), ['Two.', 'New.']);
  const [, picture] = ids(note);
  const moved = applyOp(note, { type: 'move', id: picture, beforeId: null, section: 1 });
  assert.match(sectionTexts(joinNote(moved))[1].at(-1)!, /^!\[a/);
  assert.equal(moved.blocks.at(-1)!.id, picture);
  const back = applyOp(moved, { type: 'move', id: picture, beforeId: null, section: 0 });
  assert.deepEqual(sectionTexts(joinNote(back)).map((section) => section.length - 1), [3, 2]);
});

/** Enter at a visible character of a block, which returns the note and the new block. */
const enter = (note: Note, index: number, at: number) => {
  const next = applyOp(note, { type: 'split', id: note.blocks[index].id, at });
  return { next, added: next.blocks[index + 1] };
};

test('Enter starts the next paragraph, and an empty one leaves nothing behind', () => {
  const raw = '# T\n\nOne stone.\n\nTwo.\n';
  const note = parseNote(raw);
  const { next, added } = enter(note, 0, 10);
  assert.deepEqual([next.blocks.length, added.text, next.blocks[0].id], [3, '', note.blocks[0].id]);
  // Leaving the first paragraph may not take the empty one away
  assert.equal(settleNote(next, next.blocks[0].id), next);
  assert.equal(joinNote(settleNote(next, added.id)), raw);
  const written = applyOp(next, { type: 'text', id: added.id, text: 'New.' });
  assert.equal(joinNote(settleNote(written, added.id)), '# T\n\nOne stone.\n\nNew.\n\nTwo.\n');
  const last = enter(note, 1, 4);
  assert.equal(joinNote(settleNote(last.next, last.added.id)), raw, 'also at the end of the note');
});

test('Enter inside a paragraph keeps its look and its formatting', () => {
  const note = parseNote('/text intro, dropcap, color:rust\nA **bold word** here.\n\n/text headline\nThe quiet stone\n\n## Marble and lime');
  const intro = enter(note, 0, 7);
  assert.equal(intro.added.attrsLine, '/text intro, color:rust\n');
  assert.deepEqual([intro.next.blocks[0].text, intro.added.text], ['A **bold** ', '**word** here.']);
  assert.equal(enter(note, 1, 9).added.attrsLine, '', 'a headline is followed by plain text');
  assert.equal(enter(note, 2, 7).added.text, 'and lime');
  const joined = applyOp(intro.next, { type: 'joinText', id: intro.added.id });
  assert.deepEqual([joined.blocks.length, getDocumentTitle(joined.blocks[0].text)], [3, getDocumentTitle('A **bold** **word** here.')]);
});

test('a paragraph is only joined to text right before it', () => {
  const note = parseNote('/page fixed\n\nOne.\n\n![a](u)\n\nTwo.\n\n/page columns:2\n\nThree.');
  for (const { id } of note.blocks) assert.equal(applyOp(note, { type: 'joinText', id }), note);
  const spaced = parseNote('One  \n\ntwo.\n\n\nThree.');
  assert.equal(joinNote(applyOp(spaced, { type: 'joinText', id: spaced.blocks[1].id })), 'One  two.\n\n\nThree.');
  const plain = parseNote('One.\n\nTwo.\n\nThree.');
  assert.equal(joinNote(applyOp(plain, { type: 'joinText', id: plain.blocks[1].id })), 'One.Two.\n\nThree.');
});

test('Enter at the start of a paragraph puts an empty one above it', () => {
  const raw = '# T\n\n/text intro, dropcap, color:rust\nOne *stone*.\n\nTwo.';
  const note = parseNote(raw);
  const { next } = enter(note, 0, 0);
  const [above, text] = next.blocks;
  assert.deepEqual([next.blocks.length, above.text, above.attrsLine, text], [3, '', '/text intro, color:rust\n', note.blocks[0]]);
  assert.equal(joinNote(settleNote(next, text.id, false)), raw, 'nothing is left of it');
  assert.equal(settleNote(next, text.id, true), next, 'it stays while something is typed');
  assert.equal(joinNote(applyOp(next, { type: 'joinText', id: text.id })), raw, 'Backspace takes it away');
  const written = applyOp(next, { type: 'text', id: above.id, text: 'New.' });
  assert.equal(joinNote(settleNote(written, above.id, false)), '# T\n\n/text intro, color:rust\nNew.\n\n/text intro, dropcap, color:rust\nOne *stone*.\n\nTwo.');
});

test('the look of a paragraph without text is never written', () => {
  const { next, added } = enter(parseNote('/text color:rust\nOne.\n\nTwo.'), 0, 4);
  assert.equal(added.attrsLine, '/text color:rust\n');
  assert.equal(joinNote(next).match(/\/text/g)?.length, 1);
  assert.deepEqual(parseNote(joinNote(next)).blocks.map((b) => blockSource(b)), ['/text color:rust\nOne.', 'Two.']);
  assert.match(joinNote(applyOp(next, { type: 'text', id: added.id, text: 'New.' })), /One\.\n\n\/text color:rust\nNew\.\n\nTwo/);
});

test('Enter at the end of a headline, byline, intro, caption or pull quote starts normal text', () => {
  const own = (style: string) => parseNote(`/text ${style}, color:rust\nOne two.\n\nThree.`);
  for (const style of ['headline', 'byline', 'intro', 'caption', 'quote']) {
    const { next, added } = enter(own(style), 0, 8);
    assert.equal(added.attrsLine, '', style);
    const written = settleNote(applyOp(next, { type: 'text', id: added.id, text: 'New.' }), added.id);
    assert.equal(joinNote(written), `/text ${style}, color:rust\nOne two.\n\nNew.\n\nThree.`);
  }
  // In the middle both parts stay what they were. Only a headline and a byline are one line
  for (const style of ['intro', 'caption', 'quote']) assert.equal(enter(own(style), 0, 4).added.attrsLine, `/text ${style}, color:rust\n`, `in the middle of ${style}`);
  for (const style of ['headline', 'byline']) assert.equal(enter(own(style), 0, 4).added.attrsLine, '', `in the middle of ${style}`);
  assert.equal(enter(parseNote('/text body, size:20\nOne.'), 0, 4).added.attrsLine, '/text body, size:20\n');
});

test('several paragraphs pasted over the words of a layout are normal text after the first', () => {
  const note = parseNote('/text quote, size:62, by:layout..au9j1hp39e\nBegin.\n\nEnd.');
  const [{ id }] = note.blocks;
  const settled = settleNote(applyOp(note, { type: 'text', id, text: 'One.\n\nTwo.' }), id);
  assert.deepEqual(settled.blocks.map(({ text, attrsLine }) => [text, attrsLine !== '']), [['One.', true], ['Two.', false], ['End.', false]]);
});

test('Enter and Backspace anywhere in formatted text give it back, also when the note is read in between', () => {
  const texts = ['Some *slanted words*', 'a **bold *both* b**old [red **leaf** x :: color:rust] end', '***x y***z', '__one__ _two three_'];
  const letters = (text: string) => parseRich(text).flatMap(({ text, bold, italic, attrs }) => [...text].filter((c) => c.trim()).map((c) => [c, bold, italic, attrs].join()));
  for (const text of texts) {
    for (let at = 1; at < plainText(text).length; at++) {
      const { next } = enter(parseNote(text), 0, at);
      const read = parseNote(joinNote(next));
      const joined = applyOp(read, { type: 'joinText', id: read.blocks[1].id });
      assert.deepEqual([joined.blocks.length, letters(joined.blocks[0].text)], [1, letters(text)], `${text} @${at}: ${joined.blocks[0].text}`);
    }
  }
  const { next, added } = enter(parseNote(texts[0]), 0, 8);
  assert.equal(joinNote(applyOp(next, { type: 'joinText', id: added.id })), texts[0]);
});

test('a page breaks right before a paragraph, and joining takes the break away', () => {
  for (const raw of [PAGES, '# T\n/page fixed\n\nOne.\n\nTwo.', '/page fixed\nOne.\nTwo.\n\n/text quote\nThree.\n']) {
    const note = parseNote(raw);
    const { id } = note.blocks[1];
    const broken = applyOp(note, { type: 'breakSection', beforeId: id, attrs: 'columns:3' });
    assert.equal(sectionOf(broken, id), 1);
    assert.deepEqual(ids(broken), ids(note));
    assert.equal(sectionsOf(broken)[1].attrs, 'columns:3');
    assert.equal(sectionTexts(joinNote(applyOp(broken, { type: 'joinSection', section: 1 }))).length, sectionTexts(raw).length);
  }
  // The first line speaks for the whole note, so it goes above the break
  const late = parseNote('One.\n\nTwo.\n\n/page fixed\n\nThree.');
  assert.equal(joinNote(applyOp(late, { type: 'breakSection', beforeId: late.blocks[1].id, attrs: 'columns:2' })), '/page fixed\nOne.\n\n/page columns:2\n\nTwo.\n\n\nThree.');
  const none = parseNote('One.\n\nTwo.');
  assert.equal(applyOp(none, { type: 'breakSection', beforeId: none.blocks[1].id, attrs: '' }), none);
});

test('joining pages keeps the paragraphs apart when no blank lines stand around the break', () => {
  for (const [before, after] of [['\n', '\n'], ['\n', '\n\n'], ['\n\n', '\n'], ['\n\n', '\n\n']]) {
    const note = parseNote(`/page fixed\n\nOne.${before}/page columns:2${after}Two.`);
    const joined = joinNote(applyOp(note, { type: 'joinSection', section: 1 }));
    assert.equal(joined, '/page fixed\n\nOne.\n\nTwo.');
  }
});

test('taking a page line out never runs a paragraph into another line', () => {
  const texts = (note: Note) => note.blocks.map((block) => blockSource(block));
  for (const source of ['One.\n/page columns:2\n/scrim top\nTwo.', '/clip HORIZON\n\n/page columns:2\nTwo.', '/clip HORIZON\n\n/page columns:2\n/text intro\nTwo.', 'One.\n\n/page columns:2\n  Two.']) {
    const note = parseNote(`/page fixed\n\n${source}`);
    assert.deepEqual(texts(applyOp(note, { type: 'joinSection', section: 1 })), texts(note), source);
  }
  const late = parseNote('One.\n/page fixed, columns:2\nTwo.\n\nThree.');
  const broken = applyOp(late, { type: 'breakSection', beforeId: late.blocks[0].id, attrs: 'columns:1' });
  assert.deepEqual(texts(broken), ['One.', 'Two.', 'Three.']);
});

test('an angle belongs to one paragraph, not to those that are split off', () => {
  const note = parseNote('/text turn:-4, tilt:3, align:left\nOne two');
  const split = joinNote(applyOp(note, { type: 'split', id: note.blocks[0].id, at: 3 }));
  assert.match(split, /^\/text turn:-4, tilt:3, align:left\nOne\s+\/text align:left\n ?two$/);
  const typed = applyOp(note, { type: 'text', id: note.blocks[0].id, text: 'One\n\ntwo' });
  assert.equal((joinNote(settleNote(typed, typed.blocks[0].id)).match(/turn:/g) ?? []).length, 1);
});

test('angles are read as part of the look, and a line with nothing else than one is no text', () => {
  const [block] = parseNote('/text turn:-4\nWords').blocks;
  assert.deepEqual([block.attrsLine.trim(), block.text], ['/text turn:-4', 'Words']);
  assert.equal(joinNote(parseNote('/text turn:-4\nWords')), '/text turn:-4\nWords');
});
