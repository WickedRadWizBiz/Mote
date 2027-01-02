/** Shows the one sheet that is open, and turns simple choices in it into changes of the note. */

import React from 'react';
import { Block } from '../utils/noteModel';
import { PageLook } from '../utils/pictureMenus';
import { ShapeName } from '../utils/pictures';
import { BottomSheet, SheetField } from './BottomSheet';
import { PagesSheet, SheetPages } from './PagesSheet';
import { AddSheet, PictureSheet } from './Sheets';
import { Spot } from './pagePlaces';

/** Where something new goes: before a paragraph, or to a spot on a fixed page. */
export interface InsertPlace {
  beforeId: string | null;
  spot?: Spot;
}

export type PictureUse = { to: 'add'; at: InsertPlace } | { to: 'swap'; id: string };

export type Sheet =
  | { kind: 'add' }
  | { kind: 'pages' }
  | { kind: 'describe'; id: string }
  | { kind: 'words'; ref: string }
  | { kind: 'picture'; use: PictureUse; startsWithAddress?: boolean };

interface PageSheetProps {
  sheet: Sheet;
  page: PageLook; // Of the section of the active page
  fixed: SheetPages | null; // null while the note scrolls
  description: string; // Of the picture, or the words of the mask
  raw: string;
  blocks: Block[];
  onSheet: (sheet: Sheet | null) => void;
  onAddPicture: () => void;
  onAddText: () => void;
  onAddShape: (shape: ShapeName) => void;
  onReplace: (raw: string) => void;
  onChangePage: (key: 'columns' | 'guides', value: string) => void;
  onFixed: (isOn: boolean) => void;
  onGoTo: (page: number) => void;
  onAddPage: () => void;
  onJoinPages: () => void;
  onDescribe: (id: string, alt: string) => void;
  onWords: (ref: string, words: string) => void;
  onFile: (use: PictureUse, file: File) => void;
  onAddress: (use: PictureUse, url: string) => void;
}

const MASK_WORDS = { clip: 'NEW PERSPECTIVE', punch: 'SILENT MONOLITH' };

export const PageSheet: React.FC<PageSheetProps> = (props) => {
  const { sheet, raw, blocks } = props;
  const close = () => props.onSheet(null);

  const lines = raw.split('\n');
  const titleLine = lines.findIndex((line) => line.trim().startsWith('# '));
  const isTitleShown = blocks.some((block) => block.attrsLine && /^\s*# /.test(block.text));

  switch (sheet.kind) {
    case 'add':
      return (
        <AddSheet
          canShowTitle={titleLine !== -1 && !isTitleShown}
          onPicture={props.onAddPicture}
          onPage={props.fixed && props.onAddPage}
          onText={props.onAddText}
          onShape={props.onAddShape}
          onMask={(type, words) => props.onReplace(`${raw}\n/${type} ${words || MASK_WORDS[type]}\n`)}
          onShowTitle={() => props.onReplace([...lines.slice(0, titleLine), '/text headline', ...lines.slice(titleLine)].join('\n'))}
          onClose={close}
        />
      );
    case 'pages':
      return (
        <PagesSheet
          page={props.page}
          fixed={props.fixed}
          onChange={props.onChangePage}
          onFixed={props.onFixed}
          onGoTo={props.onGoTo}
          onAddPage={props.onAddPage}
          onJoin={props.onJoinPages}
          onClose={close}
        />
      );
    case 'describe':
      return (
        <BottomSheet title="Describe the picture" onClose={close}>
          <SheetField label="Description" action="Save" initial={props.description} canBeEmpty onDone={(alt) => props.onDescribe(sheet.id, alt)} />
        </BottomSheet>
      );
    case 'words':
      return (
        <BottomSheet title="Change the words" onClose={close}>
          <SheetField label="Words" action="Save" initial={props.description} onDone={(words) => props.onWords(sheet.ref, words)} />
        </BottomSheet>
      );
    case 'picture':
      return (
        <PictureSheet
          title={sheet.use.to === 'add' ? 'Add a picture' : 'Choose a picture'}
          startsWithAddress={sheet.startsWithAddress}
          onFile={(file) => props.onFile(sheet.use, file)}
          onAddress={(url) => props.onAddress(sheet.use, url)}
          onClose={close}
        />
      );
  }
};
