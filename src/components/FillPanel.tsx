/**
 * The fill of some text, a picture, a shape or the page: a strip of layers, what the chosen layer is
 * made of, and how strong it is. Low on the screen, so the page stays in view while it changes.
 */

import React, { useEffect, useRef, useState } from 'react';
import { capital } from '../utils/dialMenus';
import { Fill, FillKind, GRADIENTS, TEXTURES, boxFill, parseFill, writeFill } from '../utils/fills';
import { SWATCHES, SwatchName } from '../utils/styles';
import { SheetField } from './BottomSheet';

export type FillSubject = 'text' | 'picture' | 'shape' | 'page';

const KINDS: { id: FillKind; label: string }[] = [
  { id: 'color', label: 'Color' },
  { id: 'gradient', label: 'Gradient' },
  { id: 'texture', label: 'Texture' },
  { id: 'photo', label: 'Photo' },
];

/** How strong a new layer starts, in percent. Over a photo and behind text a full color would hide too much. */
const START_OPACITY: Record<FillSubject, Record<FillKind, number>> = {
  text: { color: 100, gradient: 100, texture: 60, photo: 100 },
  shape: { color: 100, gradient: 100, texture: 50, photo: 100 },
  picture: { color: 40, gradient: 50, texture: 50, photo: 50 },
  page: { color: 40, gradient: 50, texture: 25, photo: 40 },
};
const TURN = 45;
const PLAIN = 'ink'; // What text shows without a fill, so there is nothing to remove

type What<T = Fill> = T extends unknown ? Omit<T, 'opacity'> : never;

interface NotePicture {
  url: string;
  alt: string;
}

interface FillPanelProps {
  subject: FillSubject;
  name: string; // What is being filled
  values: string[]; // The layers, bottom first
  pictures: NotePicture[]; // Pictures already in the note
  onPreview: (values: string[] | null) => void;
  onCommit: (values: string[]) => void;
  /** Take in a picture and return its address, or null when it can't be used. */
  onFile: (file: File) => Promise<string | null>;
  onAddress: (url: string) => Promise<string | null>;
  onClose: () => void;
}

const nameOf = (fill: Fill): string => {
  if (fill.kind === 'color') return capital(fill.color);
  if (fill.kind === 'texture') return `${capital(fill.texture)} texture`;
  return fill.kind === 'gradient' ? `Gradient, ${fill.from} to ${fill.to}` : 'Photo';
};

