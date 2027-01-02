/** One-line hints that name the next gesture. Each is shown a single time and then remembered. */

const KEY = 'mote_hints';

const HINTS = {
  caret: 'Double tap to select the word',
  word: 'Triple tap to select the sentence',
  sentence: 'Triple tap again to select the paragraph',
  inside: 'Drag to move the picture, corners to zoom',
  swipe: 'Swipe to turn the page',
  edge: 'Drag it to the side of the screen for another page',
} as const;
export type HintName = keyof typeof HINTS;

const seen = new Set<string>();

/** The hint, or null when it was shown before, also in an earlier visit. */
export function takeHint(name: HintName, storage?: Pick<Storage, 'getItem' | 'setItem'>): string | null {
  try {
    for (const old of JSON.parse((storage ?? localStorage).getItem(KEY) ?? '[]')) seen.add(old);
  } catch {
    // Not readable: at least not twice in this visit
  }
  if (seen.has(name)) return null;
  seen.add(name);
  try {
    (storage ?? localStorage).setItem(KEY, JSON.stringify([...seen]));
  } catch {
    // Storage is full or blocked
  }
  return HINTS[name];
}
