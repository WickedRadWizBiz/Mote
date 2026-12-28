import { useCallback, useRef, useState } from 'react';
import { History, record, redo, startHistory, undo } from './noteHistory';
import { Note, NoteOp, applyOp, joinNote, parseNote, settleNote } from './noteModel';

interface NoteState {
  note: Note;
  shown: Note; // The note with a change that is still being made, such as a drag
  history: History;
}

function openState(raw: string): NoteState {
  const note = parseNote(raw);
  return { note, shown: note, history: startHistory(raw) };
}

export interface NoteEditor {
  raw: string;
  note: Note;
  shown: Note;
  canUndo: boolean;
  /** Opens another note, with a fresh history. */
  open: (raw: string) => void;
  /** Changes the note. Edits of one group in quick succession are undone together. */
  apply: (ops: NoteOp[], group?: string) => Note;
  /** Shows changes without saving them. null goes back to the saved note. */
  preview: (ops: NoteOp[] | null) => void;
  /** Splits a block into paragraphs again once typing in it is over. */
  settle: (id: string) => void;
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
    const history = record(latest.current.history, joinNote(note), { ...options, at: performance.now() });
    return commit({ note, history });
  }, [commit]);

  return {
    raw: state.history.present,
    note: state.note,
    shown: state.shown,
    canUndo: state.history.past.length > 0,
    open: useCallback((raw) => void commit(openState(raw)), [commit]),
    apply: useCallback((ops, group) => save(ops.reduce(applyOp, latest.current.note), { group }), [save]),
    preview: useCallback((ops) => {
      const { note } = latest.current;
      commit({ shown: ops ? ops.reduce(applyOp, note) : note });
    }, [commit]),
    settle: useCallback((id) => {
      const { note, history } = latest.current;
      save(settleNote(note, id), { merge: history.past.length > 0 });
    }, [save]),
    replace: useCallback((raw, group) => void save(parseNote(raw, latest.current.note), { group }), [save]),
    undo: useCallback(() => step(undo), [step]),
    redo: useCallback(() => step(redo), [step]),
  };
}
