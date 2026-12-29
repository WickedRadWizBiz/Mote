import { RefObject, useEffect, useEffectEvent } from 'react';
import { textAt } from './pageTargets';
import { scrollWhenSettled, spotAt } from './pagePlaces';
import { Pages } from './usePages';

const ABOVE_KEYBOARD = 40;

function caretBox(): DOMRect | null {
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

/** On fixed pages: turns to the page where the typing goes on, and keeps the line above the keyboard. */
export function useCaretPage(content: RefObject<HTMLElement | null>, pages: Pages | null, keyboard: number): void {
  const follow = useEffectEvent(() => {
    const scroller = content.current?.parentElement;
    if (!pages || !scroller || !(document.activeElement as HTMLElement | null)?.isContentEditable) return;
    const box = caretBox();
    const spot = box && spotAt(content.current, box.left, box.top);
    if (!box || !spot) return;
    if (Math.floor(spot.index / pages.fit.perView) !== Math.floor(pages.current / pages.fit.perView)) pages.goTo(spot.index);
    const under = box.bottom + ABOVE_KEYBOARD - (window.innerHeight - keyboard);
    if (keyboard > 0 && under > 0) scrollWhenSettled(scroller, under);
  });

  useEffect(() => {
    let frame = 0;
    const changed = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => follow());
    };
    document.addEventListener('selectionchange', changed);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('selectionchange', changed);
    };
  }, []);

  useEffect(() => follow(), [keyboard]);
}
