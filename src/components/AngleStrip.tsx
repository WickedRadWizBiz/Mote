/**
 * The angle of some words, a paragraph, a picture or a shape: a ruler that is dragged sideways with one
 * thumb. Low on the screen, so the page stays in view while it turns.
 */

import React, { useEffect, useRef } from 'react';
import { SNAP_STEP, angleLabel, angleWords, isSnapAngle, savedAngle, turnedBy } from '../utils/angles';
import { AnglePart } from '../utils/dialMenus';
import { vibrate } from '../utils/haptics';

const RULER_PX = 5; // For one degree
const NUMBERS = [-3, -2, -1, 0, 1, 2, 3]; // The even angles around the one in the middle, enough for a wide strip
const CLEAR = 8; // Degrees that stay without a number next to the angle itself

interface AngleStripProps {
  name: string; // What is being turned
  inside: string | null; // What the second part of the switch is called, or null when there is only one part
  part: AnglePart;
  angle: number; // As it is shown now
  snaps: boolean;
  onPart: (part: AnglePart) => void;
  onPreview: (degrees: number | null) => void;
  /** Quick changes with the same group are one step to undo. */
  onCommit: (degrees: number, group?: string) => void;
  onClose: () => void;
}

export const AngleStrip: React.FC<AngleStripProps> = ({ name, inside, part, angle, snaps, onPart, onPreview, onCommit, onClose }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ pointerId: number; x: number; from: number; angle: number } | null>(null);

  useEffect(() => ref.current?.focus({ preventScroll: true }), []);

  const move = (e: React.PointerEvent) => {
    const now = drag.current;
    if (now?.pointerId !== e.pointerId) return;
    // The ruler goes along with the thumb, and its middle is what counts
    const next = turnedBy(now.from, (now.x - e.clientX) / RULER_PX, snaps);
    if (next === now.angle) return;
    if (snaps && isSnapAngle(next)) vibrate(8);
    now.angle = next;
    onPreview(next);
  };
  const end = (e: React.PointerEvent) => {
    const now = drag.current;
    if (now?.pointerId !== e.pointerId) return;
    drag.current = null;
    if (e.type === 'pointerup' && now.angle !== now.from) onCommit(now.angle);
    else onPreview(null);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      return onClose();
    }
    const way = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!way) return;
    e.preventDefault();
    onCommit(savedAngle(angle + way * (e.shiftKey ? SNAP_STEP : 1)), 'angle');
  };

  const numbers = NUMBERS.map((step) => (Math.round(angle / SNAP_STEP) + step) * SNAP_STEP).filter((at) => Math.abs(at - angle) >= CLEAR);
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={`Angle: ${name}`}
      tabIndex={-1}
      className="angle-strip"
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={onKeyDown}
    >
      <div
        role="slider"
        aria-label="Angle"
        aria-valuemin={-180}
        aria-valuemax={180}
        aria-valuenow={angle}
        aria-valuetext={angleWords(angle)}
        tabIndex={0}
        className="angle-ruler"
        style={{ '--at': `${-angle * RULER_PX}px`, '--degree': `${RULER_PX}px` } as React.CSSProperties}
        onPointerDown={(e) => {
          if (drag.current || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { pointerId: e.pointerId, x: e.clientX, from: angle, angle };
        }}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      >
        {numbers.map((at) => (
          <span key={at} aria-hidden="true" style={{ left: `calc(50% + ${(at - angle) * RULER_PX}px)` }}>
            {Math.abs(savedAngle(at))}
          </span>
        ))}
        <output data-even={isSnapAngle(angle) || undefined}>{angleLabel(angle)}</output>
      </div>
      <button type="button" className="fill-button" disabled={angle === 0} onClick={() => onCommit(0)}>
        Reset
      </button>
      {inside && (
        <div className="angle-parts" role="tablist" aria-label="What turns">
          {(['frame', 'inside'] as const).map((id) => (
            <button key={id} type="button" role="tab" aria-selected={id === part} onClick={() => onPart(id)}>
              {id === 'frame' ? 'Frame' : inside}
            </button>
          ))}
        </div>
      )}
      <button type="button" className="fill-button angle-done" onClick={onClose}>
        Done
      </button>
    </div>
  );
};
