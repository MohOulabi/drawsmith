// @vitest-environment happy-dom

import type { IconGlyph, IconSet } from '@drawsmith/core';
import { combineIcons } from '@drawsmith/core/svg';
import { BUILTIN_ICONS, builtinIconSet } from '@drawsmith/icons/all';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { doc, withStore } from './test-root';
import { useIcons } from './use-icons';
import { MIXED } from './use-style';

afterEach(cleanup);

function glyph(d: string): IconGlyph {
  return { viewBox: [0, 0, 24, 24], paths: [{ d, paint: 'stroke' }] };
}

function set(glyphs: Record<string, IconGlyph>): IconSet {
  return { has: n => n in glyphs, get: n => glyphs[n] };
}

const SERVER = glyph('M2 2h20v8H2z');
const OTHER_SERVER = glyph('M4 4h16v8H4z');
const CLOUD = glyph('M6 18h12');

const ICONS: IconSet = combineIcons([
  {
    ...set({ server: SERVER, database: glyph('M4 6h16') }),
    label: 'Basic',
    names: () => ['server', 'database'],
  },
  // A host set that lists its own names and has no label.
  Object.assign(set({ cloud: CLOUD, server: OTHER_SERVER }), {
    names: () => ['cloud', 'server'],
  }),
  set({}),
]);

const D = doc({
  nodes: [{ id: 'a', icon: 'server' }, { id: 'b' }, { id: 'c', icon: 'cloud' }],
});

function setup(selection: string[]) {
  const { store, wrapper } = withStore(D, { icons: ICONS });
  store.select(selection);
  const { result } = renderHook(() => useIcons(), { wrapper });
  return { store, result };
}

describe('useIcons', () => {
  it('lists the sets with their names', () => {
    const { result } = setup([]);
    expect(result.current.sets.map(s => [s.label, s.names])).toEqual([
      ['Basic', ['server', 'database']],
      [undefined, ['cloud', 'server']],
      [undefined, []],
    ]);
  });

  it('lists one set that was not combined as itself', () => {
    const one = set({ server: SERVER });
    const { wrapper } = withStore(D, { icons: one });
    const { result } = renderHook(() => useIcons(), { wrapper });
    expect(result.current.sets.map(s => s.set)).toEqual([one]);
    expect(result.current.combined).toBe(one);
  });

  it('lists the built-in set with its label and every name', () => {
    const names = BUILTIN_ICONS.map(i => i.name);
    const alone = withStore(D, { icons: builtinIconSet });
    const one = renderHook(() => useIcons(), { wrapper: alone.wrapper });
    expect(one.result.current.sets.map(s => [s.label, s.names])).toEqual([
      ['Built-in', names],
    ]);
    const both = withStore(D, {
      icons: combineIcons([set({ mine: CLOUD }), builtinIconSet]),
    });
    const two = renderHook(() => useIcons(), { wrapper: both.wrapper });
    expect(two.result.current.sets.map(s => [s.label, s.names])).toEqual([
      [undefined, []],
      ['Built-in', names],
    ]);
  });

  it('finds a glyph in the first set that has it', () => {
    const { result } = setup([]);
    expect(result.current.glyph('server')).toBe(SERVER);
    expect(result.current.glyph('cloud')).toBe(CLOUD);
    expect(result.current.glyph('nope')).toBeUndefined();
    expect(result.current.combined.has('cloud')).toBe(true);
    expect(result.current.combined.has('nope')).toBe(false);
  });

  it('gives the selected nodes icon: a name, null or MIXED', () => {
    expect(setup([]).result.current.current).toBeUndefined();
    cleanup();
    expect(setup(['a']).result.current.current).toBe('server');
    cleanup();
    expect(setup(['b']).result.current.current).toBeNull();
    cleanup();
    expect(setup(['a', 'c']).result.current.current).toBe(MIXED);
  });

  it('sets and clears the selected nodes icon', () => {
    const { result, store } = setup(['a', 'b']);
    act(() => {
      result.current.setIcon('database');
    });
    expect(result.current.current).toBe('database');
    expect(store.getState().doc.nodes.map(n => n.icon)).toEqual([
      'database',
      'database',
      'cloud',
    ]);
    act(() => {
      result.current.setIcon(null);
    });
    expect(result.current.current).toBeNull();
    expect(store.getState().doc.nodes[0]).toEqual({ id: 'a' });
  });

  it('has no sets when EditorRoot was given none', () => {
    const { wrapper } = withStore(D);
    const { result } = renderHook(() => useIcons(), { wrapper });
    expect(result.current.sets).toEqual([]);
    expect(result.current.glyph('server')).toBeUndefined();
  });

  it('keeps a glyph in the document and draws it on the selection', () => {
    const { result, store } = setup(['a', 'b']);
    expect(result.current.document.names).toEqual([]);
    const icon = {
      viewBox: [0, 0, 24, 24] as [number, number, number, number],
      paths: [{ d: 'M2 2h20v20H2z', paint: 'fill' as const, color: '#f00' }],
    };
    act(() => {
      result.current.addIcon(icon);
    });
    const [kept] = store.getState().doc.icons ?? [];
    expect(kept).toMatchObject(icon);
    const name = `doc:${kept?.id}`;
    expect(result.current.current).toBe(name);
    expect(result.current.document.names).toEqual([name]);
    expect(result.current.document.label).toBeUndefined();
    // Drawn in the node's colour, so the glyph offered carries none.
    expect(result.current.glyph(name)?.paths).toEqual([
      { d: 'M2 2h20v20H2z', paint: 'fill' },
    ]);
    expect(store.getState().history.undo).toHaveLength(1);
    act(() => {
      result.current.addIcon({ ...icon, colors: 'keep' });
    });
    expect(store.getState().doc.icons).toHaveLength(1);
    expect(
      result.current.glyph(result.current.document.names[0] ?? '')?.paths
    ).toEqual(icon.paths);
    // A document's own icon wins over a set's of the same name.
    expect(result.current.glyph('server')).toBe(SERVER);
  });
});
