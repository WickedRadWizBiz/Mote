import { RefObject, useEffect, useEffectEvent } from 'react';
import { offsetAtPoint } from '../utils/editableText';
import { vibrate } from '../utils/haptics';
import { getSentenceAtOffset } from '../utils/textSelection';
import { beginEditing, makeEditable, selectText } from './EditableParagraph';
import { HOLD_SLOP } from './useHold';

const TAP_PAUSE_MS = 400;

export const textAt = (target: EventTarget | null) => (target as HTMLElement | null)?.closest<HTMLElement>('.mote-text') ?? null;

/** The selected range when it is inside this element and covers the point. */
export function selectionAt(el: HTMLElement, x: number, y: number): Range | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!el.contains(range.commonAncestorContainer)) return null;
  const isInside = [...range.getClientRects()].some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
  return isInside ? range : null;
}

interface TextTapsOptions {
  isHeld: () => boolean;
  onSelected: (what: string) => void;
}

/** Tap to type, double tap for the sentence, triple tap for the paragraph. */
export function useTextTaps(ref: RefObject<HTMLElement | null>, options: TextTapsOptions): void {
  const isHeld = useEffectEvent(options.isHeld);
  const onSelected = useEffectEvent(options.onSelected);

  useEffect(() => {
    const page = ref.current;
    if (!page) return;
    // Measured on the way down: showing or hiding Markdown marks during the tap moves the text
    let press: { el: HTMLElement; x: number; y: number; offset: number; inSelection: boolean } | null = null;
    let last = { el: null as HTMLElement | null, count: 0, at: 0, offset: 0 };

    const tap = ({ el, offset, inSelection }: NonNullable<typeof press>) => {
      const now = performance.now();
      const continues = last.el === el && now - last.at < TAP_PAUSE_MS;
      last = { el, count: continues ? last.count + 1 : 1, at: now, offset: continues ? last.offset : offset };

      if (last.count === 1) {
        if (!el.isContentEditable) beginEditing(el, offset);
        else if (inSelection) selectText(el, offset);
      } else if (last.count === 2) {
        const sentence = getSentenceAtOffset(el.textContent ?? '', last.offset);
        if (!sentence.text) return;
        selectText(el, sentence.start, sentence.end);
        vibrate(18);
        onSelected('Sentence selected');
      } else {
        selectText(el, 0, (el.textContent ?? '').length);
        vibrate(25);
        onSelected('Paragraph selected');
        last = { el: null, count: 0, at: 0, offset: 0 };
      }
    };

    const down = (e: PointerEvent) => {
      const el = textAt(e.target);
      press = null;
      if (!el || !e.isPrimary || e.button !== 0) return;
      const { clientX: x, clientY: y } = e;
      const inSelection = e.pointerType !== 'mouse' && selectionAt(el, x, y) !== null;
      press = { el, x, y, offset: offsetAtPoint(el, x, y) ?? 0, inSelection };
      // With a mouse the browser places the caret and drags out a selection by itself
      if (e.pointerType === 'mouse') makeEditable(el);
    };
    // Inside a selection a hold is for the dial, not for the phone's own menu. This also stops the
    // click, so the tap is counted on the way up.
    const touchStart = (e: TouchEvent) => {
      if (press?.inSelection && e.cancelable) e.preventDefault();
    };
    const up = (e: PointerEvent) => {
      if (!press?.inSelection || isHeld()) return;
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) <= HOLD_SLOP) tap(press);
    };
    const click = (e: MouseEvent) => {
      const el = textAt(e.target);
      if (!el || isHeld()) return;
      // A screen reader clicks without a press before it
      tap(press?.el === el ? press : { el, x: e.clientX, y: e.clientY, offset: offsetAtPoint(el, e.clientX, e.clientY) ?? 0, inSelection: false });
    };

    page.addEventListener('pointerdown', down);
    page.addEventListener('touchstart', touchStart, { passive: false });
    page.addEventListener('pointerup', up);
    page.addEventListener('click', click);
    return () => {
      page.removeEventListener('pointerdown', down);
      page.removeEventListener('touchstart', touchStart);
      page.removeEventListener('pointerup', up);
      page.removeEventListener('click', click);
    };
  }, [ref]);
}
