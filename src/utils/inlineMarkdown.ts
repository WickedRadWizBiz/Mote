/**
 * Minimal block & inline Markdown model for Mote: headings, paragraphs and bold.
 * Pure string functions, no React.
 */

export interface Block {
  kind: 'paragraph' | 'heading';
  level?: 1 | 2 | 3 | 4 | 5 | 6;
  text: string;
}

export interface InlineSegment {
  text: string;
  bold: boolean;
}

const HEADING_LINE = /^\s*(#{1,6})[ \t]+(\S.*?)\s*$/;

// `__` only counts at word boundaries, so snake__case__names stay literal
const BOLD = /\*\*(?![\s*])([\s\S]*?[^\s*])\*\*|(?<![\p{L}\p{N}_])__(?![\s_])([\s\S]*?[^\s_])__(?![\p{L}\p{N}_])/gu;

/**
 * Splits prose into blocks. Blank lines separate paragraphs; a heading line is its own block.
 */
export function splitBlocks(prose: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];

  const flush = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', text: paragraph.join('\n') });
    paragraph = [];
  };

  for (const line of prose.split(/\r?\n/)) {
    const heading = line.match(HEADING_LINE);
    if (heading) {
      flush();
      blocks.push({ kind: 'heading', level: heading[1].length as Block['level'], text: heading[2] });
    } else if (!line.trim()) {
      flush();
    } else {
      paragraph.push(line);
    }
  }
  flush();

  return blocks;
}

export function blockToMarkdown(block: Block): string {
  if (block.kind === 'heading') return `${'#'.repeat(block.level ?? 1)} ${block.text}`;
  return block.text;
}

export function parseInline(text: string): InlineSegment[] {
  const segments: InlineSegment[] = [];
  let end = 0;

  for (const match of text.matchAll(BOLD)) {
    if (match.index > end) segments.push({ text: text.slice(end, match.index), bold: false });
    segments.push({ text: match[1] ?? match[2], bold: true });
    end = match.index + match[0].length;
  }
  if (end < text.length) segments.push({ text: text.slice(end), bold: false });

  return segments;
}

export function inlineToMarkdown(segments: InlineSegment[]): string {
  const merged: InlineSegment[] = [];
  for (const segment of segments) {
    if (!segment.text) continue;
    const last = merged[merged.length - 1];
    if (last && last.bold === segment.bold) last.text += segment.text;
    else merged.push({ ...segment });
  }

  return merged
    .map(({ text, bold }) => {
      const core = text.trim();
      if (!bold || !core) return text;
      const start = text.indexOf(core);
      return `${text.slice(0, start)}**${core}**${text.slice(start + core.length)}`;
    })
    .join('');
}
