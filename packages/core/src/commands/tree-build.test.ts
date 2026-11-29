import { describe, expect, it } from 'vitest';

import { docTree } from '../model/tree-doc';
import type { DiagramDoc, DiagramNode, Id } from '../model/types';
import { addConnectedNode } from './add-connected';
import { deleteElements } from './elements';
import { doc, pure, undoable } from './test-commands';
import { addSibling, moveSibling } from './tree';

const BOX = { w: 138, h: 56 };

/** A user journey placed as the tree layout places one: three stages
 *  202 apart, each over one touchpoint card 100 below it. */
function journey(rtl = false): DiagramDoc {
  const x = (c: number) => (rtl ? (2 - c) * 202 : c * 202);
  return doc({
    kind: 'free',
    layout: 'tree',
    nodes: [0, 1, 2].flatMap(c => [
      {
        id: `section:${c}`,
        label: `Stage ${c + 1}`,
        shape: 'stadium',
        x: x(c),
        y: 0,
        ...BOX,
      },
      {
        id: `task:${c}`,
        label: `Touchpoint\n${c + 2}/5\nUser`,
        shape: 'rect',
        style: { color: 'teal' },
        x: x(c),
        y: 100,
        ...BOX,
      },
    ]),
    edges: [0, 1, 2].map(c => ({
      id: `link:task:${c}`,
      from: `section:${c}`,
      to: `task:${c}`,
      toHead: 'none',
    })),
  });
}

/** A timeline: a title, then two periods, each with two events chained
 *  one under another on dashed lines with no heads. */
const TIMELINE = doc({
  kind: 'free',
  layout: 'tree',
  nodes: [
    { id: 'title', label: 'Timeline', shape: 'text', x: -202, y: 0, ...BOX },
    ...[0, 1].flatMap(p => [
      {
        id: `period:${p}`,
        label: 'Period',
        shape: 'rect',
        x: p * 202,
        y: 0,
        ...BOX,
      },
      ...[0, 1].map(k => ({
        id: `event:${p * 2 + k}`,
        label: 'Event',
        shape: 'round',
        style: { color: 'teal' },
        x: p * 202,
        y: (k + 1) * 100,
        ...BOX,
      })),
    ]),
  ],
  edges: [0, 1].flatMap(p => [
    {
      id: `l${p}a`,
      from: `period:${p}`,
      to: `event:${p * 2}`,
      toHead: 'none',
      dash: true,
    },
    {
      id: `l${p}b`,
      from: `event:${p * 2}`,
      to: `event:${p * 2 + 1}`,
      toHead: 'none',
      dash: true,
    },
  ]),
});

/** An org chart from the top: a lead over two managers, one with two
 *  reports. */
const ORG = doc({
  kind: 'org',
  direction: 'TB',
  nodes: [
    { id: 'lead', label: 'Lead', x: 100, y: 0, ...BOX },
    { id: 'm1', label: 'Manager', x: 0, y: 100, ...BOX },
    { id: 'm2', label: 'Manager', x: 200, y: 100, ...BOX },
    { id: 'r1', label: 'Member', x: -100, y: 200, ...BOX },
    { id: 'r2', label: 'Member', x: 100, y: 200, ...BOX },
  ],
  edges: [
    { id: 'e1', from: 'lead', to: 'm1', toHead: 'none' },
    { id: 'e2', from: 'lead', to: 'm2', toHead: 'none' },
    { id: 'e3', from: 'm1', to: 'r1', toHead: 'none' },
    { id: 'e4', from: 'm1', to: 'r2', toHead: 'none' },
  ],
});

function node(d: DiagramDoc, id: string): DiagramNode {
  return d.nodes.find(n => n.id === id) as DiagramNode;
}

function kids(d: DiagramDoc): Record<Id, readonly Id[]> {
  return Object.fromEntries(docTree(d).children);
}

