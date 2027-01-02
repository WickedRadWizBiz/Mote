import { useCallback, useRef, useState } from 'react';
import { History, record, redo, startHistory, undo } from './noteHistory';
import { Note, NoteOp, applyOp, joinNote, parseNote, settleNote } from './noteModel';

interface NoteState {
  note: Note;
  shown: Note; // The note with a change that is still being made, such as a drag
  history: History;
  session: number; // Counts the notes that were opened
}

let sessions = 0;

function openState(raw: string): NoteState {
  const note = parseNote(raw);
  return { note, shown: note, history: startHistory(raw), session: ++sessions };
}

export interface NoteEditor {
  raw: string;
  note: Note;
  shown: Note;
  /** Another number for every note that is opened. */
  session: number;
  /** The note as it is now, for work that takes a while. */
  latest: () => { note: Note; session: number };
  canUndo: boolean;
  /** Opens another note, with a fresh history. */
  open: (raw: string) => void;
  /** Changes the note. Edits of one group in quick succession are undone together. */
  apply: (ops: NoteOp[], group?: string) => Note;
  /** Changes the note as a whole, as one step to undo. */
  change: (update: (note: Note) => Note) => Note;
  /** Changes the note as a whole, as part of the step before it. */
  arrange: (update: (note: Note) => Note) => Note;
  /** Shows changes without saving them. null goes back to the saved note. */
  preview: (ops: NoteOp[] | null) => void;
  /** Splits a block into paragraphs again once typing in it is over, or goes on in another one. */
  settle: (id: string, isTyping?: boolean) => void;
  /** Takes over text that was edited as a whole. */
  replace: (raw: string, group?: string) => void;
  /** Undo and redo return the source they went to. */
  undo: () => string;
  redo: () => string;
}

/** Owns the open note, its blocks and its history. */
export function useNote(initial: string): NoteEditor {
  const [state, setState] = useState(() => openState(initial));
  // Several changes can come in one event, so the latest state is kept outside of React too
  const latest = useRef(state);

  const commit = useCallback((next: Partial<NoteState>) => {
    const note = next.note ?? latest.current.note;
    latest.current = { ...latest.current, shown: note, ...next };
    setState(latest.current);
    return note;
  }, []);

  const step = useCallback((move: (history: History) => History) => {
    const { history, note } = latest.current;
    const next = move(history);
    if (next !== history) commit({ history: next, note: parseNote(next.present, note) });
    return next.present;
  }, [commit]);

  const save = useCallback((note: Note, options: { group?: string; merge?: boolean } = {}) => {
    const { note: before, history } = latest.current;
    const raw = joinNote(note);
    // Reading a note may put its lines in another order. That alone is no reason to rewrite the source.
    if (raw === joinNote(before)) return commit({ note });
    return commit({ note, history: record(history, raw, { ...options, at: performance.now() }) });
  }, [commit]);

  return {
    raw: state.history.present,
    note: state.note,
    shown: state.shown,
    session: state.session,
    latest: useCallback(() => latest.current, []),
    canUndo: state.history.past.length > 0,
    open: useCallback((raw) => void commit(openState(raw)), [commit]),
    apply: useCallback((ops, group) => save(ops.reduce(applyOp, latest.current.note), { group }), [save]),
    change: useCallback((update) => save(update(latest.current.note)), [save]),
    arrange: useCallback((update) => save(update(latest.current.note), { merge: latest.current.history.past.length > 0 }), [save]),
    preview: useCallback((ops) => {
      const { note } = latest.current;
      commit({ shown: ops ? ops.reduce(applyOp, note) : note });
    }, [commit]),
    settle: useCallback((id, isTyping) => {
      const { note, history } = latest.current;
      save(settleNote(note, id, isTyping), { merge: history.past.length > 0 });
    }, [save]),
    replace: useCallback((raw, group) => {
      const { note, history } = latest.current;
      commit({ note: parseNote(raw, note), history: record(history, raw, { group, at: performance.now() }) });
    }, [commit]),
    undo: useCallback(() => step(undo), [step]),
    redo: useCallback(() => step(redo), [step]),
  };
}
