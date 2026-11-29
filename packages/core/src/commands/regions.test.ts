import { describe, expect, it } from 'vitest';
import { asRegion } from '../model/as-region';
import type { DiagramDoc } from '../model/types';
import { createDiagramStore } from '../store';
import {
  collectElements,
  deleteElements,
  duplicate,
  paste,
  setDirection,
  setHidden,
  setStack,
} from './index';
import { doc, pure } from './test-commands';

/* A mind map made one region on a free canvas, as an editor makes it. */
const MAP: DiagramDoc = asRegion(
  doc({
    kind: 'mindmap',
    nodes: [
      { id: 'r', label: 'Root' },
      { id: 'a', label: 'A' },
    ],
    edges: [{ id: 'ra', from: 'r', to: 'a' }],
  })
);

describe('commands on a region', () => {
  it('never makes a region a stack', () => {
    const region = MAP.groups?.[0]?.id as string;
    const out = pure(MAP, setStack, { ids: [region], axis: 'down' });
    expect(out.ops).toEqual([]);
  });

  it('names a pasted region as every region is named', () => {
    const elements = collectElements(MAP, ['region:1']);
    const out = pure(MAP, paste, { elements });
    const ids = (out.doc.groups ?? []).map(g => g.id);
    expect(ids).toEqual(['region:1', 'region:2']);
    const copied = out.doc.nodes.filter(n => n.group === 'region:2');
    expect(copied).toHaveLength(2);
    const again = pure(out.doc, duplicate, { ids: ['region:2'] });
    expect((again.doc.groups ?? []).map(g => g.id)).toContain('region:3');
  });

  it('keeps the id of a region pasted where it is free', () => {
    const elements = collectElements(MAP, ['region:1']);
    const out = pure(doc({}), paste, { elements, keepIds: true });
    expect(out.doc.groups?.[0]?.id).toBe('region:1');
  });

  it('names a stack pasted as any group is named', () => {
    const board = doc({
      groups: [{ id: 'col', layout: { name: 'stack' } }],
      nodes: [{ id: 'c', group: 'col' }],
    });
    const out = pure(board, paste, {
      elements: collectElements(board, ['col']),
    });
    expect((out.doc.groups ?? []).some(g => g.id.startsWith('region:'))).toBe(
      false
    );
  });

  it("sets the diagram's direction, not a stack's, with a column selected", () => {
    const board = doc({
      groups: [{ id: 'col', layout: { name: 'stack' } }],
      nodes: [{ id: 'c', group: 'col' }],
    });
    for (const selection of [['col'], ['c']]) {
      const out = pure(board, setDirection, { direction: 'LR' }, { selection });
      expect(out.doc.direction).toBe('LR');
      expect(out.doc.groups?.[0]?.layout).toEqual({ name: 'stack' });
    }
  });

  it('goes with its last member, in the same step, where a plain group stays', () => {
    const region = MAP.groups?.[0]?.id ?? '';
    const store = createDiagramStore({ doc: MAP });
    store.run(deleteElements, { ids: ['a'] });
    expect(store.getState().doc.groups?.length).toBe(1);
    const before = store.getState().history.undo.length;
    store.run(deleteElements, { ids: ['r'] });
    expect(store.getState().doc.groups ?? []).toEqual([]);
    expect(store.getState().history.undo.length).toBe(before + 1);
    store.undo();
    expect(store.getState().doc.groups?.[0]?.id).toBe(region);
    const plain = createDiagramStore({
      doc: doc({
        groups: [{ id: 'g', frame: false }],
        nodes: [{ id: 'n', label: 'N', x: 0, y: 0, group: 'g' }],
        edges: [],
      }),
    });
    plain.run(deleteElements, { ids: ['n'] });
    expect(plain.getState().doc.groups?.map(g => g.id)).toEqual(['g']);
  });

  it('hides everything it holds with it, and shows it again, as one step', () => {
    const region = MAP.groups?.[0]?.id ?? '';
    const store = createDiagramStore({ doc: MAP });
    store.run(setHidden, { ids: [region], hidden: true });
    const hidden = store.getState().doc;
    expect(hidden.groups?.[0]?.hidden).toBe(true);
    expect(hidden.nodes.every(n => n.hidden === true)).toBe(true);
    expect(hidden.edges.every(e => e.hidden === true)).toBe(true);
    expect(store.getState().history.undo.length).toBe(1);
    store.run(setHidden, { ids: [region] });
    expect(store.getState().doc).toEqual(MAP);
    store.undo();
    store.undo();
    expect(store.getState().doc).toEqual(MAP);
  });
});