describe('a new stage of a user journey', () => {
  it('Add sibling on a stage adds a stage after it with its touchpoint and feeling', () => {
    const r = pure(journey(), addSibling, { id: 'section:0' });
    const tree = docTree(r.doc);
    expect(tree.roots).toEqual(['section:0', 'n1', 'section:1', 'section:2']);
    expect(node(r.doc, 'n1')).toEqual({
      id: 'n1',
      label: '',
      shape: 'stadium',
      x: 202,
      y: 0,
    });
    expect(node(r.doc, 'n2')).toEqual({
      id: 'n2',
      label: '\n2/5\nUser',
      shape: 'rect',
      style: { color: 'teal' },
      x: 202,
      y: 100,
    });
    expect(kids(r.doc).n1).toEqual(['n2']);
    expect(r.doc.edges.at(-1)).toEqual({
      id: 'e1',
      from: 'n1',
      to: 'n2',
      toHead: 'none',
    });
    // The stages after it move along by one place, their cards with them.
    expect(node(r.doc, 'section:1')).toMatchObject({ x: 404, y: 0 });
    expect(node(r.doc, 'task:2')).toMatchObject({ x: 606, y: 100 });
    expect(r.select).toEqual(['n1']);
    undoable(journey(), addSibling, { id: 'section:0' }, ['section:0']);
  });

  it('reads from the right where the stages do', () => {
    const r = pure(journey(true), addSibling, { id: 'section:2' });
    // The last stage stands at the left; the new one goes further left and
    // nothing moves.
    expect(node(r.doc, 'n1')).toMatchObject({ x: -202, y: 0 });
    expect(node(r.doc, 'section:0')).toMatchObject({ x: 404 });
  });

  it('a connection point along the stages adds a stage on that side', () => {
    const right = pure(journey(), addConnectedNode, {
      id: 'task:1',
      side: 'right',
    });
    expect(docTree(right.doc).roots).toEqual([
      'section:0',
      'section:1',
      'n1',
      'section:2',
    ]);
    expect(node(right.doc, 'n1')).toMatchObject({ shape: 'stadium', x: 404 });
    expect(node(right.doc, 'section:2')).toMatchObject({ x: 606 });
    expect(right.select).toEqual(['n1']);
    const left = pure(journey(), addConnectedNode, {
      id: 'section:1',
      side: 'left',
    });
    expect(docTree(left.doc).roots).toEqual([
      'section:0',
      'n1',
      'section:1',
      'section:2',
    ]);
    expect(node(left.doc, 'n1')).toMatchObject({ x: 202 });
    expect(node(left.doc, 'section:1')).toMatchObject({ x: 404 });
    undoable(journey(), addConnectedNode, { id: 'task:1', side: 'right' }, []);
  });
});

describe('the next event of a timeline', () => {
  it('a point on the last event adds the next one under it, on a line like the others', () => {
    const r = pure(TIMELINE, addConnectedNode, {
      id: 'event:1',
      side: 'bottom',
    });
    expect(node(r.doc, 'n1')).toEqual({
      id: 'n1',
      shape: 'round',
      style: { color: 'teal' },
      x: 0,
      y: 300,
    });
    expect(r.doc.edges.find(e => e.to === 'n1')).toEqual({
      id: 'e1',
      from: 'event:1',
      to: 'n1',
      toHead: 'none',
      dash: true,
    });
  });

  it('a point on an event in the middle puts the new one next in the chain', () => {
    const r = pure(TIMELINE, addConnectedNode, {
      id: 'event:0',
      side: 'bottom',
    });
    expect(kids(r.doc)['event:0']).toEqual(['n1']);
    expect(kids(r.doc).n1).toEqual(['event:1']);
    expect(node(r.doc, 'n1')).toMatchObject({ x: 0, y: 200 });
    expect(node(r.doc, 'event:1')).toMatchObject({ x: 0, y: 300 });
    undoable(TIMELINE, addConnectedNode, { id: 'event:0', side: 'bottom' }, []);
  });

  it('a point beside a period adds a period with its first event', () => {
    const r = pure(TIMELINE, addConnectedNode, {
      id: 'period:1',
      side: 'right',
    });
    expect(node(r.doc, 'n1')).toMatchObject({ shape: 'rect', x: 404, y: 0 });
    expect(node(r.doc, 'n2')).toMatchObject({
      shape: 'round',
      label: '',
      x: 404,
      y: 100,
    });
    expect(r.doc.edges.find(e => e.to === 'n2')).toMatchObject({
      dash: true,
      toHead: 'none',
    });
  });
});

describe('a connection point in an org chart', () => {
  it('adds a report on a line like the chart’s', () => {
    const r = pure(ORG, addConnectedNode, { id: 'm2', side: 'bottom' });
    expect(kids(r.doc).m2).toEqual(['n1']);
    expect(r.doc.edges.find(e => e.to === 'n1')).toEqual({
      id: 'e5',
      from: 'm2',
      to: 'n1',
      toHead: 'none',
    });
    expect(node(r.doc, 'n1')).toMatchObject({ x: 200, y: 200 });
  });

  it('adds a report after the last one, not between a manager and the reports', () => {
    const r = pure(ORG, addConnectedNode, { id: 'm1', side: 'bottom' });
    expect(kids(r.doc).m1).toEqual(['r1', 'r2', 'n1']);
    expect(node(r.doc, 'r1')).toMatchObject({ x: -100, y: 200 });
  });
});

