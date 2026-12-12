// @vitest-environment happy-dom
import {
  type DiagramDoc,
  type DiagramNode,
  defineKind,
  PALETTE_KEYS,
} from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import { createTheme, DEFAULT_THEME } from '@drawsmith/core/theme';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { doc, withStore } from './test-root';
import { MIXED, selectStyle, useStyle, useStyleDefaults } from './use-style';

afterEach(cleanup);

const D = doc({
  nodes: [
    { id: 'a', style: { fill: 'teal', color: 'rose' } },
    { id: 'b', style: { fill: 'teal' } },
    { id: 'c', style: { fill: 'amber' }, locked: true },
    { id: 'd', group: 'g', style: { fill: 'teal', textColor: 'slate' } },
    { id: 'l', shape: 'lifeline' },
    { id: 'bar', lifeline: 'l', messageRange: { from: 0, to: 0 } },
    { id: 'frag', shape: 'fragment', messageRange: { from: 0, to: 0 } },
    { id: 'm', group: 'u', shape: 'circle', style: { fill: 'teal' } },
    { id: 'n', group: 'u', style: { fill: 'teal' }, locked: true },
  ],
  edges: [
    { id: 'e', from: 'a', to: 'b', toHead: 'none', style: { color: 'rose' } },
  ],
  groups: [
    { id: 'g', style: { fill: 'teal' } },
    { id: 'u', frame: false },
  ],
});

function setup(selection: string[] = []) {
  const { store, wrapper } = withStore(D);
  store.select(selection);
  const { result } = renderHook(() => useStyle(), { wrapper });
  return { store, result };
}

describe('useStyle', () => {
  it('reports nothing with nothing selected, and the palette', () => {
    const { result } = setup();
    expect(result.current.values).toEqual({});
    expect(result.current.count).toBe(0);
    expect(result.current.palette).toEqual(PALETTE_KEYS);
  });

  it('gives a shared value, null for unset, and MIXED where they differ', () => {
    const { result } = setup(['a', 'b']);
    expect(result.current.count).toBe(2);
    expect(result.current.values.fill).toBe('teal');
    expect(result.current.values.color).toBe(MIXED);
    expect(result.current.values.textColor).toBeNull();
    expect(result.current.values.icon).toBeNull();
    // Edge fields do not apply to nodes.
    expect('toHead' in result.current.values).toBe(false);
  });

  it('reads a frame as itself, with only the fields a frame has', () => {
    const { result } = setup(['g', 'c']);
    // The frame alone; `c` is locked, so a change leaves it.
    expect(result.current.count).toBe(1);
    expect(result.current.values.fill).toBe('teal');
    expect(result.current.values.textColor).toBeNull();
    expect('shape' in result.current.values).toBe(false);
  });

  it('reads an undrawn group as what it holds, as styleSelection reaches it', () => {
    const { result, store } = setup(['u']);
    // `n` is locked, so a change leaves it.
    expect(result.current.count).toBe(1);
    expect(result.current.values.shape).toBe('circle');
    expect(result.current.values.fill).toBe('teal');
    act(() => {
      result.current.setStyle({ fill: 'rose' });
    });
    const fills = store
      .getState()
      .doc.nodes.filter(n => n.group === 'u')
      .map(n => [n.id, n.style?.fill]);
    expect(fills).toEqual([
      ['m', 'rose'],
      ['n', 'teal'],
    ]);
    expect(store.getState().doc.groups?.[1]).toEqual({ id: 'u', frame: false });
  });

  it('mixes the fields nodes and edges share, and keeps the others', () => {
    const { result } = setup(['a', 'e']);
    expect(result.current.values.color).toBe('rose');
    expect(result.current.values.fill).toBe('teal');
    expect(result.current.values.toHead).toBe('none');
    expect(result.current.values.dash).toBeNull();
    expect(result.current.values.shape).toBeNull();
  });

  it('reports how a dash is broken, mixed where the selection differs', () => {
    const { store, result } = setup(['a', 'e']);
    expect(result.current.values.dashStyle).toBeNull();
    act(() => {
      result.current.setStyle({ dash: true, dashStyle: 'dotted' });
    });
    expect(result.current.values.dashStyle).toBe('dotted');
    const after = store.getState().doc;
    expect(after.nodes.find(n => n.id === 'a')?.style?.dashStyle).toBe(
      'dotted'
    );
    expect(after.edges[0]?.dashStyle).toBe('dotted');
    act(() => {
      store.select(['a', 'b']);
    });
    expect(result.current.values.dashStyle).toBe(MIXED);
  });

  it('shows no shape for a lifeline, which keeps its own', () => {
    const { result } = setup(['l']);
    expect('shape' in result.current.values).toBe(false);
    expect(result.current.values.icon).toBeNull();
  });

  it('shows no shape for a bar or a fragment, which keep theirs too', () => {
    expect('shape' in setup(['bar']).result.current.values).toBe(false);
    cleanup();
    expect('shape' in setup(['frag']).result.current.values).toBe(false);
  });

  it('sets a patch on the selection as one undo step', () => {
    const { result, store } = setup(['a', 'b']);
    act(() => {
      result.current.setStyle({ color: 'indigo', textColor: '#ff0000' });
    });
    expect(result.current.values.color).toBe('indigo');
    expect(result.current.values.textColor).toBe('#ff0000');
    act(() => {
      result.current.setStyle({ fill: null });
    });
    expect(result.current.values.fill).toBeNull();
    act(() => {
      store.undo();
      store.undo();
    });
    expect(result.current.values.color).toBe(MIXED);
    expect(result.current.values.fill).toBe('teal');
  });

  it('keeps its value when an unrelated element changes', () => {
    const { result, store } = setup(['a']);
    const before = result.current;
    act(() => {
      store.apply([{ op: 'update', id: 'b', set: { label: 'x' } }]);
    });
    expect(result.current).toBe(before);
  });

  it("folds a change into the step before it with the store's run options", () => {
    const { result, store } = setup(['a']);
    act(() => {
      result.current.setStyle({ fontSize: 16 });
    });
    for (const size of [17, 18]) {
      const version = store.getState().version;
      act(() => {
        result.current.setStyle(
          { fontSize: size },
          { merge: true, ifVersion: version }
        );
      });
    }
    expect(result.current.values.fontSize).toBe(18);
    act(() => {
      store.undo();
    });
    expect(result.current.values.fontSize).toBeNull();
  });
});

