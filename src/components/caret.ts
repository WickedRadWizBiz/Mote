import { textAt } from './pageTargets';

/** Where the caret is on the screen, or null when nothing is typed. */
export function caretBox(): DOMRect | null {
  const selection = window.getSelection();
  if (!selection?.focusNode || !textAt(selection.focusNode.parentElement)) return null;
  const range = document.createRange();
  const { focusNode: node, focusOffset: at } = selection;
  range.setStart(node, at);
  const box = range.getClientRects()[0];
  if (box) return box;
  // A caret at the start of a line may have no box, but the letter before or after it does
  const length = node.nodeValue?.length ?? 0;
  if (!length) return (node as HTMLElement).getBoundingClientRect?.() ?? null;
  range.setStart(node, Math.max(0, at - 1));
  range.setEnd(node, Math.min(length, Math.max(1, at)));
  return [...range.getClientRects()].pop() ?? null;
}

/** The paragraph that is being typed in. */
export function typedIn(): HTMLElement | null {
  const el = textAt(document.activeElement);
  return el?.isContentEditable ? el : null;
}
