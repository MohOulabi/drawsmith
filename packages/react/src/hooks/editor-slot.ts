/* Which editing session the hooks under a `Root` reach. Each `Canvas`
   inside the `Root` joins when its session starts and leaves when it
   ends; with more than one, the one that last had focus is the one the
   hooks see. */

import type { Editor } from '../editor/session';

/** The sessions of the canvases under one `Root`. */
export interface EditorSlot {
  /** The session the hooks see, or null before a canvas is in the page. */
  get(): Editor | null;
  /** A canvas's session joins; it is the one seen when it is the only
   *  one. Returns the function that takes it out again. */
  join(editor: Editor): () => void;
  /** A canvas took focus: its session is the one seen. */
  focus(editor: Editor): void;
  subscribe(listener: () => void): () => void;
}

/** An empty slot, one per `Root`. */
export function createEditorSlot(): EditorSlot {
  const joined: Editor[] = [];
  const listeners = new Set<() => void>();
  let current: Editor | null = null;
  const show = (next: Editor | null) => {
    if (next === current) return;
    current = next;
    for (const fn of [...listeners]) fn();
  };
  return {
    get: () => current,
    join(editor) {
      joined.push(editor);
      if (!current) show(editor);
      return () => {
        const at = joined.indexOf(editor);
        if (at >= 0) joined.splice(at, 1);
        if (current === editor) show(joined.at(-1) ?? null);
      };
    },
    focus(editor) {
      // Kept last, so it is the one seen again if a later one leaves.
      const at = joined.indexOf(editor);
      if (at < 0) return;
      joined.splice(at, 1);
      joined.push(editor);
      show(editor);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
