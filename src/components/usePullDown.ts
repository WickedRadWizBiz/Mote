import { RefObject, useEffect, useEffectEvent } from 'react';
import { selectionAt, textAt } from './pageTargets';

const REST_SHARE = 0.4; // How much lower the page rests, as a part of the screen
const MIN_PULL = 60;

/**
 * Pulling the page down at its top brings the top within reach of the thumb. It stays there until
 * the page is scrolled past the gap, or tapped where there is nothing to edit.
 */
export function usePullDown(scroller: RefObject<HTMLElement | null>, content: RefObject<HTMLElement | null>, isBusy: () => boolean): void {
  const busy = useEffectEvent(isBusy);

  useEffect(() => {
    const page = scroller.current;
    const inner = content.current;
    if (!page || !inner) return;
    let pull = 0;
    let start: { x: number; y: number } | null = null;
    let isPulling = false;
    let settleTimer = 0;

    const setPull = (value: number, isSmooth: boolean) => {
      pull = value;
      inner.style.transition = isSmooth ? 'margin-top 220ms ease-out' : 'none';
      inner.style.marginTop = value ? `${value}px` : '';
    };

    const touchStart = (e: TouchEvent) => {
      const target = e.target as HTMLElement;
      if (isPulling) return; // A second finger
      const [{ clientX, clientY }] = e.touches;
      const text = textAt(target);
      const isOnSelection = text !== null && selectionAt(text, clientX, clientY) !== null; // Dragging it changes the spacing
      const canPull = e.touches.length === 1 && page.scrollTop <= 0 && pull === 0 && !isOnSelection && !target.closest('[data-select], [data-no-hold], textarea');
      start = canPull ? { x: clientX, y: clientY } : null;
      isPulling = false;
    };
    const touchMove = (e: TouchEvent) => {
      if (!start || busy()) return;
      const [dx, dy] = [e.touches[0].clientX - start.x, e.touches[0].clientY - start.y];
      if (!isPulling) {
        // The browser starts to scroll on the first move, so this is the only moment to decide
        isPulling = dy > 0 && dy > Math.abs(dx) && e.cancelable;
        if (!isPulling) {
          start = null;
          return;
        }
      }
      e.preventDefault();
      setPull(Math.max(0, Math.min(page.clientHeight * REST_SHARE, dy * 0.8)), false);
    };
    const touchEnd = () => {
      if (isPulling) setPull(pull > MIN_PULL ? page.clientHeight * REST_SHARE : 0, true);
      start = null;
      isPulling = false;
    };
    // Once scrolled past, the gap goes without anything visible moving
    const scrolled = () => {
      clearTimeout(settleTimer);
      if (pull === 0) return;
      settleTimer = window.setTimeout(() => {
        if (page.scrollTop < pull) return;
        const top = page.scrollTop - pull;
        setPull(0, false);
        page.scrollTop = top;
      }, 160);
    };
    const click = (e: MouseEvent) => {
      if (pull > 0 && !busy() && !(e.target as HTMLElement).closest('.mote-text, [data-picture], [data-select], button')) setPull(0, true);
    };

    page.addEventListener('touchstart', touchStart, { passive: true });
    page.addEventListener('touchmove', touchMove, { passive: false });
    page.addEventListener('touchend', touchEnd);
    page.addEventListener('touchcancel', touchEnd);
    page.addEventListener('scroll', scrolled, { passive: true });
    page.addEventListener('click', click);
    return () => {
      clearTimeout(settleTimer);
      page.removeEventListener('touchstart', touchStart);
      page.removeEventListener('touchmove', touchMove);
      page.removeEventListener('touchend', touchEnd);
      page.removeEventListener('touchcancel', touchEnd);
      page.removeEventListener('scroll', scrolled);
      page.removeEventListener('click', click);
    };
  }, [scroller, content]);
}
