/** All pages in one row, what the pages look like, and the switch between fixed pages and one that scrolls. */

import React, { RefObject, useEffect, useRef, useState } from 'react';
import { COLUMN_CHOICES, GUIDE_CHOICES, PageLook } from '../utils/pictureMenus';
import { BottomSheet, SheetChoices } from './BottomSheet';
import { PageWindow } from './PageWindow';

const THUMB = 96;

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
  onChange: (key: 'columns' | 'guides', value: string) => void;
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

/** Names the pages that the choice of columns is for. */
function columnsLabel(fixed: SheetPages | null): string {
  if (!fixed || fixed.sections === 1) return 'Columns';
  const [first, last] = fixed.sectionPages;
  return first === last ? `Columns on page ${first}` : `Columns on pages ${first} to ${last}`;
}

export const PagesSheet: React.FC<PagesSheetProps> = ({ page, fixed, onChange, onFixed, onGoTo, onAddPage, onJoin, onClose }) => (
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
        <div className="page-actions">
          <button type="button" onClick={onAddPage}>
            Add page
          </button>
          <button type="button" onClick={onJoin} disabled={fixed.section === 0}>
            Join to the one before
          </button>
        </div>
      </>
    )}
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
    <SheetChoices label="Grid lines" choices={GUIDE_CHOICES} value={page.guides} onChange={(id) => onChange('guides', id)} />
  </BottomSheet>
);
