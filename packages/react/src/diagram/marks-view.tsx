// Marks as a live view draws them: each item's group listens for its own
// element's mark and writes it as `data-drawsmith-mark`. Kept apart from
// the scene renderer, which the server entry draws with and which must
// hold no hook.

import type { Id } from '@drawsmith/core';
import type { MarkStore } from '@drawsmith/dom';
import {
  type Context,
  createContext,
  type ReactElement,
  type SVGProps,
  useCallback,
  useContext,
  useSyncExternalStore,
} from 'react';

/** The marks the items below draw, from the view that holds them.
 *  @internal */
export const MarkContext: Context<MarkStore | null> =
  createContext<MarkStore | null>(null);

const NO_LISTENER = (): void => {};

/** The mark of element `id` in `store`, read again only when that mark
 *  changes. On a server and while hydrating it is read the same way, from
 *  the marks the view was given, so the server's markup carries them and
 *  hydration finds what it drew.
 *  @internal */
export function useMarkOf(
  store: MarkStore | null,
  id: Id | undefined
): string | undefined {
  const subscribe = useCallback(
    (l: () => void) =>
      store && id !== undefined ? store.subscribe(id, l) : NO_LISTENER,
    [store, id]
  );
  const read = (): string | undefined =>
    id === undefined ? undefined : store?.get(id);
  return useSyncExternalStore(subscribe, read, read);
}

/** An item's group carrying its element's mark, from the `MarkContext`
 *  above it; what a live view gives `SceneItems` as `group`.
 *  @internal */
export function MarkedGroup({
  itemId,
  ...props
}: SVGProps<SVGGElement> & { itemId: Id | undefined }): ReactElement {
  const mark = useMarkOf(useContext(MarkContext), itemId);
  return <g {...props} data-drawsmith-mark={mark} />;
}
