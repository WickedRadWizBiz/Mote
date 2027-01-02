/**
 * The note on paper: a copy of every page next to the app, which only the printer sees. The copies are the
 * pages as they are laid out on the screen, at their real size, so the lines are the same.
 */

import React, { RefObject, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { PAGE } from '../utils/pageFlow';
import { SolarPalette } from '../utils/solarMath';
import { Photos } from '../utils/usePhotos';
import { cleanCopy, copyPage } from './PageWindow';
import { pageTheme, pageVariables } from './pageVariables';
import { layTurned, layWords } from './turnedText';

interface PrintPagesProps {
  content: RefObject<HTMLElement | null>;
  palette: SolarPalette; // On paper it may be another than on the screen
  photos: Photos;
}

// 96 pixels are one inch
const PAPER = `@page { size: ${PAGE.width / 96}in ${PAGE.height / 96}in; margin: 0 }`;
const SCROLLING = '@page { margin: 16mm 14mm }';
const SCROLLING_WIDTH = '182mm'; // What that leaves of A4, the narrower one of the usual sizes

function copyScrolling(content: HTMLElement): HTMLElement {
  const copy = content.cloneNode(true) as HTMLElement;
  for (const el of copy.querySelectorAll('[data-page-tools], [data-stamp], .page-guides, .mote-choice-boxes')) el.remove();
  cleanCopy(copy);
  copy.className = 'print-scroll';
  return copy;
}

export const PrintPages: React.FC<PrintPagesProps> = ({ content, palette, photos }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const isFixed = !!content.current?.querySelector('[data-strip]');

  useLayoutEffect(() => {
    const strip = content.current!.querySelector<HTMLElement>('[data-strip]');
    if (!strip) {
      ref.current!.replaceChildren(copyScrolling(content.current!));
      // Turned text has the room of the screen until it is measured on paper
      ref.current!.style.width = SCROLLING_WIDTH;
      layWords(ref.current!);
      ref.current!.querySelectorAll<HTMLElement>('.turned-text').forEach(layTurned);
      ref.current!.style.width = '';
      return;
    }
    const pages = Array.from(strip.querySelectorAll('[data-paper]'), (_, i) => {
      const page = document.createElement('div');
      page.className = 'print-page';
      page.append(copyPage(strip, i));
      return page;
    });
    ref.current!.replaceChildren(...pages);
  }, []);

  useLayoutEffect(() => {
    document.documentElement.toggleAttribute('data-printing', true);
    return () => document.documentElement.removeAttribute('data-printing');
  }, []);

  return createPortal(
    <div className="print-pages" data-theme={pageTheme(palette)} style={{ ...pageVariables(palette, photos), color: palette.inkColor }}>
      <style>{isFixed ? PAPER : SCROLLING}</style>
      <div ref={ref} />
    </div>,
    document.body
  );
};
