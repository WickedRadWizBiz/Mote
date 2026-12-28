import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attrMap, isAttrList, parseAttrs, patchAttrs } from './attrs';

test('parseAttrs splits on the first colon and decodes commas and brackets', () => {
  assert.deepEqual(
    parseAttrs(' col:4, Bleed,fill:https://a.b/c%2Cd%5D').map(({ key, value }) => [key, value]),
    [['col', '4'], ['bleed', true], ['fill', 'https://a.b/c,d]']]
  );
});

test('patching one key leaves every other part byte-identical', () => {
  const raw = '  under,bleed ,  dim:40, x-new:Ab c,blend:mult';
  assert.equal(patchAttrs(raw, { dim: '55' }), '  under,bleed ,  dim:55, x-new:Ab c,blend:mult');
  assert.equal(patchAttrs(raw, { dim: null }), '  under,bleed , x-new:Ab c,blend:mult');
  assert.equal(patchAttrs(raw, { under: null }), '  bleed ,  dim:40, x-new:Ab c,blend:mult');
  assert.equal(patchAttrs(raw, { round: 'full' }), `${raw}, round:full`);
  assert.equal(patchAttrs(raw, {}), raw);
});

test('patchAttrs starts, empties and repairs a list', () => {
  assert.equal(patchAttrs('', { color: 'rust', dropcap: true }), 'color:rust, dropcap');
  assert.equal(patchAttrs('color:rust', { color: null }), '');
  assert.equal(patchAttrs('size:1, col:2, size:3', { size: '4' }), 'size:4, col:2');
});

test('patched values survive commas and brackets', () => {
  const url = 'https://a.b/w_1,h_2/[x].png';
  assert.equal(attrMap(patchAttrs('color:ink', { fill: url })).get('fill'), url);
});

test('isAttrList tells attributes from prose', () => {
  const known = new Set(['columns']);
  assert.ok(isAttrList('columns:2, later-key', known));
  for (const raw of ['is a word', 'columns 2', 'other:2', '', 'columns:2, and so on']) assert.ok(!isAttrList(raw, known), raw);
});
