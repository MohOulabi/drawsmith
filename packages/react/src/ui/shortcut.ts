/* The shortcut of one of the session's own actions (undo, redo), which
   `useCommand` cannot give because they are not registry commands: the
   binding for it in force on this platform, read from the keymap. */

import {
  ariaKeys,
  chordId,
  formatKeys,
  type KeyBinding,
  useKeymap,
} from '@drawsmith/react/edit';
import { useMemo } from 'react';

/** A shortcut as a control shows it. */
export interface ShownShortcut {
  /** `⌘Z` on Apple platforms, `Ctrl+Z` elsewhere. */
  readonly label: string;
  /** The `aria-keyshortcuts` value. */
  readonly aria: string;
}

/** The first binding of action `type` that no later binding overrides. */
export function useActionShortcut(type: string): ShownShortcut | undefined {
  const { bindings, platform } = useKeymap();
  return useMemo(() => {
    const live = (b: KeyBinding) =>
      b.platform === undefined || b.platform === platform;
    const winner = new Map<string, KeyBinding>();
    for (const b of bindings)
      if (live(b)) winner.set(chordId(b.keys, platform), b);
    const found = bindings.find(
      b =>
        'action' in b &&
        b.action.type === type &&
        live(b) &&
        winner.get(chordId(b.keys, platform)) === b
    );
    return found
      ? {
          label: formatKeys(found.keys, { platform }),
          aria: ariaKeys(found.keys, { platform }),
        }
      : undefined;
  }, [bindings, platform, type]);
}
