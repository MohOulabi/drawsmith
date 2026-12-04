// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { doc, withStore } from './test-root';
import { useEdgeEnds } from './use-edge-ends';

afterEach(cleanup);

/** Three arrows whose tails are on the left of `s`: tails on one side
 *  run in as one. */
const tail = { fromPort: 'left', fromHead: 'none', toHead: 'solid' } as const;
const D = doc({
  nodes: [
    { id: 's', x: 300, y: 0 },
    { id: 'a', x: 0, y: 0 },
    { id: 'b', x: 0, y: 200 },
    { id: 'c', x: 0, y: 400 },
  ],
  edges: [
    { id: 'sa', from: 's', to: 'a', ...tail },
    { id: 'sb', from: 's', to: 'b', ...tail },
    { id: 'sc', from: 's', to: 'c', ...tail, fromPort: 'top' },
  ],
});

describe('useEdgeEnds: mergedWith', () => {
  it('counts the other lines an end runs in with, and follows them', () => {
    const { store, wrapper } = withStore(D);
    const { result } = renderHook(() => useEdgeEnds(), { wrapper });
    act(() => store.select(['sa']));
    expect(result.current.from?.mergedWith).toBe(1);
    expect(result.current.to?.mergedWith).toBe(0);
    // A third line put on the same side merges with them.
    act(() => {
      store.apply([{ op: 'update', id: 'sc', set: { fromPort: 'left' } }]);
    });
    expect(result.current.from?.mergedWith).toBe(2);
    act(() => store.select(['sc']));
    expect(result.current.from?.mergedWith).toBe(2);
  });
});