export const FillPanel: React.FC<FillPanelProps> = ({ subject, name, values, pictures, onPreview, onCommit, onFile, onAddress, onClose }) => {
  const [picked, setPicked] = useState<number | null>(values.length ? values.length - 1 : null); // null: a new layer
  const at = picked !== null && picked < values.length ? picked : null;
  const layer = at === null ? null : parseFill(values[at]);
  const [kind, setKind] = useState<FillKind>(layer?.kind ?? 'color');
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => ref.current?.focus({ preventScroll: true }), []);

  const select = (index: number | null, stack = values) => {
    setPicked(index);
    if (index !== null && stack[index]) setKind(parseFill(stack[index]).kind);
  };

  const commit = (stack: string[], index: number | null) => {
    onCommit(stack);
    select(index, stack);
  };

  /** Changes the chosen layer. Textures are see-through, so they go on top of it instead. */
  const use = (what: What) => {
    const isNew = !layer || at === null || (what.kind === 'texture' && layer.kind !== 'texture');
    const opacity = !isNew && layer.kind === what.kind ? layer.opacity : START_OPACITY[subject][what.kind];
    const value = writeFill({ ...what, opacity } as Fill);
    if (isNew) {
      const index = at === null ? values.length : at + 1;
      return commit([...values.slice(0, index), value, ...values.slice(index)], index);
    }
    commit(values.map((old, i) => (i === at ? value : old)), at);
  };

  const withOpacity = (opacity: number) => values.map((value, i) => (i === at ? writeFill({ ...layer!, opacity }) : value));

  const move = (to: number) => {
    const stack = [...values];
    [stack[at!], stack[to]] = [stack[to], stack[at!]];
    commit(stack, to);
  };

  const remove = () => {
    // Text without layers of its own shows its plain color as the first one again
    commit(values.filter((_, i) => i !== at), Math.max(0, at! - 1));
  };

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={`Fill: ${name}`}
      tabIndex={-1}
      className="fill-panel"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onClose();
      }}
    >
      <div className="fill-head">
        <div className="fill-layers" role="radiogroup" aria-label="Layers, bottom first">
          {values.map((value, i) => (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={i === at}
              aria-label={`Layer ${i + 1}: ${nameOf(parseFill(value))}`}
              className="fill-chip"
              onClick={() => select(i)}
            >
              <span style={boxFill(value)} />
            </button>
          ))}
          <button type="button" aria-label="Add a layer" aria-pressed={at === null} className="fill-chip" data-add onClick={() => select(null)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
        </div>
        <button type="button" className="fill-done" onClick={onClose}>
          Done
        </button>
      </div>

      <div className="fill-kinds" role="tablist" aria-label="Kind of fill">
        {KINDS.map(({ id, label }) => (
          <button key={id} type="button" role="tab" aria-selected={id === kind} onClick={() => setKind(id)}>
            {label}
          </button>
        ))}
      </div>

      <div className="fill-choices" role="tabpanel">
        {kind === 'color' && <Swatches value={layer?.kind === 'color' ? layer.color : null} onPick={(color) => use({ kind: 'color', color })} />}
        {kind === 'gradient' && <Gradients layer={layer?.kind === 'gradient' ? layer : null} onPick={use} />}
        {kind === 'texture' && (
          <div className="fill-tiles">
            {TEXTURES.map((texture) => (
              <button key={texture} type="button" aria-pressed={layer?.kind === 'texture' && layer.texture === texture} onClick={() => use({ kind: 'texture', texture })}>
                <span className="fill-tile">
                  <span style={boxFill(`texture ${texture} 80%`)} />
                </span>
                {capital(texture)}
              </button>
            ))}
          </div>
        )}
        {kind === 'photo' && (
          <Photos pictures={pictures} value={layer?.kind === 'photo' ? layer.url : null} onPick={(url) => use({ kind: 'photo', url })} onFile={onFile} onAddress={onAddress} />
        )}
      </div>

      <Opacity key={at ?? 'new'} value={layer?.opacity ?? null} onPreview={(o) => onPreview(withOpacity(o))} onCommit={(o) => onCommit(withOpacity(o))} />

      <div className="fill-actions">
        <button type="button" disabled={!at} onClick={() => move(at! - 1)}>
          Lower
        </button>
        <button type="button" disabled={at === null || at === values.length - 1} onClick={() => move(at! + 1)}>
          Higher
        </button>
        <button type="button" disabled={at === null || (subject === 'text' && values.join() === PLAIN)} onClick={remove}>
          Remove
        </button>
      </div>
    </div>
  );
};

const Swatches: React.FC<{ value: SwatchName | null; onPick: (name: SwatchName) => void }> = ({ value, onPick }) => (
  <div className="fill-swatches">
    {SWATCHES.map((name) => (
      <button key={name} type="button" aria-label={capital(name)} aria-pressed={name === value} onClick={() => onPick(name)}>
        <span style={{ background: `var(--swatch-${name})` }} />
      </button>
    ))}
  </div>
);

type Gradient = Extract<Fill, { kind: 'gradient' }>;