describe('reordering the stages of a placed tree', () => {
  it('swaps the places of two stages, each with its card', () => {
    const r = pure(journey(), moveSibling, { id: 'section:1', dir: 'before' });
    expect(docTree(r.doc).roots).toEqual([
      'section:1',
      'section:0',
      'section:2',
    ]);
    expect(node(r.doc, 'section:1')).toMatchObject({ x: 0, y: 0 });
    expect(node(r.doc, 'task:1')).toMatchObject({ x: 0, y: 100 });
    expect(node(r.doc, 'section:0')).toMatchObject({ x: 202, y: 0 });
    expect(node(r.doc, 'task:0')).toMatchObject({ x: 202, y: 100 });
    undoable(journey(), moveSibling, { id: 'section:1', dir: 'before' }, [
      'section:1',
    ]);
  });

  it('moves nothing when the other stage holds a locked card', () => {
    const locked = journey();
    (locked.nodes[1] as DiagramNode).locked = true;
    const r = pure(locked, moveSibling, { id: 'section:1', dir: 'before' });
    expect(r.ops).toEqual([]);
  });
});

describe('deleting a node in the middle of a tree', () => {
  it('hangs its reports under its own manager, in its place, as one step', () => {
    const r = pure(ORG, deleteElements, { ids: ['m1'] });
    expect(r.doc.nodes.map(n => n.id)).toEqual(['lead', 'm2', 'r1', 'r2']);
    expect(kids(r.doc).lead).toEqual(['r1', 'r2', 'm2']);
    expect(r.doc.edges.map(e => [e.id, e.from, e.to])).toEqual([
      ['e3', 'lead', 'r1'],
      ['e4', 'lead', 'r2'],
      ['e2', 'lead', 'm2'],
    ]);
    undoable(ORG, deleteElements, { ids: ['m1'] }, ['m1']);
  });

  it('hangs them under the nearest node above that stays', () => {
    const deep = doc({
      ...ORG,
      nodes: [...ORG.nodes, { id: 'x', label: 'Intern', x: 0, y: 300, ...BOX }],
      edges: [...ORG.edges, { id: 'e5', from: 'r1', to: 'x', toHead: 'none' }],
    });
    const r = pure(deep, deleteElements, { ids: ['m1', 'r1'] });
    expect(kids(r.doc).lead).toEqual(['x', 'r2', 'm2']);
  });

  it('leaves the reports as roots when asked, and of a deleted root', () => {
    const roots = pure(ORG, deleteElements, { ids: ['m1'], children: 'roots' });
    expect(docTree(roots.doc).roots).toEqual(['lead', 'r1', 'r2']);
    const top = pure(ORG, deleteElements, { ids: ['lead'] });
    expect(docTree(top.doc).roots).toEqual(['m1', 'm2']);
  });

  it('keeps a locked line where it is', () => {
    const locked = doc({
      ...ORG,
      edges: ORG.edges.map(e => (e.id === 'e3' ? { ...e, locked: true } : e)),
    });
    const r = pure(locked, deleteElements, { ids: ['m1'] });
    expect(kids(r.doc).lead).toEqual(['r2', 'm2']);
  });

  it('does the same in a mind map', () => {
    const map = doc({
      kind: 'mindmap',
      nodes: ['root', 'a', 'a1', 'b'].map(id => ({ id, label: id })),
      edges: [
        { id: 'ra', from: 'root', to: 'a', toHead: 'none' },
        { id: 'aa1', from: 'a', to: 'a1', toHead: 'none' },
        { id: 'rb', from: 'root', to: 'b', toHead: 'none' },
      ],
    });
    const r = pure(map, deleteElements, { ids: ['a'] });
    expect(kids(r.doc).root).toEqual(['a1', 'b']);
  });
});

describe('a tree with a loose node beside it', () => {
  it('is not taken for roots side by side', () => {
    const noted = doc({
      ...ORG,
      nodes: [
        ...ORG.nodes,
        { id: 'note', label: 'Note', x: 400, y: 0, ...BOX },
      ],
    });
    const r = pure(noted, addSibling, { id: 'lead' });
    expect(kids(r.doc).lead).toEqual(['m1', 'm2', 'n1']);
  });
});
