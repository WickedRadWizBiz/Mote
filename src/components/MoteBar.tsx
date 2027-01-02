/**
 * The bottom bar: Undo, Pages and Add, large enough for a thumb. Everything else is on the dial.
 */

import React, { useRef } from 'react';
import { vibrate } from '../utils/haptics';

const HOLD_MS = 380;

interface MoteBarProps {
  canUndo: boolean;
  pageCount: { current: number; total: number } | null; // Of fixed pages
  onUndo: () => void;
  onRedo: () => void;
  onPages: () => void;
  onAdd: () => void;
}

export const MoteBar: React.FC<MoteBarProps> = ({ canUndo, pageCount, onUndo, onRedo, onPages, onAdd }) => {
  const holdTimer = useRef<number | null>(null);
  const wasHeld = useRef(false);

  const startHold = () => {
    wasHeld.current = false;
    holdTimer.current = window.setTimeout(() => {
      wasHeld.current = true;
      vibrate(14);
      onRedo();
    }, HOLD_MS);
  };
  const endHold = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
  };

  return (
    <div role="toolbar" aria-label="Page" className="mote-bar">
      <button
        type="button"
        aria-label="Undo. Hold to redo"
        data-dim={!canUndo || undefined}
        // Keeps the caret where it is while typing
        onMouseDown={(e) => e.preventDefault()}
        onPointerDown={startHold}
        onPointerUp={endHold}
        onPointerCancel={endHold}
        onPointerLeave={endHold}
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => {
          // Only a click of the finger belongs to the hold, and it may never come. One from the keyboard counts no taps.
          const isHold = wasHeld.current && e.detail > 0;
          wasHeld.current = false;
          if (isHold) return;
          vibrate(8);
          onUndo();
        }}
      >
        Undo
      </button>
      <button type="button" onClick={onPages}>
        Pages
        {pageCount && (
          <span className="mote-bar-count" aria-label={`, page ${pageCount.current} of ${pageCount.total}`}>
            {pageCount.current} / {pageCount.total}
          </span>
        )}
      </button>
      <button type="button" onClick={onAdd}>
        Add
      </button>
    </div>
  );
};
