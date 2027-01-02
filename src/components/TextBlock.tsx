/** One paragraph of the page in its style. */

import React from 'react';
import { StyleName } from '../utils/directives';
import { letterFill } from '../utils/fills';
import { getHeadingLevel } from '../utils/inlineMarkdown';
import { ResolvedText } from '../utils/styles';
import { EditableParagraph } from './EditableParagraph';
import { FlowText } from './SectionFlow';
import { TurnedText } from './TurnedText';

interface TextBlockProps {
  id: string;
  text: string;
  look: ResolvedText;
  hasDropCap: boolean;
  isLoose: boolean; // Narrow lines: break long words
  isFogged: boolean;
  flow?: FlowText; // On fixed pages only
  drift: { dx: number; dy: number; trackingBoost: number };
  onTextChange: (id: string, text: string) => void;
  onDone: (id: string, isGoingOn: boolean) => void;
}

const DROP_CAP =
  'mote-dropcap first-letter:float-left first-letter:font-serif first-letter:text-[2.526em] first-letter:leading-none first-letter:pr-3 first-letter:pt-1 first-letter:font-normal first-letter:text-(--drop-cap-color)';

/** Space below a styled block. Lines that belong together stand closer. */
const SPACE_BELOW: Record<StyleName, number> = { headline: 12, byline: 22, intro: 22, body: 24, quote: 30, caption: 24 };

/** A heading line inside a styled block takes the block's look instead of its own. */
function headingVariables(look: ResolvedText): Record<string, string> {
  const variables: Record<string, string> = {};
  if (look.style || look.own.has('size')) variables['--heading-size'] = '1em';
  if (look.style || look.own.has('weight')) variables['--heading-weight'] = String(look.weight);
  if (look.style || look.own.has('lines')) variables['--heading-lines'] = String(look.lines);
  if (look.style || look.own.has('align')) variables['--heading-align'] = look.align;
  return variables;
}

/** Fixed pages break the lines like a magazine and never move a paragraph on its own. */
function flowStyle(look: ResolvedText, isHeading: boolean, { isIndented, spaceBelow, capWidth }: FlowText): React.CSSProperties {
  const isShort = look.style === 'headline' || look.style === 'byline' || look.style === 'quote';
  return {
    marginBottom: spaceBelow,
    textIndent: isIndented ? '1.2em' : undefined,
    hyphens: isShort ? 'manual' : 'auto',
    breakInside: isShort ? 'avoid' : undefined,
    breakAfter: isHeading || look.style === 'headline' ? 'avoid' : undefined,
    textWrap: isShort ? 'balance' : undefined,
    ...(capWidth === null ? {} : ({ '--cap': `${capWidth}px` } as React.CSSProperties)),
  };
}

export const TextBlock: React.FC<TextBlockProps> = ({ id, text, look, hasDropCap, isLoose, isFogged, flow, drift, onTextChange, onDone }) => {
  const isMoving = drift.dx !== 0 || drift.dy !== 0;
  const isTurned = look.turn !== 0 || look.tilt !== 0;
  const outer = {
    marginBottom: look.style ? SPACE_BELOW[look.style] : undefined,
    ...(flow ? flowStyle(look, getHeadingLevel(text) > 0, flow) : {}),
  };
  const paragraph = (
    <EditableParagraph
      data-block={id}
      data-cap={flow?.hasCap || undefined}
      text={text}
      onTextChange={(next) => onTextChange(id, next)}
      onDone={(isGoingOn) => onDone(id, isGoingOn)}
      className={`transition-transform duration-100 ease-out outline-none cursor-text ${isFogged ? 'opacity-20' : 'opacity-100'} ${
        look.fills.length ? 'mote-fill' : ''
      } ${flow ? (flow.capWidth === null ? '' : 'page-cap') : hasDropCap ? DROP_CAP : ''}`}
      style={{
        ...headingVariables(look),
        ...(look.fills.length ? letterFill(look.fills) : {}),
        fontSize: `${look.size}px`,
        lineHeight: look.lines,
        letterSpacing: `${look.letters + drift.trackingBoost}em`,
        wordSpacing: look.words ? `${look.words}em` : undefined,
        fontWeight: look.weight,
        fontStyle: look.italic ? 'italic' : undefined,
        textAlign: look.align,
        hyphens: isLoose && look.style !== 'headline' ? 'auto' : undefined,
        color: look.color === 'ink' ? undefined : `var(--swatch-${look.color})`,
        transform: isMoving ? `translate3d(${drift.dx}px, ${drift.dy}px, 0)` : undefined,
        ...outer,
        // The space below belongs to the straight box around it
        ...(isTurned ? { marginBottom: 0, breakInside: undefined } : {}),
      }}
    />
  );
  if (!isTurned) return paragraph;
  const { marginBottom, breakAfter } = outer as React.CSSProperties;
  return (
    <TurnedText turn={look.turn} tilt={look.tilt} isOnPage={flow !== undefined} style={{ marginBottom, breakAfter, '--below': `${marginBottom ?? 0}px` } as React.CSSProperties}>
      {paragraph}
    </TurnedText>
  );
};
