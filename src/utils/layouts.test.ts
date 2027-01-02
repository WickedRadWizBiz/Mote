import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLE_DOCUMENTS } from '../data/sampleDocuments';
import { AttrPatch, attrMap } from './attrs';
import { isLayoutLine, parsePictureLine } from './directives';
import { LAYOUTS, LayoutName, applyLayout, canHaveCap, estimateLines, layoutOf, needsPicture } from './layouts';
import { Note, NoteOp, applyOp, blockSource, joinNote, parseNote, sectionsOf } from './noteModel';
import { readPicture } from './pictures';

const LONG = 'The morning sun creeps over the basalt ledge without a sound. Space on a page was never empty; it was the breath between stones, the pause that lets a sentence settle into memory. Remove the noise and the mind stops scanning, then gives itself over to the work. '.repeat(3).trim();
const photo = (name: string, attrs = '') => `![${name}${attrs ? ` :: ${attrs}` : ''}](https://example.com/${name}.jpg)`;

const NOTES: Record<string, string> = {
  ...Object.fromEntries(SAMPLE_DOCUMENTS.map(({ id, content }) => [id, content])),
  new: '# Untitled Solitude\n/scrim radial\n/clip HORIZON\n\nBegin your thought here...',
  empty: '',
  title: '# The quiet of stone',
  picture: photo('A'),
  'title and picture': `# T\n\n${photo('A')}\n`,
  plain: `A short first line\n\n${LONG}\n\n${LONG}`,
  'one paragraph': '# Hello\n\nOnly this.',
  full: `# The quiet of stone\n/style body size:18\n\nBy Mara Lind\n\nA week in a disused quarry, where the only clock is the light on the wall.\n\n${LONG}\n\n${photo('A')}\n\nThe ledge at dawn.\n\n“Space was never empty.”\n\n— Mara Lind\n\n${LONG}\n\n${photo('B', 'col:4, span:3, rows:10, wrap:box, round:12')}\n\n${LONG}\n\n${photo('C')}`,
  styled: `/text headline, size:30, color:rust\n# My title\n/page columns:3, fill:sage 40%, fixed\n\n/text byline, align:right\nBy Me\n\n/text body, dropcap, size:16\n${LONG}\n\n/text quote, size:20\nMine.\n\n/text caption\nSmall.\n\n${LONG}`,
  sections: `# T\n/page fixed, columns:2\n\n${LONG}\n\n/page columns:3, fill:sand\n\n## Second\n\n${LONG}\n\n${photo('A')}\n\n${LONG}\n\n/page columns:2\n\nLast.`,
  'page line below': `One line\n\n${photo('A')}\n\n${photo('B')}\n\n/page columns:2\n\n${LONG}`,
  shapes: `# T\n\n![Box :: page:1, row:4, col:1, span:2, rows:4, fill:sand](shape:box)\n\n${LONG}\n\n![Stamp :: over, page:1, row:2, col:5, span:1, rows:3](https://example.com/s.png)`,
};

/** Everything that is not layout, in order. Pictures count by name, because they may move past text. */
const wordsOf = (raw: string) => {
  const lines = raw.split('\n').filter((line) => line.trim() && !isLayoutLine(line));
  return { words: lines.filter((line) => !parsePictureLine(line)).join('\n'), pictures: lines.flatMap((line) => parsePictureLine(line)?.url ?? []).sort() };
};
const lay = (raw: string, layout: LayoutName, section = 0) => {
  const result = applyLayout(parseNote(raw), section, layout);
  return { raw: joinNote(result.note), section: result.section };
};
/** A note without the marks that layouts leave in it for each other. */
const shown = (raw: string) => raw.replace(/, (by|was)(:[^,\]\n]*)?/g, '');
const names = LAYOUTS.map(({ id }) => id);

test('a layout never changes the words, their order or which pictures there are', () => {
  for (const [name, raw] of Object.entries(NOTES)) {
    for (let section = 0; section < sectionsOf(parseNote(raw)).length; section++) {
      for (const layout of names) assert.deepEqual(wordsOf(lay(raw, layout, section).raw), wordsOf(raw), `${layout} on ${name}, section ${section}`);
    }
  }
});

