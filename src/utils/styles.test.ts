import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getAtmosphericPalette } from './solarMath';
import { INKS, luminance, resolveText, styleSheet, swatch } from './styles';

test('a block takes its style, then the note changes, then its own', () => {
  const sheet = styleSheet([{ style: 'quote', attrs: 'size:34, color:rust' }, { style: 'quote', attrs: 'size:40' }]);
  const quote = resolveText(sheet, '/text quote, align:center\n');
  assert.deepEqual([quote.style, quote.size, quote.color, quote.align], ['quote', 40, 'rust', 'center']);
  assert.deepEqual([...quote.own], ['align']);
  assert.equal(styleSheet([]).quote.size, 30);
});

test('a block without a /text line looks as it did before styles', () => {
  const plain = resolveText(styleSheet([]), '');
  assert.deepEqual(
    [plain.style, plain.size, plain.weight, plain.lines, plain.letters, plain.align, plain.dropCap],
    [null, 19, 400, 1.65, 0.02, 'justify', null]
  );
});

test('wrong values are ignored and extreme ones limited', () => {
  const look = resolveText(styleSheet([]), '/text body, size:huge, weight:9000, color:pink, dropcap:off\n');
  assert.deepEqual([look.size, look.weight, look.color, look.dropCap], [19, 800, 'ink', false]);
});

test('every ink is readable on every page color', () => {
  const palettes = [getAtmosphericPalette('daylight'), getAtmosphericPalette('night'), ...[60, 15, 0, -8, -40].map((angle) => getAtmosphericPalette('dynamic', angle))];
  for (const palette of palettes) {
    for (const page of palette.canvasBgGradient.match(/#[0-9A-F]{6}/gi)!) {
      for (const name of INKS) {
        const [dark, light] = [luminance(page), luminance(swatch(name, palette))].sort((a, b) => a - b);
        const contrast = (light + 0.05) / (dark + 0.05);
        assert.ok(contrast >= 4.5, `${name} on ${page} (${palette.phase}): ${contrast.toFixed(2)}`);
      }
    }
  }
});

test('fixed pages have their own sizes, and a note can still change them', () => {
  const body = resolveText(styleSheet([], false, true), '');
  assert.deepEqual([body.size, Math.round(body.size * body.lines)], [18, 24], 'on the lines of the page');
  assert.equal(resolveText(styleSheet([], false, false), '').size, 19);
  assert.equal(resolveText(styleSheet([{ style: 'body', attrs: 'size:16' }], false, true), '').size, 16);
});
