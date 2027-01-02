/**
 * One fixed page as a still copy, for the Pages sheet and for print. It copies the page as it is laid out,
 * with its whole section around it, and cuts out the one page. So the lines are the same.
 */

import React, { RefObject, useLayoutEffect, useRef } from 'react';
import { PAGE } from '../utils/pageFlow';

const WORK = '[data-select], [data-grid], [data-slot], .paper-shadow, .paper-empty, .picture-missing button';
const WORK_ATTRIBUTES = ['contenteditable', 'data-editing', 'data-block', 'data-picture', 'data-mask', 'data-paper', 'data-flow', 'data-section-flow', 'data-on-page', 'data-loose', 'data-cap', 'tabindex', 'role'];

/** Takes everything off a copy that belongs to working on the page. */
export function cleanCopy(copy: HTMLElement): void {
  for (const el of copy.querySelectorAll(WORK)) el.remove();
  for (const el of copy.querySelectorAll('*')) for (const name of WORK_ATTRIBUTES) el.removeAttribute(name);
}

/** Copies one page out of the row of pages, without anything that belongs to working on it. */
export function copyPage(strip: HTMLElement, page: number): HTMLElement {
  const paper = strip.querySelector<HTMLElement>(`[data-paper="${page}"]`)!;
  const copy = strip.cloneNode(false) as HTMLElement;
  for (const el of strip.children as HTMLCollectionOf<HTMLElement>) {
    const isPaper = el === paper;
    const isText = el.dataset.sectionFlow === paper.dataset.section;
    const { onPage } = el.dataset; // A turned picture may reach past its page, but it is only seen on its own
    const left = parseFloat(el.style.left) || 0;
    const isHere = left < (page + 1) * PAGE.width && left + (parseFloat(el.style.width) || PAGE.width) > page * PAGE.width;
    const isOnPage = !el.dataset.paper && !el.dataset.sectionFlow && (onPage === undefined ? isHere : onPage === String(page));
    if (isPaper || isText || isOnPage) copy.append(el.cloneNode(true));
  }
  cleanCopy(copy);
  // Pictures reach the edge of the paper, which is cut a little on the screen
  for (const { style } of copy.querySelectorAll<HTMLElement>('.picture')) {
    const [left, right] = ['--cut-left', '--cut-right'].map((name) => parseFloat(style.getPropertyValue(name)) || 0);
    if (!left && !right) continue;
    Object.assign(style, { left: `${parseFloat(style.left) - left}px`, width: `${parseFloat(style.width) + left + right}px` });
    for (const name of ['--cut-left', '--cut-right']) style.removeProperty(name);
  }
  // The window or the paper cuts what is left of a turned picture
  for (const { style } of copy.querySelectorAll<HTMLElement>('.picture-frame')) style.removeProperty('clip-path');
  // The whole page, not the part of it that is shown on the screen
  const own = copy.querySelector<HTMLElement>('.paper')!;
  Object.assign(own.style, { left: `${page * PAGE.width}px`, width: `${PAGE.width}px` });
  own.removeAttribute('data-side');
  copy.removeAttribute('data-strip');
  copy.style.color = 'var(--swatch-ink)'; // Around the copy it may be another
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
