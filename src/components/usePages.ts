import { RefObject, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PageFit, fitPages, isSideways, zoomPages } from '../utils/pageFlow';
import { Rect } from '../utils/pageGrid';

/** What a section reports about itself after it was laid out. */
export interface SectionLayout {
  pages: number;
  loose: Record<string, { page: number; rect: Rect }>; // Pictures behind or over the text without a place of their own
  beside: string[]; // Paragraphs with lines beside a picture
  free?: { y: number; height: number }; // The room above text that stands lower on its first page
  low?: { y: number; height: number }; // The room below the text of a layout on its first page
}

export interface Pages {
  view: { width: number; height: number; inset: number };
  isSideways: boolean; // A phone held sideways, with the bars out of the way
  fit: PageFit;
  layouts: SectionLayout[]; // One per section
  starts: number[]; // The first page of each section
  total: number;
  lead: 0 | 1; // 1 when the first page is a cover, which stands alone where two pages are shown
  current: number; // The first page in view
  active: number; // The one of those that was touched or gone to last
  setActive: (page: number) => void;
  isZoomed: boolean; // Larger than the view, while something is typed
  zoomTo: (scale: number | null) => void;
  report: (section: number, layout: SectionLayout) => void;
  /** Turns to a page. */
  goTo: (page: number, isInstant?: boolean) => void;
  /** Turns forward or back by what is in view. */
  turn: (by: number) => void;
  isInView: (page: number) => boolean;
  hasNext: boolean;
  /** Keeps empty pages for as long as something is dragged, so that no page moves away under the finger. */
  hold: (isHeld: boolean) => void;
}

interface PagesOptions {
  isFixed: boolean;
  sections: number;
  session: number;
  headRoom: number;
  hasCover: boolean;
}

const NEW_SECTION: SectionLayout = { pages: 1, loose: {}, beside: [] };
const KEYBOARD_MS = 500; // Until the keyboard has closed

const isTypingIn = (el: HTMLElement) => {
  const active = document.activeElement as HTMLElement | null;
  return active !== null && active.isContentEditable && el.contains(active);
};

