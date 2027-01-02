import React, { useLayoutEffect, useRef } from 'react';
import { readParagraphText, rewriteParagraph, textRange, writeParagraphText } from '../utils/editableText';
import { changeEnd } from '../utils/noteHistory';
import { layWords } from './turnedText';

interface EditableParagraphProps
  extends Omit<React.HTMLAttributes<HTMLParagraphElement>, 'children' | 'contentEditable' | 'onInput'> {
  'data-block'?: string;
  'data-cap'?: boolean;
  text: string;
  onTextChange: (text: string) => void;
  /** Typing is over and the text may be split into paragraphs again. isGoingOn: another paragraph is next. */
  onDone: (isGoingOn: boolean) => void;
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

/** Lets the browser type in a paragraph. Until then it is plain text, so a hold can open the dial. */
export function makeEditable(el: HTMLElement): void {
  if (el.isContentEditable) return;
  try {
    el.contentEditable = 'plaintext-only';
  } catch {
    el.contentEditable = 'true'; // Older Firefox
  }
}

export function selectText(el: HTMLElement, start: number, end = start): void {
  const range = textRange(el, start, end);
  const selection = window.getSelection();
  if (!selection) return;
  if (!range && el.textContent) return;
  if (!range) return selection.collapse(el, 0); // An empty paragraph
  selection.removeAllRanges();
  selection.addRange(range);
}

/** Starts typing at a text offset. Call it inside a tap or click, or phones keep the keyboard closed. */
export function beginEditing(el: HTMLElement, start: number, end = start): void {
  makeEditable(el);
  el.dataset.editing = '';
  el.focus({ preventScroll: true });
  selectText(el, start, end);
}

/** Ends typing at once, also under a finger that is still down. The phone's keyboard closes. */
export function endEditing(el: HTMLElement): void {
  isPressed = false;
  el.blur();
}

/**
 * The browser owns this element's content while the user types. React must not render the text as
 * children: replacing the text node on a keystroke sends the caret back to the start.
 */
export const EditableParagraph: React.FC<EditableParagraphProps> = ({
  text,
  onTextChange,
  onDone,
  onBlur,
  className = '',
  ...rest
}) => {
  const ref = useRef<HTMLParagraphElement | null>(null);

  // Runs after every render, but only touches the page when the text came from somewhere else
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (readParagraphText(el) === text) return layWords(el); // Its look may be another
    const before = el.textContent ?? '';
    const isKept = rewriteParagraph(el, text);
    layWords(el);
    // Undo while typing: go on where the change was
    if (!isKept && document.activeElement === el) selectText(el, changeEnd(before, el.textContent ?? ''));
  });

  // Showing the Markdown marks moves the text, so wait for the click to finish. On focus would be too
  // early: the browser places the caret after that, and it would land on the wrong letter.
  const showMarks = () => {
    if (ref.current?.isContentEditable) ref.current.dataset.editing = '';
  };

  return (
    <p
      {...rest}
      ref={ref}
      tabIndex={0}
      onClickCapture={showMarks}
      onKeyDownCapture={showMarks}
      // Reached with the keyboard: there is no tap to wait for
      onFocus={(e) => {
        const el = e.currentTarget;
        if (!el.isContentEditable && el.matches(':focus-visible')) beginEditing(el, 0);
      }}
      // Formatting typed as Markdown takes effect on leaving the paragraph, so the page is never
      // rewritten under the caret. If only the window lost focus, the caret is still here.
      onBlur={(e) => {
        const el = e.currentTarget;
        const isGoingOn = e.relatedTarget?.matches('.mote-text') ?? false;
        afterPress(() => {
          if (document.activeElement === el) return;
          delete el.dataset.editing;
          el.removeAttribute('contenteditable');
          writeParagraphText(el, readParagraphText(el));
          layWords(el);
          onDone(isGoingOn || (document.activeElement?.matches('.mote-text') ?? false));
        });
        onBlur?.(e);
      }}
      onInput={(e) => onTextChange(readParagraphText(e.currentTarget))}
      // pre-wrap stops the browser from saving typed spaces as non-breaking spaces
      className={`mote-text whitespace-pre-wrap min-h-[1lh] ${className}`}
    />
  );
};
