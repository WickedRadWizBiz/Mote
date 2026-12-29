import { RefObject, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PageFit, fitPages } from '../utils/pageFlow';
import { Rect } from '../utils/pageGrid';

/** What a section reports about itself after it was laid out. */
export interface SectionLayout {
  pages: number;
  loose: Record<string, { page: number; rect: Rect }>; // Pictures behind or over the text without a place of their own
}

export interface Pages {
  view: { width: number; height: number; inset: number };
  fit: PageFit;
  layouts: SectionLayout[]; // One per section
  starts: number[]; // The first page of each section
  total: number;
  current: number; // The first page in view
  report: (section: number, layout: SectionLayout) => void;
  /** Turns to a page. */
  goTo: (page: number, isInstant?: boolean) => void;
  /** Keeps empty pages for as long as something is dragged, so that no page moves away under the finger. */
  hold: (isHeld: boolean) => void;
}

interface PagesOptions {
  isFixed: boolean;
  sections: number;
  session: number;
  headRoom: number;
}

const NEW_SECTION: SectionLayout = { pages: 1, loose: {} };

/** Which pages there are, how large they are shown and which of them is in view. */
export function usePages(scroller: RefObject<HTMLElement | null>, { isFixed, sections, session, headRoom }: PagesOptions): Pages {
  const [view, setView] = useState({ width: 0, height: 0, inset: 0 });
  const [known, setKnown] = useState<SectionLayout[]>([]);
  const [current, setCurrent] = useState(0);
  const isHeld = useRef(false);
  const place = useRef(0); // The page to come back to when the screen turns

  // The part of the scroller that is not under the bars. inset is how much the top bar covers
  useLayoutEffect(() => {
    const el = scroller.current!;
    const measure = () => {
      const { top: edge, bottom: end } = el.getBoundingClientRect();
      const top = Math.max(edge, document.querySelector('header')?.getBoundingClientRect().bottom ?? 0);
      const bottom = Math.min(end, document.querySelector('.mote-bar')?.getBoundingClientRect().top ?? Infinity);
      const next = { width: el.clientWidth, height: Math.round(bottom - top), inset: Math.round(top - edge) };
      setView((old) => (old.width === next.width && old.height === next.height && old.inset === next.inset ? old : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [scroller]);

  const fit = useMemo(() => fitPages(view.width, view.height, view.inset + headRoom), [view, headRoom]);
  const layouts = Array.from({ length: sections }, (_, i) => known[i] ?? NEW_SECTION);
  const starts = layouts.map((_, i) => layouts.slice(0, i).reduce((sum, { pages }) => sum + pages, 0));
  const total = layouts.reduce((sum, { pages }) => sum + pages, 0);

  const report = useCallback((section: number, layout: SectionLayout) => {
    setKnown((old) => {
      const before = old[section];
      const pages = isHeld.current ? Math.max(before?.pages ?? 1, layout.pages) : layout.pages;
      if (before && before.pages === pages && JSON.stringify(before.loose) === JSON.stringify(layout.loose)) return old;
      const next = [...old];
      next[section] = { ...layout, pages };
      return next;
    });
  }, []);

  const goTo = useCallback(
    (page: number, isInstant = false) => {
      place.current = Math.max(0, page);
      const left = Math.floor(place.current / fit.perView) * fit.spread;
      scroller.current?.scrollTo({ left, behavior: isInstant || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    },
    [scroller, fit]
  );

  // Another note starts at its first page
  useLayoutEffect(() => {
    place.current = 0;
    scroller.current?.scrollTo({ left: 0, top: 0, behavior: 'instant' });
    setCurrent(0);
  }, [scroller, session, isFixed]);

  // Turning the phone keeps the page
  useLayoutEffect(() => {
    if (isFixed) goTo(place.current, true);
  }, [isFixed, goTo]);

  const onScroll = useEffectEvent(() => {
    if (!isFixed) return;
    const page = Math.round(scroller.current!.scrollLeft / fit.spread) * fit.perView;
    place.current = page;
    setCurrent(page);
  });
  useEffect(() => {
    const el = scroller.current!;
    const scrolled = () => onScroll();
    el.addEventListener('scroll', scrolled, { passive: true });
    return () => el.removeEventListener('scroll', scrolled);
  }, [scroller]);

  const hold = useCallback((next: boolean) => void (isHeld.current = next), []);
  const shown = Math.min(current, Math.floor((total - 1) / fit.perView) * fit.perView);
  return { view, fit, layouts, starts, total, current: Math.max(0, shown), report, goTo, hold };
}
