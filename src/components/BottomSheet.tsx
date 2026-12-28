/** A sheet at the bottom of the screen, within reach of the thumb. */

import React, { useEffect, useRef } from 'react';

interface BottomSheetProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({ title, onClose, children }) => {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus({ preventScroll: true });
    return () => {
      // Back to the button that opened the sheet, but never into text, which would open the keyboard
      if (before?.tagName === 'BUTTON' && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  const keyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
    if (e.key !== 'Tab') return;
    const stops = [...ref.current!.querySelectorAll<HTMLElement>('button, input')].filter((el) => el.tabIndex >= 0);
    const [first, last] = [stops[0], stops[stops.length - 1]];
    const isFirst = document.activeElement === first || document.activeElement === ref.current;
    if (e.shiftKey ? !isFirst : document.activeElement !== last) return;
    e.preventDefault();
    (e.shiftKey ? last : first)?.focus();
  };

  return (
    <div className="sheet-root" onKeyDown={keyDown}>
      <div className="sheet-shade" onClick={onClose} />
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className="sheet">
        <div className="sheet-head">
          <h2>{title}</h2>
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

interface SheetRowProps {
  label: string;
  hint?: string;
  onClick: () => void;
}

export const SheetRow: React.FC<SheetRowProps> = ({ label, hint, onClick }) => (
  <button type="button" className="sheet-row" onClick={onClick}>
    <span>{label}</span>
    {hint && <span className="sheet-hint">{hint}</span>}
  </button>
);

interface SheetFieldProps {
  label: string;
  action: string;
  initial?: string;
  type?: 'text' | 'url';
  placeholder?: string;
  canBeEmpty?: boolean;
  onDone: (value: string) => void;
}

/** One line of text and the button that uses it. */
export const SheetField: React.FC<SheetFieldProps> = ({ label, action, initial = '', type = 'text', placeholder, canBeEmpty = false, onDone }) => (
  <form
    className="sheet-field"
    onSubmit={(e) => {
      e.preventDefault();
      const value = String(new FormData(e.currentTarget).get('value') ?? '').trim();
      if (value || canBeEmpty) onDone(value);
    }}
  >
    <label>
      <span>{label}</span>
      <input name="value" type={type} inputMode={type} defaultValue={initial} placeholder={placeholder} autoFocus autoComplete="off" enterKeyHint="done" />
    </label>
    <button type="submit">{action}</button>
  </form>
);

interface SheetChoicesProps {
  label: string;
  choices: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
}

export const SheetChoices: React.FC<SheetChoicesProps> = ({ label, choices, value, onChange }) => (
  <div className="sheet-choices" role="radiogroup" aria-label={label}>
    <span>{label}</span>
    <div>
      {choices.map((choice) => (
        <button key={choice.id} type="button" role="radio" aria-checked={choice.id === value} onClick={() => onChange(choice.id)}>
          {choice.label}
        </button>
      ))}
    </div>
  </div>
);
