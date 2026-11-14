'use client';

// What the inspector's sections share: running a command or a style
// change as one undo step, showing a default, an element's name, and
// turning fields off for a read-only editor.

import type { Command, StylePatch } from '@drawsmith/core/edit';
import { useDiagramStore, useStyle, useUndoStep } from '@drawsmith/react/edit';
import * as React from 'react';

/** Runs a command as one undo step, or with `continued` as part of the
 *  step this control made last. */
export function useRun(): <A>(
  command: Command<A>,
  args: A,
  continued?: boolean
) => void {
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