describe('useStyle on a shadow', () => {
  it('reads and sets it on nodes and frames, and has none for an edge', () => {
    const { result, store } = setup(['a', 'g']);
    expect(result.current.values.shadow).toBeNull();
    act(() => {
      result.current.setStyle({ shadow: 'high' });
    });
    expect(result.current.values.shadow).toBe('high');
    const after = store.getState().doc;
    expect(after.nodes[0]?.style?.shadow).toBe('high');
    expect(after.groups?.[0]?.style?.shadow).toBe('high');
    act(() => store.select(['a', 'b']));
    expect(result.current.values.shadow).toBe(MIXED);
    act(() => store.select(['e']));
    expect('shadow' in result.current.values).toBe(false);
    // With an edge beside a node it is still the node's to set.
    act(() => store.select(['a', 'e']));
    act(() => {
      result.current.setStyle({ shadow: null });
    });
    expect(store.getState().doc.nodes[0]?.style?.shadow).toBeUndefined();
    expect(store.getState().doc.edges[0]?.style).toEqual({ color: 'rose' });
  });
});

describe('useStyle on where a label sits and on a link', () => {
  it('reads alignment as style, mixed where nodes differ, and sets it as one step', () => {
    const { store, wrapper } = withStore(
      doc({
        nodes: [
          { id: 'a', style: { align: 'left' }, link: 'https://example.com' },
          { id: 'b' },
        ],
        edges: [{ id: 'e', from: 'a', to: 'b' }],
      })
    );
    store.select(['a', 'b', 'e']);
    const { result } = renderHook(() => useStyle(), { wrapper });
    expect(result.current.values.align).toBe(MIXED);
    expect(result.current.values.valign).toBeNull();
    expect(result.current.values.link).toBe(MIXED);
    act(() => {
      result.current.setStyle({ align: 'right', valign: 'bottom' });
    });
    expect(result.current.values.align).toBe('right');
    expect(result.current.values.valign).toBe('bottom');
    expect(store.getState().doc.edges[0]).toEqual({
      id: 'e',
      from: 'a',
      to: 'b',
    });
    act(() => {
      result.current.setStyle({ link: '/docs' });
    });
    expect(result.current.values.link).toBe('/docs');
    const version = store.getState().version;
    act(() => {
      result.current.setStyle(
        { link: null },
        { merge: true, ifVersion: version }
      );
    });
    act(() => {
      store.undo();
    });
    expect(result.current.values.link).toBe(MIXED);
    expect(result.current.values.align).toBe('right');
    act(() => {
      store.undo();
    });
    expect(result.current.values.align).toBe(MIXED);
  });
});

describe('useStyle palette names', () => {
  it('names each palette key by the theme, else by the key', () => {
    const plain = renderHook(() => useStyle(), {
      wrapper: withStore(D).wrapper,
    });
    expect(plain.result.current.paletteNames.rose).toBe('rose');
    const theme = createTheme({ paletteNames: { rose: 'Madder' } });
    const named = renderHook(() => useStyle(), {
      wrapper: withStore(D, { theme }).wrapper,
    });
    expect(named.result.current.paletteNames).toMatchObject({
      rose: 'Madder',
      teal: 'teal',
    });
    expect(Object.keys(named.result.current.paletteNames)).toEqual([
      ...PALETTE_KEYS,
    ]);
  });
});

