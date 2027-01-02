/** Cut, Copy, Paste and Angle for the thumb, in place of the phone's own menu. */

import React from 'react';

interface TextActionsProps {
  hasWords: boolean; // Without marked words there is only a cursor, and only Paste makes sense
  onCut: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onAngle: () => void;
}

export const TextActions: React.FC<TextActionsProps> = ({ hasWords, onCut, onCopy, onPaste, onAngle }) => (
  // The cursor and the keyboard stay while a button is pressed
  <div role="toolbar" aria-label="Text" className="text-actions" onMouseDown={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()}>
    {hasWords && (
      <>
        <button type="button" onClick={onCut}>
          Cut
        </button>
        <button type="button" onClick={onCopy}>
          Copy
        </button>
      </>
    )}
    <button type="button" onClick={onPaste}>
      Paste
    </button>
    {hasWords && (
      <button type="button" onClick={onAngle}>
        Angle
      </button>
    )}
  </div>
);
