import React, { useLayoutEffect, useRef } from 'react';
import { readParagraphText, writeParagraphText } from '../utils/editableText';

interface EditableParagraphProps
  extends Omit<React.HTMLAttributes<HTMLParagraphElement>, 'children' | 'contentEditable' | 'onInput'> {
  text: string;
  onTextChange: (text: string) => void;
}

let isPressed = false;
if (typeof window !== 'undefined') {
  const press = () => (isPressed = true);
  const release = () => (isPressed = false);
  for (const type of ['pointerdown', 'mousedown']) window.addEventListener(type, press, true);
  for (const type of ['pointerup', 'pointercancel', 'mouseup']) window.addEventListener(type, release, true);
}

/**
 * Runs the callback now, or once the current press and its click are over. Hiding the marks of one
 * paragraph moves the ones below, which must not happen while the user is pressing on them.
 */
function afterPress(callback: () => void): void {
  if (!isPressed) return callback();
  const done = () => {
    window.removeEventListener('pointerup', done, true);
    window.removeEventListener('pointercancel', done, true);
    window.removeEventListener('mouseup', done, true);
    setTimeout(callback, 0);
  };
  window.addEventListener('pointerup', done, true);
  window.addEventListener('pointercancel', done, true);
  window.addEventListener('mouseup', done, true);
}

/**
 * The browser owns this element's content while the user types. React must not render the text as
 * children: replacing the text node on a keystroke sends the caret back to the start.
 */
export const EditableParagraph: React.FC<EditableParagraphProps> = ({
  text,
  onTextChange,
  onBlur,
  className = '',
  ...rest
}) => {
  const ref = useRef<HTMLParagraphElement | null>(null);

  // Runs after every render, but only touches the page when the text came from somewhere else
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && readParagraphText(el) !== text) writeParagraphText(el, text);
  });

  // Showing the Markdown marks moves the text, so wait for the click to finish. On focus would be too
  // early: the browser places the caret after that, and it would land on the wrong letter.
  const showMarks = () => {
    if (ref.current) ref.current.dataset.editing = '';
  };

  return (
    <p
      {...rest}
      ref={ref}
      contentEditable="plaintext-only"
      suppressContentEditableWarning={true}
      onClickCapture={showMarks}
      onKeyDownCapture={showMarks}
      // Formatting typed as Markdown takes effect on leaving the paragraph, so the page is never
      // rewritten under the caret. If only the window lost focus, the caret is still here.
      onBlur={(e) => {
        const el = e.currentTarget;
        afterPress(() => {
          if (document.activeElement === el) return;
          delete el.dataset.editing;
          writeParagraphText(el, readParagraphText(el));
        });
        onBlur?.(e);
      }}
      onInput={(e) => onTextChange(readParagraphText(e.currentTarget))}
      // pre-wrap stops the browser from saving typed spaces as non-breaking spaces
      className={`whitespace-pre-wrap min-h-[1lh] ${className}`}
    />
  );
};
