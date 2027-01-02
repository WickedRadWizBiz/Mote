import { useEffect, useEffectEvent, useRef } from 'react';
import { autoArrange } from '../utils/autoLayout';
import { Shapes } from '../utils/layouts';
import { joinNote } from '../utils/noteModel';
import { NoteEditor } from '../utils/useNote';
import { endEditing } from './EditableParagraph';
import { typedIn } from './caret';

const PAUSE_MS = 120;
const KEYBOARD_AWAY_MS = 500; // It also goes for a moment when another keyboard comes

interface AutoArrangeOptions {
  editor: NoteEditor;
  isOn: boolean;
  isBusy: boolean; // A dial, a sheet or a panel is open
  isMoving: () => boolean; // Something is under the finger
  keyboard: number; // Height of the phone's keyboard
  loadShapes: () => Promise<Shapes>;
}

/**
 * Arranges the note after each change, as part of the step to undo that made it. Never while something is
 * typed or held: then it waits. `settle` says that a source is to stay as it is, as after Undo.
 */
export function useAutoArrange({ editor, isOn, isBusy, isMoving, keyboard, loadShapes }: AutoArrangeOptions): { settle: (raw: string) => void } {
  const settled = useRef(editor.raw);
  const session = useRef(editor.session);

  const arrange = useEffectEvent(async (isStale: () => boolean) => {
    const shapes = await loadShapes();
    if (isStale() || typedIn() || isMoving()) return false;
    settled.current = joinNote(editor.arrange((note) => autoArrange(note, shapes)));
    return true;
  });
  const isWaiting = useEffectEvent(() => typedIn() !== null || isMoving());

  useEffect(() => {
    // A note that was just opened is as it was left
    if (session.current !== editor.session) [session.current, settled.current] = [editor.session, editor.raw];
    if (!isOn || isBusy || editor.raw === settled.current) return;
    let isStale = false;
    let timer = 0;
    const run = async () => {
      if (isStale || (!isWaiting() && (await arrange(() => isStale)))) return;
      if (!isStale) timer = window.setTimeout(run, PAUSE_MS);
    };
    timer = window.setTimeout(run, PAUSE_MS);
    return () => {
      isStale = true;
      clearTimeout(timer);
    };
  }, [editor.raw, editor.session, isOn, isBusy]);

  // The back button of a phone puts the keyboard away and leaves the cursor
  const hadKeyboard = useRef(false);
  const endTyping = useEffectEvent(() => {
    const el = typedIn();
    if (isOn && el) endEditing(el);
  });
  useEffect(() => {
    if (keyboard > 0) {
      hadKeyboard.current = true;
      return;
    }
    if (!hadKeyboard.current) return;
    hadKeyboard.current = false;
    const timer = window.setTimeout(() => endTyping(), KEYBOARD_AWAY_MS);
    return () => clearTimeout(timer);
  }, [keyboard]);

  return { settle: (raw) => void (settled.current = raw) };
}
