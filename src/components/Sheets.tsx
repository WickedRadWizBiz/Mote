/** What the bottom bar and the dial open: Add, Pages and the picture chooser. */

import React, { useRef, useState } from 'react';
import { COLUMN_CHOICES, GUIDE_CHOICES, PageLook } from '../utils/dialMenus';
import { BottomSheet, SheetChoices, SheetField, SheetRow } from './BottomSheet';

interface PictureSheetProps {
  title: string;
  startsWithAddress?: boolean;
  suggestions?: { url: string; src: string; alt: string }[]; // Pictures already in the note
  onFile: (file: File) => void;
  onAddress: (url: string) => void;
  onClose: () => void;
}

export const PictureSheet: React.FC<PictureSheetProps> = ({ title, startsWithAddress = false, suggestions = [], onFile, onAddress, onClose }) => {
  const [isAddress, setIsAddress] = useState(startsWithAddress);
  const input = useRef<HTMLInputElement | null>(null);

  return (
    <BottomSheet title={title} onClose={onClose}>
      {isAddress ? (
        <SheetField label="Picture address" action="Use" type="url" placeholder="https://" onDone={onAddress} />
      ) : (
        <>
          {suggestions.length > 0 && (
            <div className="sheet-pictures">
              {suggestions.map(({ url, src, alt }) => (
                <button key={url} type="button" aria-label={alt || 'Picture in this note'} style={{ backgroundImage: `url("${src}")` }} onClick={() => onAddress(url)} />
              ))}
            </div>
          )}
          <SheetRow label="From phone" hint="Stays on this device" onClick={() => input.current?.click()} />
          <SheetRow label="From address" onClick={() => setIsAddress(true)} />
          <input
            ref={input}
            type="file"
            accept="image/*"
            hidden
            aria-label="Choose a picture"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onFile(file);
            }}
          />
        </>
      )}
    </BottomSheet>
  );
};

interface AddSheetProps {
  canShowTitle: boolean;
  onPicture: () => void;
  onText: () => void;
  onMask: (type: 'clip' | 'punch', words: string) => void;
  onShowTitle: () => void;
  onClose: () => void;
}

export const AddSheet: React.FC<AddSheetProps> = ({ canShowTitle, onPicture, onText, onMask, onShowTitle, onClose }) => {
  const [mask, setMask] = useState<'clip' | 'punch' | null>(null);
  const title = mask === 'clip' ? 'Photo text' : mask === 'punch' ? 'Cut-out text' : 'Add';

  return (
    <BottomSheet title={title} onClose={onClose}>
      {mask ? (
        <SheetField
          label="Words"
          action="Add"
          placeholder={mask === 'clip' ? 'NEW PERSPECTIVE' : 'SILENT MONOLITH'}
          canBeEmpty
          onDone={(words) => onMask(mask, words)}
        />
      ) : (
        <>
          <SheetRow label="Picture" onClick={onPicture} />
          <SheetRow label="Text" onClick={onText} />
          <SheetRow label="Photo text" hint="Large words filled with a photo" onClick={() => setMask('clip')} />
          <SheetRow label="Cut-out text" hint="Large words cut from a card" onClick={() => setMask('punch')} />
          {canShowTitle && <SheetRow label="Show title" hint="Puts the note's title on the page" onClick={onShowTitle} />}
        </>
      )}
    </BottomSheet>
  );
};

interface PagesSheetProps {
  page: PageLook;
  onChange: (key: keyof PageLook, value: string) => void;
  onClose: () => void;
}

export const PagesSheet: React.FC<PagesSheetProps> = ({ page, onChange, onClose }) => (
  <BottomSheet title="Pages" onClose={onClose}>
    <SheetChoices label="Columns" choices={COLUMN_CHOICES} value={page.columns} onChange={(id) => onChange('columns', id)} />
    <SheetChoices label="Grid lines" choices={GUIDE_CHOICES} value={page.guides} onChange={(id) => onChange('guides', id)} />
  </BottomSheet>
);
