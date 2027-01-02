/** Five starter layouts to choose from, or to leave the choice to Mote, drawn as small pages. */

import React from 'react';
import { LAYOUTS, LayoutName } from '../utils/layouts';
import { BottomSheet } from './BottomSheet';

interface LayoutSheetProps {
  current: LayoutName | 'auto' | null;
  forPages: string | null; // Which pages it is for, when the note has several parts
  onLayout: (layout: LayoutName | 'auto') => void;
  onClose: () => void;
}

/** Lines of text, the last one shorter. */
const Lines: React.FC<{ x: number; y: number; width: number; count: number }> = ({ x, y, width, count }) => (
  <>
    {Array.from({ length: count }, (_, i) => (
      <rect key={i} x={x} y={y + i * 5} width={i === count - 1 ? width * 0.6 : width} height="1.6" rx="0.8" className="mini-text" />
    ))}
  </>
);

/** A picture: hills under a sun. */
const Photo: React.FC<{ x: number; y: number; width: number; height: number }> = ({ x, y, width, height }) => (
  <svg x={x} y={y} width={width} height={height} viewBox="0 0 60 60" preserveAspectRatio="xMidYMid slice">
    <rect width="60" height="60" className="mini-sky" />
    <circle cx="40" cy="20" r="6" className="mini-sun" />
    <path d="M-20 46 L14 24 L34 42 L46 34 L80 52 V60 H-20 Z" className="mini-hill" />
  </svg>
);

const Title: React.FC<{ x: number; y: number; widths: number[]; size?: number }> = ({ x, y, widths, size = 7 }) => (
  <>
    {widths.map((width, i) => (
      <rect key={i} x={x} y={y + i * (size + 3)} width={width} height={size} rx="1" className="mini-title" />
    ))}
  </>
);

const MINIATURES: Record<LayoutName | 'auto', React.ReactNode> = {
  auto: (
    <>
      <Photo x={8} y={10} width={44} height={50} />
      <Title x={58} y={10} widths={[22, 16]} size={6} />
      <Lines x={58} y={32} width={22} count={6} />
      <Lines x={8} y={68} width={33} count={11} />
      <Photo x={47} y={68} width={33} height={34} />
      <Lines x={47} y={108} width={33} count={3} />
    </>
  ),
  cover: (
    <>
      <Photo x={0} y={0} width={88} height={92} />
      <rect y="52" width="88" height="41" fill="url(#mini-fade)" />
      <Title x={8} y={88} widths={[60, 44]} size={11} />
      <rect x="8" y="119" width="24" height="1.8" className="mini-text" />
    </>
  ),
  opener: (
    <>
      <Photo x={0} y={0} width={88} height={52} />
      <Title x={8} y={60} widths={[66, 40]} size={7} />
      <Lines x={8} y={84} width={72} count={2} />
      <Lines x={8} y={99} width={33} count={5} />
      <Lines x={47} y={99} width={33} count={5} />
    </>
  ),
  story: (
    <>
      <Title x={8} y={10} widths={[56]} size={8} />
      <rect x="8" y="27" width="9" height="11" rx="1" className="mini-title" />
      <Lines x={20} y={28} width={21} count={2} />
      <Lines x={8} y={41} width={33} count={16} />
      <Lines x={47} y={28} width={33} count={9} />
      <Photo x={47} y={77} width={33} height={43} />
    </>
  ),
  essay: (
    <>
      <Lines x={8} y={10} width={50} count={2} />
      <Photo x={0} y={24} width={88} height={108} />
    </>
  ),
  quote: (
    <>
      <rect width="88" height="132" className="mini-tint" />
      <Title x={10} y={42} widths={[62, 54, 60, 34]} size={6} />
      <rect x="10" y="86" width="22" height="1.8" className="mini-text" />
    </>
  ),
};

export const LayoutSheet: React.FC<LayoutSheetProps> = ({ current, forPages, onLayout, onClose }) => (
  <BottomSheet title="Layout" onClose={onClose}>
    <p className="layout-note">{forPages ?? 'Your words stay as they are. Undo takes a layout away.'}</p>
    <div className="layout-choices" role="radiogroup" aria-label="Layout">
      {[{ id: 'auto' as const, label: 'Auto' }, ...LAYOUTS].map(({ id, label }) => (
        <button key={id} type="button" role="radio" aria-checked={id === current} onClick={() => onLayout(id)}>
          <svg viewBox="0 0 88 132" aria-hidden="true">
            <defs>
              <linearGradient id="mini-fade" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" className="mini-clear" />
                <stop offset="0.85" className="mini-paper" />
              </linearGradient>
            </defs>
            {MINIATURES[id]}
          </svg>
          <span>{label}</span>
        </button>
      ))}
    </div>
  </BottomSheet>
);
