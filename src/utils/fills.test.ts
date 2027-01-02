import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GRADIENTS, TEXTURES, boxFill, letterFill, parseFill, writeFill } from './fills';

test('every kind of fill reads back as it was written', () => {
  const values = [
    'rust', 'paper 40%', 'sand to rose 160deg', 'sky to sand 45deg 5%', ...TEXTURES.map((name) => `texture ${name} 50%`),
    'photo:k3f9a2 60%', 'https://a.b/c%20d.jpg?x=1,2', 'https://a.b/rust 25%',
  ];
  for (const value of values) assert.equal(writeFill(parseFill(value)), value);
});

test('fills written by hand are understood', () => {
  assert.deepEqual(parseFill(' sand to rose '), { kind: 'gradient', from: 'sand', to: 'rose', angle: 160, opacity: 100 });
  assert.deepEqual(parseFill('rust 400%'), { kind: 'color', color: 'rust', opacity: 100 });
  assert.deepEqual(parseFill('texture velvet'), { kind: 'photo', url: 'texture velvet', opacity: 100 });
  assert.equal(writeFill({ kind: 'photo', url: 'https://a.b/my pic.jpg', opacity: 100 }), 'https://a.b/my%20pic.jpg');
});

test('a layer in a box carries its opacity outside, letters carry it in the image', () => {
  assert.deepEqual([boxFill('rust 40%').opacity, boxFill('rust 40%').backgroundImage], [0.4, 'linear-gradient(var(--swatch-rust), var(--swatch-rust))']);
  assert.match(letterFill(['photo:abc 40%']).backgroundImage, /cross-fade\(.*--photo-abc.*40%\)/);
});

test('the top layer comes first in CSS, and textures keep the text color below them', () => {
  assert.match(letterFill(['rust', 'moss 50%']).backgroundImage, /^linear-gradient\(color-mix.*moss.*, linear-gradient\(var\(--swatch-rust\)/);
  assert.match(letterFill(['texture halftone']).backgroundImage, /linear-gradient\(currentColor, currentColor\)$/);
  const { backgroundSize, backgroundRepeat } = letterFill(['rust', 'texture grain']);
  assert.deepEqual([backgroundSize, backgroundRepeat], ['200px 200px, cover', 'repeat, no-repeat']);
});

test('ready gradients are ordinary pairs of colors', () => {
  for (const { label, ...pair } of GRADIENTS) assert.equal(parseFill(writeFill({ kind: 'gradient', ...pair, opacity: 100 })).kind, 'gradient', label);
});
