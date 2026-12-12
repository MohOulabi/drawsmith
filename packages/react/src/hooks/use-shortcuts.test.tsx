// @vitest-environment happy-dom

import type { KeyBinding } from '@drawsmith/dom/edit';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { doc, row, withStore } from './test-root';
import { useShortcuts } from './use-shortcuts';

afterEach(cleanup);

const MAP = doc({
  kind: 'mindmap',
  nodes: [
    { id: 'root', label: 'Plan' },
    { id: 'one', label: 'One' },
  ],
  edges: [{ id: 'l', from: 'root', to: 'one' }],
});

describe('useShortcuts', () => {
  it('gives the keys in force, named and written for the platform', () => {
    const { wrapper } = withStore(row(2), {
      platform: 'other',
      labels: { actions: { undo: 'Take back' } },
    });
    const { result } = renderHook(() => useShortcuts(), { wrapper });
    const undo = result.current.find(s => s.name === 'undo');
    expect(undo?.label).toBe('Take back');
    expect(undo?.chords[0]?.label).toBe('Ctrl+Z');
    expect(undo?.chords[0]?.caps.map(c => c.key)).toEqual(['Control', 'Z']);
    expect(result.current.some(s => s.group === 'kind')).toBe(false);
  });

  it('follows the host’s keys and words for a binding', () => {
    const word = (b: KeyBinding) =>
      'command' in b && b.command === 'duplicate' ? 'Copy it' : undefined;
    const { wrapper } = withStore(row(2), {
      platform: 'apple',
      bindings: defaults => [
        ...defaults,
        { keys: 'Shift+D', command: 'duplicate' },
      ],
    });
    const { result } = renderHook(() => useShortcuts(word), { wrapper });
    const copy = result.current.find(s => s.label === 'Copy it');
    expect(copy?.chords.map(c => c.keys)).toEqual(['Mod+D', 'Shift+D']);
  });

  it('marks a kind’s keys as applying where the selection is', () => {
    const { wrapper, store } = withStore(MAP, { platform: 'apple' });
    const { result } = renderHook(() => useShortcuts(), { wrapper });
    const child = () => result.current.find(s => s.name === 'addChild');
    expect(child()?.kind).toBe('mindmap');
    expect(child()?.applies).toBe(true);
    const before = result.current;
    // An edit that leaves the selection's place gives the same list.
    act(() => {
      store.select(['one']);
    });
    expect(result.current).toBe(before);
  });
});