test('applying a layout twice changes nothing more, and the source reads back the same', () => {
  for (const [name, raw] of Object.entries(NOTES)) {
    for (const layout of names) {
      const once = lay(raw, layout);
      assert.equal(lay(once.raw, layout, once.section).raw, once.raw, `${layout} on ${name}`);
      assert.equal(joinNote(parseNote(once.raw)), once.raw);
      assert.equal(layoutOf(sectionsOf(parseNote(once.raw))[once.section].attrs), layout, `${layout} on ${name} is named on its page`);
    }
  }
});

test('any layout after any other keeps the words, and leaves no sizes, places or pages of the first one', () => {
  for (const raw of [NOTES.full, NOTES.new, NOTES['doc-1'], NOTES.plain]) {
    for (const first of names) {
      for (const second of names) {
        const a = lay(raw, first);
        const b = lay(a.raw, second, a.section);
        assert.deepEqual(wordsOf(b.raw), wordsOf(raw), `${first}, then ${second}`);
        if (first === 'quote' || second === 'quote') continue;
        assert.equal(sectionsOf(parseNote(b.raw)).length, sectionsOf(parseNote(lay(raw, second).raw)).length, `${first}, then ${second}: as many page breaks`);
        assert.equal((b.raw.match(/scrim:bottom/g) ?? []).length, second === 'cover' && /!\[/.test(raw) ? 1 : 0, `${first}, then ${second}`);
      }
    }
  }
});

const pairs = names.flatMap((first) => names.map((second) => [first, second] as const));

test('any layout after any other gives the same as the second one alone', () => {
  for (const [name, raw] of Object.entries(NOTES)) {
    for (let section = 0; section < sectionsOf(parseNote(raw)).length; section++) {
      for (const [first, second] of pairs) {
        const a = lay(raw, first, section);
        assert.equal(lay(a.raw, second, a.section).raw, lay(raw, second, section).raw, `${first}, then ${second} on ${name}, section ${section}`);
      }
    }
  }
});

test('paragraphs stay apart when blank lines around the lines of a layout are taken out by hand', () => {
  const paragraphs = (raw: string) => parseNote(raw).blocks.flatMap(({ kind, text }) => (kind === 'text' && !text.startsWith('# ') ? [text] : []));
  let seed = 7;
  const random = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
  /** Each blank line next to a line with a mark goes, or stays, by chance. */
  const tighten = (raw: string) => {
    const lines = raw.split('\n');
    const isLaid = (line: string | undefined) => line !== undefined && /by:layout\./.test(line);
    return lines.filter((line, i) => line !== '' || !(isLaid(lines[i - 1]) || isLaid(lines[i + 1])) || random(2)).join('\n');
  };
  const notes = { ...NOTES, tight: `One.\n/page fixed, columns:2\n/scrim top\nTwo.\n${photo('A')}\nThree.\n/text quote\nFour.\n/page columns:3\nFive.\n${photo('B')}\n${LONG}` };
  for (const [name, raw] of Object.entries(notes)) {
    for (let run = 0; run < 20; run++) {
      let now = raw;
      const steps: string[] = [];
      for (let step = 0; step < 5; step++) {
        const layout = names[random(names.length)];
        const section = random(sectionsOf(parseNote(now)).length);
        steps.push(`${layout}@${section}`);
        now = tighten(lay(now, layout, section).raw);
        assert.deepEqual(paragraphs(now), paragraphs(raw), `${steps.join(', ')} on ${name}`);
        assert.deepEqual(wordsOf(now), wordsOf(raw), `${steps.join(', ')} on ${name}`);
      }
    }
  }
});

test('a picture that the person moved after a layout stays there, and the others go back in their order', () => {
  const order = (raw: string) => parseNote(raw).blocks.map(({ kind, text }) => (kind === 'picture' ? parsePictureLine(text)!.alt : text.slice(0, 5)));
  const raw = `# T\n\nAlpha ${LONG}\n\nBeta ${LONG}\n\n${photo('A')}\n\nGamma ${LONG}`;
  for (const second of names.filter((name) => name !== 'cover' && name !== 'quote')) {
    const cover = applyLayout(parseNote(raw), 0, 'cover').note;
    const { id } = cover.blocks.find(({ kind }) => kind === 'picture')!;
    const moved = applyOp(cover, { type: 'move', id, beforeId: null });
    assert.deepEqual(order(lay(joinNote(moved), second).raw), ['# T', 'Alpha', 'Beta ', 'Gamma', 'A'], second);
    assert.deepEqual(order(lay(joinNote(cover), second).raw), ['# T', 'Alpha', 'Beta ', 'A', 'Gamma'], `${second}, not moved`);
  }
  for (const rest of [`${photo('B')}\n\n${photo('C', 'under')}\nText.`, `${photo('B')}\n\n${photo('C')}\n\nText.`]) {
    const three = `${photo('A')}\n${rest}`;
    const quote = lay(three, 'quote');
    for (const second of names) assert.equal(lay(quote.raw, second, quote.section).raw, lay(three, second).raw, second);
  }
});

test('what the person changes between two layouts is there after the second one, as if it always was', () => {
  const find = (note: Note, words: string) => note.blocks.find(({ text }) => text.includes(words))!.id;
  const edits: [string, (note: Note) => NoteOp][] = [
    ['the color of a paragraph', (note) => ({ type: 'blockAttrs', id: find(note, 'The morning'), patch: { color: 'rust' } })],
    ['the size of a quote', (note) => ({ type: 'blockAttrs', id: find(note, 'Space was never'), patch: { size: '33' } })],
    ['a drop cap', (note) => ({ type: 'blockAttrs', id: find(note, 'The morning'), patch: { dropcap: 'off' } })],
    ['the style of a paragraph', (note) => ({ type: 'blockAttrs', id: find(note, 'A week in'), patch: {}, style: 'caption' })],
    ['a round frame', (note) => ({ type: 'blockAttrs', id: find(note, '![C'), patch: { round: '20' } })],
    ['a blurred picture', (note) => ({ type: 'blockAttrs', id: find(note, '![B'), patch: { blur: '4', blend: 'mult' } })],
    ['a note style', () => ({ type: 'styleDef', style: 'body', patch: { color: 'moss' } })],
    ['the fill of the page', () => ({ type: 'pageAttrs', section: 0, patch: { fill: ['sage 40%'] } })],
  ];
  // A page line that is there already, so that a new fill has a place without a layout, too
  const full = NOTES.full.replace('/style', '/page fixed\n/style');
  for (const [what, edit] of edits) {
    for (const [first, second] of pairs) {
      const a = applyLayout(parseNote(full), 0, first);
      const b = applyLayout(applyOp(a.note, edit(a.note)), a.section, second);
      const plain = parseNote(full);
      const label = `${what}, between ${first} and ${second}`;
      assert.equal(joinNote(b.note), joinNote(applyLayout(applyOp(plain, edit(plain)), 0, second).note), label);
      const raw = joinNote(b.note);
      // A picture that fills the page up to its corners has its round frame again after the next layout
      if (!/bleed[^\]]*was:[^\]]*round:20/.test(raw)) assert.equal(joinNote(applyOp(b.note, edit(b.note))), raw, `${label}: still there`);
    }
  }
});

