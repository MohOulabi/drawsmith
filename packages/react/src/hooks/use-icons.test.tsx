// @vitest-environment happy-dom
import {
  combineIcons,
  type IconGlyph,
  type IconSet,
} from '@drawsmith/core/svg';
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
});
