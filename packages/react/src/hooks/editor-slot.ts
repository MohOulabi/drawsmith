/* Which editing session the hooks under an `EditorRoot` reach. Each `Canvas`
   inside the `EditorRoot` joins when its session starts and leaves when it
   ends; with more than one, the one that last had focus is the one the
   hooks see. */

import type { EditorSession } from '@drawsmith/dom/edit';

/** The sessions of the canvases under one `EditorRoot`. */
export interface EditorSlot {
  /** The session the hooks see, or null before a canvas is in the page. */
  get(): EditorSession | null;
  /** A canvas's session joins; it is the one seen when it is the only
   *  one. Returns the function that takes it out again. */
  join(editor: EditorSession): () => void;
  /** A canvas took focus: its session is the one seen. */
  focus(editor: EditorSession): void;
  subscribe(listener: () => void): () => void;
}

/** An empty slot, one per `EditorRoot`. */
export function createEditorSlot(): EditorSlot {
  const joined: EditorSession[] = [];
  const listeners = new Set<() => void>();
  let current: EditorSession | null = null;
  const show = (next: EditorSession | null) => {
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
