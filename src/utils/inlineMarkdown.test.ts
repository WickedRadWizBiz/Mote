import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitBlocks, blockToMarkdown, parseInline, inlineToMarkdown } from './inlineMarkdown';

const plain = (text: string) => ({ text, bold: false });
const bold = (text: string) => ({ text, bold: true });

test('splitBlocks separates on blank lines and isolates headings', () => {
  assert.deepEqual(splitBlocks('intro\n## Sub\nline one\nline two\n\n\nlast\n###### Deep'), [
    { kind: 'paragraph', text: 'intro' },
    { kind: 'heading', level: 2, text: 'Sub' },
    { kind: 'paragraph', text: 'line one\nline two' },
    { kind: 'paragraph', text: 'last' },
    { kind: 'heading', level: 6, text: 'Deep' },
  ]);
  assert.deepEqual(splitBlocks(' \n\n'), []);
});

test('splitBlocks leaves non-headings in paragraphs', () => {
  for (const text of ['#tag', '####### seven', '# ']) {
    assert.deepEqual(splitBlocks(text).map((b) => b.kind), text.trim() ? ['paragraph'] : []);
  }
});

test('blockToMarkdown is the inverse of splitBlocks', () => {
  const source = '# Title\n\nfirst\nsecond\n\n### Small';
  assert.equal(splitBlocks(source).map(blockToMarkdown).join('\n\n'), source);
});

test('parseInline reads both bold markers', () => {
  assert.deepEqual(parseInline('a **b** c __d e__.'), [
    plain('a '),
    bold('b'),
    plain(' c '),
    bold('d e'),
    plain('.'),
  ]);
});

test('parseInline keeps unmatched or spaced markers literal', () => {
  for (const text of ['a ** b', '**open', '** x **', '__ x __', 'snake__case__names', '****']) {
    assert.deepEqual(parseInline(text), [plain(text)]);
  }
});

test('inlineToMarkdown merges equal segments', () => {
  assert.equal(inlineToMarkdown([bold('a'), bold('b'), plain('c'), plain('d')]), '**ab**cd');
  assert.equal(inlineToMarkdown([bold('a'), plain(''), bold('b')]), '**ab**');
});

test('inlineToMarkdown keeps edge whitespace outside the markers and never emits ****', () => {
  assert.equal(inlineToMarkdown([plain('a'), bold(' b '), plain('c')]), 'a **b** c');
  assert.equal(inlineToMarkdown([plain('a'), bold('  '), plain('c')]), 'a  c');
  assert.equal(inlineToMarkdown([bold('')]), '');
});

test('inlineToMarkdown round-trips parseInline', () => {
  const source = 'The **quick** brown **fox jumps**.';
  assert.equal(inlineToMarkdown(parseInline(source)), source);
});
