import { useCallback, useEffect, useRef, useState } from 'react';
import { HintName, takeHint } from '../utils/hints';

export const TAP_PAUSE_MS = 400;
const SHOWN_MS = 4200;

/** Shows each hint once, and only after the taps are over, so that a triple tap shows one hint and not three. */
export function useHints(): { hint: string | null; show: (name: HintName | null) => void } {
  const [hint, setHint] = useState<string | null>(null);
  const timer = useRef(0);

  const show = useCallback((name: HintName | null) => {
    clearTimeout(timer.current);
    setHint(null);
    if (!name) return;
    timer.current = window.setTimeout(() => {
      setHint(takeHint(name));
      timer.current = window.setTimeout(() => setHint(null), SHOWN_MS);
    }, TAP_PAUSE_MS);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  return { hint, show };
}
