import { describe, expect, it } from 'vitest';

import type { EdgePath, Geometry } from '../geometry/types';
import { layoutDoc } from '../layout/layout-doc';
import { testSizes } from '../layout/test-sizes';
import { fromMermaid } from '../mermaid';
import type { DiagramDoc, Point } from '../model/types';
import { here, readText } from '../schema/test-files';
import { createEditRouter } from './edit-router';
import { besideBorder } from './frames';

/* Lines routed again while a diagram is edited keep off frame borders as
   a fresh layout's do: the search pays for running beside a border, and
   when the edit rests the stretches still beside one are slid clear of
   it. Lines the edit did not route again stay as drawn. */

const CORPUS = here('../../../../corpus');

async function k8s(): Promise<{
  doc: DiagramDoc;
  g: Geometry;
  sizes: ReturnType<typeof testSizes>;
}> {
  const read = fromMermaid(
    readText(`${CORPUS}/mermaid/flowchart/k8s-cluster.mmd`)
  );
  if (read.status !== 'ok') throw new Error('not read');
  const sizes = testSizes(read.doc);
  const out = await layoutDoc(read.doc, sizes);
  if (!out.ok) throw new Error('not laid out');
  // Positions written in, as the editor writes them.
  const at = new Map(out.geometry.nodes.map(n => [n.id, n]));
  const doc = {
    ...read.doc,
    nodes: read.doc.nodes.map(n => {
      const b = at.get(n.id);
      return b ? { ...n, x: b.x, y: b.y } : n;
    }),
  };
  return { doc, g: out.geometry, sizes };
}

/** The stretches of `path` longer than `least` that run beside a frame
 *  border, nearer than the clearance, as the score's `nearFrames` counts
 *  them. */
function besideFrames(
  path: EdgePath,
  g: Geometry,
  least: number
): [Point, Point][] {
  const out: [Point, Point][] = [];
  for (let i = 1; i < path.points.length; i++) {
    const a = path.points[i - 1] as Point;
    const b = path.points[i] as Point;
    const long = Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > least;
    if (long && g.groups.some(f => besideBorder(a, b, f))) out.push([a, b]);
  }
  return out;
}

describe('the editing router beside frames', () => {
  it('keeps a line routed again off the borders it runs beside', async () => {
    const { doc, g, sizes } = await k8s();
    const r = createEditRouter(doc, g, sizes, {
      drawn: { doc, boxes: g, paths: g.edges },
    });
    const nat = g.nodes.find(n => n.id === 'nat');
    if (!nat) throw new Error('no nat');
    r.move([{ id: 'nat', x: nat.x - 3, y: nat.y }]);
    while (!r.step().done);
    r.settle();
    const paths = r.paths();
    const line = paths.find(p => p.id === 'link:12');
    if (!line) throw new Error('no link:12');
    expect(line.points).not.toEqual(
      g.edges.find(p => p.id === 'link:12')?.points
    );
    expect(besideFrames(line, g, nat.h)).toEqual([]);
  });

  it('leaves the lines it does not route again as drawn', async () => {
    const { doc, g, sizes } = await k8s();
    const r = createEditRouter(doc, g, sizes, {
      drawn: { doc, boxes: g, paths: g.edges },
    });
    const nat = g.nodes.find(n => n.id === 'nat');
    if (!nat) throw new Error('no nat');
    r.move([{ id: 'nat', x: nat.x - 3, y: nat.y }]);
    while (!r.step().done);
    r.settle();
    const near = new Set(
      doc.edges.filter(e => e.from === 'nat' || e.to === 'nat').map(e => e.id)
    );
    const now = new Map(r.paths().map(p => [p.id, p]));
    for (const p of g.edges)
      if (!near.has(p.id)) expect(now.get(p.id)).toEqual(p);
  });
});
