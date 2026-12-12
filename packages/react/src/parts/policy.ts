/* What a person may do, written from a component's props into the store
   that holds it. `EditorRoot` and `Canvas` share this, so both take it
   under the same names and a running editor follows a change in place. */

import type {
  CanChange,
  CanConnect,
  DiagramStore,
  EditPolicy,
  OnExport,
  OnImport,
  OnMove,
  OnResize,
} from '@drawsmith/core/edit';
import { useLayoutEffect, useMemo, useRef } from 'react';

/** `fn` as one function for as long as one is given, which calls the
 *  latest: a new function each render is then no change. */
function useLatest<F extends (...args: never[]) => unknown>(
  fn: F | undefined
): F | undefined {
  const latest = useRef(fn);
  latest.current = fn;
  const given = fn !== undefined;
  return useMemo(
    () =>
      given
        ? (((...args: Parameters<F>) =>
            (latest.current as F)(...args)) as unknown as F)
        : undefined,
    [given]
  );
}

/** The policy in `given`, with one `canConnect`, `onImport`, `onExport`,
 *  `onMove`, `onResize` and `canChange` for as long as each is given, which asks the latest: a new
 *  function each render is fine. */
export function usePolicy(given: EditPolicy): EditPolicy {
  const onImport = useLatest<OnImport>(given.onImport);
  const onExport = useLatest<OnExport>(given.onExport);
  const onMove = useLatest<OnMove>(given.onMove);
  const onResize = useLatest<OnResize>(given.onResize);
  const canChange = useLatest<CanChange>(given.canChange);
  const latest = useRef(given.canConnect);
  latest.current = given.canConnect;
  const asking = given.canConnect !== undefined;
  const canConnect = useMemo<CanConnect | undefined>(
    () => (asking ? q => latest.current?.(q) ?? true : undefined),
    [asking]
  );
  const a = given.abilities;
  const { readOnly } = given;
  const move = a?.move;
  const resize = a?.resize;
  const rotate = a?.rotate;
  const connect = a?.connect;
  const editText = a?.editText;
  const remove = a?.delete;
  return useMemo(
    () => ({
      abilities: { move, resize, rotate, connect, editText, delete: remove },
      readOnly,
      canConnect,
      onImport,
      onExport,
      onMove,
      onResize,
      canChange,
    }),
    [
      move,
      resize,
      rotate,
      connect,
      editText,
      remove,
      readOnly,
      canConnect,
      onImport,
      onExport,
      onMove,
      onResize,
      canChange,
    ]
  );
}

/** Whether `given` says anything at all about what a person may do. */
export function givesPolicy(given: EditPolicy): boolean {
  return (
    given.abilities !== undefined ||
    given.readOnly !== undefined ||
    given.canConnect !== undefined ||
    given.onImport !== undefined ||
    given.onExport !== undefined ||
    given.onMove !== undefined ||
    given.onResize !== undefined ||
    given.canChange !== undefined
  );
}

/**
 * Writes `policy` into `store` before the browser paints, and again
 * whenever it changes, once the component has been given any of it; a
 * component never given any leaves the store's own policy alone.
 */
export function useStorePolicy(
  store: DiagramStore | null,
  policy: EditPolicy,
  given: boolean
): void {
  const ever = useRef(false);
  if (given) ever.current = true;
  useLayoutEffect(() => {
    if (store && ever.current) store.setPolicy(policy);
  }, [store, policy]);
}
