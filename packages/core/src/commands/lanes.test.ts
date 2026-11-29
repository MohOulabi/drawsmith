import { describe, expect, it } from 'vitest';

import type { DiagramDoc, DiagramGroup, DiagramNode } from '../model/types';
import { deleteElements } from './elements';
import { duplicate } from './insert';
import { lanesOf, moveLane } from './lanes';
import { frameSelection } from './structure';
import { doc, pure, undoable } from './test-commands';

/** Three lanes one under another, 148 deep, with a step in each and a
 *  line from the first step to the second. */
function rows(more: Partial<DiagramDoc> = {}): DiagramDoc {
  return doc({
    kind: 'flowchart',
    direction: 'LR',
    nodes: [1, 2, 3].map(n => ({
      id: `s${n}`,
      label: `Step ${n}`,
      x: 40 * n,
      y: (n - 1) * 148 + 40,
      w: 130,
      h: 56,
      group: `lane${n}`,
    })),
    edges: [{ id: 'e1', from: 's1', to: 's2' }],
    groups: [1, 2, 3].map(n => ({
      id: `lane${n}`,
      label: `Role ${n}`,
      x: 0,
      y: (n - 1) * 148,
      w: 740,
      h: 148,
    })),
    ...more,
  });
}

/** The same lanes as columns side by side, 200 wide. */
function columns(rtl = false): DiagramDoc {
  return doc({
    kind: 'flowchart',
    direction: rtl ? 'RL' : 'TB',
    nodes: [1, 2].map(n => ({
      id: `s${n}`,
      label: `Step ${n}`,
      x: (n - 1) * 200 + 30,
      y: 60,
      w: 130,
      h: 56,
      group: `lane${n}`,
    })),
    edges: [],
    groups: [1, 2].map(n => ({
      id: `lane${n}`,
      label: `Role ${n}`,
      x: (n - 1) * 200,
      y: 0,
      w: 200,
      h: 500,
    })),
  });
}

function group(d: DiagramDoc, id: string): DiagramGroup {
  return d.groups?.find(g => g.id === id) as DiagramGroup;
}

function node(d: DiagramDoc, id: string): DiagramNode {
  return d.nodes.find(n => n.id === id) as DiagramNode;
}

describe('lanesOf', () => {
  it('finds frames edge to edge, in line and as broad, as rows or columns', () => {
    expect(lanesOf(rows(), 'lane2')?.axis).toBe('down');
    expect(lanesOf(rows(), 'lane2')?.lanes.map(l => l.id)).toEqual([
      'lane1',
      'lane2',
      'lane3',
    ]);
    expect(lanesOf(columns(), 'lane1')?.axis).toBe('across');
  });

  it('finds no lanes for a lone frame, a gap, a narrower frame or a stack', () => {
    const d = rows();
    const apart = doc({
      ...d,
      groups: d.groups?.map(g => (g.id === 'lane2' ? { ...g, y: 160 } : g)),
    });
    expect(lanesOf(apart, 'lane1')).toBeUndefined();
    const narrow = doc({
      ...d,
      groups: d.groups?.map(g => (g.id === 'lane2' ? { ...g, w: 700 } : g)),
    });
    expect(lanesOf(narrow, 'lane2')).toBeUndefined();
    const stacked = doc({
      ...d,
      groups: d.groups?.map(g => ({ ...g, layout: { name: 'stack' } })),
    });
    expect(lanesOf(stacked, 'lane2')).toBeUndefined();
    expect(lanesOf(d, 's1')).toBeUndefined();
  });
});

