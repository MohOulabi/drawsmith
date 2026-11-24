// @vitest-environment happy-dom

import type { DiagramDoc } from '@drawsmith/core';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { doc, withStore } from './test-root';
import { useCommand, useCommands } from './use-command';

afterEach(cleanup);

/* x a backdrop, a and b ordinary nodes, at the top. */
const D: DiagramDoc = doc({
  nodes: [{ id: 'x', backdrop: true }, { id: 'a' }, { id: 'b' }],
});

const NAMES = ['sendBackward', 'sendToBack', 'bringForward', 'bringToFront'];

describe('the arrange commands at the lines', () => {
  it('say when their next run crosses, in the label, and both wordings are known', () => {
    const { store, wrapper } = withStore(D);
    const { result } = renderHook(() => NAMES.map(n => useCommand(n)), {
      wrapper,
    });
    act(() => store.select(['a']));
    const [back, toBack, forward, toFront] = result.current;
    expect(back).toMatchObject({
      label: 'Send behind lines',
      crossing: 'behind',
      enabled: true,
    });
    expect(toBack?.label).toBe('Send behind lines');
    expect(forward).toMatchObject({
      label: 'Bring forward one step',
      crossing: undefined,
    });
    expect(toFront?.label).toBe('Bring all the way to front');
    expect(back?.searchLabels).toEqual([
      'Send backward one step',
      'Send behind lines',
    ]);
    act(() => store.select(['x']));
    expect(result.current[0]).toMatchObject({
      label: 'Send backward one step',
      enabled: false,
    });
    expect(result.current[2]).toMatchObject({
      label: 'Bring in front of lines',
      crossing: 'front',
    });
  });

  it('are enabled exactly when a run changes the document, in every state', () => {
    const { store, wrapper } = withStore(D);
    const { result } = renderHook(() => useCommands(), { wrapper });
    for (const sel of [[], ['x'], ['a'], ['b'], ['a', 'b'], ['x', 'b']]) {
      act(() => store.select(sel));
      for (const name of NAMES) {
        const v = result.current.find(c => c.name === name);
        const before = store.getState().version;
        let changed = false;
        act(() => {
          const r = v?.run();
          changed = r?.ok === true && r.changed;
        });
        expect([sel.join(), name, v?.enabled]).toEqual([
          sel.join(),
          name,
          changed,
        ]);
        if (store.getState().version !== before) act(() => store.undo());
      }
    }
  });
});
