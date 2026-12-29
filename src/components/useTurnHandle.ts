import { RefObject, useEffect, useEffectEvent, useLayoutEffect, useState } from 'react';
import { turnPoint } from '../utils/angles';
import { Picture } from '../utils/pictures';

export type HandleSide = 'below' | 'above' | 'inside';

const AWAY = 50; // From the edge of the picture to the middle of the handle, px on the screen
const LEAST = 74; // From the middle of a small picture, below its corner handles
const INSIDE = 38;
const HALF = 26; // Of the handle, with a little air
const SETTLE_MS = 80; // Bars and strips come right after a touch

/** The part of the screen between the bars. */
function freeRoom(): { left: number; right: number; top: number; bottom: number } {
  const isSideways = document.querySelector('[data-sideways]') !== null;
  const top = isSideways ? 0 : (document.querySelector('header')?.getBoundingClientRect().bottom ?? 0);
  const bars = [...document.querySelectorAll(isSideways ? '.angle-strip' : '.mote-bar, .angle-strip')].map((el) => el.getBoundingClientRect().top);
  return { left: 0, right: window.innerWidth, top, bottom: Math.min(window.innerHeight, ...bars.filter((edge) => edge > window.innerHeight / 2)) };
}

/**
 * On which side of a picture the handle that turns it has room: below it, or else above it, or in it when
 * it fills the screen. It stays on its side while the picture turns.
 */
export function useTurnHandle(box: RefObject<HTMLElement | null>, isShown: boolean, picture: Picture): HandleSide {
  const [side, setSide] = useState<HandleSide>('below');

  const choose = () => {
    if (!box.current || !isShown) return;
    const { left, top, width, height } = box.current.getBoundingClientRect();
    const middle = { x: left + width / 2, y: top + height / 2 };
    const room = freeRoom();
    const fits = (away: number) => {
      const { x, y } = turnPoint({ x: middle.x, y: middle.y + away }, middle, picture.turn);
      return x > room.left + HALF && x < room.right - HALF && y > room.top + HALF && y < room.bottom - HALF;
    };
    const away = Math.max(height / 2 + AWAY, LEAST);
    setSide(fits(away) ? 'below' : fits(-height / 2 - AWAY) ? 'above' : fits(height / 2 - INSIDE) ? 'inside' : 'below');
  };

  const { page, row, col, span, rows, down, wrap, layer } = picture;
  useLayoutEffect(choose, [isShown, page, row, col, span, rows, down, wrap, layer]);
  const chooseAgain = useEffectEvent(choose);
  useEffect(() => {
    if (!isShown) return;
    let timer = 0;
    const soon = () => {
      clearTimeout(timer);
      timer = window.setTimeout(chooseAgain, SETTLE_MS);
    };
    window.addEventListener('pointerup', soon, true);
    window.addEventListener('scroll', soon, true);
    window.addEventListener('resize', soon);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerup', soon, true);
      window.removeEventListener('scroll', soon, true);
      window.removeEventListener('resize', soon);
    };
  }, [isShown]);
  return side;
}
