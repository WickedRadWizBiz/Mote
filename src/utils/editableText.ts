import { getHeadingLevel, parseInline } from './inlineMarkdown';

/**
 * The only two places that move paragraph text between Markdown source and the page.
 * They must stay inverses: readParagraphText(el) after writeParagraphText(el, text) returns text.
 *
 * Headings and bold are styled, but their Markdown marks stay in the page as .md-mark elements,
 * which index.css hides unless the paragraph is being edited. So the page always holds the exact source.
 */

export function writeParagraphText(el: HTMLElement, text: string): void {
  el.replaceChildren();
  let body = '';

  const flushBody = () => {
    appendInline(el, body);
    body = '';
  };

  // Each line keeps its own line break
  for (const line of text.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    const level = getHeadingLevel(line);
    if (!level) {
      body += line;
      continue;
    }
    flushBody();
    const heading = document.createElement('span');
    heading.className = 'md-heading';
    heading.setAttribute('role', 'heading');
    heading.setAttribute('aria-level', String(level));
    const marks = line.match(/^\s*#+\s+/)![0];
    appendMark(heading, marks);
    appendInline(heading, line.slice(marks.length));
    el.append(heading);
  }
  flushBody();
}

function appendInline(parent: HTMLElement, text: string): void {
  for (const segment of parseInline(text)) {
    if (!segment.bold) {
      parent.append(segment.text);
      continue;
    }
    const strong = document.createElement('strong');
    strong.textContent = segment.text;
    appendMark(parent, segment.marker);
    parent.append(strong);
    appendMark(parent, segment.marker);
  }
}

function appendMark(parent: HTMLElement, mark: string): void {
  const span = document.createElement('span');
  span.className = 'md-mark';
  span.textContent = mark;
  parent.append(span);
}

export function readParagraphText(el: HTMLElement): string {
  let text = '';
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) text += node.nodeValue ?? '';
    else if (node.nodeName === 'BR') text += '\n';
    else node.childNodes.forEach(walk);
  };
  walk(el);

  // Browsers keep a trailing <br> only to give the last (or an empty) line its height
  let last: Node | null = el.lastChild;
  while (last?.lastChild) last = last.lastChild;
  return last?.nodeName === 'BR' ? text.slice(0, -1) : text;
}
