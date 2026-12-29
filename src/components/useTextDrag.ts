import { RefObject, useEffect, useEffectEvent, useState } from 'react';
import { turnPoint } from '../utils/angles';
import { vibrate } from '../utils/haptics';
import { NoteOp } from '../utils/noteModel';
import { TextTarget, selectionAt, selectionTarget, textAt } from './pageTargets';
import { angleAt } from './turnedText';
import { HOLD_SLOP } from './useHold';

const ALIGN_STEP = 60; // Pixels that two fingers travel from one alignment to the next

export type TextDrag = { kind: 'spacing'; target: TextTarget; axis: 'x' | 'y'; distance: number } | { kind: 'align'; id: string; steps: number };

export interface DragPill {
  x: number;
  y: number;
  text: string;
}

interface TextDragOptions {
  isHeld: () => boolean;
  /** What a drag changes, or null when it has no meaning here. */
  resolve: (drag: TextDrag) => { label: string; ops: NoteOp[] } | null;
  onPreview: (ops: NoteOp[] | null) => void;
  onCommit: (ops: NoteOp[]) => void;
}

/**
 * Dragging directly on selected text changes its spacing. Two fingers dragged sideways over a paragraph
 * align it. Returns the label to show at the fingers.
 */
export function useTextDrag(ref: RefObject<HTMLElement | null>, options: TextDragOptions): DragPill | null {
  const [pill, setPill] = useState<DragPill | null>(null);
  const isHeld = useEffectEvent(options.isHeld);
  const resolve = useEffectEvent(options.resolve);
  const onPreview = useEffectEvent(options.onPreview);
  const onCommit = useEffectEvent(options.onCommit);

  useEffect(() => {
    const page = ref.current;
    if (!page) return;
    let press: { el: HTMLElement; range: Range; x: number; y: number; angle: number } | null = null;
    let spacing: { target: TextTarget; axis: 'x' | 'y'; x: number; y: number; angle: number } | null = null;
    let align: { id: string; x: number } | null = null;
    let shown: { label: string; ops: NoteOp[] } | null = null;

    const show = (drag: TextDrag, x: number, y: number) => {
      const next = resolve(drag);
      if (!next) return;
      if (shown && shown.label !== next.label) vibrate(drag.kind === 'align' ? 8 : 4);
      shown = next;
      onPreview(next.ops);
      setPill({ x, y, text: next.label });
    };
    const finish = (isDone: boolean) => {
      if (shown && isDone) onCommit(shown.ops);
      else if (shown) onPreview(null);
      [press, spacing, align, shown] = [null, null, null, null];
      setPill(null);
    };

    // ---------------------------------------------------------------- One finger, or the mouse
    const down = (e: PointerEvent) => {
      const el = textAt(e.target);
      if (!el || !e.isPrimary || e.button !== 0 || e.shiftKey) return;
      const range = selectionAt(el, e.clientX, e.clientY)?.cloneRange();
      press = range ? { el, range, x: e.clientX, y: e.clientY, angle: angleAt(range.startContainer) } : null;
    };
    /** How far the finger went along the lines, which may be turned, and across them. */
    const way = (from: { x: number; y: number; angle: number }, e: PointerEvent) => turnPoint({ x: e.clientX - from.x, y: e.clientY - from.y }, { x: 0, y: 0 }, -from.angle);
    const start = (at: NonNullable<typeof press>, axis: 'x' | 'y') => {
      const target = selectionTarget(at.el, at.range);
      press = null;
      if (resolve({ kind: 'spacing', target, axis, distance: 0 })) spacing = { target, axis, x: at.x, y: at.y, angle: at.angle };
    };
    const move = (e: PointerEvent) => {
      if (!e.isPrimary || isHeld()) return;
      if (press) {
        const { x, y } = way(press, e);
        if (Math.hypot(x, y) > HOLD_SLOP) start(press, Math.abs(x) >= Math.abs(y) ? 'x' : 'y');
      }
      if (!spacing) return;
      const { target, axis } = spacing;
      const distance = way(spacing, e)[axis];
      show({ kind: 'spacing', target, axis, distance }, e.clientX, e.clientY);
    };
    const up = (e: PointerEvent) => {
      press = null;
      if (spacing && e.isPrimary) finish(e.type === 'pointerup');
    };

    // ------------------------------------------------------------------------------ Two fingers
    const middle = ({ touches: [a, b] }: TouchEvent) => ({ x: (a.clientX + b.clientX) / 2, y: Math.min(a.clientY, b.clientY) });
    const touchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) return;
      finish(false);
      const [first, second] = [...e.touches].map((touch) => textAt(touch.target));
      if (e.touches.length !== 2 || !first || !second || !e.cancelable || isHeld()) return;
      e.preventDefault(); // Neither scrolling nor zooming
      align = { id: first.dataset.block!, x: middle(e).x };
    };
    const touchMove = (e: TouchEvent) => {
      if (!align || e.touches.length !== 2) return;
      e.preventDefault();
      const { x, y } = middle(e);
      show({ kind: 'align', id: align.id, steps: Math.trunc((x - align.x) / ALIGN_STEP) }, x, y);
    };
    const touchEnd = (e: TouchEvent) => {
      if (align) finish(e.type === 'touchend');
    };

    page.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    page.addEventListener('touchstart', touchStart, { passive: false });
    page.addEventListener('touchmove', touchMove, { passive: false });
    page.addEventListener('touchend', touchEnd);
    page.addEventListener('touchcancel', touchEnd);
    return () => {
      page.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      page.removeEventListener('touchstart', touchStart);
      page.removeEventListener('touchmove', touchMove);
      page.removeEventListener('touchend', touchEnd);
      page.removeEventListener('touchcancel', touchEnd);
    };
  }, [ref]);

  return pill;
}
