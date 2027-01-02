/**
 * Pictures that got a place when their note was turned into pages, as they are written now and as they
 * were before. When it scrolls again, those that nobody touched since are written as before.
 */

const KEY = 'mote_page_turns';
const KEPT = 200; // Pictures, over all notes

type Turned = [after: string, before: string, note?: string]; // Older ones do not say which note they are from
type Store = Pick<Storage, 'getItem' | 'setItem'>;

let known: Turned[] | null = null;

function read(storage?: Store): Turned[] {
  try {
    const saved: unknown = JSON.parse((storage ?? localStorage).getItem(KEY) ?? '[]');
    if (Array.isArray(saved)) return saved.filter((turned): turned is Turned => Array.isArray(turned) && (turned.length === 2 || turned.length === 3) && turned.every((part) => typeof part === 'string'));
  } catch {
    // Not readable: only what was turned in this visit is known
  }
  return [];
}

export function rememberTurn(pictures: [after: string, before: string][], note: string, storage?: Store): void {
  const isAgain = ([after, , of]: Turned) => of === note && pictures.some(([line]) => line === after);
  const all = [...(known ?? read(storage)).filter((turned) => !isAgain(turned)), ...pictures.map(([after, before]): Turned => [after, before, note])];
  known = all.slice(-KEPT);
  try {
    (storage ?? localStorage).setItem(KEY, JSON.stringify(known));
  } catch {
    // Storage is full or blocked
  }
}

/**
 * The lines of a note's pictures before they got their places, or null for those that were changed since.
 * Some may look the same on pages and not before. They are told apart by their order, as long as all are there.
 */
export function linesBeforeTurn(lines: string[], note: string, storage?: Store): (string | null)[] {
  const all = (known ??= read(storage));
  return lines.map((line, i) => {
    const same = all.filter(([after]) => after === line);
    const own = same.filter(([, , of]) => of === note);
    const turned = (own.length > 0 ? own : same.filter(([, , of]) => of === undefined)).map(([, before]) => before);
    if (new Set(turned).size < 2) return turned[0] ?? null;
    const isHere = (other: string) => other === line;
    return turned.length === lines.filter(isHere).length ? turned[lines.slice(0, i).filter(isHere).length] : null;
  });
}
