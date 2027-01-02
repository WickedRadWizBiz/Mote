import test from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLE_DOCUMENTS } from '../data/sampleDocuments';
import { isMarked, isTakenOut, markAttrs, readMark, takeBackAttrs, unmarked, withoutMarks } from './layoutMarks';
import { LAYOUTS, applyLayout } from './layouts';
import { joinNote, parseNote } from './noteModel';

test('taking back gives exactly what stood there before a layout', () => {
  for (const before of [null, '', ' size:33,  color:rust', 'body, align:center', ' fill:sage 40%, fill:texture paper 25%', 'odd:50%25, size:20 ']) {
    const written = markAttrs(before, 'headline, size:72, align:left', 'text');
    assert.equal(unmarked(written), 'headline, size:72, align:left');
    assert.deepEqual(takeBackAttrs(written, 'text'), { raw: before, isChanged: false }, String(before));
  }
  const plain = 'quote, size:30';
  assert.equal(markAttrs(plain, plain, 'text'), plain, 'no mark where nothing changed');
  assert.deepEqual(takeBackAttrs(plain, 'text'), { raw: plain, isChanged: false }, 'and nothing to take back');
});

test('what a person changed after a layout is kept, and only that', () => {
  const written = markAttrs('color:rust', 'headline, size:72, color:rust', 'text');
  assert.ok(isMarked(written, 'size', 'text') && !isMarked(written, 'color', 'text'));
  const larger = written.replace('size:72', 'size:90');
  assert.ok(!isMarked(larger, 'size', 'text'));
  assert.deepEqual(takeBackAttrs(larger, 'text'), { raw: 'color:rust, size:90', isChanged: true });
  const quote = written.replace('headline', 'quote');
  assert.deepEqual(takeBackAttrs(quote, 'text'), { raw: 'quote, color:rust', isChanged: true });

  const page = markAttrs('fixed', 'fixed, layout:story, columns:2, numbers', 'page', 'main1');
  assert.equal(readMark(page)?.note, 'main1');
  assert.ok(isTakenOut(page.replace(', numbers', ''), 'numbers', 'page') && !isTakenOut(page, 'numbers', 'page'));
});

test('the place of a picture counts as one thing', () => {
  const written = markAttrs(' round:12', ' round:12, page:1, row:1, col:1, span:6, rows:16', 'picture');
  const moved = takeBackAttrs(written.replace('row:1,', 'row:9,'), 'picture');
  assert.ok(moved.isChanged);
  for (const part of ['round:12', 'page:1', 'row:9', 'col:1', 'span:6', 'rows:16']) assert.ok(moved.raw?.includes(part), part);
  assert.deepEqual(takeBackAttrs(written, 'picture'), { raw: ' round:12', isChanged: false });
});

test('an exported note has no marks, and is the same in everything else', () => {
  const pictures = '# T\n\nOne.\n\n![A :: round:12](https://e.com/a.jpg)\n\nTwo.\n\n![B](https://e.com/b.jpg)\n\n“Three.”\n\nFour.  \n';
  for (const raw of [...SAMPLE_DOCUMENTS.map(({ content }) => content), pictures]) {
    assert.equal(withoutMarks(raw), raw, 'nothing changes without a layout');
    for (const { id } of LAYOUTS) {
      const laid = joinNote(applyLayout(parseNote(raw), 0, id).note);
      const out = withoutMarks(laid);
      assert.doesNotMatch(out, /\b(by|was)(:|\b(?=[,\]]))/, id);
      const [before, after] = [laid, out].map((text) => text.split('\n'));
      assert.equal(after.length, before.length);
      before.forEach((line, i) => assert.equal(after[i], line.replace(/(, | :: )by:layout\.[^,\]]*(, was(:[^,\]]*)?)?/, ''), id));
      const blocks = (text: string) => parseNote(text).blocks.map(({ kind, text: words }) => (kind === 'text' ? words : kind));
      assert.deepEqual(blocks(out), blocks(laid));
    }
  }
  const own = 'By: me, was:here by:layout.x.y\n\n/text by:Ann, size:20\nWords.\n\n![A :: by:Ann, was:here](u)\r\n';
  assert.equal(withoutMarks(own), own, 'what a person wrote is no mark');
});

test('an exported note keeps what a person wrote as by or was, also under the mark of a layout', () => {
  const own = '# T\n/page fixed\n\n/text by:Ann, size:20\nFirst words.\n\n![A :: by:Ann%2C 1987, was:here, round:12](https://e.com/a.jpg)\n\nMore words, and then some more words to be read.\n';
  for (const { id } of LAYOUTS) {
    const laid = joinNote(applyLayout(parseNote(own), 0, id).note);
    const out = withoutMarks(laid);
    assert.doesNotMatch(out, /by:layout/, id);
    assert.match(out, /^\/text .*by:Ann\b/m, id);
    assert.match(out, /^!\[A :: .*by:Ann%2C 1987.*\]/m, id);
    assert.match(out, /^!\[A :: .*was:here.*\]/m, id);
  }
  const twice = withoutMarks(joinNote(applyLayout(parseNote(own.replace('by:Ann, size', 'by:Ann, by:Bo, size')), 0, LAYOUTS[0].id).note));
  assert.match(twice, /^\/text .*by:Ann, by:Bo\b/m, 'also when it is there twice');
});
