/* Test support for the editing hooks; nothing in the package imports
   this. */

import type { DiagramDoc } from '@drawsmith/core';
import { createDiagramStore, type DiagramStore } from '@drawsmith/core/edit';
import type { ReactNode } from 'react';
import { EditorRoot, type EditorRootProps } from '../parts/root';

/** A document from a loose literal. */
export function doc(d: Record<string, unknown> = {}): DiagramDoc {
  return { version: 1, nodes: [], edges: [], ...d } as DiagramDoc;
}

/** Nodes `n0` to `n<count - 1>` in a row, each with a label. */
export function row(count: number): DiagramDoc {
  return doc({
    nodes: Array.from({ length: count }, (_, i) => ({
      id: `n${i}`,
      label: `Node ${i}`,
      x: i * 120,
      y: 0,
    })),
  });
}

/** A store over `d`, and a wrapper for `renderHook` that provides it. */
export function withStore(
  d: DiagramDoc = doc(),
  props: Omit<EditorRootProps, 'store' | 'children'> = {}
): {
  store: DiagramStore;
  wrapper: (p: { children: ReactNode }) => ReactNode;
} {
  const store = createDiagramStore({ doc: d });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <EditorRoot store={store} {...props}>
      {children}
    </EditorRoot>
  );
  return { store, wrapper };
}

/** A small seeded random source, so a failing run can be repeated. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
