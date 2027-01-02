import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDocumentTitle,
  joinProseSource,
  parseImageDirective,
  parseMoteMarkdown,
  splitProseSource,
} from './markdownParser';

test('parseImageDirective recognizes backdrop shorthand Z -1', () => {
  const line = '![hero landscape :: under, bleed, dim:40, blur:8, blend:diff](https://images.unsplash.com/photo-1)';
  const asset = parseImageDirective(line);
  assert.ok(asset !== null);
  assert.equal(asset.plane, -1);
  assert.equal(asset.bleed, true);
  assert.equal(asset.dim, 40);
  assert.equal(asset.blur, 8);
  assert.equal(asset.blendMode, 'difference');
  assert.equal(asset.alt, 'hero landscape');
});

test('parseImageDirective recognizes depth split Z +0.5 and overlay Z +1', () => {
  const depthLine = '![statue cutout :: depth, cutout:https://example.com/cutout.png](https://example.com/bg.jpg)';
  const depthAsset = parseImageDirective(depthLine);
  assert.ok(depthAsset !== null);
  assert.equal(depthAsset.plane, 0.5);
  assert.equal(depthAsset.depthSubjectCutout, 'https://example.com/cutout.png');

  const overLine = '![seal stamp :: over, dim:10](https://example.com/stamp.png)';
  const overAsset = parseImageDirective(overLine);
  assert.ok(overAsset !== null);
  assert.equal(overAsset.plane, 1);
  assert.equal(overAsset.dim, 10);
});

test('parseMoteMarkdown isolates slash commands and builds parsed document', () => {
  const doc = `
# The Architecture of Silence
/scrim radial
/blend mult
![bg :: under, bleed, dim:30](https://example.com/bg.jpg)
/clip SILENCE
The morning sun creeps over the basalt ledge.
  `.trim();

  const parsed = parseMoteMarkdown(doc);
  assert.equal(parsed.title, 'The Architecture of Silence');
  assert.equal(parsed.activeScrim, 'radial');
  assert.equal(parsed.activeBlend, 'multiply');
  assert.equal(parsed.backdropAssets.length, 1);
  assert.equal(parsed.clippedSections.length, 1);
  assert.equal(parsed.clippedSections[0].text, 'SILENCE');
  assert.equal(parsed.clippedSections[0].mode, 'clip');
});

test('getDocumentTitle follows the first # heading and strips bold markers', () => {
  assert.equal(getDocumentTitle('/scrim top\n# A **Bold** __Title__\n# Second'), 'A Bold Title');
  assert.equal(getDocumentTitle('# snake__case__name'), 'snake__case__name');
});

test('a heading that equals the default title still counts as the title', () => {
  const raw = '# Untitled Mote\n\nBody\n\n# Second';
  assert.equal(getDocumentTitle(raw), 'Untitled Mote');
  assert.equal(parseMoteMarkdown(raw).proseMarkdown, '\nBody\n\n# Second');
});

test('getDocumentTitle falls back without a # heading', () => {
  assert.equal(getDocumentTitle('## Only a subheading\ntext'), 'Untitled Mote');
  assert.equal(getDocumentTitle(''), 'Untitled Mote');
  assert.equal(getDocumentTitle('/text headline\nTide\n\nWords'), 'Tide');
  assert.equal(getDocumentTitle('/text headline\r\nTide\r\n\r\nWords'), 'Tide');
  assert.equal(getDocumentTitle('/text headline\n/scrim radial\nWords'), 'Untitled Mote');
});

const split = (raw: string) => splitProseSource(raw, parseMoteMarkdown(raw).proseLineNumbers);

test('splitProseSource finds the paragraphs and rejoins to the exact source', () => {
  const cases: [string, string[]][] = [
    ['# T\n/scrim top\n\n/clip X\n\nOne.\n\nTwo\nlines.', ['One.', 'Two\nlines.']],
    ['# T\n\nOne.\n\n# Two\n\n![a](u)\n\n/clip X\n\nTail.\n', ['One.', '# Two', '![a](u)', 'Tail.']],
    ['\n\n  One. \n\n\n \n\nTwo.\n\n', ['One.', 'Two.']],
    ['# T', []],
    ['', []],
  ];
  for (const [raw, paragraphs] of cases) {
    const source = split(raw);
    assert.deepEqual(source.paragraphs, paragraphs);
    assert.equal(joinProseSource(source), raw);
  }
});

test('editing one paragraph leaves later headings and directives where they were', () => {
  const raw = '# T\n\nOne.\n\n# Second\n\n/clip MID\n\nTail.';
  const source = split(raw);
  source.paragraphs[0] = 'One more.';
  assert.equal(joinProseSource(source), raw.replace('One.', 'One more.'));
});

test('a directive inside a paragraph is kept and moved before it', () => {
  const source = split('One\n/blend diff\ntwo.\n\nTail.');
  assert.deepEqual(source.paragraphs, ['One\ntwo.', 'Tail.']);
  assert.equal(joinProseSource(source), '/blend diff\nOne\ntwo.\n\nTail.');
});

test('a heading is its own block even when it touches other lines', () => {
  const raw = '# T\nIntro\n## Sub\nBody\nmore\n### Next\n#### Last';
  const source = split(raw);
  assert.deepEqual(source.paragraphs, ['Intro', '## Sub', 'Body\nmore', '### Next', '#### Last']);
  assert.equal(joinProseSource(source), raw);
});

test('a /page line ends the paragraph above it', () => {
  const raw = 'One\n/page columns:2\ntwo.\n\nTail.';
  const source = split(raw);
  assert.deepEqual(source.paragraphs, ['One', 'two.', 'Tail.']);
  assert.equal(joinProseSource(source), raw);
});
