import { RefObject, useEffect, useEffectEvent } from 'react';
import { offsetAtPoint, textOffset } from '../utils/editableText';
import { vibrate } from '../utils/haptics';
import { getSentenceAtOffset, getWordAtOffset } from '../utils/textSelection';
import { beginEditing, makeEditable, selectText } from './EditableParagraph';
import { selectionAt, textAt } from './pageTargets';
import { TAP_PAUSE_MS } from './useHints';
import { HOLD_SLOP } from './useHold';

const TAP_REACH = 40; // Further away it is another tap and not the next one

/**
 * Android opens the keyboard whenever a page that was tapped moves the focus, so typing can wait until
 * no second tap follows, and a double tap does not flash the keyboard. An iPhone needs the focus right
 * in the tap.
 */
const CAN_WAIT = typeof navigator !== 'undefined' && /Android/.test(navigator.userAgent);

export type TapStep = 'caret' | 'word' | 'sentence' | 'paragraph';

interface TextTapsOptions {
  /** False while a tap means something else, such as closing a panel. */
  canTap: () => boolean;
  isHeld: () => boolean;
  /** A place in a paragraph that belongs to the picture behind it. */
  isPicture: (e: MouseEvent) => boolean;
  onStep: (step: TapStep) => void;
  /** Words chosen with a finger. The browser must not select them, or the phone shows its own menu. */
  onChoose: (el: HTMLElement, start: number, end: number) => void;
}

interface Press {
  el: HTMLElement;
  x: number;
  y: number;
  offset: number;
  isTouch: boolean;
  isNext: boolean; // Goes on from the tap before
  isOnSelection: boolean;
  isOnSentence: boolean; // The selection holds at least the whole sentence
}

