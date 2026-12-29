import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePictureLine, patchPictureLine } from './directives';
import { photoId, photoIdsIn, readPicture } from './pictures';

test('readPicture reads new and old attributes together', () => {
  const picture = readPicture('![Quarry at dawn :: under, col:4, span:3, rows:10.5, down:2, wrap:box, dim:40, blend:mult, round:full, crop:20/80, zoom:1.5, snap:off](photo:k3f9a2)')!;
  assert.deepEqual(
    [picture.alt, picture.url, picture.layer, picture.placed, picture.col, picture.span, picture.rows, picture.down, picture.wrap],
    ['Quarry at dawn', 'photo:k3f9a2', 'under', true, 4, 3, 10.5, 2, 'box']
  );
  assert.deepEqual([picture.dim, picture.blend, picture.round, picture.crop, picture.zoom, picture.snap], [40, 'multiply', 'full', { x: 20, y: 80 }, 1.5, false]);
});

test('a bare picture fills the text width, and impossible places are limited', () => {
  const plain = readPicture('![](https://a.b/c_(1).jpg)')!;
  assert.deepEqual([plain.url, plain.col, plain.span, plain.rows, plain.wrap, plain.placed, plain.snap], ['https://a.b/c_(1).jpg', 1, 6, null, 'jump', false, true]);
  const wide = readPicture('![a :: col:5, span:4, zoom:x](u)')!;
  assert.deepEqual([wide.col, wide.span, wide.zoom], [3, 4, 1]);
  assert.equal(readPicture('![a](u) and words'), null);
});

test('patchPictureLine changes only what it is told to', () => {
  const line = '![A  pic :: x-new:1,  dim:20](https://a.b/c.jpg)';
  assert.equal(patchPictureLine(line, { dim: '40' }), line.replace('20', '40'));
  assert.equal(patchPictureLine(line, {}, { url: 'photo:abc' }), line.replace('https://a.b/c.jpg', 'photo:abc'));
  assert.equal(patchPictureLine('![A pic](u)', { col: '2' }), '![A pic :: col:2](u)');
  assert.equal(patchPictureLine('![A pic :: col:2](u)', { col: null }), '![A pic](u)');
  assert.equal(patchPictureLine('![](u)', { col: '2' }), '![ :: col:2](u)');
});

test('descriptions and addresses are cleaned so the line still reads', () => {
  const line = patchPictureLine('![a :: col:2](u)', {}, { alt: 'my [best] :: shot\n', url: 'https://a.b/c d(1).jpg' });
  assert.deepEqual(parsePictureLine(line), { alt: 'my best shot', attrs: ' col:2', url: 'https://a.b/c%20d%281%29.jpg' });
});

test('stored pictures are found by id', () => {
  assert.equal(photoId('photo:k3f9a2'), 'k3f9a2');
  assert.equal(photoId('https://a.b/photo:1'), null);
  assert.deepEqual(photoIdsIn('![a](photo:one)\n[x :: fill:photo:two] /text body, fill:photo:three'), ['one', 'two', 'three']);
});

test('only a line that is nothing but a picture is a picture', () => {
  for (const line of ['![Quarry](https://example.com/a.jpg) taken in June (2024)', '![a](u) and ![b](v)', '![a :: under](u) words', 'See ![a](u)', '![a](u']) {
    assert.equal(readPicture(line), null, line);
  }
  assert.equal(readPicture('![Map](https://example.com/a_(b)_(c(d)).jpg)')?.url, 'https://example.com/a_(b)_(c(d)).jpg');
  assert.equal(readPicture('  ![Map :: under](u) ')?.layer, 'under');
});

test('a place on a fixed page is a page and a row', () => {
  const at = (attrs: string) => {
    const { page, row } = readPicture(`![a :: ${attrs}](u)`)!;
    return [page, row];
  };
  assert.deepEqual(at('page:2, row:4.5'), [2, 4.5]);
  assert.deepEqual(at('col:2'), [null, 3]);
  assert.deepEqual(at('page:0, row:99'), [1, 33]);
});

test('readPicture reads angles, where there is something to turn', () => {
  const angles = (line: string) => { const { turn, tilt } = readPicture(line)!; return [turn, tilt]; };
  assert.deepEqual(angles('![a :: turn:-8, tilt:12.5](u)'), [-8, 12.5]);
  assert.deepEqual(angles('![a :: turn:-8, tilt:12.5, bleed](u)'), [0, 12.5]);
  assert.deepEqual(angles('![a :: turn:-8, tilt:12.5](shape:box)'), [-8, 0]);
  // The straight frame of a turned picture may start a little outside
  assert.deepEqual([readPicture('![a :: col:0.5, span:3, turn:30](u)')!.col, readPicture('![a :: col:0.5, span:3](u)')!.col], [0.5, 1]);
});