/** Which pages there are, how large they are shown and which of them is in view. */
export function usePages(scroller: RefObject<HTMLElement | null>, { isFixed, sections, session, headRoom, hasCover }: PagesOptions): Pages {
  const [view, setView] = useState({ width: 0, height: 0, inset: 0 });
  const [known, setKnown] = useState<SectionLayout[]>([]);
  const [current, setCurrent] = useState(0);
  const [active, setActiveState] = useState(0);
  const [zoom, setZoom] = useState<number | null>(null);
  const isHeld = useRef(false);
  const place = useRef(0); // The active page, to come back to when the screen turns

  const setActive = useCallback((page: number) => {
    place.current = page;
    setActiveState(page);
  }, []);

  // The part of the scroller that is not under the bars. inset is how much the top bar covers
  useLayoutEffect(() => {
    const el = scroller.current!;
    let timer = 0;
    const measure = () => {
      const { top: edge, bottom: end } = el.getBoundingClientRect();
      const isLow = isFixed && isSideways(el.clientWidth, end - edge); // The bars are over the page there, or beside it
      const top = isLow ? edge : Math.max(edge, document.querySelector('header')?.getBoundingClientRect().bottom ?? 0);
      const bottom = isLow ? end : Math.min(end, document.querySelector('.mote-bar')?.getBoundingClientRect().top ?? Infinity);
      const next = { width: el.clientWidth, height: Math.round(bottom - top), inset: Math.round(top - edge) };
      setView((old) => {
        // Some phones make the page lower for the keyboard. The pages stay as large as they were.
        if (old.width === next.width && next.height < old.height && isTypingIn(el)) return old;
        return old.width === next.width && old.height === next.height && old.inset === next.inset ? old : next;
      });
    };
    const measureLater = () => {
      clearTimeout(timer);
      timer = window.setTimeout(measure, KEYBOARD_MS);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    el.addEventListener('focusout', measureLater);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      el.removeEventListener('focusout', measureLater);
    };
  }, [scroller, isFixed]);

  const fit = useMemo(() => {
    const whole = fitPages(view.width, view.height, view.inset + headRoom);
    return zoom === null ? whole : zoomPages(whole, zoom, view.width, view.height, view.inset + headRoom);
  }, [view, headRoom, zoom]);
  const { perView } = fit;
  const lead = hasCover && perView === 2 ? 1 : 0;
  const viewOf = (page: number) => Math.floor((page + lead) / perView);
  const firstIn = (index: number) => Math.max(0, index * perView - lead);
  const layouts = Array.from({ length: sections }, (_, i) => known[i] ?? NEW_SECTION);
  const starts = layouts.map((_, i) => layouts.slice(0, i).reduce((sum, { pages }) => sum + pages, 0));
  const total = layouts.reduce((sum, { pages }) => sum + pages, 0);

  const report = useCallback((section: number, layout: SectionLayout) => {
    setKnown((old) => {
      const before = old[section];
      const next = { ...layout, pages: isHeld.current ? Math.max(before?.pages ?? 1, layout.pages) : layout.pages };
      if (before && JSON.stringify(before) === JSON.stringify(next)) return old;
      const all = [...old];
      all[section] = next;
      return all;
    });
  }, []);

  const goTo = useCallback(
    (page: number, isInstant = false) => {
      setActive(Math.max(0, page));
      const index = Math.floor((place.current + lead) / fit.perView);
      const left = index * fit.spread;
      if (isInstant) setCurrent(Math.max(0, index * fit.perView - lead));
      scroller.current?.scrollTo({ left, behavior: isInstant || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    },
    [scroller, fit, lead, setActive]
  );

  // Another note starts at its first page
  useLayoutEffect(() => setActive(0), [session, setActive]);
  useLayoutEffect(() => {
    setZoom(null);
    scroller.current?.scrollTo({ left: 0, top: 0, behavior: 'instant' });
    setCurrent(0);
  }, [scroller, session, isFixed]);

  // Turning the phone keeps the page, and so does a look at Raw Edit
  useLayoutEffect(() => {
    if (isFixed) goTo(place.current, true);
  }, [isFixed, goTo]);

  const onScroll = useEffectEvent((isOver: boolean) => {
    const el = scroller.current!;
    // While the screen turns, the browser scrolls before the pages have their new size
    if (!isFixed || el.clientWidth !== view.width) return;
    const index = Math.max(0, Math.floor((el.scrollLeft + view.width / 2 - fit.side) / fit.spread));
    setCurrent(firstIn(index));
    if (viewOf(place.current) !== index && isOver) setActive(firstIn(index));
  });
  useEffect(() => {
    const el = scroller.current!;
    let timer = 0;
    // The active page only follows once the pages rest, or it would change on the way to another one
    const scrolled = () => {
      onScroll(false);
      clearTimeout(timer);
      timer = window.setTimeout(() => onScroll(true), 120);
    };
    el.addEventListener('scroll', scrolled, { passive: true });
    return () => {
      clearTimeout(timer);
      el.removeEventListener('scroll', scrolled);
    };
  }, [scroller]);

  const hold = useCallback((next: boolean) => void (isHeld.current = next), []);
  const shown = Math.min(current, firstIn(viewOf(total - 1)));
  return {
    view,
    isSideways: isFixed && isSideways(view.width, view.height),
    fit,
    layouts,
    starts,
    total,
    lead,
    current: shown,
    active: Math.min(total - 1, active),
    setActive,
    isZoomed: zoom !== null,
    zoomTo: setZoom,
    report,
    goTo,
    turn: (by) => goTo(Math.min(total - 1, Math.max(0, firstIn(Math.min(viewOf(total - 1), Math.max(0, viewOf(shown) + by)))))),
    isInView: (page) => viewOf(page) === viewOf(shown),
    hasNext: viewOf(shown) < viewOf(total - 1),
    hold,
  };
}
