import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInline } from './inlineMarkdown';
import { RangePatch, copyRange, insertAt, joinRich, parseRich, patchRange, plainText, rangeStyle, removeRange, startsTurned, turnedRange, visibleAt, writeWords } from './richText';

const CORPUS = [
  '',
  'Plain words.',
  'The **quick** brown __fox jumps__ and *leans* over _it_.',
  '***x***',
  '**a****b**',
  '**a *b* c** and *a **b** c*',
  'snake_case_name and snake__case__name',
  '2 * 3 * 4',
  '**open and *half',
  'The [basalt **ledge** here :: color:rust, size:24] stays.',
  '*all [of it :: color:moss] leans*',
  '[a :: b] and [x](y) and ![pic :: under](u)',
  'line one\nline [two\nthree :: size:20] four\n\nnew',
];

const styles = (text: string) => parseRich(text).map(({ text, bold, italic, attrs }) => [text, `${bold ? 'b' : ''}${italic ? 'i' : ''}`, attrs]);

test('parseRich loses nothing from the source', () => {
  for (const text of CORPUS) assert.equal(parseRich(text).map((r) => r.open + r.text + r.close).join(''), text);
});

test('parseRich agrees with parseInline about bold', () => {
  for (const text of ['The **quick** brown __fox jumps__.', '**a****b**', '** x **', '****', 'a **b\n\nc** d', '**a\nb** c']) {
    const bold = (runs: { text: string; bold: boolean }[]) => runs.filter((r) => r.bold).map((r) => r.text);
    assert.deepEqual(bold(parseRich(text)), bold(parseInline(text)));
  }
});

test('parseRich reads nested marks and leaves lookalikes alone', () => {
  assert.deepEqual(styles('***x***'), [['x', 'bi', '']]);
  assert.deepEqual(styles('**a *b* c**'), [['a ', 'b', ''], ['b', 'bi', ''], [' c', 'b', '']]);
  assert.deepEqual(styles('[a **b** :: color:rust]'), [['a ', '', 'color:rust'], ['b', 'b', 'color:rust']]);
  for (const text of ['snake_case_name', '2 * 3 * 4', '[a :: b]', '![pic :: color:ink](u)', '[a\n\nb :: color:rust]']) {
    assert.deepEqual(styles(text), [[text, '', '']]);
  }
});

test('plainText drops every mark', () => {
  assert.equal(plainText('## The **quiet** _of_ [stone :: color:rust]'), 'The quiet of stone');
});

test('patchRange styles words and clearing them returns the original', () => {
  const text = 'The basalt ledge (warm) sleeps.';
  const styled = patchRange(text, 4, 10, { attrs: { color: 'rust' } });
  assert.equal(styled, 'The [basalt :: color:rust] ledge (warm) sleeps.');
  assert.equal(patchRange(styled, 4, 10, { attrs: { color: null } }), text);

  const bold = patchRange(text, 4, 16, { bold: true });
  assert.equal(bold, 'The **basalt ledge** (warm) sleeps.');
  assert.equal(patchRange(bold, 4, 16, { bold: false }), text);
  assert.equal(patchRange(patchRange(bold, 0, 31, { italic: true }), 0, 31, { italic: false }), bold);
});

test('patchRange works across the edge of bold and of styled words', () => {
  assert.equal(patchRange('a **bold word** z', 7, 13, { attrs: { size: '30' } }), 'a **bold** [**word** z :: size:30]');
  assert.equal(patchRange('a **bold** z', 0, 8, { italic: true }), '*a* ***bold*** *z*');
  const half = patchRange('x [one two :: color:rust] y', 2, 5, { attrs: { color: 'moss' } });
  assert.equal(half, 'x [one :: color:moss][ two :: color:rust] y');
});

test('patchRange leaves other formatting and unknown attributes alone', () => {
  const text = '__keep__ this *and* [word :: x-new:1, color:rust] end_of';
  assert.equal(patchRange(text, 5, 9, { bold: true }), '__keep__ **this** *and* [word :: x-new:1, color:rust] end_of');
  assert.equal(patchRange(text, 14, 18, { attrs: { color: 'moss' } }), text.replace('rust', 'moss'));
  assert.equal(patchRange(text, 14, 18, { attrs: { color: null } }), '__keep__ this *and* word end_of');
});

