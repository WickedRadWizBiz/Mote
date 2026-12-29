/** The straight box around a turned paragraph. It keeps the room of the turned words free, in one piece. */

import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { TEXT_HEIGHT } from '../utils/pageFlow';
import { layTurned } from './turnedText';

interface TurnedTextProps {
  turn: number;
  tilt: number;
  isOnPage: boolean; // On a fixed page it can't be higher than the page
  style: React.CSSProperties;
  children: React.ReactNode;
}

export const TurnedText: React.FC<TurnedTextProps> = ({ turn, tilt, isOnPage, style, children }) => {
  const ref = useRef<HTMLDivElement | null>(null);

  // Before the page around it is measured, which happens after every change, too
  useLayoutEffect(() => layTurned(ref.current!));

  // Type that arrives later, a window of another width, and typing that begins
  useEffect(() => {
    const box = ref.current!;
    const observer = new ResizeObserver(() => layTurned(box));
    observer.observe(box);
    observer.observe(box.firstElementChild!);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className="turned-text" data-turn={turn} data-tilt={tilt} data-most={isOnPage ? TEXT_HEIGHT : undefined} style={style}>
      {children}
    </div>
  );
};
