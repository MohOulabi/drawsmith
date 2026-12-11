// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import {
  createDiagramStore,
  type MoveQuestion,
  moveBy,
} from '@drawsmith/core/edit';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EditorRoot } from '../parts/root';
import { doc } from './test-root';

afterEach(cleanup);

const DOC: DiagramDoc = doc({
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 100, h: 40 },
    { id: 'b', label: 'B', x: 300, y: 0, w: 100, h: 40 },
  ],
});

const at = (store: ReturnType<typeof createDiagramStore>, id: string) => {
  const n = store.getState().doc.nodes.find(m => m.id === id);
  return { x: n?.x, y: n?.y };
};

describe('EditorRoot onMove', () => {
  it('writes the prop into the store, which asks the latest given', () => {
    const store = createDiagramStore({ doc: DOC });
    const seen: string[] = [];
    const along =
      (name: string, axis: 'x' | 'y') =>
      (q: MoveQuestion): { x: number; y: number } => {
        seen.push(name);
        return axis === 'x'
          ? { x: q.to.x, y: q.from.y }
          : { x: q.from.x, y: q.to.y };
      };
    const { rerender } = render(
      <EditorRoot store={store} onMove={along('first', 'x')}>
        {null}
      </EditorRoot>
    );
    const policy = store.getState().policy;
    act(() => {
      store.run(moveBy, { ids: ['a'], by: { x: 10, y: 10 } });
    });
    expect(at(store, 'a')).toEqual({ x: 10, y: 0 });
    // A new function each render is no change of policy, and is asked.
    rerender(
      <EditorRoot store={store} onMove={along('second', 'y')}>
        {null}
      </EditorRoot>
    );
    expect(store.getState().policy).toBe(policy);
    act(() => {
      store.run(moveBy, { ids: ['a'], by: { x: 10, y: 10 } });
    });
    expect(at(store, 'a')).toEqual({ x: 10, y: 10 });
    expect(seen).toEqual(['first', 'second']);
    // Taken away, nothing is asked.
    rerender(<EditorRoot store={store}>{null}</EditorRoot>);
    expect(store.getState().policy.onMove).toBeUndefined();
    act(() => {
      store.run(moveBy, { ids: ['b'], by: { x: 5, y: 5 } });
    });
    expect(at(store, 'b')).toEqual({ x: 305, y: 5 });
  });
});
