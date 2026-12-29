/**
 * Pictures that got a place when their note was turned into pages, as they are written now and as they
 * were before. When it scrolls again, those that nobody touched since are written as before.
 */

const KEY = 'mote_page_turns';
const KEPT = 200; // Pictures, over all notes

type Turned = [after: string, before: string][];
type Store = Pick<Storage, 'getItem' | 'setItem'>;

let known: Turned | null = null;

function read(storage: Store): Turned {
  try {
    const saved: unknown = JSON.parse(storage.getItem(KEY) ?? '[]');
    if (Array.isArray(saved)) return saved.filter((pair): pair is Turned[number] => Array.isArray(pair) && pair.length === 2 && pair.every((line) => typeof line === 'string'));
  } catch {
    // Not readable: only what was turned in this visit is known
  }
  return [];
}

export function rememberTurn(pictures: Turned, storage: Store = localStorage): void {
  const all = [...(known ?? read(storage)).filter(([after]) => !pictures.some(([line]) => line === after)), ...pictures];
  known = all.slice(-KEPT);
  try {
    storage.setItem(KEY, JSON.stringify(known));
  } catch {
    // Storage is full or blocked
  }
}

/** The line of a picture before it got its place, or null when it was changed since. */
export function lineBeforeTurn(line: string, storage: Store = localStorage): string | null {
  known ??= read(storage);
  return known.find(([after]) => after === line)?.[1] ?? null;
}