describe('useStyle shadows', () => {
  it("names the theme's shadows in its order, the same list while the theme stays", () => {
    const plain = renderHook(() => useStyle(), {
      wrapper: withStore(D).wrapper,
    });
    expect(plain.result.current.shadows).toEqual(['low', 'high']);
    const before = plain.result.current.shadows;
    plain.rerender();
    expect(plain.result.current.shadows).toBe(before);
    const theme = createTheme({
      shadows: { glow: { x: 0, y: 0, blur: 12 } },
      light: { shadows: { glow: '#3f6e9455' } },
    });
    const own = renderHook(() => useStyle(), {
      wrapper: withStore(D, { theme }).wrapper,
    });
    expect(own.result.current.shadows).toEqual(['low', 'high', 'glow']);
  });
});

describe('useStyleDefaults', () => {
  function defaults(selection: string[], d = D) {
    const { store, wrapper } = withStore(d);
    store.select(selection);
    const { result } = renderHook(() => useStyleDefaults(), { wrapper });
    return { result, store };
  }

  it('gives nothing with nothing selected', () => {
    expect(defaults([]).result.current).toEqual({});
  });

  it("gives the theme's numbers for one kind, without a node's radius", () => {
    const node = DEFAULT_THEME.node;
    expect(defaults(['a']).result.current).toEqual({
      font: 'sans',
      fontSize: node.fontSize,
      fontWeight: node.fontWeight,
      strokeWidth: node.strokeWidth,
      iconSize: node.iconSize,
    });
    expect(defaults(['e']).result.current.fontSize).toBe(
      DEFAULT_THEME.edge.fontSize
    );
    const frame = DEFAULT_THEME.frame;
    const g = doc({ groups: [{ id: 'g', label: 'G' }] });
    expect(defaults(['g'], g).result.current).toMatchObject({
      fontSize: frame.fontSize,
      radius: frame.radius,
    });
  });

  it('leaves out what kinds selected together do not share', () => {
    const { result } = defaults(['a', 'e']);
    expect(result.current.fontSize).toBeUndefined();
    expect(result.current.font).toBe('sans');
    expect(result.current.strokeWidth).toBe(DEFAULT_THEME.node.strokeWidth);
  });

  it("reads a class box by its title's role", () => {
    const d = doc({ nodes: [{ id: 'k', label: 'K', compartments: [['x']] }] });
    expect(defaults(['k'], d).result.current.fontSize).toBe(
      DEFAULT_THEME.compartment.title.fontSize
    );
  });

  it('re-renders only when the kinds selected change', () => {
    const { result, store } = defaults(['a']);
    const before = result.current;
    act(() => store.select(['b']));
    expect(result.current).toBe(before);
    act(() => store.select(['e']));
    expect(result.current).not.toBe(before);
  });
});

describe('the arrowheads of a mind map line', () => {
  it('are not offered, since a mind map draws none', () => {
    const map = doc({
      kind: 'mindmap',
      nodes: [{ id: 'r' }, { id: 'c' }],
      edges: [{ id: 'rc', from: 'r', to: 'c' }],
    });
    const { store, wrapper } = withStore(map);
    const { result } = renderHook(() => useStyle(), { wrapper });
    act(() => store.select(['rc']));
    expect('fromHead' in result.current.values).toBe(false);
    expect('toHead' in result.current.values).toBe(false);
    // The same line in a flowchart has them.
    act(() => store.load({ ...map, kind: 'flowchart' }));
    act(() => store.select(['rc']));
    expect('toHead' in result.current.values).toBe(true);
  });
});

describe('useStyle in a kind whose look gives the shape', () => {
  const looked = (reshape?: boolean) =>
    defineKind({
      name: 'custom:looked',
      look: (node: DiagramNode) =>
        node.id === 'a' ? { shape: 'diamond' } : undefined,
      ...(reshape === undefined ? {} : { editing: { reshape } }),
    });
  const sample: DiagramDoc = {
    version: 1,
    kind: 'custom:looked',
    nodes: [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
    ],
    edges: [],
  };
  const values = (ids: string[], reshape?: boolean) => {
    const store = createDiagramStore({ doc: sample, kinds: [looked(reshape)] });
    store.select(ids);
    return selectStyle(store.getState()).values;
  };

  it('shows no shape where the look gives one, and keeps it elsewhere', () => {
    expect('shape' in values(['a'])).toBe(false);
    expect('shape' in values(['b'])).toBe(true);
    expect('shape' in values(['a', 'b'])).toBe(true);
  });

  it('shows it where the kind says the shape may be chosen', () => {
    expect('shape' in values(['a'], true)).toBe(true);
  });
});
