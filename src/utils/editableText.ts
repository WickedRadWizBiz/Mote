/**
 * The only two places that move paragraph text between Markdown source and the page.
 * They must stay inverses: reading an element back returns the text that was written to it.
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

  // A final line break is invisible: browsers add it only to give the last line its height
  return text.replace(/\n$/, '');
}
