/* Icon sets and the selected nodes' icon: what a host's own icon picker is
   built on. */

import { type ApplyResult, styleSelection } from '@drawsmith/core/edit';
import type { IconGlyph, IconSet } from '@drawsmith/core/svg';
import { useMemo } from 'react';
import { type IconLibrary, useRootContext, useStoreSelector } from './context';
import { type StyleField, selectStyle } from './use-style';

/** An icon set as a picker lists it. */
export interface IconChoices {
  /** The set's key, as given to `EditorRoot`. */
  readonly id: string;
  /** What the picker shows for the set. */
  readonly label: string;
  /** The set itself, for drawing a glyph. */
  readonly set: IconSet;
  /** The names to offer, in order. */
  readonly names: readonly string[];
}

/** What `useIcons` returns. */
export interface IconsValue {
  /** The sets given to `EditorRoot`, in order. */
  readonly sets: readonly IconChoices[];
  /** The selected nodes' icon: a name, `null` for none, `MIXED` when they
   *  differ; undefined when no node is selected (or every one is locked). */
  readonly current: StyleField<string> | undefined;
  /** Every set as one, the first that has a name winning: what `measure`
   *  and `<Diagram icons>` take, so the canvas draws what the picker
   *  shows. */
  readonly combined: IconSet;
  /** The glyph for a name, from the first set that has it. */
  glyph(name: string): IconGlyph | undefined;
  /** Sets the selected nodes' icon, or clears it with `null`, as one undo
   *  step. */
  setIcon(name: string | null): ApplyResult;
}

function namesOf(library: IconLibrary): readonly string[] {
  if (library.names) return library.names;
  const own = (library.set as { names?: unknown }).names;
  if (typeof own !== 'function') return [];
  try {
    const list = (own as () => unknown).call(library.set);
    return Array.isArray(list)
      ? list.filter((n): n is string => typeof n === 'string')
      : [];
  } catch {
    return [];
  }
}

function combine(sets: readonly IconSet[]): IconSet {
  const find = (name: string) => sets.find(s => s.has(name));
  return {
    has: name => find(name) !== undefined,
    get: name => find(name)?.get(name),
  };
}

/** The icon sets `EditorRoot` was given and the selected nodes' icon. Re-renders
 *  only when that icon changes. */
export function useIcons(): IconsValue {
  const { store, icons } = useRootContext('useIcons');
  const current = useStoreSelector(store, s => selectStyle(s).values.icon, []);
  const sets = useMemo(
    () =>
      icons.map(library => ({
        id: library.id,
        label: library.label ?? library.id,
        set: library.set,
        names: namesOf(library),
      })),
    [icons]
  );
  const combined = useMemo(() => combine(icons.map(l => l.set)), [icons]);
  return useMemo(
    () => ({
      sets,
      current,
      combined,
      glyph: (name: string) => combined.get(name),
      setIcon: (name: string | null) =>
        store.run(styleSelection, { style: { icon: name } }),
    }),
    [sets, current, combined, store]
  );
}
