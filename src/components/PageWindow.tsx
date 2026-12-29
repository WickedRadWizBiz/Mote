/**
 * One fixed page as a still copy, for the Pages sheet and for print. It copies the page as it is laid out,
 * with its whole section around it, and cuts out the one page. So the lines are the same.
 */

import React, { RefObject, useLayoutEffect, useRef } from 'react';
import { PAGE } from '../utils/pageFlow';

const WORK = '[data-select], [data-grid], .paper-shadow, .paper-empty, .picture-missing button';
const WORK_ATTRIBUTES = ['contenteditable', 'data-editing', 'data-block', 'data-picture', 'data-mask', 'data-paper', 'data-flow', 'data-section-flow', 'data-loose', 'data-cap', 'tabindex', 'role'];

/** Copies one page out of the row of pages, without anything that belongs to working on it. */
export function copyPage(strip: HTMLElement, page: number): HTMLElement {
  const paper = strip.querySelector<HTMLElement>(`[data-paper="${page}"]`)!;
  const copy = strip.cloneNode(false) as HTMLElement;
  for (const el of strip.children as HTMLCollectionOf<HTMLElement>) {
    const isPaper = el === paper;
    const isText = el.dataset.sectionFlow === paper.dataset.section;
    const left = parseFloat(el.style.left) || 0;
    const isOnPage = !el.dataset.paper && !el.dataset.sectionFlow && left < (page + 1) * PAGE.width && left + (parseFloat(el.style.width) || PAGE.width) > page * PAGE.width;
    if (isPaper || isText || isOnPage) copy.append(el.cloneNode(true));
  }
  for (const el of copy.querySelectorAll(WORK)) el.remove();
  for (const el of copy.querySelectorAll('*')) for (const name of WORK_ATTRIBUTES) el.removeAttribute(name);
  // The whole page, not the part of it that is shown on the screen
  const own = copy.querySelector<HTMLElement>('.paper')!;
  Object.assign(own.style, { left: `${page * PAGE.width}px`, width: `${PAGE.width}px` });
  own.removeAttribute('data-side');
  copy.removeAttribute('data-strip');
  copy.style.color = getComputedStyle(strip).color; // Around the copy it may be another
  Object.assign(copy.style, { left: `${-page * PAGE.width}px`, top: '0', transform: 'none' });
  return copy;
}

interface PageWindowProps {
  content: RefObject<HTMLElement | null>;
  page: number;
  width: number;
  version: string; // Changes when the page has to be copied again
}

export const PageWindow: React.FC<PageWindowProps> = ({ content, page, width, version }) => {
  const ref = useRef<HTMLSpanElement | null>(null);

  useLayoutEffect(() => {
    const strip = content.current?.querySelector<HTMLElement>('[data-strip]');
    if (strip?.querySelector(`[data-paper="${page}"]`)) ref.current!.replaceChildren(copyPage(strip, page));
  }, [content, page, version]);

  const scale = width / PAGE.width;
  return (
    <span className="page-window" aria-hidden="true" inert style={{ width, height: PAGE.height * scale }}>
      <span ref={ref} style={{ width: PAGE.width, height: PAGE.height, transform: `scale(${scale})` }} />
    </span>
  );
};
