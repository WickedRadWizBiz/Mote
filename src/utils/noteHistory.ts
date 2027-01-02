/**
 * Undo and redo for the whole note as source text, covering typing and layout alike.
 */

export interface History {
  past: string[];
  present: string;
  future: string[];
  group: string | null; // Edits of the same group in quick succession are undone together
  at: number;
  typed: number;
}

export const GROUP_PAUSE_MS = 1000;
export const GROUP_CHARACTERS = 40;
const MAX_ENTRIES = 200;

export function startHistory(raw: string): History {
  return { past: [], present: raw, future: [], group: null, at: 0, typed: 0 };
}

export function record(h: History, raw: string, { group = null, at, merge = false }: { group?: string | null; at: number; merge?: boolean }): History {
  if (raw === h.present) return h;
  const typed = Math.max(1, Math.abs(raw.length - h.present.length));
  const continues = merge || (group !== null && group === h.group && at - h.at < GROUP_PAUSE_MS && h.typed + typed <= GROUP_CHARACTERS);
  return {
    past: continues ? h.past : [...h.past, h.present].slice(-MAX_ENTRIES),
    present: raw,
    future: [],
    group,
    at,
    typed: continues ? h.typed + typed : typed,
  };
}

export function undo(h: History): History {
  if (h.past.length === 0) return h;
  return { ...h, past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future], group: null };
}

export function redo(h: History): History {
  if (h.future.length === 0) return h;
  return { ...h, past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1), group: null };
}

/** Where the changed part of a text ends, so that Undo can put the caret there. */
export function changeEnd(before: string, after: string): number {
  const shorter = Math.min(before.length, after.length);
  let head = 0;
  while (head < shorter && before[head] === after[head]) head++;
  let tail = 0;
  while (tail < shorter - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  return after.length - tail;
}

/** The character that was typed, for its sound. Taking something away sounds like a space. */
export const typedCharacter = (before: string, after: string): string => (after.length > before.length ? after[changeEnd(before, after) - 1] : ' ');
