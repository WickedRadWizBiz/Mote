import { RefObject, useEffect, useEffectEvent, useRef } from 'react';

export const HOLD_MS = 380;
export const HOLD_SLOP = 8;
export const CLICK_MS = 400; // A click that belongs to a press comes sooner than this

export interface HoldPress {
  x: number;
  y: number;
  target: HTMLElement;
  isTouch: boolean;
}

interface HoldOptions {
  canHold: (press: HoldPress) => boolean;
  onHold: (press: HoldPress) => void;
}

/**
 * Press and hold anywhere on the page. Until the hold is reached nothing is prevented, so a swipe
 * scrolls as usual. After it, the page stays put and the finger is free to slide on the dial.
 * Returns whether the current press became a hold, so that its click can be ignored.
 */
export function useHold(ref: RefObject<HTMLElement | null>, options: HoldOptions): () => boolean {
  const isHeld = useRef(false);
  const canHold = useEffectEvent(options.canHold);
  const onHold = useEffectEvent(options.onHold);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let timer = 0;
    let start = { x: 0, y: 0 };
    let isDown = false;
    let forget = 0;

    const cancel = () => clearTimeout(timer);
    const down = (e: PointerEvent) => {
      cancel();
      if (!e.isPrimary || e.button !== 0) return;
      clearTimeout(forget);
      isHeld.current = false;
      isDown = true;
      start = { x: e.clientX, y: e.clientY };
      const press = { ...start, target: e.target as HTMLElement, isTouch: e.pointerType !== 'mouse' };
      if (!canHold(press)) return;
      timer = window.setTimeout(() => {
        isHeld.current = true;
        onHold(press);
      }, HOLD_MS);
    };
    const move = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > HOLD_SLOP) cancel();
    };
    const up = (e: PointerEvent) => {
      if (!e.isPrimary) return;
      cancel();
      if (!isDown) return;
      isDown = false;
      forget = window.setTimeout(() => (isHeld.current = false), CLICK_MS);
    };
    // React's own touch listeners are passive and can't do this
    const keepStill = (e: TouchEvent) => {
      if (isHeld.current && isDown && e.cancelable) e.preventDefault();
    };
    const stopClick = (e: TouchEvent) => {
      if (isHeld.current && e.cancelable) e.preventDefault();
    };

    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    el.addEventListener('touchmove', keepStill, { passive: false });
    el.addEventListener('touchend', stopClick, { passive: false });
    return () => {
      cancel();
      clearTimeout(forget);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      el.removeEventListener('touchmove', keepStill);
      el.removeEventListener('touchend', stopClick);
    };
  }, [ref]);

  return () => isHeld.current;
}
