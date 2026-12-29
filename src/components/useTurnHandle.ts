import { RefObject, useEffect, useEffectEvent, useLayoutEffect, useState } from 'react';
import { turnPoint } from '../utils/angles';
import { Picture } from '../utils/pictures';

export type HandleSide = 'below' | 'above' | 'left' | 'right';

export interface TurnHandle {
  side: HandleSide; // As the picture stands when it is straight
  inset: number | null; // Inside the picture, so far from its edge, px on the screen
  pans: boolean; // It stands above or below on the screen, so a finger that goes up or down scrolls the page
}

const AWAY = 50; // From the edge of the picture to the middle of the handle, px on the screen
const LEAST = 74; // From the middle of a small picture, below its corner handles
const INSET = 38;
const NEAREST = 40; // To the middle of the picture. Closer, the finger has no way to go around it
const HALF = 26; // Of the handle, with a little air
const SETTLE_MS = 80; // Bars and strips come right after a touch

/** The part of the screen between the bars. */
function freeRoom(): { left: number; right: number; top: number; bottom: number } {
  const isSideways = document.querySelector('[data-sideways]') !== null;
  const top = isSideways ? 0 : (document.querySelector('header')?.getBoundingClientRect().bottom ?? 0);
  const bars = [...document.querySelectorAll(isSideways ? '.angle-strip' : '.mote-bar, .angle-strip')].map((el) => el.getBoundingClientRect().top);
  return { left: 0, right: window.innerWidth, top, bottom: Math.min(window.innerHeight, ...bars.filter((edge) => edge > window.innerHeight / 2)) };
}

/** The sides from the lowest on the screen to the highest, and then the ones beside it. */
function sidesFor(turn: number): { side: HandleSide; angle: number; pans: boolean }[] {
  const sides = (['below', 'above', 'right', 'left'] as const).map((side) => {
    const angle = turn + { below: 0, above: 180, right: -90, left: 90 }[side]; // From straight down
    const down = Math.cos((angle * Math.PI) / 180);
    return { side, angle, down, pans: Math.abs(down) > 0.7 };
  });
  const rank = ({ down, pans }: (typeof sides)[number]) => (pans ? (down > 0 ? 0 : 1) : 2);
  return sides.sort((a, b) => rank(a) - rank(b));
}

/**
 * Where the handle that turns a picture has room: below it on the screen, or else above it, or in it when it
 * fills the screen, or beside it. It stays on its side while the picture turns.
 */
export function useTurnHandle(box: RefObject<HTMLElement | null>, isShown: boolean, picture: Picture): TurnHandle {
  const [handle, setHandle] = useState<TurnHandle>({ side: 'below', inset: null, pans: true });

  const choose = () => {
    if (!box.current || !isShown) return;
    const { left, top, width, height } = box.current.getBoundingClientRect();
    const middle = { x: left + width / 2, y: top + height / 2 };
    const room = freeRoom();
    const fits = (away: number, angle: number) => {
      const { x, y } = turnPoint({ x: middle.x, y: middle.y + away }, middle, angle);
      return x > room.left + HALF && x < room.right - HALF && y > room.top + HALF && y < room.bottom - HALF;
    };
    const sides = sidesFor(picture.turn).map((one) => ({ ...one, half: (one.side === 'below' || one.side === 'above' ? height : width) / 2 }));
    const outside = ({ side, half, angle }: (typeof sides)[number]) => fits(side === 'below' ? Math.max(half + AWAY, LEAST) : half + AWAY, angle);
    /** As far out in the picture as the screen shows it. */
    const insetOf = ({ half, angle }: (typeof sides)[number]): number | null => {
      for (let away = half - INSET; away >= NEAREST; away -= 4) if (fits(away, angle)) return half - away;
      return null;
    };
    const [upright, beside] = [sides.filter(({ pans }) => pans), sides.filter(({ pans }) => !pans)];
    for (const some of [upright, beside]) {
      const free = some.find(outside);
      if (free) return setHandle({ side: free.side, inset: null, pans: free.pans });
      const inner = some.map((one) => ({ ...one, inset: insetOf(one) })).filter(({ inset }) => inset !== null);
      const [best] = inner.sort((a, b) => a.inset! - b.inset!);
      if (best) return setHandle({ side: best.side, inset: best.inset, pans: best.pans });
    }
    setHandle({ side: sides[0].side, inset: null, pans: true });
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
    const events = ['pointerup', 'pointercancel', 'keyup', 'scroll', 'resize'];
    for (const type of events) window.addEventListener(type, soon, true);
    return () => {
      clearTimeout(timer);
      for (const type of events) window.removeEventListener(type, soon, true);
    };
  }, [isShown]);
  return handle;
}