/** Tap to type, double tap for the word, triple tap for the sentence, and once more for the paragraph. */
export function useTextTaps(ref: RefObject<HTMLElement | null>, options: TextTapsOptions): void {
  const canTap = useEffectEvent(options.canTap);
  const isHeld = useEffectEvent(options.isHeld);
  const isPicture = useEffectEvent(options.isPicture);
  const onStep = useEffectEvent(options.onStep);
  const onChoose = useEffectEvent(options.onChoose);

  useEffect(() => {
    const page = ref.current;
    if (!page) return;
    // Measured on the way down: showing or hiding Markdown marks during the tap moves the text
    let press: Press | null = null;
    let isBehind = false; // The press belongs to the picture behind the text
    let last = { el: null as HTMLElement | null, count: 0, at: 0, x: 0, y: 0, offset: 0, isOnSentence: false };
    let typingTimer = 0;

    // `at` is when the finger did it. A slow phone hears of it later, and two taps in one go
    const continues = (el: HTMLElement, x: number, y: number, at: number) =>
      last.el === el && at - last.at < TAP_PAUSE_MS && Math.hypot(x - last.x, y - last.y) < TAP_REACH;
    /** The browser takes no part in these: no selection, no caret and no click. */
    const isOurs = ({ isTouch, isNext, isOnSelection }: Press) => isOnSelection || (isTouch && isNext);

    const type = ({ el, offset }: Press) => {
      if (!CAN_WAIT) return beginEditing(el, offset);
      typingTimer = window.setTimeout(() => {
        if (el.isConnected && canTap()) beginEditing(el, offset);
      }, TAP_PAUSE_MS);
    };

    const tap = (tapped: Press, at: number) => {
      const { el, x, y, offset, isTouch, isOnSelection, isOnSentence } = tapped;
      last = continues(el, x, y, at) ? { ...last, count: last.count + 1, at } : { el, count: 1, at, x, y, offset, isOnSentence };
      const text = el.textContent ?? '';
      const select = ({ start, end }: { start: number; end: number }, step: TapStep, tick: number) => {
        if (isTouch) onChoose(el, start, end);
        else selectText(el, start, end);
        vibrate(tick);
        onStep(step);
      };

      if (last.count === 1) {
        onStep('caret');
        if (el.isContentEditable) {
          if (isOnSelection) selectText(el, offset);
        } else if (!isTouch) beginEditing(el, offset);
        // Without the wait, typing starts in the click where there is one
        else if (CAN_WAIT || isOurs(tapped)) type(tapped);
      } else if (last.count === 2) {
        const word = getWordAtOffset(text, last.offset);
        if (word.text) select(word, 'word', 14);
      } else {
        if (last.isOnSentence) select({ start: 0, end: text.length }, 'paragraph', 25);
        else select(getSentenceAtOffset(text, last.offset), 'sentence', 18);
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

    const stopWaiting = () => clearTimeout(typingTimer);
    const down = (e: PointerEvent) => {
      const el = textAt(e.target);
      press = null;
      if (!e.isPrimary) return;
      isBehind = el !== null && isPicture(e);
      if (!el || e.button !== 0 || isBehind || !canTap()) return;
      const { clientX: x, clientY: y } = e;
      const offset = offsetAtPoint(el, x, y) ?? 0;
      const range = e.shiftKey ? null : selectionAt(el, x, y);
      const isTouch = e.pointerType !== 'mouse';
      press = {
        el, x, y, offset, isTouch,
        isNext: continues(el, x, y, e.timeStamp),
        isOnSelection: range !== null,
        isOnSentence: range !== null && holdsSentence(el, range, offset),
      };
      // With a mouse the browser places the caret and drags out a selection by itself
      if (!isTouch && !range) makeEditable(el);
    };
    // Selected text belongs to the dial and to dragging, not to the phone's own menu or the browser's
    // drag and drop. The next tap of a finger would make the browser select a word.
    const keepOut = (e: Event) => {
      // No caret either, for a press on the picture behind the text
      if (((press && isOurs(press)) || (isBehind && e.type === 'mousedown')) && e.cancelable) e.preventDefault();
    };
    const isStill = (e: MouseEvent) => !press || Math.hypot(e.clientX - press.x, e.clientY - press.y) <= HOLD_SLOP;
    // A finger is counted here: the browser may keep back the click of a first tap to see if a second follows
    const up = (e: PointerEvent) => {
      if (!e.isPrimary || !press?.isTouch) return;
      const tapped = press;
      if (isHeld() || !isStill(e)) press = null;
      else {
        if (isOurs(tapped)) press = null;
        tap(tapped, e.timeStamp);
      }
    };
    const cancel = (e: PointerEvent) => {
      if (e.isPrimary) press = null;
    };
    const click = (e: MouseEvent) => {
      const el = textAt(e.target);
      if (!el || isHeld() || isBehind) return;
      const { clientX: x, clientY: y } = e;
      const pressed = press;
      if (pressed?.isTouch) press = null;
      // A screen reader clicks without a press before it
      if (pressed?.el !== el) tap({ el, x, y, offset: offsetAtPoint(el, x, y) ?? 0, isTouch: false, isNext: false, isOnSelection: false, isOnSentence: false }, e.timeStamp);
      else if (!pressed.isTouch && isStill(e)) tap(pressed, e.timeStamp);
      else if (pressed.isTouch && !CAN_WAIT && !el.isContentEditable) type(pressed);
    };

    window.addEventListener('pointerdown', stopWaiting, true);
    page.addEventListener('pointerdown', down);
    page.addEventListener('mousedown', keepOut);
    page.addEventListener('touchstart', keepOut, { passive: false });
    page.addEventListener('pointerup', up);
    page.addEventListener('pointercancel', cancel);
    page.addEventListener('click', click);
    return () => {
      stopWaiting();
      window.removeEventListener('pointerdown', stopWaiting, true);
      page.removeEventListener('pointerdown', down);
      page.removeEventListener('mousedown', keepOut);
      page.removeEventListener('touchstart', keepOut);
      page.removeEventListener('pointerup', up);
      page.removeEventListener('pointercancel', cancel);
      page.removeEventListener('click', click);
    };
  }, [ref]);
}