test('pages that somebody changed stay as they are', () => {
  const essay = lay(NOTES.full, 'essay').raw;
  const own = parseNote(essay);
  const looks: AttrPatch[] = [{ fill: ['sage 40%'] }, { columns: '3' }, { numbers: 'off' }];
  const changed = looks.map((patch) => joinNote(applyOp(own, { type: 'pageAttrs', section: 1, patch })));
  for (const raw of changed) {
    for (const second of names.filter((name) => name !== 'essay')) {
      const kept = shown(raw).split('\n').filter((line) => line.startsWith('/page'))[1];
      assert.ok(shown(lay(raw, second).raw).includes(kept), `${kept} after ${second}`);
    }
  }
  // Numbers that were turned off stay off, layout after layout
  const { note } = applyLayout(applyOp(own, { type: 'pageAttrs', section: 0, patch: { numbers: null, running: null } }), 0, 'story');
  assert.doesNotMatch(shown(joinNote(applyLayout(note, 0, 'cover').note)), /numbers|running/);
});

test('a page with a layout of its own is not taken along by the one before it', () => {
  const cover = lay(NOTES.full, 'cover');
  const opener = lay(cover.raw, 'opener', 1);
  const again = lay(opener.raw, 'story', 0);
  assert.deepEqual(sectionsOf(parseNote(again.raw)).map(({ attrs }) => layoutOf(attrs)), ['story', 'opener']);
  assert.equal(lay(opener.raw, 'story', 1).raw, lay(lay(opener.raw, 'essay', 1).raw, 'story', 1).raw);
  // The title page before a quote changes alone, and so does the quote after that
  const quote = lay(NOTES.full, 'quote');
  const title = lay(quote.raw, 'opener', 0);
  assert.deepEqual(sectionsOf(parseNote(title.raw)).map(({ attrs }) => layoutOf(attrs)), ['opener', 'quote', 'story']);
  assert.deepEqual(sectionsOf(parseNote(lay(title.raw, 'story', 1).raw)).map(({ attrs }) => layoutOf(attrs)), ['opener', 'story']);
});

