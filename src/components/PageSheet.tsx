/** Shows the one sheet that is open, and turns simple choices in it into changes of the note. */

import React from 'react';
import { Block } from '../utils/noteModel';
import { PageLook } from '../utils/pictureMenus';
import { ShapeName } from '../utils/pictures';
import { LayoutName } from '../utils/layouts';
import { BottomSheet, SheetField } from './BottomSheet';
import { LayoutSheet } from './LayoutSheet';
import { PageChoice, PagesSheet, SheetPages } from './PagesSheet';
import { AddSheet, PictureSheet } from './Sheets';
import { Spot } from './pagePlaces';

/** Where something new goes: before a paragraph, or to a spot on a fixed page. */
export interface InsertPlace {
  beforeId: string | null;
  spot?: Spot;
}

export type PictureUse = { to: 'add'; at: InsertPlace } | { to: 'swap'; id: string } | { to: 'slot'; section: number };

export type Sheet =
  | { kind: 'add' }
  | { kind: 'pages' }
  | { kind: 'layout'; section: number }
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
  layout: LayoutName | null; // Of the pages that the layout sheet is for
  layoutPages: string | null;
  keepsDark: boolean | null; // null when the page is light anyway
  isAuto: boolean;
  look: LayoutName | null; // That the person chose for a note that arranges itself
  onAuto: (isOn: boolean) => void;
  onLayout: (section: number, layout: LayoutName | null) => void;
  onPrint: () => void;
  onKeepDark: (isOn: boolean) => void;
  onChangePage: (key: PageChoice, value: string) => void;
  onFixed: (isOn: boolean) => void;
  onGoTo: (page: number) => void;
  onAddPage: () => void;
  onJoinPages: () => void;
  onDescribe: (id: string, alt: string) => void;
  onWords: (ref: string, words: string) => void;
  onFiles: (use: PictureUse, files: File[]) => void;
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
          onLayout={() => props.onSheet({ kind: 'layout', section: props.fixed?.section ?? 0 })}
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
          keepsDark={props.keepsDark}
          onChange={props.onChangePage}
          onLayout={() => props.onSheet({ kind: 'layout', section: props.fixed?.section ?? 0 })}
          onPrint={props.onPrint}
          onKeepDark={props.onKeepDark}
          isAuto={props.isAuto}
          onAuto={props.onAuto}
          onFixed={props.onFixed}
          onGoTo={props.onGoTo}
          onAddPage={props.onAddPage}
          onJoin={props.onJoinPages}
          onClose={close}
        />
      );
    case 'layout':
      return <LayoutSheet current={props.isAuto ? (props.look ?? 'auto') : props.layout} forPages={props.layoutPages} onLayout={(layout) => props.onLayout(sheet.section, layout === 'auto' ? null : layout)} onClose={close} />;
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
          title={sheet.use.to === 'swap' ? 'Choose a picture' : 'Add a picture'}
          startsWithAddress={sheet.startsWithAddress}
          canBeSeveral={sheet.use.to === 'add'}
          onFiles={(files) => props.onFiles(sheet.use, files)}
          onAddress={(url) => props.onAddress(sheet.use, url)}
          onClose={close}
        />
      );
  }
};
