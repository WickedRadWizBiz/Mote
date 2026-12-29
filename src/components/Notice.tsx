/** A message or a hint at the bottom of the screen. While typing it goes to the top when the line is there. */

import React, { useLayoutEffect, useRef, useState } from 'react';
import { caretBox, typedIn } from './caret';

const AIR = 26; // A line, so that it moves away before the typing gets there

export const Notice: React.FC<{ text: string; isShifted: boolean }> = ({ text, isShifted }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [isAtTop, setIsAtTop] = useState(false);

  useLayoutEffect(() => {
    let frame = 0;
    const check = () => {
      const el = ref.current!;
      const line = typedIn() && caretBox();
      // Where it stands at the bottom, also while it is at the top
      const at = el.dataset.at;
      delete el.dataset.at;
      const { top, bottom } = el.getBoundingClientRect();
      if (at) el.dataset.at = at;
      setIsAtTop(line !== null && line.bottom + AIR > top && line.top - AIR < bottom);
    };
    const checkSoon = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(check);
    };
    check();
    document.addEventListener('selectionchange', checkSoon);
    window.addEventListener('scroll', checkSoon, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('selectionchange', checkSoon);
      window.removeEventListener('scroll', checkSoon, true);
    };
  }, [text, isShifted]);

  return (
    <div ref={ref} role="status" aria-live="polite" className="mote-notice" data-at={isAtTop ? 'top' : undefined}>
      {text}
    </div>
  );
};
