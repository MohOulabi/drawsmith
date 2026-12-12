import { describe, expect, it } from 'vitest';

import type { DiagramDoc, DiagramGroup, DiagramNode } from '../model/types';
import {
  autoLayout,
  autoLayoutRequest,
  autoLayoutSelection,
} from './auto-layout';
import { deleteElements } from './elements';
import { resize } from './geometry';
import { duplicate } from './insert';
import { laneRefusal, lanesOf, moveLane } from './lanes';
import { contextFor } from './model';
import { frameSelection } from './structure';
import { doc, pure, undoable } from './test-commands';
import { canTidy, tidy, tidySelection } from './tidy';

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

describe('laying out a diagram with swimlanes', () => {
  /* A step outside the lanes, and a frame placed by hand away from
     them. */
  function withOthers(): DiagramDoc {
    const d = rows();
    d.nodes.push({ id: 'out', label: 'Out', x: 900, y: 40, w: 100, h: 56 });
    d.nodes.push({
      id: 'in',
      label: 'In',
      x: 920,
      y: 420,
      w: 100,
      h: 56,
      group: 'apart',
    });
    d.groups?.push({ id: 'apart', label: 'Apart', x: 900, y: 400, w: 200 });
    (d.groups?.at(-1) as DiagramGroup).h = 100;
    return d;
  }
  const PLACES = { s1: { x: 0, y: 0 }, s2: { x: 300, y: 0 } };

  it('gives a reason for the whole diagram, and for a selection that reaches a lane', () => {
    const d = withOthers();
    expect(laneRefusal(d)).toMatchObject({
      code: 'lanes-kept',
      severity: 'info',
    });
    expect(laneRefusal(d, ['s2'])?.code).toBe('lanes-kept');
    expect(laneRefusal(d, ['lane3'])?.code).toBe('lanes-kept');
    // Outside the lanes, a selection is laid out as any is.
    expect(laneRefusal(d, ['out', 'in'])).toBeNull();
    expect(laneRefusal(d, ['apart'])).toBeNull();
    // Two frames that do not meet are no lanes.
    const apart = rows();
    (apart.groups?.[1] as DiagramGroup).y = 160;
    (apart.groups?.[2] as DiagramGroup).y = 400;
    expect(laneRefusal(apart)).toBeNull();
  });

  it('asks for no Auto layout, and the commands leave the lanes exactly as they were', () => {
    const d = withOthers();
    expect(autoLayoutRequest(contextFor(d), true)).toBeNull();
    expect(
      autoLayoutRequest(contextFor(d, { selection: ['s1', 's2'] }), false)
    ).toBeNull();
    expect(pure(d, autoLayout, { places: PLACES }).ops).toEqual([]);
    expect(
      pure(d, autoLayoutSelection, { ids: ['s1', 's2'], places: PLACES }).ops
    ).toEqual([]);
    // A selection away from the lanes is still laid out.
    expect(
      autoLayoutRequest(contextFor(d, { selection: ['out', 'in'] }), false)
        ?.nodes
    ).toEqual(['out', 'in']);
  });

  it('tidies nothing, and says so before it is asked', () => {
    const d = withOthers();
    (d.nodes[1] as DiagramNode).x = 83;
    expect(canTidy(contextFor(d), true)).toBe(false);
    expect(canTidy(contextFor(d), false, ['s1', 's2'])).toBe(false);
    expect(pure(d, tidy, {}).ops).toEqual([]);
    expect(pure(d, tidySelection, { ids: ['s1', 's2'] }).ops).toEqual([]);
    expect(canTidy(contextFor(d), false, ['out', 'in'])).toBe(true);
  });
});

describe('resizing a lane', () => {
  it('moves the edge it shares with the next lane for both, the steps staying', () => {
    // Lane 2's bottom edge, 296 down, dragged to 330.
    const box = { x: 0, y: 148, w: 740, h: 182 };
    const r = pure(rows(), resize, { id: 'lane2', box });
    expect(group(r.doc, 'lane2')).toMatchObject(box);
    expect(group(r.doc, 'lane3')).toMatchObject({ y: 330, h: 114 });
    expect(group(r.doc, 'lane1')).toMatchObject({ y: 0, h: 148 });
    expect(node(r.doc, 's3')).toMatchObject({ y: 336 });
    expect(lanesOf(r.doc, 'lane2')?.lanes).toHaveLength(3);
    undoable(rows(), resize, { id: 'lane2', box }, ['lane2']);
  });

  it('moves the edge it shares with the lane before, held by what that lane holds', () => {
    // Lane 2's top edge dragged up into lane 1, past its step at 40 to 96.
    const r = pure(rows(), resize, {
      id: 'lane2',
      box: { x: 0, y: 20, w: 740, h: 276 },
    });
    expect(group(r.doc, 'lane1')).toMatchObject({ y: 0, h: 96 });
    expect(group(r.doc, 'lane2')).toMatchObject({ y: 96, h: 200 });
    expect(lanesOf(r.doc, 'lane1')?.lanes).toHaveLength(3);
  });

  it('gives every lane its new breadth', () => {
    const box = { x: 0, y: 148, w: 900, h: 148 };
    const r = pure(rows(), resize, { id: 'lane2', box });
    for (const id of ['lane1', 'lane2', 'lane3'])
      expect(group(r.doc, id)).toMatchObject({ x: 0, w: 900 });
    expect(lanesOf(r.doc, 'lane3')?.lanes).toHaveLength(3);
    undoable(rows(), resize, { id: 'lane2', box }, ['lane2']);
    const c = pure(columns(), resize, {
      id: 'lane1',
      box: { x: 0, y: 0, w: 290, h: 600 },
    });
    // Lane 2's step stands at 230, which stops the shared edge there.
    expect(group(c.doc, 'lane1')).toMatchObject({ x: 0, w: 230, h: 600 });
    expect(group(c.doc, 'lane2')).toMatchObject({ x: 230, w: 170, h: 600 });
  });

  it('moves an outer edge for that lane alone', () => {
    const r = pure(rows(), resize, {
      id: 'lane3',
      box: { x: 0, y: 296, w: 740, h: 200 },
    });
    expect(group(r.doc, 'lane3')).toMatchObject({ h: 200 });
    expect(r.ops).toHaveLength(1);
  });

  it('keeps a shared edge where a locked lane is', () => {
    const d = rows();
    (d.groups?.[2] as DiagramGroup).locked = true;
    const r = pure(d, resize, {
      id: 'lane2',
      box: { x: 0, y: 148, w: 900, h: 182 },
    });
    expect(group(r.doc, 'lane2')).toMatchObject({ y: 148, h: 148, w: 740 });
    expect(group(r.doc, 'lane3')).toMatchObject({ y: 296, h: 148 });
  });

  it('leaves frames that only touch alone', () => {
    // Narrower than the frame above it: no lanes, a frame resized alone.
    const d = rows();
    (d.groups?.[1] as DiagramGroup).w = 700;
    const r = pure(d, resize, {
      id: 'lane1',
      box: { x: 0, y: 0, w: 740, h: 180 },
    });
    expect(group(r.doc, 'lane2')).toMatchObject({ y: 148, h: 148 });
    expect(r.ops).toHaveLength(1);
  });
});
