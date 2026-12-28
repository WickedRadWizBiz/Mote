import { getHeadingLevel, parseInline } from './inlineMarkdown';

/**
 * The only two places that move paragraph text between Markdown source and the page.
 * They must stay inverses: reading an element back returns the text that was written to it.
 */

export function writeParagraphText(target: HTMLElement, text: string): void {
  const el = document.createElement('p');
  // A final line break needs a second one to be visible, and readParagraphText drops one
  const source = text.endsWith('\n') ? `${text}\n` : text;
  let body = '';

  const flushBody = () => {
    appendInline(el, body);
    body = '';
  };

  // Each line keeps its own line break
  for (const line of source.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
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

  // Replacing content makes the browser forget how to undo typing in it, so only do it for a change
  if (target.innerHTML !== el.innerHTML) target.replaceChildren(...el.childNodes);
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

  // A final line break is invisible: browsers add it only to give the last line its height
  return text.replace(/\n$/, '');
}
