import React, { useLayoutEffect, useRef } from 'react';
import { readParagraphText, writeParagraphText } from '../utils/editableText';

interface EditableParagraphProps
  extends Omit<React.HTMLAttributes<HTMLParagraphElement>, 'children' | 'contentEditable' | 'onInput'> {
  text: string;
  onTextChange: (text: string) => void;
}

/**
 * The browser owns this element's content while the user types. React must not render the text as
 * children: replacing the text node on a keystroke sends the caret back to the start.
 */
export const EditableParagraph: React.FC<EditableParagraphProps> = ({
  text,
  onTextChange,
  className = '',
  ...rest
}) => {
  const ref = useRef<HTMLParagraphElement | null>(null);

  // Runs after every render, but only touches the page when the text came from somewhere else
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && readParagraphText(el) !== text) writeParagraphText(el, text);
  });

  return (
    <p
      {...rest}
      ref={ref}
      contentEditable="plaintext-only"
      suppressContentEditableWarning={true}
      onInput={(e) => onTextChange(readParagraphText(e.currentTarget))}
      // pre-wrap stops the browser from saving typed spaces as non-breaking spaces
      className={`whitespace-pre-wrap min-h-[1lh] ${className}`}
    />
  );
};
