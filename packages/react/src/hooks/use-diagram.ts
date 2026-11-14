/* The document and its elements, each read as its own slice. */

import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Id,
} from '@drawsmith/core';
import {
  type AbilitiesInForce,
  abilitiesOf,
  type DiagramStore,
  lookup,
} from '@drawsmith/core/edit';
import { shallowEqual, useRootContext, useStoreSelector } from './context';

/** The store `EditorRoot` provides, for hosts that need all of it. Reading it
 *  this way does not re-render on changes; subscribe, or use the hooks. */
export function useDiagramStore(): DiagramStore {
  return useRootContext('useDiagramStore').store;
}

/** What a person may do now, from the store's policy: each of the five
 *  switches as it stands (all off while read-only), and `readOnly`. For a
 *  control that is not a command, such as a text field, to turn off with
 *  them; a control built on `useCommand` turns off by itself. Re-renders
 *  only when one of them changes. */
export function useAbilities(): AbilitiesInForce {
  const { store } = useRootContext('useAbilities');
  return useStoreSelector(store, s => abilitiesOf(s.policy), [], shallowEqual);
}

/** What `useDoc` returns. */
export interface DocValue {
  /** The document. Never changed in place. */
  readonly doc: DiagramDoc;
  /** Changes with every change to the document and never repeats. */
  readonly version: number;
}

/** The document and its version. Re-renders on every change to the
 *  document, and only then. */
export function useDoc(): DocValue {
  const { store } = useRootContext('useDoc');
  return useStoreSelector(
    store,
    s => ({ doc: s.doc, version: s.version }),
    [],
    shallowEqual
  );
}

function useElement<K extends 'node' | 'edge' | 'group', T>(
  hook: string,
  kind: K,
  id: Id
): T | undefined {
  const { store } = useRootContext(hook);
  return useStoreSelector(
    store,
    s => {
      const found = lookup(s.doc, id);
      return found?.kind === kind ? (found.el as T) : undefined;
    },
    [id]
  );
}

/** The node with this id, or undefined. Re-renders only when that node
 *  changes: a change to any other element leaves it the same object. */
export function useNode(id: Id): DiagramNode | undefined {
  return useElement<'node', DiagramNode>('useNode', 'node', id);
}

/** The edge with this id, or undefined. Re-renders only when it changes. */
export function useEdge(id: Id): DiagramEdge | undefined {
  return useElement<'edge', DiagramEdge>('useEdge', 'edge', id);
}

/** The group with this id, or undefined. Re-renders only when the group's
 *  own fields change, not when its members do. */
export function useGroup(id: Id): DiagramGroup | undefined {
  return useElement<'group', DiagramGroup>('useGroup', 'group', id);
}