describe('adding a lane', () => {
  it('frameSelection on a lane adds an empty lane after it and moves the rest down', () => {
    const r = pure(rows(), frameSelection, {}, { selection: ['lane1'] });
    expect(r.select).toEqual(['g1']);
    expect(group(r.doc, 'g1')).toEqual({
      id: 'g1',
      label: '',
      x: 0,
      y: 148,
      w: 740,
      h: 148,
    });
    expect(r.doc.groups?.map(g => g.id)).toEqual([
      'lane1',
      'g1',
      'lane2',
      'lane3',
    ]);
    expect(group(r.doc, 'lane2')).toMatchObject({ y: 296 });
    expect(node(r.doc, 's2')).toMatchObject({ y: 336, group: 'lane2' });
    expect(node(r.doc, 's1')).toMatchObject({ y: 40 });
    undoable(rows(), frameSelection, {}, ['lane1']);
  });

  it('adds a column to the right, or to the left where the page reads from the right', () => {
    const ltr = pure(columns(), frameSelection, {}, { selection: ['lane1'] });
    expect(group(ltr.doc, 'g1')).toMatchObject({
      x: 200,
      y: 0,
      w: 200,
      h: 500,
    });
    expect(group(ltr.doc, 'lane2')).toMatchObject({ x: 400 });
    const rtl = pure(
      columns(true),
      frameSelection,
      {},
      { selection: ['lane2'] }
    );
    // In a right to left page lane 2, at the left, reads after lane 1.
    expect(group(rtl.doc, 'g1')).toMatchObject({ x: 0 });
    expect(group(rtl.doc, 'lane1')).toMatchObject({ x: -200 });
    expect(group(rtl.doc, 'lane2')).toMatchObject({ x: 200 });
  });

  it('adds nothing when a lane that would move holds something locked', () => {
    const d = rows();
    (d.nodes[2] as DiagramNode).locked = true;
    expect(pure(d, frameSelection, {}, { selection: ['lane1'] }).ops).toEqual(
      []
    );
    // The last lane moves nothing, so it adds one.
    expect(
      pure(d, frameSelection, {}, { selection: ['lane3'] }).ops.length
    ).toBeGreaterThan(0);
  });
});

describe('duplicating a lane', () => {
  it('copies the lane with its steps as the next lane', () => {
    const r = pure(rows(), duplicate, {}, { selection: ['lane2'] });
    const copy = r.doc.groups?.find(
      g => g.label === 'Role 2' && g.id !== 'lane2'
    );
    expect(copy).toMatchObject({ x: 0, y: 296, w: 740, h: 148 });
    expect(r.doc.nodes.find(n => n.group === copy?.id)).toMatchObject({
      label: 'Step 2',
      y: 336,
    });
    expect(group(r.doc, 'lane3')).toMatchObject({ y: 444 });
    expect(node(r.doc, 's3')).toMatchObject({ y: 484 });
    undoable(rows(), duplicate, {}, ['lane2']);
  });

  it('copies by the offset given, as a drag with Alt does', () => {
    const r = pure(
      rows(),
      duplicate,
      { offset: { x: 0, y: 0 } },
      { selection: ['lane2'] }
    );
    expect(group(r.doc, 'lane3')).toMatchObject({ y: 296 });
  });
});

describe('deleting a lane', () => {
  it('takes its steps and moves the lanes after it back', () => {
    const r = pure(rows(), deleteElements, { ids: ['lane1'] });
    expect(r.doc.nodes.map(n => n.id)).toEqual(['s2', 's3']);
    expect(group(r.doc, 'lane2')).toMatchObject({ y: 0 });
    expect(node(r.doc, 's3')).toMatchObject({ y: 188 });
    undoable(rows(), deleteElements, { ids: ['lane1'] }, ['lane1']);
  });
});

describe('moveLane', () => {
  it('moves a lane with its steps to another place, the lanes set edge to edge', () => {
    const r = pure(rows(), moveLane, { id: 'lane3', index: 0 });
    expect(group(r.doc, 'lane3')).toMatchObject({ y: 0 });
    expect(node(r.doc, 's3')).toMatchObject({ y: 40 });
    expect(group(r.doc, 'lane1')).toMatchObject({ y: 148 });
    expect(group(r.doc, 'lane2')).toMatchObject({ y: 296 });
    expect(node(r.doc, 's2')).toMatchObject({ y: 336 });
    undoable(rows(), moveLane, { id: 'lane3', index: 0 }, []);
  });

  it('counts places in reading order', () => {
    const r = pure(columns(true), moveLane, { id: 'lane1', index: 1 });
    // Read from the right, lane 1 comes second: drawn to the left.
    expect(group(r.doc, 'lane1')).toMatchObject({ x: 0 });
    expect(group(r.doc, 'lane2')).toMatchObject({ x: 200 });
  });

  it('does nothing at the same place, or with a locked lane in the way', () => {
    expect(pure(rows(), moveLane, { id: 'lane2', index: 1 }).ops).toEqual([]);
    const d = rows();
    (d.groups?.[0] as DiagramGroup).locked = true;
    expect(pure(d, moveLane, { id: 'lane3', index: 0 }).ops).toEqual([]);
  });
});
