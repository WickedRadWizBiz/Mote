import { RefObject, useEffect, useEffectEvent } from 'react';
import { offsetAtPoint, textOffset } from '../utils/editableText';
import { vibrate } from '../utils/haptics';
import { getSentenceAtOffset, getWordAtOffset } from '../utils/textSelection';
import { beginEditing, makeEditable, selectText } from './EditableParagraph';
import { selectionAt, textAt } from './pageTargets';
import { TAP_PAUSE_MS } from './useHints';
import { HOLD_SLOP } from './useHold';

export type TapStep = 'caret' | 'word' | 'sentence' | 'paragraph';

interface TextTapsOptions {
  isHeld: () => boolean;
  /** A place in a paragraph that belongs to the picture behind it. */
  isPicture: (e: MouseEvent) => boolean;
  onStep: (step: TapStep) => void;
}

interface Press {
  el: HTMLElement;
  x: number;
  y: number;
  offset: number;
  isTouch: boolean;
  isOnSelection: boolean;
  isOnSentence: boolean; // The selection holds at least the whole sentence
}

/** Tap to type, double tap for the word, triple tap for the sentence, and once more for the paragraph. */
export function useTextTaps(ref: RefObject<HTMLElement | null>, options: TextTapsOptions): void {
  const isHeld = useEffectEvent(options.isHeld);
  const isPicture = useEffectEvent(options.isPicture);
  const onStep = useEffectEvent(options.onStep);

  useEffect(() => {
    const page = ref.current;
    if (!page) return;
    // Measured on the way down: showing or hiding Markdown marks during the tap moves the text
    let press: Press | null = null;
    let isBehind = false; // The press belongs to the picture behind the text
    let last = { el: null as HTMLElement | null, count: 0, at: 0, offset: 0, isOnSentence: false };

    const select = (el: HTMLElement, { start, end }: { start: number; end: number }, step: TapStep, tick: number) => {
      selectText(el, start, end);
      vibrate(tick);
      onStep(step);
    };

    const tap = ({ el, offset, isOnSelection, isOnSentence }: Press) => {
      const now = performance.now();
      const continues = last.el === el && now - last.at < TAP_PAUSE_MS;
      last = continues ? { ...last, count: last.count + 1, at: now } : { el, count: 1, at: now, offset, isOnSentence };
      const text = el.textContent ?? '';

      if (last.count === 1) {
        if (!el.isContentEditable) beginEditing(el, offset);
        else if (isOnSelection) selectText(el, offset);
        onStep('caret');
      } else if (last.count === 2) {
        const word = getWordAtOffset(text, last.offset);
        if (word.text) select(el, word, 'word', 14);
      } else {
        if (last.isOnSentence) select(el, { start: 0, end: text.length }, 'paragraph', 25);
        else select(el, getSentenceAtOffset(text, last.offset), 'sentence', 18);
        last = { ...last, el: null };
      }
    };

    const holdsSentence = (el: HTMLElement, range: Range, offset: number) => {
      const sentence = getSentenceAtOffset(el.textContent ?? '', offset);
      return (
        textOffset(el, range.startContainer, range.startOffset) <= sentence.start &&
        textOffset(el, range.endContainer, range.endOffset) >= sentence.end
      );
    };

    const down = (e: PointerEvent) => {
      const el = textAt(e.target);
      press = null;
      if (!e.isPrimary) return;
      isBehind = el !== null && isPicture(e);
      if (!el || e.button !== 0 || isBehind) return;
      const { clientX: x, clientY: y } = e;
      const offset = offsetAtPoint(el, x, y) ?? 0;
      const range = e.shiftKey ? null : selectionAt(el, x, y);
      const isTouch = e.pointerType !== 'mouse';
      press = { el, x, y, offset, isTouch, isOnSelection: range !== null, isOnSentence: range !== null && holdsSentence(el, range, offset) };
      // With a mouse the browser places the caret and drags out a selection by itself
      if (!isTouch && !range) makeEditable(el);
    };
    // Selected text belongs to the dial and to dragging, not to the phone's own menu or the browser's
    // drag and drop. For touch this also stops the click, so the tap is counted on the way up.
    const keepSelection = (e: Event) => {
      // No caret either, for a press on the picture behind the text
      if ((press?.isOnSelection || (isBehind && e.type === 'mousedown')) && e.cancelable) e.preventDefault();
    };
    const isStill = (e: MouseEvent) => !press || Math.hypot(e.clientX - press.x, e.clientY - press.y) <= HOLD_SLOP;
    const up = (e: PointerEvent) => {
      if (e.isPrimary && press?.isOnSelection && press.isTouch && !isHeld() && isStill(e)) tap(press);
    };
    const click = (e: MouseEvent) => {
      const el = textAt(e.target);
      if (!el || isHeld() || isBehind) return;
      const { clientX: x, clientY: y } = e;
      // A screen reader clicks without a press before it
      if (press?.el !== el) tap({ el, x, y, offset: offsetAtPoint(el, x, y) ?? 0, isTouch: false, isOnSelection: false, isOnSentence: false });
      else if (isStill(e)) tap(press);
    };

    page.addEventListener('pointerdown', down);
    page.addEventListener('mousedown', keepSelection);
    page.addEventListener('touchstart', keepSelection, { passive: false });
    page.addEventListener('pointerup', up);
    page.addEventListener('click', click);
    return () => {
      page.removeEventListener('pointerdown', down);
      page.removeEventListener('mousedown', keepSelection);
      page.removeEventListener('touchstart', keepSelection);
      page.removeEventListener('pointerup', up);
      page.removeEventListener('click', click);
    };
  }, [ref]);
}
