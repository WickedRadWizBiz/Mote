import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInline } from './inlineMarkdown';
import { copyRange, insertAt, parseRich, patchRange, plainText, rangeStyle, removeRange, writeWords } from './richText';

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