test('the words of a quote page are never a title, a name, a caption or a list', () => {
  const quoteOf = (raw: string) => parseNote(lay(raw, 'quote').raw).blocks.find(({ attrsLine }) => attrsLine.startsWith('/text quote'))?.text;
  assert.equal(quoteOf('/text headline, color:rust\n# Mine\n\nBy Mara Lind\n\n- one\n- two\n\nThe ledge remembers.'), 'The ledge remembers.');
  assert.equal(quoteOf(`# T\n\n${photo('A')}\n\nThe lower cut.\n\nThe ledge remembers.`), 'The ledge remembers.');
  assert.equal(quoteOf('/text caption\nA caption.\n\n/text intro\nAn intro.\n\nThe ledge remembers.'), 'The ledge remembers.');
  const { raw } = lay(`# Tide\n\nBy Mara Lind\n\nThe ledge remembers.\n\n${photo('A')}\n\n${LONG}`, 'quote');
  const [cover] = sectionsOf(parseNote(raw));
  assert.ok(!needsPicture(cover.attrs, cover.blocks), 'its cover takes the picture of the note');
});

test('a layout finds the title below a picture, and keeps a caption with its picture', () => {
  const raw = `${photo('A')}\n\nThe lower cut.\n\n${LONG}\n\n${LONG}`;
  assert.match(shown(lay(raw, 'story').raw), /\/text caption\nThe lower cut\./, 'and not as an intro');
  for (const layout of names) if (layout !== 'quote') assert.match(shown(lay(`${photo('A')}\n\n# Tide\n\n${LONG}`, layout).raw), /\/text headline, size:\d+\n# Tide/, layout);
});

test('drop caps start with a letter, on a paragraph with some lines', () => {
  assert.ok(canHaveCap(LONG, 140) && !canHaveCap('Short.', 140));
  for (const text of [`- ${LONG}`, `1. ${LONG}`, `“${LONG}”`, `> ${LONG}`]) assert.ok(!canHaveCap(text, 140), text.slice(0, 4));
});

test('what the person chose is never restyled', () => {
  for (const layout of names) {
    const { raw } = lay(NOTES.styled, layout);
    for (const line of NOTES.styled.split('\n').filter((l) => /^\/text .*,/.test(l))) assert.ok(raw.includes(line), `${layout}: ${line}`);
    assert.ok(raw.includes('\nMine.') && raw.includes('/text caption\nSmall.'));
    assert.ok(raw.includes('fill:sage 40%'), `${layout} keeps the fill of the page`);
  }
  assert.match(lay(NOTES.full, 'story').raw, /round:12/, 'a frame stays round');
  assert.ok(lay(NOTES.full, 'cover').raw.includes('/style body size:18'));
  const { raw } = lay(NOTES.shapes, 'cover');
  assert.ok(raw.includes('![Box :: page:1, row:4, col:1, span:2, rows:4, fill:sand](shape:box)') && raw.includes('over, page:1, row:2, col:5'), 'shapes and stamps are not photos');
});

test('a cover: the title over the first free picture, and the rest as a story on pages of its own', () => {
  const raw = shown(lay(NOTES.full, 'cover').raw);
  const [cover, story] = sectionsOf(parseNote(raw));
  assert.equal(cover.attrs, 'fixed, layout:cover, text:bottom, numbers, running');
  assert.equal(story.attrs, 'layout:story, columns:2');
  assert.deepEqual(cover.blocks.map(({ kind, attrsLine }) => attrsLine.trim() || kind), ['picture', '/text headline, size:100', '/text byline']);
  // The first one has a caption further down, and stays with it
  assert.equal(cover.blocks[0].text, '![B :: page:1, row:1, col:1, span:6, rows:33, bleed, under, scrim:bottom](https://example.com/B.jpg)');
  const at = story.blocks.findIndex(({ text }) => text.startsWith('![A'));
  assert.deepEqual(readPicture(story.blocks[at].text)!.wrap, 'box');
  assert.equal(blockSource(story.blocks[at + 1]), '/text caption\nThe ledge at dawn.');
  assert.equal(story.blocks.find(({ text }) => text.startsWith('“'))!.attrsLine, '/text quote\n');
});

test('a cover without a picture gets a color, which goes again with the cover', () => {
  const { raw } = lay(NOTES['one paragraph'], 'cover');
  assert.match(shown(raw), /\/page fixed, layout:cover, text:bottom, fill:sand to rose 165deg, numbers, running\n/);
  assert.ok(!lay(raw, 'story').raw.includes('fill:'));
  assert.ok(needsPicture('layout:cover', parseNote(raw).blocks) && !needsPicture('layout:story', []) && !needsPicture('layout:cover', parseNote(photo('A')).blocks));
});

test('an old backdrop becomes the picture of the layout, without its wash', () => {
  for (const [id, layout] of [['doc-1', 'cover'], ['doc-1', 'opener'], ['doc-2', 'cover'], ['doc-2', 'quote']] as const) {
    const line = shown(lay(NOTES[id], layout).raw).split('\n').find((text) => text.startsWith('!['))!;
    assert.match(line, /page:1/);
    assert.doesNotMatch(line, /dim|blur|blend|depth/);
  }
  const [quote] = sectionsOf(parseNote(lay(NOTES['doc-1'], 'quote').raw));
  assert.ok(quote.blocks.every(({ kind }) => kind === 'text'), 'a quote page has none');
});

test('a photo essay has one picture on every page, high and low in turn, with captions', () => {
  const note = parseNote(shown(lay(NOTES.full, 'essay').raw));
  const pictures = sectionsOf(note).map(({ blocks }) => blocks.flatMap((block) => readPicture(block.text) ?? []));
  assert.deepEqual(pictures.map((list) => list.length), [1, 1, 1]);
  assert.deepEqual(pictures.map(([{ row }]) => row === 1), [true, false, true]);
  assert.equal(note.blocks.find(({ text }) => text === 'The ledge at dawn.')!.attrsLine, '/text caption\n');
});

test('a quote from the middle of the text gets a page there, and the rest goes on after it', () => {
  const { raw, section } = lay(NOTES.full, 'quote');
  const sections = sectionsOf(parseNote(shown(raw)));
  assert.equal(section, 1);
  assert.deepEqual(sections.map(({ attrs }) => layoutOf(attrs)), ['story', 'quote', 'story']);
  assert.deepEqual(sections[1].blocks.map(({ attrsLine }) => attrsLine.trim()), ['/text quote, size:62', '/text byline']);
  assert.match(sections[1].attrs, /text:middle/);
});

test('page numbers come with the first layout only', () => {
  const once = lay(NOTES.plain, 'story').raw;
  assert.match(once, /numbers, running/);
  const without = once.replace(', numbers, running', '');
  assert.doesNotMatch(lay(without, 'opener').raw, /numbers/, 'they were turned off since');
  assert.doesNotMatch(lay('# T\n/page numbers:off\n\nA', 'story').raw, /running/);
});

test('headlines get smaller with their length and never break a word', () => {
  const size = (title: string, layout: LayoutName) => Number(attrMap(lay(`# ${title}\n\n${LONG}`, layout).raw.match(/\/text (headline.*)/)![1]).get('size'));
  assert.ok(size('Stone', 'cover') > size('The quiet of stone and of water', 'cover'));
  assert.ok(size('The quiet of stone', 'cover') > size('The quiet of stone', 'story'));
  assert.ok(size('Counterrevolutionaries', 'cover') < 50);
  assert.ok(size('A very long title that goes on and on, about everything that ever happened in the quarry behind the hill', 'cover') <= 49);
  assert.equal(estimateLines('one two three', 20, 1000), 1);
  assert.equal(estimateLines('one two three', 20, 60), 3);
});

test('an upright picture in a wide frame shows its upper part', () => {
  const shapes = { 'https://example.com/A.jpg': 1.5 };
  const raw = `# T\n\n${LONG}\n\n${photo('A')}`;
  const { note } = applyLayout(parseNote(raw), 0, 'opener', shapes);
  assert.match(joinNote(note), /crop:50\/9\b/, 'no more than a little is cut at its top');
  assert.doesNotMatch(joinNote(applyLayout(note, 0, 'cover', shapes).note), /crop/, 'and not in one that is upright, too');
  const own = applyLayout(parseNote(raw.replace('![A]', '![A :: crop:10/20]')), 0, 'opener', shapes);
  assert.match(joinNote(own.note), /crop:10\/20/);
});

test('one short paragraph stays on the cover, and the first words of a new note get their own page', () => {
  const short = '# Tide\n\nOnly the ledge remembers the water that made it.';
  const { raw } = lay(short, 'cover');
  assert.equal(sectionsOf(parseNote(raw)).length, 1);
  assert.match(shown(raw), /\/text intro\nOnly the ledge/);
  assert.equal(lay(raw, 'cover').raw, raw);
  assert.equal(sectionsOf(parseNote(lay(NOTES.new, 'cover').raw)).length, 2);
  assert.equal(sectionsOf(parseNote(lay('# Tide\n\nBegin writing here', 'cover').raw)).length, 2);
});

test('a shape behind the page stays there and is never taken for the picture of a layout', () => {
  const line = '![Circle :: Z:-1](shape:circle)';
  for (const layout of ['cover', 'essay', 'opener'] as const) assert.ok(lay(`${line}\n\n# Tide\n\nWords.`, layout).raw.includes(line), layout);
});

test('a quote is never the name of the writer, and the title before it becomes a cover', () => {
  const { raw } = lay('# Tide\n\nBy Mara Lind\n\nThe ledge remembers.\n\nEvening returns each shadow to its place.', 'quote');
  const sections = sectionsOf(parseNote(raw));
  assert.deepEqual(sections.map(({ attrs }) => /layout:(\w+)/.exec(attrs)?.[1]), ['cover', 'quote', 'story']);
  assert.match(shown(raw), /\/text quote, size:\d+\nThe ledge remembers\./);
});

test('an opener makes its picture smaller when that keeps a short article on one page', () => {
  const rowsWith = (body: string) => {
    const { raw } = lay(`# Snow country\n\nBy Mara Lind\n\n![Field](https://example.com/field.jpg)\n\n${body}`, 'opener');
    return Number(raw.match(/rows:(\d+)/)![1]);
  };
  const sentence = 'The morning sun creeps over the ledge and the page is quiet again. ';
  assert.ok(rowsWith(sentence.repeat(7)) < rowsWith(sentence.repeat(60)));
});

test('layouts leave the angles of a person alone', () => {
  const raw = `# T\n\nBy Me\n\n/text turn:-3\n${LONG}\n\n${photo('A', 'turn:-8')}\n\n${LONG} And [every evening :: turn:-7].\n\n${photo('B', 'tilt:12')}\n\n${LONG}`;
  for (const { id } of LAYOUTS) {
    let note = applyLayout(parseNote(raw), 0, id, {}).note;
    for (let i = 0; i < 2; i++) {
      const laid = joinNote(note);
      for (const angle of [/\/text .*turn:-3/, /!\[A ::.*turn:-8/, /\[every evening :: turn:-7\]/, /!\[B ::.*tilt:12/]) assert.match(laid, angle, id);
      note = applyLayout(note, 0, 'story', {}).note; // And another one after it
    }
  }
});
