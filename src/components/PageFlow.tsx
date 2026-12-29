/** The blocks of a note on the scrolling page, in one or more columns. */

import React from 'react';
import { StyleName, parseTextLine } from '../utils/directives';
import { getHeadingLevel } from '../utils/inlineMarkdown';
import { canHaveCap, isListText } from '../utils/layouts';
import { readMask } from '../utils/markdownParser';
import { Block, isEmptyText } from '../utils/noteModel';
import { pictureLayout } from '../utils/pageGrid';
import { readPicture } from '../utils/pictures';
import { plainText } from '../utils/richText';
import { RippleSource, calculateRippleImpact } from '../utils/rippleMath';
import { ResolvedText, StyleSheet, resolveText } from '../utils/styles';
import { Photos } from '../utils/usePhotos';
import { MaskedText } from './CanvasLayers';
import { PictureBlock } from './PictureBlock';
import { TextBlock } from './TextBlock';

interface PageFlowProps {
  blocks: Block[];
  sheet: StyleSheet;
  columns: string;
  isLoose: boolean;
  isFogged: boolean; // Drift mode: dims older text to silence inner critic
  ripples: RippleSource[];
  isTyping: boolean;
  photos: Photos;
  pageSide: number;
  selectedId: string | null;
  isInside: boolean;
  backdropSrc: string | null | undefined;
  onTextChange: (id: string, text: string) => void;
  onDone: (id: string, isGoingOn: boolean) => void;
  onChoosePicture: (id: string) => void;
}

const CAP_LEAST = 110; // Characters. A first paragraph with fewer has no lines for a drop cap to stand beside

/**
 * The drop cap belongs to the first body paragraph, not to a heading or a styled block above it. A list has
 * none, and in a note with a layout neither has a quote or a paragraph of one line.
 */
export function hasDropCap(blocks: Block[], block: Block, look: ResolvedText, isLaidOut = false): boolean {
  if (look.dropCap !== null) return look.dropCap;
  const text = plainText(block.text);
  if (isLaidOut ? !canHaveCap(text, CAP_LEAST) : isListText(text)) return false;
  const first = blocks.find((b) => b.kind === 'text' && !isEmptyText(b) && !getHeadingLevel(b.text) && isBody(b));
  return first?.id === block.id;
}

const styleOf = (block: Block): StyleName => parseTextLine(block.attrsLine).style ?? 'body';
const isBody = (block: Block) => styleOf(block) === 'body';
const isHead = (block: Block) => ['headline', 'intro', 'byline'].includes(styleOf(block));

/** Headline, byline and intro at the top run across all columns, with the pictures between them. */
export function headLength(blocks: Block[]): number {
  let length = 0;
  for (let i = 0; i < blocks.length; i++) {
    if (blocks[i].kind === 'text' && !isHead(blocks[i])) break;
    if (isHead(blocks[i])) length = i + 1;
  }
  return length;
}

/** Rows below its paragraph's top that are taken on the same side by pictures written before this one. */
function rowsUsedBefore(blocks: Block[], index: number): number {
  const sideOf = (block: Block) => {
    const picture = readPicture(block.text);
    const layout = picture && pictureLayout(picture, true);
    return layout?.mode === 'float' ? { side: layout.side, end: picture!.down + (picture!.rows ?? 0) } : null;
  };
  const own = sideOf(blocks[index]);
  let used = 0;
  for (let i = index - 1; own && i >= 0 && blocks[i].kind === 'picture'; i--) {
    const other = sideOf(blocks[i]);
    if (other?.side === own.side) used = Math.max(used, other.end);
  }
  return used;
}

export const PageFlow: React.FC<PageFlowProps> = (props) => {
  const { blocks, sheet, columns, ripples, isTyping } = props;

  const drawBlock = (block: Block, estX: number) => {
    const index = blocks.indexOf(block);
    if (block.kind === 'picture') {
      const picture = readPicture(block.text)!;
      const isSelected = block.id === props.selectedId;
      return (
        <PictureBlock
          key={block.id}
          id={block.id}
          picture={picture}
          src={props.photos.src(picture.url)}
          hasTextBelow={blocks.slice(index + 1).some((b) => b.kind === 'text')}
          usedRows={rowsUsedBefore(blocks, index)}
          pageSide={columns === '1' ? props.pageSide : 0}
          isSelected={isSelected}
          isInside={isSelected && props.isInside}
          onChoose={props.onChoosePicture}
        />
      );
    }
    if (block.kind === 'mask') {
      return <MaskedText key={block.id} id={block.id} isBlock clip={readMask(block.text)!} backdropSrc={props.backdropSrc} />;
    }
    const look = resolveText(sheet, block.attrsLine);
    return (
      <TextBlock
        key={block.id}
        id={block.id}
        text={block.text}
        look={look}
        hasDropCap={hasDropCap(blocks, block, look)}
        isLoose={props.isLoose}
        isFogged={props.isFogged && index < blocks.length - 1}
        drift={calculateRippleImpact(estX, 200 + index * 90, ripples, performance.now(), isTyping)}
        onTextChange={props.onTextChange}
        onDone={props.onDone}
      />
    );
  };

  // Turned frames are measured from the width of their column
  const hasTurned = blocks.some((block) => block.kind === 'picture' && readPicture(block.text)!.turn !== 0);
  const column = (width = '100cqw'): React.CSSProperties | undefined => (hasTurned ? ({ containerType: 'inline-size', '--column': width } as React.CSSProperties) : undefined);

  if (columns === '1') {
    return <div className="flow-root max-w-2xl mx-auto space-y-6" style={column()}>{blocks.map((block) => drawBlock(block, 350))}</div>;
  }

  const head = headLength(blocks);
  const rest = blocks.slice(head);
  const half = Math.ceil(rest.length / 2);
  return (
    <>
      <div className="flow-root space-y-6" style={column()}>{blocks.slice(0, head).map((block) => drawBlock(block, 350))}</div>
      {columns === '62/38' ? (
        <div className="flow-root">
          <div className="grid grid-cols-[62fr_38fr] gap-4 md:gap-10">
            <div className="min-w-0 space-y-6" style={column()}>{rest.slice(0, half).map((block) => drawBlock(block, 350))}</div>
            <div className="min-w-0 space-y-6 border-l pl-4 md:pl-8 border-(--rule)" style={column()}>{rest.slice(half).map((block) => drawBlock(block, 650))}</div>
          </div>
        </div>
      ) : (
        <div className="page-columns space-y-6" style={{ columnCount: Number(columns), ...column(`calc((100cqw + var(--gutter)) / ${columns} - var(--gutter))`) }}>
          {rest.map((block) => drawBlock(block, 350))}
        </div>
      )}
    </>
  );
};