test('patchRange keeps heading marks, brackets and blank lines outside the marks', () => {
  assert.equal(patchRange('## The quiet', 0, 9, { attrs: { color: 'rust' } }), '## [The quiet :: color:rust]');
  assert.equal(patchRange('a [note] b', 0, 10, { attrs: { color: 'rust' } }), '[a  :: color:rust][[note :: color:rust]][ b :: color:rust]');
  assert.equal(writeWords('one\n\ntwo', 'size:20'), '[one :: size:20]\n\n[two :: size:20]');
});

test('patchRange never changes the words, wherever the range falls', () => {
  for (const text of CORPUS) {
    const length = plainText(text).length;
    for (let start = 0; start < length; start += 3) {
      for (const patch of [{ bold: true }, { italic: true }, { bold: false, italic: false }, { attrs: { color: 'moss' } }]) {
        assert.equal(plainText(patchRange(text, start, start + 5, patch)), plainText(text), `${text} @${start}`);
      }
    }
  }
});

test('rangeStyle reports what the whole range shares', () => {
  const style = rangeStyle('a **b [c :: color:rust]** d', 4, 5);
  assert.deepEqual([style.bold, style.italic, style.attrs], [true, false, 'color:rust']);
  assert.equal(rangeStyle('a **b** c', 0, 5).bold, false);
});

test('new marks never run into marks beside them', () => {
  assert.equal(patchRange('word*!*', 0, 4, { italic: true }), '*word!*');
  for (const [text, end] of [['word*!*', 2], ['word**!**', 4], ['word_!_', 4], ['a*b*c', 1]] as const) {
    for (const patch of [{ italic: true }, { bold: true }]) {
      const next = patchRange(text, 0, end, patch);
      assert.equal(plainText(next), plainText(text));
      if (next !== text) assert.equal(rangeStyle(next, 0, end)[patch.italic ? 'italic' : 'bold'], true, next);
    }
  }
});

test('words are cut, copied and put in with their formatting', () => {
  const text = 'Stone **and *cold* water**, [red :: color:rust] sand.';
  assert.equal(copyRange(text, 6, 14), '**and _cold_**');
  assert.equal(plainText(copyRange(text, 6, 14)), 'and cold');
  assert.equal(removeRange(text, 6, 20), 'Stone , [red :: color:rust] sand.');
  assert.equal(removeRange(text, 22, 25), 'Stone **and *cold* water**,  sand.');
  assert.equal(removeRange(text, 0, plainText(text).length), '');
  assert.equal(removeRange('# Title\nBody', 0, 6), 'Body');
  assert.equal(copyRange('# Title\nBody', 6, 8), 'Bo');
  assert.equal(insertAt('Stone sand.', 6, 'red ', '[red  :: color:rust]'), 'Stone [red  :: color:rust]sand.');
  assert.equal(insertAt('Stone **cold** sand.', 8, 'red', '**red**'), 'Stone **coredld** sand.');
  assert.equal(insertAt('', 0, 'x', '*x*'), '*x*');
});

test('cutting and pasting any range changes no other letters', () => {
  const text = '# One\nthree **four _five_** [six :: size:20] word*!*';
  const plain = plainText(text);
  for (let start = 0; start < plain.length; start++) {
    for (let end = start + 1; end <= plain.length; end++) {
      assert.equal(plainText(removeRange(text, start, end)), plain.slice(0, start) + plain.slice(end), `${start}-${end}`);
      assert.equal(plainText(copyRange(text, start, end)), plain.slice(start, end), `copy ${start}-${end}`);
    }
    assert.equal(plainText(insertAt(text, start, 'xyz')), plain.slice(0, start) + 'xyz' + plain.slice(start), `at ${start}`);
  }
});

/** The same numbers for every run, so that a failure can be repeated. */
function randomFrom(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * below);
  };
}

/** Every visible character with its look. Spaces have none, since marks may leave them out. */
const letters = (text: string) => parseRich(text).flatMap((run) => [...run.text].map((c) => (c.trim() ? `${c}${run.bold ? 'b' : ''}${run.italic ? 'i' : ''}${run.attrs}` : c)));

