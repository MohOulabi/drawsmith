// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import {
  createDiagramStore,
  type OnResize,
  resize,
} from '@drawsmith/core/edit';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EditorRoot } from '../parts/root';
import { doc } from './test-root';

afterEach(cleanup);

const DOC: DiagramDoc = doc({
  nodes: [{ id: 'a', label: 'A', x: 0, y: 0, w: 100, h: 40 }],
});

const width = (store: ReturnType<typeof createDiagramStore>) =>
  store.getState().doc.nodes.find(m => m.id === 'a')?.w;

describe('EditorRoot onResize', () => {
  it('writes the prop into the store, which asks the latest given', () => {
    const store = createDiagramStore({ doc: DOC });
    const seen: string[] = [];
    const atMost =
      (name: string, most: number): OnResize =>
      q => {
        seen.push(name);
        const b = q.to.a;
        return b ? { a: { ...b, w: Math.min(most, b.w) } } : q.to;
      };
    const { rerender } = render(
      <EditorRoot store={store} onResize={atMost('first', 150)}>
        {null}
      </EditorRoot>
    );
    const policy = store.getState().policy;
    act(() => {
      store.run(resize, { id: 'a', box: { x: 0, y: 0, w: 300, h: 40 } });
    });
    expect(width(store)).toBe(150);
    // A new function each render is no change of policy, and is asked.
    rerender(
      <EditorRoot store={store} onResize={atMost('second', 120)}>
        {null}
      </EditorRoot>
    );
    expect(store.getState().policy).toBe(policy);
    act(() => {
      store.run(resize, { id: 'a', box: { x: 0, y: 0, w: 300, h: 40 } });
    });
    expect(width(store)).toBe(120);
    expect(seen).toEqual(['first', 'second']);
    // Taken away, nothing is asked.
    rerender(<EditorRoot store={store}>{null}</EditorRoot>);
    expect(store.getState().policy.onResize).toBeUndefined();
    act(() => {
      store.run(resize, { id: 'a', box: { x: 0, y: 0, w: 300, h: 40 } });
    });
    expect(width(store)).toBe(300);
  });
});
