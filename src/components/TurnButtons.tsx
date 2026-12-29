/** Beside fixed pages on a wide screen: turns the page, and hides the pages that are not in view. */

import React from 'react';
import { Pages } from './usePages';

const MIN_WIDTH = 48;
const FADE = 16; // To the edge of the paper

export const TurnButtons: React.FC<{ pages: Pages; onTurn: (by: 1 | -1) => void }> = ({ pages: { fit, current, total }, onTurn }) => {
  if (fit.side < MIN_WIDTH) return null;
  const button = (by: 1 | -1, label: string, path: string, isPossible: boolean) => (
    <button
      type="button"
      className="turn-button"
      data-side={by < 0 ? 'left' : 'right'}
      aria-label={label}
      aria-disabled={!isPossible}
      style={{ width: fit.side - FADE }}
      // Keeps the caret where it is while typing
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => isPossible && onTurn(by)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={path} />
      </svg>
    </button>
  );
  return (
    <>
      {button(-1, 'Previous page', 'M15 5l-7 7 7 7', current > 0)}
      {button(1, 'Next page', 'M9 5l7 7-7 7', current + fit.perView < total)}
    </>
  );
};
