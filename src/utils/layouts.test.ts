import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLE_DOCUMENTS } from '../data/sampleDocuments';
import { attrMap } from './attrs';
import { isLayoutLine, parsePictureLine } from './directives';
import { LAYOUTS, LayoutName, applyLayout, estimateLines, layoutOf, needsPicture } from './layouts';
import { joinNote, parseNote, sectionsOf } from './noteModel';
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

test('a cover: the title over the first picture, and the rest as a story on pages of its own', () => {
  const { raw } = lay(NOTES.full, 'cover');
  const [cover, story] = sectionsOf(parseNote(raw));
  assert.equal(cover.attrs, 'fixed, layout:cover, text:bottom, numbers, running');
  assert.equal(story.attrs, 'layout:story, columns:2');
  assert.deepEqual(cover.blocks.map(({ kind, attrsLine }) => attrsLine.trim() || kind), ['picture', '/text headline, size:100', '/text byline']);
  assert.equal(cover.blocks[0].text, '![A :: page:1, row:1, col:1, span:6, rows:33, bleed, under, scrim:bottom](https://example.com/A.jpg)');
  assert.deepEqual(readPicture(story.blocks.find(({ text }) => text.startsWith('![B'))!.text)!.wrap, 'box');
  assert.equal(story.blocks.find(({ text }) => text.startsWith('“'))!.attrsLine, '/text quote\n');
});

test('a cover without a picture gets a color, which goes again with the cover', () => {
  const { raw } = lay(NOTES['one paragraph'], 'cover');
  assert.match(raw, /\/page fixed, layout:cover, text:bottom, fill:sand to rose 165deg, numbers, running\n/);
  assert.ok(!lay(raw, 'story').raw.includes('fill:'));
  assert.ok(needsPicture('layout:cover', parseNote(raw).blocks) && !needsPicture('layout:story', []) && !needsPicture('layout:cover', parseNote(photo('A')).blocks));
});

test('an old backdrop becomes the picture of the layout, without its wash', () => {
  for (const [id, layout] of [['doc-1', 'cover'], ['doc-1', 'opener'], ['doc-2', 'cover'], ['doc-2', 'quote']] as const) {
    const line = lay(NOTES[id], layout).raw.split('\n').find((text) => text.startsWith('!['))!;
    assert.match(line, /page:1/);
    assert.doesNotMatch(line, /dim|blur|blend|depth/);
  }
  const [quote] = sectionsOf(parseNote(lay(NOTES['doc-1'], 'quote').raw));
  assert.ok(quote.blocks.every(({ kind }) => kind === 'text'), 'a quote page has none');
});

test('a photo essay has one picture on every page, high and low in turn, with captions', () => {
  const note = parseNote(lay(NOTES.full, 'essay').raw);
  const pictures = sectionsOf(note).map(({ blocks }) => blocks.flatMap((block) => readPicture(block.text) ?? []));
  assert.deepEqual(pictures.map((list) => list.length), [1, 1, 1]);
  assert.deepEqual(pictures.map(([{ row }]) => row === 1), [true, false, true]);
  assert.equal(note.blocks.find(({ text }) => text === 'The ledge at dawn.')!.attrsLine, '/text caption\n');
});

test('a quote from the middle of the text gets a page there, and the rest goes on after it', () => {
  const { raw, section } = lay(NOTES.full, 'quote');
  const sections = sectionsOf(parseNote(raw));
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
  assert.match(joinNote(note), /crop:50\/35/);
  assert.doesNotMatch(joinNote(applyLayout(note, 0, 'cover', shapes).note), /crop/, 'and not in one that is upright, too');
  const own = applyLayout(parseNote(raw.replace('![A]', '![A :: crop:10/20]')), 0, 'opener', shapes);
  assert.match(joinNote(own.note), /crop:10\/20/);
});

test('one short paragraph stays on the cover, and the first words of a new note get their own page', () => {
  const short = '# Tide\n\nOnly the ledge remembers the water that made it.';
  const { raw } = lay(short, 'cover');
  assert.equal(sectionsOf(parseNote(raw)).length, 1);
  assert.match(raw, /\/text intro\nOnly the ledge/);
  assert.equal(lay(raw, 'cover').raw, raw);
  assert.equal(sectionsOf(parseNote(lay(NOTES.new, 'cover').raw)).length, 2);
});

test('a quote is never the name of the writer, and the title before it becomes a cover', () => {
  const { raw } = lay('# Tide\n\nBy Mara Lind\n\nThe ledge remembers.\n\nEvening returns each shadow to its place.', 'quote');
  const sections = sectionsOf(parseNote(raw));
  assert.deepEqual(sections.map(({ attrs }) => /layout:(\w+)/.exec(attrs)?.[1]), ['cover', 'quote', 'story']);
  assert.match(raw, /\/text quote, size:\d+\nThe ledge remembers\./);
});
