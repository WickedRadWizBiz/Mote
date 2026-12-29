/** Page numbers and running titles, and which pages stand side by side. Nothing of this is in the text. */

import { attrMap } from './attrs';
import { parseTextLine } from './directives';
import { layoutOf } from './layouts';
import { Block } from './noteModel';
import { PAGE } from './pageFlow';
import { Rect } from './pageGrid';
import { plainText } from './richText';

export interface Folio {
  page: number; // From 1, or null when only the title is shown
  side: 'left' | 'right'; // Where the number is: away from the other page
  hasNumber: boolean;
  title: string | null;
}

/** The title of a note, or its first headline when nobody wrote one. */
export function noteTitle({ title, isUntitled }: { title: string; isUntitled: boolean }, blocks: Block[]): string {
  const headline = blocks.find((block) => block.kind === 'text' && parseTextLine(block.attrsLine).style === 'headline');
  return plainText(isUntitled ? (headline?.text ?? '') : title).trim();
}

/** Where they stand in the bottom margin, in page pixels. */
export const FOLIO = { top: PAGE.height - 38, height: 20 } as const;

const isOn = (value: string | true | undefined) => value !== undefined && value !== 'off';

/** The first page alone, as the cover of a magazine, when a note begins with one. */
export const hasCover = (firstAttrs: string): boolean => layoutOf(firstAttrs) === 'cover';

/** The pages that are seen together, in views of two. */
export function pairsFor(pages: number, coverFirst: boolean): number[][] {
  const lead = coverFirst ? 1 : 0;
  return Array.from({ length: Math.ceil((pages + lead) / 2) }, (_, i) => [2 * i - lead, 2 * i + 1 - lead].filter((page) => page >= 0 && page < pages));
}

/** Whether a picture covers the margin that they stand in. */
export const coversFolio = ({ y, height }: Rect): boolean => y < FOLIO.top + FOLIO.height && y + height > FOLIO.top;

/**
 * What stands at the bottom of each page. `numbers` and `running` of the first section count for the whole
 * note, and `off` in a later one hides them there. Covers and quote pages have none.
 */
export function foliosFor(sections: { attrs: string }[], pages: number[], docTitle: string, isCovered: (page: number) => boolean = () => false): (Folio | null)[] {
  const first = attrMap(sections[0]?.attrs ?? '');
  const running = first.get('running');
  const title = isOn(running) ? (typeof running === 'string' ? running : docTitle).trim() || null : null;
  const isAhead = hasCover(sections[0]?.attrs ?? '');
  let page = 0;
  return sections.flatMap(({ attrs }, section) => {
    const own = attrMap(attrs);
    const isPlain = ['cover', 'quote'].includes(layoutOf(attrs) ?? '');
    return Array.from({ length: pages[section] ?? 0 }, (): Folio | null => {
      const at = page++;
      const hasNumber = isOn(first.get('numbers')) && own.get('numbers') !== 'off';
      const shown = own.get('running') === 'off' ? null : title;
      if (isPlain || isCovered(at) || (!hasNumber && !shown)) return null;
      return { page: at + 1, side: (at + (isAhead ? 1 : 0)) % 2 === 0 ? 'left' : 'right', hasNumber, title: shown };
    });
  });
}
