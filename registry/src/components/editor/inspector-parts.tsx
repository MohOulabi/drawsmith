'use client';

// What the inspector's sections share: running a command or a style
// change as one undo step, showing a default, an element's name, and
// turning fields off for a read-only editor.

import type { DiagramNode, ShapeDraws } from '@drawsmith/core';
import {
  type ApplyResult,
  type Command,
  lookup,
  type StylePatch,
  styleReach,
} from '@drawsmith/core/edit';
import {
  useDiagramStore,
  useShapes,
  useStyle,
  useUndoStep,
} from '@drawsmith/react/edit';
import * as React from 'react';
import { useRead } from '@/components/editor/fields';

/** Runs a command as one undo step, or with `continued` as part of the
 *  step this control made last, and gives what the store answered. */
export function useRun(): <A>(
  command: Command<A>,
  args: A,
  continued?: boolean
) => ApplyResult {
  const store = useDiagramStore();
  const step = useUndoStep();
  return React.useCallback(
    <A,>(command: Command<A>, args: A, continued = false) =>
      step(continued, options => store.run(command, args, options)),
    [store, step]
  );
}

/** A style change to the selection through `useStyle`, a run of arrow-key
 *  steps being one undo step. */
export function useSetStyle(): (
  patch: StylePatch,
  continued?: boolean
) => void {
  const { setStyle } = useStyle();
  const step = useUndoStep();
  return (change, continued = false) =>
    step(continued, options => setStyle(change, options));
}

/** Before the shape of a class or entity box, which is drawn by its
 *  compartments and draws no icon whatever its shape says. */
const BOX = '\u0000';

/**
 * What every node a style change would reach draws of its look: a fill, an
 * outline, a corner radius, an icon with its label. It is the one rule by
 * which the inspector offers a setting: only where each selected shape
 * says it draws it (`shapeDraws`, from the shape's own definition, a
 * host's shape as a built-in). Frames and lines are not asked: a frame
 * has a fill, an outline and a corner, and neither has an icon to offer.
 */
export function useDraws(): ShapeDraws {
  const names = useRead(s => {
    const out = new Set<string>();
    // What a change reaches: a group that is not drawn stands for what it
    // holds, a frame for itself.
    for (const id of styleReach(s.doc, s.selection)) {
      const found = lookup(s.doc, id);
      if (found?.kind !== 'node') continue;
      const node = found.el as DiagramNode;
      out.add((node.compartments ? BOX : '') + (node.shape ?? 'rect'));
    }
    return [...out].sort().join('\n');
  });
  const list = React.useMemo(
    () => (names === '' ? [] : names.split('\n')),
    [names]
  );
  const shapes = useShapes(list.map(name => name.replace(BOX, '')));
  return React.useMemo(() => {
    const by = new Map(shapes.map(s => [s.name as string, s.draws]));
    const every = (what: keyof ShapeDraws): boolean =>
      list.every(
        name =>
          !(what === 'icon' && name.startsWith(BOX)) &&
          // A shape the editor does not have is drawn as a rectangle with
          // no corner of its own.
          (by.get(name.replace(BOX, ''))?.[what] ?? what !== 'radius')
      );
    return {
      fill: every('fill'),
      outline: every('outline'),
      radius: every('radius'),
      icon: every('icon'),
    };
  }, [list, shapes]);
}

/** A default as a field shows it while unset. */
export function shown(value: number | string | undefined): string | undefined {
  return value === undefined ? undefined : String(value);
}

/** The name an element is shown by: its own name, else its label. */
export function nameOf(
  el: { name?: string; label?: string } | undefined
): string {
  return el?.name ?? el?.label ?? '';
}

/** The fields inside it turned off while `on` is false: a fieldset that
 *  takes no room of its own, so the fields keep their places in the
 *  layout. */
export function Allowed({
  on,
  children,
}: {
  on: boolean;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <fieldset disabled={!on} className='contents'>
      {children}
    </fieldset>
  );
}
