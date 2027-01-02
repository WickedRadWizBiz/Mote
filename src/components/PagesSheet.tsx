/** All pages in one row, what the pages look like, and the switch between fixed pages and one that scrolls. */

import React, { RefObject, useEffect, useRef, useState } from 'react';
import { COLUMN_CHOICES, GUIDE_CHOICES, NUMBER_CHOICES, PageLook } from '../utils/pictureMenus';
import { BottomSheet, SheetChoices } from './BottomSheet';
import { PageWindow } from './PageWindow';

const THUMB = 96;

export type PageChoice = 'columns' | 'guides' | 'numbers';

/** What the sheet knows about fixed pages. */
export interface SheetPages {
  content: RefObject<HTMLElement | null>;
  current: number; // The active page
  total: number;
  sections: number;
  section: number; // Of the active page
  sectionPages: [first: number, last: number]; // Counted from 1
  version: string;
}

interface PagesSheetProps {
  page: PageLook; // Of the section of the active page
  fixed: SheetPages | null; // null while the note scrolls
  keepsDark: boolean | null; // Whether dark pages are printed dark. null: they are light
  onChange: (key: PageChoice, value: string) => void;
  onLayout: () => void;
  onPrint: () => void;
  onKeepDark: (isOn: boolean) => void;
  isAuto: boolean; // The note arranges itself
  onAuto: (isOn: boolean) => void;
  onFixed: (isOn: boolean) => void;
  onGoTo: (page: number) => void;
  onAddPage: () => void;
  onJoin: () => void;
  onClose: () => void;
}

const Thumb: React.FC<{ fixed: SheetPages; page: number; onGoTo: (page: number) => void }> = ({ fixed, page, onGoTo }) => {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [isNear, setIsNear] = useState(false);
  const isCurrent = page === fixed.current;

  // Copies are only made of pages that come into view
  useEffect(() => {
    if (isCurrent) ref.current!.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'instant' });
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && setIsNear(true), { rootMargin: '0px 200px' });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);

  return (
    <button ref={ref} type="button" className="page-thumb" aria-label={`Page ${page + 1}`} aria-current={isCurrent ? 'page' : undefined} onClick={() => onGoTo(page)}>
      {isNear ? <PageWindow content={fixed.content} page={page} width={THUMB} version={fixed.version} /> : <span className="page-window" style={{ width: THUMB, height: THUMB * 1.5 }} />}
      <span>{page + 1}</span>
    </button>
  );
};

/** Names the pages of one section. */
export const pagesLabel = ([first, last]: [number, number]) => (first === last ? `page ${first}` : `pages ${first} to ${last}`);

/** Names the pages that the choice of columns is for. */
const columnsLabel = (fixed: SheetPages | null) => (!fixed || fixed.sections === 1 ? 'Columns' : `Columns on ${pagesLabel(fixed.sectionPages)}`);

export const PagesSheet: React.FC<PagesSheetProps> = ({ page, fixed, keepsDark, onChange, onLayout, onPrint, onKeepDark, isAuto, onAuto, onFixed, onGoTo, onAddPage, onJoin, onClose }) => (
  <BottomSheet title="Pages" onClose={onClose}>
    {fixed && (
      <>
        <div className="page-thumbs">
          {Array.from({ length: fixed.total }, (_, i) => (
            <Thumb key={i} fixed={fixed} page={i} onGoTo={onGoTo} />
          ))}
        </div>
        <p className="page-name">
          Page {fixed.current + 1} of {fixed.total}
        </p>
        <div className="page-actions" data-second>
          <button type="button" onClick={onAddPage}>
            Add page
          </button>
          <button type="button" onClick={onJoin} disabled={fixed.section === 0}>
            Join to the one before
          </button>
        </div>
      </>
    )}
    <div className="page-actions" data-main>
      <button type="button" onClick={onLayout}>
        Layout
      </button>
      <button type="button" onClick={onPrint}>
        Save as PDF
      </button>
    </div>
    <SheetChoices
      label="Auto arrange"
      choices={[
        { id: 'on', label: 'On' },
        { id: 'off', label: 'Off' },
      ]}
      value={isAuto ? 'on' : 'off'}
      onChange={(id) => onAuto(id === 'on')}
    />
    <SheetChoices
      label="View"
      choices={[
        { id: 'scroll', label: 'Scrolling' },
        { id: 'pages', label: 'Pages' },
      ]}
      value={fixed ? 'pages' : 'scroll'}
      onChange={(id) => onFixed(id === 'pages')}
    />
    <SheetChoices label={columnsLabel(fixed)} choices={COLUMN_CHOICES} value={page.columns} onChange={(id) => onChange('columns', id)} />
    {fixed && <SheetChoices label="Page numbers" choices={NUMBER_CHOICES} value={page.numbers} onChange={(id) => onChange('numbers', id)} />}
    {keepsDark !== null && (
      <SheetChoices
        label="Paper in the PDF"
        choices={[
          { id: 'light', label: 'Light' },
          { id: 'dark', label: 'Dark, as shown' },
        ]}
        value={keepsDark ? 'dark' : 'light'}
        onChange={(id) => onKeepDark(id === 'dark')}
      />
    )}
    <SheetChoices label="Grid lines" choices={GUIDE_CHOICES} value={page.guides} onChange={(id) => onChange('guides', id)} />
  </BottomSheet>
);
