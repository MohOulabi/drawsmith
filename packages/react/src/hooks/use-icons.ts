/* Icon sets and the selected nodes' icon: what a host's own icon picker is
   built on. */

import { type ApplyResult, styleSelection } from '@drawsmith/core/edit';
import type { IconGlyph, IconSet } from '@drawsmith/core/svg';
import { useMemo } from 'react';
import { useRootContext, useStoreSelector } from './context';
import { type StyleField, selectStyle } from './use-style';

/** An icon set as a picker lists it. */
export interface IconChoices {
  /** What the picker shows for the set: its `label`, undefined when it
   *  has none. */
  readonly label: string | undefined;
  /** The set itself, for drawing a glyph. */
  readonly set: IconSet;
  /** The names to offer, in order. */
  readonly names: readonly string[];
}

/** What `useIcons` returns. */
export interface IconsValue {
  /** The sets given to `EditorRoot` as `icons`, in order: the sets
   *  `combineIcons` was given, or the one set. */
  readonly sets: readonly IconChoices[];
  /** The selected nodes' icon: a name, `null` for none, `MIXED` when they
   *  differ; undefined when no node is selected (or every one is locked). */
  readonly current: StyleField<string> | undefined;
  /** The icons given to `EditorRoot`, the set the canvas draws with; an
   *  empty set when none were given. */
  readonly combined: IconSet;
  /** The glyph for a name, from the first set that has it. */
  glyph(name: string): IconGlyph | undefined;
  /** Sets the selected nodes' icon, or clears it with `null`, as one undo
   *  step. */
  setIcon(name: string | null): ApplyResult;
}

function namesOf(set: IconSet): readonly string[] {
  if (typeof set.names !== 'function') return [];
  try {
    const list: unknown = set.names();
    return Array.isArray(list)
      ? list.filter((n): n is string => typeof n === 'string')
      : [];
  } catch {
    return [];
  }
}

/**
 * Several icon sets as one, the first that has a name winning: what
 * `EditorRoot`, `Canvas`, `<Diagram>` and `measure` take as `icons`. The
 * sets are kept on it as `sets`, so `useIcons` lists them apart.
 */
export function combineIcons(sets: readonly IconSet[]): IconSet {
  const find = (name: string) => sets.find(s => s.has(name));
  return {
    has: name => find(name) !== undefined,
    get: name => find(name)?.get(name),
    sets,
  };
}

const NO_SETS: readonly IconSet[] = [];

/** The icon sets `EditorRoot` was given and the selected nodes' icon. Re-renders
 *  only when that icon changes. */
export function useIcons(): IconsValue {
  const { store, base } = useRootContext('useIcons');
  const icons = base.icons;
  const current = useStoreSelector(store, s => selectStyle(s).values.icon, []);
  const sets = useMemo(() => {
    const list = icons ? (icons.sets ?? [icons]) : NO_SETS;
    return list.map(set => ({
      label: set.label,
      set,
      names: namesOf(set),
    }));
  }, [icons]);
  const combined = useMemo(() => icons ?? combineIcons(NO_SETS), [icons]);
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