/** Ready pairs, or two colors of one's own, and the direction. */
const Gradients: React.FC<{ layer: Gradient | null; onPick: (what: What) => void }> = ({ layer, onPick }) => {
  const [end, setEnd] = useState<'from' | 'to' | null>(null);
  const change = (patch: Partial<Gradient>) => {
    const { from, to, angle } = { ...(layer ?? GRADIENTS[0]), ...patch };
    onPick({ kind: 'gradient', from, to, angle });
  };
  const current = layer ?? GRADIENTS[0];

  if (end) {
    return (
      <div className="fill-end">
        <Swatches value={current[end]} onPick={(name) => change({ [end]: name })} />
        <button type="button" className="fill-button" onClick={() => setEnd(null)}>
          Back
        </button>
      </div>
    );
  }
  return (
    <>
      <div className="fill-presets">
        {GRADIENTS.map(({ label, from, to, angle }) => (
          <button
            key={label}
            type="button"
            aria-label={label}
            aria-pressed={layer?.from === from && layer.to === to}
            style={boxFill(writeFill({ kind: 'gradient', from, to, angle, opacity: 100 }))}
            onClick={() => onPick({ kind: 'gradient', from, to, angle })}
          />
        ))}
      </div>
      <div className="fill-ends">
        {(['from', 'to'] as const).map((id) => (
          <button key={id} type="button" className="fill-button" aria-label={`${id === 'from' ? 'First' : 'Second'} color: ${current[id]}`} onClick={() => setEnd(id)}>
            <span className="fill-dot" style={{ background: `var(--swatch-${current[id]})` }} />
            {id === 'from' ? 'First' : 'Second'}
          </button>
        ))}
        <button type="button" className="fill-button" onClick={() => change({ angle: (current.angle + TURN) % 360 })}>
          Turn
        </button>
      </div>
    </>
  );
};

interface PhotosProps {
  pictures: NotePicture[];
  value: string | null;
  onPick: (url: string) => void;
  onFile: FillPanelProps['onFile'];
  onAddress: FillPanelProps['onAddress'];
}

const Photos: React.FC<PhotosProps> = ({ pictures, value, onPick, onFile, onAddress }) => {
  const [isAddress, setIsAddress] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);
  // Loading takes a moment, and the layers may have changed by then
  const latest = useRef(onPick);
  useEffect(() => void (latest.current = onPick));
  const take = async (loading: Promise<string | null>) => {
    const url = await loading;
    if (!url) return;
    setIsAddress(false);
    latest.current(url);
  };

  if (isAddress) return <SheetField label="Picture address" action="Use" type="url" placeholder="https://" onDone={(url) => void take(onAddress(url))} />;
  return (
    <>
      <div className="fill-photos">
        {pictures.map(({ url, alt }) => (
          <button key={url} type="button" aria-label={alt || 'Picture in this note'} aria-pressed={url === value} style={boxFill(url)} onClick={() => onPick(url)} />
        ))}
        {pictures.length === 0 && <span className="sheet-hint">Photos stay on this device</span>}
      </div>
      <div className="fill-ends">
        <button type="button" className="fill-button" onClick={() => input.current?.click()}>
          From phone
        </button>
        <button type="button" className="fill-button" onClick={() => setIsAddress(true)}>
          From address
        </button>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        aria-label="Choose a picture"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ''; // Or the same file could not be chosen again
          if (file) void take(onFile(file));
        }}
      />
    </>
  );
};

interface OpacityProps {
  value: number | null;
  onPreview: (value: number) => void;
  onCommit: (value: number) => void;
}

/** Shows the change while the thumb slides and saves it once, on letting go. */
const Opacity: React.FC<OpacityProps> = ({ value, onPreview, onCommit }) => {
  const [now, setNow] = useState(value ?? 100);
  const [saved, setSaved] = useState(value);
  if (value !== saved) {
    setSaved(value);
    setNow(value ?? 100);
  }
  const input = useRef<HTMLInputElement | null>(null);
  const commit = useRef(onCommit);
  useEffect(() => void (commit.current = onCommit));

  // React's own change event comes on every step. The browser's comes once, at the end.
  useEffect(() => {
    const el = input.current!;
    const done = () => commit.current(Number(el.value));
    el.addEventListener('change', done);
    return () => el.removeEventListener('change', done);
  }, []);

  return (
    <label className="fill-opacity">
      <span>Opacity</span>
      <input
        ref={input}
        type="range"
        min={5}
        max={100}
        step={5}
        disabled={value === null}
        value={now}
        style={{ '--at': `${((now - 5) / 95) * 100}%` } as React.CSSProperties}
        onChange={(e) => {
          setNow(Number(e.target.value));
          onPreview(Number(e.target.value));
        }}
      />
      <output>{now}%</output>
    </label>
  );
};