/** Words with nested bold, italic and color on them. */
function randomRich(random: (below: number) => number): string {
  const words = Array.from({ length: 3 + random(6) }, () => ['stone', 'a', 'ledge', 'of', 'tide,', '(light)', 'Ünder', 'end.'][random(8)]);
  let text = words.join(' ');
  for (let i = random(5); i > 0; i--) {
    const from = random(text.length);
    const patch: RangePatch = [{ bold: true }, { italic: true }, { attrs: { color: 'rust' } }, { attrs: { color: 'sage', size: '24' } }][random(4)] as RangePatch;
    const next = patchRange(text, from, from + 1 + random(12), patch);
    if (plainText(next) === plainText(text)) text = next;
  }
  return text;
}

test('splitting and joining formatted text anywhere keeps its letters and their look', () => {
  const random = randomFrom(7);
  for (let i = 0; i < 4000; i++) {
    const text = randomRich(random);
    const plain = plainText(text);
    const at = random(plain.length + 1);
    const [above, below] = [removeRange(text, at, plain.length), copyRange(text, at, plain.length)];
    const where = JSON.stringify([text, at, above, below]);
    assert.deepEqual(letters(above), letters(text).slice(0, at), where);
    assert.deepEqual(letters(below), letters(text).slice(at), where);
    const joined = joinRich(above, below);
    assert.deepEqual(letters(joined), letters(text), `${where} ${joined}`);
    // Any two texts, not only those that were one
    const other = randomRich(random);
    const both = joinRich(above, other);
    assert.deepEqual(letters(both), [...letters(above), ...letters(other)], `${where} + ${other} = ${both}`);
  }
});

test('paragraphs put into formatted text take over its look and never show a mark', () => {
  const random = randomFrom(11);
  const put = 'one two\n\n\nthree\n\nfour';
  for (let i = 0; i < 4000; i++) {
    const text = randomRich(random);
    const at = random(plainText(text).length + 1);
    const next = insertAt(text, at, put);
    const [a, b] = [letters(text), letters(next)];
    const where = JSON.stringify([text, at, next]);
    assert.equal(plainText(next), plainText(text).slice(0, at) + put + plainText(text).slice(at), where);
    assert.deepEqual([...b.slice(0, at), ...b.slice(at + put.length)], a, where);
    // Each paragraph is read on its own once the note is saved
    assert.equal(next.split(/\n\s*\n/).map(plainText).join('|'), plainText(next).split(/\n\s*\n/).join('|'), where);
  }
});

test('joined pieces of one look have one pair of marks', () => {
  assert.equal(joinRich('Some *sla*', '*nted words*'), 'Some *slanted words*');
  assert.equal(joinRich('Some *slanted* ', '*words*'), 'Some *slanted words*');
  assert.equal(joinRich('**bo**', '**ld** and __x__'), '**bold** and __x__');
  assert.equal(joinRich('[re :: color:rust]', '[d :: color:rust]'), '[red :: color:rust]');
  assert.equal(joinRich('**a** ', '*b*'), '**a** *b*');
  assert.equal(joinRich('One.', 'Two.'), 'One.Two.');
});

test('paragraphs pasted into bold and colored words', () => {
  assert.equal(insertAt('Some **bold words** at the end.', 9, 'one\n\ntwo\n\nthree'), 'Some **boldone**\n\n**two**\n\n**three words** at the end.');
  assert.equal(insertAt('A [red leaf :: color:rust].', 5, ' x\n\ny'), 'A [red x :: color:rust]\n\n[y leaf :: color:rust].');
});

test('visibleAt counts what is seen before a place in the source', () => {
  assert.deepEqual([0, 3, 5, 10, 12, 18].map((at) => visibleAt('We **agree** today', at)), [0, 3, 3, 8, 8, 14]);
  assert.equal(visibleAt('## A [b :: color:rust] c', 99), 5);
});

test('turned words are found as a whole, without the spaces around them', () => {
  const text = 'And [every _single_ evening :: turn:-7] it [does :: turn:-7] so.';
  assert.deepEqual(turnedRange(text, 10, 16), { start: 4, end: 24 }); // From the word in the middle
  assert.deepEqual(turnedRange(text, 24, 28), { start: 25, end: 27 });
  assert.deepEqual(turnedRange(text, 28, 32), { start: 28, end: 32 });
  assert.deepEqual([startsTurned('[A :: turn:4] word'), startsTurned('A [word :: turn:4]'), startsTurned('')], [true, false, false]);
});
