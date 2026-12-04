import { describe, expect, it } from 'vitest';

import type { EdgePath } from '../geometry/types';
import type { DiagramDoc, DiagramEdge, Point } from '../model/types';
import { busRuns } from '../routing/bus';
import { shapeRegistry } from '../shapes/registry';
import { prepareRender } from './render';

/* Like arrows written on one point of a node are drawn as one line into
   it, whoever draws them: a fresh layered layout, a stack that seats its
   members, and the lines that cross into a region. */

const shapes = shapeRegistry();

async function drawn(doc: DiagramDoc) {
  const out = await prepareRender(JSON.stringify(doc));
  if (out.status !== 'ok') throw new Error(out.status);
  return out;
}

const into = (id: string, from: string, to: string, more = {}) => ({
  id,
  from,
  to,
  toPort: 'top' as const,
  toAt: 0.5,
  ...more,
});

/** The last two points of each line named, the end last. */
function lastStretch(edges: EdgePath[], ids: string[]): [Point, Point][] {
  return ids.map(id => {
    const p = edges.find(e => e.id === id);
    if (!p) throw new Error(`${id} not drawn`);
    return p.points.slice(-2) as [Point, Point];
  });
}

/** Holds that the lines named end on one point and come into it along
 *  one straight stretch, which every one of them runs on. */
function oneLineIn(doc: DiagramDoc, edges: EdgePath[], ids: string[]) {
  const ends = lastStretch(edges, ids);
  const [first] = ends;
  for (const [, end] of ends) expect(end).toEqual(first?.[1]);
  const runs = busRuns(doc, { edges }, shapes);
  for (const id of ids) expect(runs.get(id)?.length, id).toBe(1);
}

describe('merged arrows', () => {
  it('merge in a fresh layered layout, and a free end keeps clear', async () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: ['a', 'b', 'c', 'e', 'd'].map(id => ({ id, label: id })),
      edges: [
        into('x', 'a', 'd'),
        into('y', 'b', 'd'),
        into('z', 'c', 'd'),
        { id: 'w', from: 'e', to: 'd', toPort: 'top' },
      ],
    };
    const out = await drawn(doc);
    oneLineIn(doc, out.geometry.edges, ['x', 'y', 'z']);
    const [[, merged]] = lastStretch(out.geometry.edges, ['x']) as [
      [Point, Point],
    ];
    const [[, free]] = lastStretch(out.geometry.edges, ['w']) as [
      [Point, Point],
    ];
    expect(free.y).toBe(merged.y);
    expect(Math.abs(free.x - merged.x)).toBeGreaterThan(10);
  });

  it('merge on a member of a stack', async () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'a', label: 'a', x: 0, y: 0, w: 120, h: 50 },
        { id: 'b', label: 'b', x: 400, y: 0, w: 120, h: 50 },
        { id: 'm1', label: 'm1', group: 's' },
        { id: 'm2', label: 'm2', group: 's' },
      ],
      groups: [
        {
          id: 's',
          label: 'S',
          x: 160,
          y: 240,
          layout: { name: 'stack', axis: 'down' },
        },
      ],
      edges: [into('x', 'a', 'm1'), into('y', 'b', 'm1')],
    };
    const out = await drawn(doc);
    oneLineIn(doc, out.geometry.edges, ['x', 'y']);
  });

  it('merge on a member of a region', async () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'a', label: 'a', x: 0, y: 0, w: 120, h: 50 },
        { id: 'b', label: 'b', x: 400, y: 0, w: 120, h: 50 },
        { id: 'root', label: 'root', group: 'r' },
        { id: 'leaf', label: 'leaf', group: 'r' },
      ],
      groups: [
        { id: 'r', label: 'R', x: 160, y: 300, layout: { name: 'radial' } },
      ],
      edges: [
        { id: 'k', from: 'root', to: 'leaf' },
        into('x', 'a', 'root'),
        into('y', 'b', 'root'),
      ],
    };
    const out = await drawn(doc);
    oneLineIn(doc, out.geometry.edges, ['x', 'y']);
  });

  it('leave alone two arrows written on one side with no place', async () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'a', label: 'a', x: 0, y: 0, w: 120, h: 50 },
        { id: 'b', label: 'b', x: 400, y: 0, w: 120, h: 50 },
        { id: 'd', label: 'd', x: 200, y: 300, w: 120, h: 50 },
      ],
      edges: [
        { id: 'x', from: 'a', to: 'd', toPort: 'top' },
        { id: 'y', from: 'b', to: 'd', toPort: 'top' },
      ] satisfies DiagramEdge[],
    };
    const out = await drawn(doc);
    const [[, x], [, y]] = lastStretch(out.geometry.edges, ['x', 'y']);
    expect(x).not.toEqual(y);
  });
});
