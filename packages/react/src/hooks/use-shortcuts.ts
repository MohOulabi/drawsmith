/* The keys in force under an `EditorRoot` as data a host draws: a list of
   shortcuts, a panel or a help page of its own. */

import {
  type KeyBinding,
  type KeyShortcut,
  listShortcuts,
  type ShortcutPlace,
  shortcutPlace,
} from '@drawsmith/dom/edit';
import { useMemo } from 'react';
import { useRootContext, useStoreSelector } from './context';

const samePlace = (a: ShortcutPlace, b: ShortcutPlace) => a.key === b.key;

/**
 * The shortcuts in force under the `EditorRoot`, from its keymap, words
 * and commands, as `listShortcuts` gives them: each named in the words in
 * force, its chords written for the platform, its group, its kind, and
 * whether it applies where the selection is now. A kind's own keys are
 * listed while the document holds that kind. Re-renders when the keymap,
 * the words or where the selection is changes, never on an edit that
 * leaves those. `label` gives a host's own word for a binding (stable, or
 * the list is made again on each render).
 */
export function useShortcuts(
  label?: (binding: KeyBinding) => string | undefined
): readonly KeyShortcut[] {
  const { store, keys, labels, commands } = useRootContext('useShortcuts');
  const place = useStoreSelector(store, shortcutPlace, [], samePlace);
  return useMemo(
    () =>
      listShortcuts(keys.keymap, {
        labels,
        place,
        command: name => commands.get(name),
        ...(label ? { label } : {}),
      }),
    [keys, labels, commands, place, label]
  );
}
