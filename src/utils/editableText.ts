/**
 * The only two places that move paragraph text between Markdown source and the page.
 * They must stay inverses: readParagraphText(el) after writeParagraphText(el, text) returns text.
 */

export function writeParagraphText(el: HTMLElement, text: string): void {
  el.textContent = text;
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
  return el.lastChild?.nodeName === 'BR' ? text.slice(0, -1) : text;
}
