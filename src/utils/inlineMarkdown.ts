/**
 * Minimal Markdown formatting for Mote prose: headings and bold.
 * Pure string functions, no React.
 */

export interface InlineSegment {
  text: string;
  bold: boolean;
  marker: '' | '**' | '__'; // What surrounds the text in the source
}

const HEADING_LINE = /^[ \t]*(#{1,6})[ \t]+\S/;

// Bold never runs past a blank line or another marker, so an unclosed one cannot swallow later bold.
// `__` only counts at word boundaries, so snake__case__names stay literal
const BOLD = /\*\*(?![\s*])((?:(?!\*\*|\n\s*\n)[\s\S])*?[^\s*])\*\*|(?<![\p{L}\p{N}_])__(?![\s_])((?:(?!__|\n\s*\n)[\s\S])*?[^\s_])__(?![\p{L}\p{N}_])/gu;

/**
 * Heading level (1-6) of the first line of the text, or 0 when it is not a heading.
 */
export function getHeadingLevel(text: string): number {
  return text.match(HEADING_LINE)?.[1].length ?? 0;
}

/**
 * Splits text into plain and bold runs. marker + text + marker of every segment, joined, is the input.
 */
export function parseInline(text: string): InlineSegment[] {
  const segments: InlineSegment[] = [];
  let end = 0;

  for (const match of text.matchAll(BOLD)) {
    if (match.index > end) segments.push({ text: text.slice(end, match.index), bold: false, marker: '' });
    segments.push({ text: match[1] ?? match[2], bold: true, marker: match[1] !== undefined ? '**' : '__' });
    end = match.index + match[0].length;
  }
  if (end < text.length) segments.push({ text: text.slice(end), bold: false, marker: '' });

  return segments;
}
