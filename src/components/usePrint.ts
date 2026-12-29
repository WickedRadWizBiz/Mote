import { RefObject, useEffect, useEffectEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

const PICTURES_MS = 6000; // Then it prints without those that did not come
const ANSWER_MS = 1200; // A browser that prints says so before that
const SLOW_MS = 500;
const SETTLE_MS = 1000; // Some browsers lay the pages out more than once
const FORGOTTEN_MS = 5 * 60_000;

const EMBEDDED = "This preview can't save a PDF. Open Mote in its own browser tab, then choose Save as PDF again";
const NO_PRINTER = "This browser can't save a PDF. Open Mote in Chrome or Safari, then choose Save as PDF again";

interface PrintOptions {
  content: RefObject<HTMLElement | null>;
  title: string; // Becomes the name of the file
  photos: string[]; // Addresses of pictures that are only in the styles of the page
  /** Ends typing and shows the page as it will be printed. */
  onStart: () => void;
  onEnd: () => void;
  onNotice: (text: string) => void;
}

const later = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

const isInFrame = () => {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
};

function decoded(src: string): Promise<unknown> {
  const image = new Image();
  image.src = src;
  return image.decode().catch(() => {});
}

/** Waits for the type and every picture on the page. */
async function loadPage(content: HTMLElement, photos: string[]): Promise<void> {
  await document.fonts.ready;
  // A stored photo has no address yet while it is read
  const isReading = () => content.querySelector('.picture-frame:not([data-missing], [data-shape], :has(img))') !== null;
  for (let waited = 0; isReading() && waited < PICTURES_MS; waited += 50) await later(50);
  const inStyles = [...content.querySelectorAll<HTMLElement>('[style*="url("]')].flatMap((el) => [...el.style.backgroundImage.matchAll(/url\("([^"]+)"\)/g)].map((match) => match[1]));
  await Promise.all([...content.querySelectorAll('img')].map((image) => image.decode().catch(() => {})));
  await Promise.all([...new Set([...inStyles, ...photos])].map(decoded));
}

/**
 * Prints the note, or saves it as a PDF, which browsers offer in the same place. Also takes over the
 * browser's own Print, so that it never prints the app around the page.
 */
export function usePrint(options: PrintOptions): { isPrinting: boolean; print: () => void } {
  const [isPrinting, setIsPrinting] = useState(false);
  const isOn = useRef(false);
  const isAsked = useRef(false);
  const isAnswered = useRef(false);
  const isFresh = useRef(false); // The pages on paper are the ones that were just asked for
  const tabTitle = useRef('');

  const start = useEffectEvent(() => {
    if (isOn.current) return;
    isOn.current = true;
    tabTitle.current = document.title;
    if (options.title) document.title = options.title;
    options.onStart();
  });
  /** Puts the pages as they are now on paper. */
  const show = () => {
    flushSync(() => setIsPrinting(false));
    flushSync(() => setIsPrinting(true));
  };
  const end = useEffectEvent(() => {
    if (!isOn.current) return;
    isOn.current = false;
    isFresh.current = false;
    document.title = tabTitle.current;
    setIsPrinting(false);
    options.onEnd();
  });

  useEffect(() => {
    let settling = 0;
    const before = () => {
      isAnswered.current = true;
      clearTimeout(settling);
      const isShown = isAsked.current || isFresh.current;
      isFresh.current = false;
      if (isOn.current && isShown) return;
      start();
      show();
    };
    const after = () => end();
    // Phones that never say when printing is over come back to the page some other way
    const back = () => isAnswered.current && end();
    const seen = () => document.visibilityState === 'visible' && back();
    const paper = window.matchMedia('print');
    const leave = () => {
      clearTimeout(settling);
      if (!paper.matches) settling = window.setTimeout(back, SETTLE_MS);
    };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    window.addEventListener('pointerdown', back, true);
    window.addEventListener('keydown', back, true);
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', seen);
    paper.addEventListener('change', leave);
    return () => {
      clearTimeout(settling);
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
      window.removeEventListener('pointerdown', back, true);
      window.removeEventListener('keydown', back, true);
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', seen);
      paper.removeEventListener('change', leave);
    };
  }, []);

  useEffect(() => {
    if (!isPrinting) return;
    const timer = setTimeout(() => end(), FORGOTTEN_MS);
    return () => clearTimeout(timer);
  }, [isPrinting]);

  const printNow = async () => {
    if (isOn.current) return;
    isAsked.current = true;
    isAnswered.current = false;
    start();
    const slow = setTimeout(() => options.onNotice('Getting the pages ready'), SLOW_MS);
    // The lines settle once typing is over
    await nextFrame();
    await nextFrame();
    const content = options.content.current;
    if (content) await Promise.race([loadPage(content, options.photos), later(PICTURES_MS)]);
    clearTimeout(slow);
    await nextFrame();
    show();
    isFresh.current = true;
    isAsked.current = false;

    // The print dialog takes the focus or hides the page, also where there is no event for it
    const answered = () => (isAnswered.current = true);
    window.addEventListener('blur', answered);
    document.addEventListener('visibilitychange', answered);
    try {
      window.print();
    } catch {
      // Not allowed or not there, which is the same as no answer
    }
    if (!isAnswered.current) await later(ANSWER_MS);
    window.removeEventListener('blur', answered);
    document.removeEventListener('visibilitychange', answered);
    if (isAnswered.current) return;
    end();
    options.onNotice(isInFrame() ? EMBEDDED : NO_PRINTER);
  };

  return { isPrinting, print: () => void printNow() };
}
