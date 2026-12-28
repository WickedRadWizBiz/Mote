import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getHeadingLevel, parseInline } from './inlineMarkdown';

const plain = (text: string) => ({ text, bold: false, marker: '' });

test('getHeadingLevel recognizes one to six # marks followed by text', () => {
  assert.equal(getHeadingLevel('# One'), 1);
  assert.equal(getHeadingLevel('###### Six\nbody'), 6);
  for (const text of ['#tag', '####### seven', '# ', '#', '', 'body\n## later', '\n', '\n# later']) {
    assert.equal(getHeadingLevel(text), 0, JSON.stringify(text));
  }
});

test('parseInline reads both bold markers', () => {
  assert.deepEqual(parseInline('a **b** c __d e__.'), [
    plain('a '),
    { text: 'b', bold: true, marker: '**' },
    plain(' c '),
    { text: 'd e', bold: true, marker: '__' },
    plain('.'),
  ]);
});

test('parseInline keeps unmatched or spaced markers literal', () => {
  for (const text of ['a ** b', '**open', '** x **', '__ x __', 'snake__case__names', '****', 'a **b\n\nc** d']) {
    assert.deepEqual(parseInline(text), [plain(text)]);
  }
});

test('an unclosed marker does not swallow later bold', () => {
  assert.deepEqual(parseInline('**notes\nRun **npm install** now'), [
    plain('**notes\nRun '),
    { text: 'npm install', bold: true, marker: '**' },
    plain(' now'),
  ]);
});

test('many unclosed markers stay fast', () => {
  const start = performance.now();
  for (const marker of ['**a ', '__a ']) parseInline(marker.repeat(50_000));
  assert.ok(performance.now() - start < 1000);
});

test('parseInline loses nothing from the source', () => {
  for (const text of ['The **quick** brown __fox jumps__.', '**a****b**', '***x***', '**a\nb** c', '']) {
    assert.equal(parseInline(text).map((s) => s.marker + s.text + s.marker).join(''), text);
  }
});
