import { describe, expect, it } from 'vitest';

import { docTree } from '../model/tree-doc';
import type { DiagramDoc, Id } from '../model/types';
import { collectElements, duplicate, paste } from './insert';
import { doc, pure } from './test-commands';

// Copies of elements whose place a rule reads from an order: a topic of a
// mind map, a node of a tree, a lifeline, a message and a stack member.
// Each copy lands beside what it was copied from, in the same diagram.

/** A mind map region on a free canvas: root with a (a1, a2) and b. */
const MAP = doc({
  nodes: [
    { id: 'free', label: 'Free', x: 0, y: 0 },
    { id: 'root', label: 'Root', group: 'map' },
    { id: 'a', label: 'A', group: 'map' },
    { id: 'a1', label: 'A1', group: 'map' },
    { id: 'a2', label: 'A2', group: 'map' },
    { id: 'b', label: 'B', group: 'map' },
  ],
  edges: [
    { id: 'ra', from: 'root', to: 'a', toHead: 'none' },
    { id: 'aa1', from: 'a', to: 'a1', toHead: 'none' },
    { id: 'aa2', from: 'a', to: 'a2', toHead: 'none' },
    { id: 'rb', from: 'root', to: 'b', toHead: 'none' },
  ],
  groups: [{ id: 'map', frame: false, layout: { name: 'radial' } }],
});

function kids(d: DiagramDoc, id: Id): readonly Id[] {
  return docTree(d).children.get(id) ?? [];
}

function nodeOf(d: DiagramDoc, id: Id) {
  return d.nodes.find(n => n.id === id);
}

describe('a copy in a mind map', () => {
  it('of a topic is its next sibling, in the map, and selected', () => {
    const r = pure(MAP, duplicate, { ids: ['a1'] });
    expect(kids(r.doc, 'a')).toEqual(['a1', 'n1', 'a2']);
    expect(nodeOf(r.doc, 'n1')).toMatchObject({ label: 'A1', group: 'map' });
    expect(r.select).toEqual(['n1']);
    // Its line is like the line it was copied from.
    expect(r.doc.edges.find(e => e.to === 'n1')).toMatchObject({
      from: 'a',
      toHead: 'none',
    });
  });

  it('of a branch brings what hangs under it and selects its top', () => {
    const r = pure(MAP, duplicate, { ids: ['a'] });
    expect(kids(r.doc, 'root')).toEqual(['a', 'n1', 'b']);
    expect(kids(r.doc, 'n1')).toEqual(['n2', 'n3']);
    expect(['n1', 'n2', 'n3'].map(id => nodeOf(r.doc, id)?.label)).toEqual([
      'A',
      'A1',
      'A2',
    ]);
    expect(r.select).toEqual(['n1']);
  });

  it('of the root is a child of the root', () => {
    const r = pure(MAP, duplicate, { ids: ['root'] });
    expect(kids(r.doc, 'root')).toEqual(['a', 'b', 'n1']);
    expect(nodeOf(r.doc, 'n1')).toMatchObject({ label: 'Root', group: 'map' });
    expect(docTree(r.doc).roots).toEqual(['free', 'root']);
    expect(r.select).toEqual(['n1']);
  });

  it('pasted from a copy hangs where it was copied from', () => {
    const elements = collectElements(MAP, ['a1']);
    expect(elements.edges.map(e => e.id)).toEqual(['aa1']);
    const r = pure(MAP, paste, { elements });
    expect(kids(r.doc, 'a')).toEqual(['a1', 'n1', 'a2']);
    expect(r.select).toEqual(['n1']);
  });

  it('pasted where its parent is gone stands alone', () => {
    const elements = collectElements(MAP, ['a1']);
    const r = pure(doc({}), paste, { elements });
    expect(r.doc.nodes.map(n => n.id)).toEqual(['n1']);
    expect(r.doc.edges).toEqual([]);
  });
});

describe('a copy in a tree', () => {
  const ORG = doc({
    kind: 'org',
    nodes: [
      { id: 'ceo', label: 'CEO', x: 200, y: 0 },
      { id: 'cto', label: 'CTO', x: 0, y: 100 },
      { id: 'dev', label: 'Dev', x: 0, y: 200 },
      { id: 'cfo', label: 'CFO', x: 400, y: 100 },
    ],
    edges: [
      { id: 'l1', from: 'ceo', to: 'cto' },
      { id: 'l2', from: 'cto', to: 'dev' },
      { id: 'l3', from: 'ceo', to: 'cfo' },
    ],
  });

  it('reports to the same parent, beside its source, with its own reports', () => {
    const r = pure(ORG, duplicate, { ids: ['cto'] });
    expect(kids(r.doc, 'ceo')).toEqual(['cto', 'n1', 'cfo']);
    expect(kids(r.doc, 'n1')).toEqual(['n2']);
    expect(nodeOf(r.doc, 'n1')).toMatchObject({ x: 28, y: 128 });
    expect(r.select).toEqual(['n1']);
  });
});

describe('a copy in a sequence diagram', () => {
  const SEQ = doc({
    nodes: [
      { id: 'p', label: 'P', shape: 'lifeline', group: 'seq' },
      { id: 'q', label: 'Q', shape: 'lifeline', group: 'seq' },
      { id: 'r', label: 'R', shape: 'lifeline', group: 'seq' },
    ],
    edges: [
      { id: 'm1', from: 'p', to: 'q', variant: 'message', label: 'one' },
      { id: 'm2', from: 'q', to: 'r', variant: 'message', label: 'two' },
    ],
    groups: [{ id: 'seq', frame: false, layout: { name: 'sequence' } }],
  });

  it('of a lifeline is the next lifeline', () => {
    const r = pure(SEQ, duplicate, { ids: ['p'] });
    expect(r.doc.nodes.map(n => n.id)).toEqual(['p', 'n1', 'q', 'r']);
    expect(nodeOf(r.doc, 'n1')).toMatchObject({ group: 'seq' });
  });

  it('of a message is the next message', () => {
    const r = pure(SEQ, duplicate, { ids: ['m1'] });
    expect(r.doc.edges.map(e => e.id)).toEqual(['m1', 'e1', 'm2']);
    expect(r.select).toEqual(['e1']);
  });
});

describe('a copy in a stack', () => {
  it('of a member is the next member', () => {
    const board = doc({
      nodes: [
        { id: 'c1', label: 'One', group: 'col' },
        { id: 'c2', label: 'Two', group: 'col' },
      ],
      groups: [{ id: 'col', label: 'To do', layout: { name: 'stack' } }],
    });
    const r = pure(board, duplicate, { ids: ['c1'] });
    expect(r.doc.nodes.map(n => n.id)).toEqual(['c1', 'n1', 'c2']);
    expect(nodeOf(r.doc, 'n1')).toMatchObject({ group: 'col' });
  });
});
