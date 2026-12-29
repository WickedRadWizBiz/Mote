import { RefObject, useEffect, useEffectEvent, useState } from 'react';

const INPUT_PAUSE_MS = 60; // The keyboard may select text for a moment while it changes it

interface TouchTextOptions {
  /** The browser selected text after all. The range is gone when this returns. */
  onRange: (range: Range) => void;
}

const elementOf = (node: EventTarget | null) => (node instanceof Element ? node : ((node as Node | null)?.parentElement ?? null));
const isField = (node: EventTarget | null) => elementOf(node)?.closest('textarea, input') != null;

/**
 * Android shows its own menu and handles as soon as the browser selects text. So with a finger Mote
 * marks words itself, and this keeps the browser from selecting any on the page. Fields, Raw Edit, the
 * mouse and the keyboard stay as they are. Returns how the page is used right now.
 */
export function useTouchText(ref: RefObject<HTMLElement | null>, options: TouchTextOptions): { isTouch: boolean; isTyping: boolean } {
  const [isTouch, setIsTouch] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const onRange = useEffectEvent(options.onRange);

  useEffect(() => {
    const page = ref.current;
    if (!page) return;
    let byTouch = false;
    let isDown = false;
    let isComposing = false;
    let changedAt = -INPUT_PAUSE_MS;
    let timer = 0;

    const setInput = (touch: boolean) => {
      byTouch = touch;
      setIsTouch(touch);
    };
    const press = (e: PointerEvent) => {
      isDown = true;
      setInput(e.pointerType !== 'mouse');
    };
    const release = () => (isDown = false);
    // Selecting with a keyboard takes one of these. Phone keyboards report 229 instead of a key.
    const key = (e: KeyboardEvent) => {
      if ((e.shiftKey || e.ctrlKey || e.metaKey) && e.keyCode !== 229) setInput(false);
    };

    const check = () => {
      clearTimeout(timer);
      const active = document.activeElement as HTMLElement | null;
      setIsTyping(active !== null && active.isContentEditable && page.contains(active));
      const selection = window.getSelection();
      if (!byTouch || isComposing || !selection?.rangeCount || selection.isCollapsed) return;
      const range = selection.getRangeAt(0);
      if (!page.contains(range.commonAncestorContainer) || isField(active)) return;
      const wait = changedAt + INPUT_PAUSE_MS - performance.now();
      if (wait > 0) return void (timer = window.setTimeout(check, wait));
      onRange(range.cloneRange());
      window.getSelection()?.removeAllRanges();
    };
    const checkSoon = () => {
      clearTimeout(timer);
      timer = window.setTimeout(check, 0);
    };
    const compose = (e: CompositionEvent) => {
      isComposing = e.type === 'compositionstart';
      if (!isComposing) checkSoon();
    };
    const change = () => (changedAt = performance.now());

    // A long press selects while the finger is down. A tap places the cursor after that.
    const stopSelecting = (e: Event) => {
      if (byTouch && isDown && !isField(e.target)) e.preventDefault();
    };
    const stop = (e: Event) => {
      if (byTouch && !isField(e.target)) e.preventDefault();
    };

    window.addEventListener('pointerdown', press, true);
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
    window.addEventListener('keydown', key, true);
    document.addEventListener('selectionchange', check);
    page.addEventListener('focusin', check);
    page.addEventListener('focusout', checkSoon);
    page.addEventListener('compositionstart', compose);
    page.addEventListener('compositionend', compose);
    page.addEventListener('beforeinput', change);
    page.addEventListener('input', change);
    page.addEventListener('selectstart', stopSelecting);
    page.addEventListener('contextmenu', stop);
    page.addEventListener('dragstart', stop);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointercancel', release, true);
      window.removeEventListener('keydown', key, true);
      document.removeEventListener('selectionchange', check);
      page.removeEventListener('focusin', check);
      page.removeEventListener('focusout', checkSoon);
      page.removeEventListener('compositionstart', compose);
      page.removeEventListener('compositionend', compose);
      page.removeEventListener('beforeinput', change);
      page.removeEventListener('input', change);
      page.removeEventListener('selectstart', stopSelecting);
      page.removeEventListener('contextmenu', stop);
      page.removeEventListener('dragstart', stop);
    };
  }, [ref]);

  return { isTouch, isTyping };
}
