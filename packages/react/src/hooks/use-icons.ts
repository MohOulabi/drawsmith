/* Icon sets and the selected nodes' icon: what a host's own icon picker is
   built on. */

import type { IconGlyph, IconSet } from '@drawsmith/core';
import { docIconSet } from '@drawsmith/core/document';
import {
  type ApplyResult,
  type DocIconContent,
  setDocIcon,
  styleSelection,
} from '@drawsmith/core/edit';
import { combineIcons } from '@drawsmith/core/svg';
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
  /** The icons the document carries itself (`DiagramDoc.icons`), each named
   *  `doc:<id>`: what was added with `addIcon` and is still drawn. Its
   *  `label` is undefined. */
  readonly document: IconChoices;
  /** The selected nodes' icon: a name, `null` for none, `MIXED` when they
   *  differ; undefined when no node is selected (or every one is locked). */
  readonly current: StyleField<string> | undefined;
  /** The icons given to `EditorRoot`, the sets the canvas draws with after
   *  the document's own; an empty set when none were given. */
  readonly combined: IconSet;
  /** The glyph for a name, from the document's own icons, then the first
   *  set that has it. */
  glyph(name: string): IconGlyph | undefined;
  /** Sets the selected nodes' icon, or clears it with `null`, as one undo
   *  step. */
  setIcon(name: string | null): ApplyResult;
  /** Keeps a glyph in the document and draws it on the selected nodes, as
   *  one undo step (`setDocIcon`): the diagram then draws it anywhere, with
   *  no icon set. */
  addIcon(icon: DocIconContent): ApplyResult;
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
  const kept = useStoreSelector(store, s => s.doc.icons, []);
  const document = useMemo(() => {
    const set = (kept && docIconSet({ icons: kept })) ?? combineIcons(NO_SETS);
    return { label: undefined, set, names: namesOf(set) };
  }, [kept]);
  return useMemo(
    () => ({
      sets,
      document,
      current,
      combined,
      glyph: (name: string) => document.set.get(name) ?? combined.get(name),
      setIcon: (name: string | null) =>
        store.run(styleSelection, { style: { icon: name } }),
      addIcon: (icon: DocIconContent) => store.run(setDocIcon, { icon }),
    }),
    [sets, document, current, combined, store]
  );
}
