import { describe, expect, it } from 'vitest';
import type { Geometry, NodeBox } from '../../geometry/types';
import type { DiagramDoc, Id } from '../../model/types';
import { here, listFiles, readText } from '../../schema/test-files';
import { shapeRegistry } from '../../shapes/registry';
import { geometryProblems, overlaps } from '../test-checks';
import { laidOut, swapped } from '../test-growing';
import { treeProblems } from './test-checks';
import { makeTree } from './test-trees';

/* Trees arriving a node at a time, each drawing grown from the one before,
   as the viewer draws a document that is written as it is read. */

const CORPUS = here('../../../../corpus/json');
const TREES = listFiles(CORPUS, '.json')
  .map(
    f =>
      [f.slice(CORPUS.length + 1), JSON.parse(readText(f))] as [
        string,
        DiagramDoc,
      ]
  )
  // A tree with a stack in it is held by the stack tests.
  .filter(
    ([, d]) =>
      (d.layout === 'tree' || d.kind === 'org') &&
      !(d.groups ?? []).some(g => g.layout)
  )
  .map(
    ([name, d]) =>
      [
        name,
        {
          ...d,
          layout: 'tree',
          nodes: d.nodes.map(({ x: _x, y: _y, ...n }) => n),
        },
      ] as [string, DiagramDoc]
  );
TREES.push(['generated', makeTree({ n: 80, mixed: true, seed: 29 })]);

/** The document as it stands after its first `k` nodes, with the edges
 *  between them. */
function upTo(d: DiagramDoc, k: number): DiagramDoc {
  const nodes = d.nodes.slice(0, k);
  const ids = new Set(nodes.map(n => n.id));
  return {
    ...d,
    nodes,
    edges: d.edges.filter(e => ids.has(e.from) && ids.has(e.to)),
    ...(d.groups ? { groups: d.groups } : {}),
  };
}

/** Across and down for a box, as the layout faces. */
function facing(b: NodeBox, d: DiagramDoc): [number, number] {
  const dir = d.direction ?? 'TB';
  if (dir === 'BT') return [b.x, -(b.y + b.h)];
  if (dir === 'LR') return [b.y, b.x];
  if (dir === 'RL') return [b.y, -(b.x + b.w)];
  return [b.x, b.y];
}

describe('a tree grown from the drawing on screen', () => {
  it.each(TREES)(
    '%s: is its own fresh layout when nothing is new',
    async (_, d) => {
      for (const direction of ['TB', 'LR', 'RL'] as const) {
        const doc = { ...d, direction };
        const fresh = await laidOut(doc);
        const again = await laidOut(doc, fresh.geometry);
        expect(again.method).toBe('tree');
        expect(JSON.stringify(again.geometry.nodes)).toBe(
          JSON.stringify(fresh.geometry.nodes)
        );
        expect(JSON.stringify(again.geometry.edges)).toBe(
          JSON.stringify(fresh.geometry.edges)
        );
      }
    }
  );

  it.each(TREES)(
    '%s: keeps what is drawn as nodes arrive',
    async (_, d) => {
      for (const direction of ['TB', 'RL'] as const) {
        const doc = { ...d, direction };
        const problems: string[] = [];
        let was: Geometry | undefined;
        let moved = 0;
        for (let k = 1; k <= doc.nodes.length; k++) {
          const now = upTo(doc, k);
          const out = await laidOut(now, was);
          const g = out.geometry;
          const at = `after ${now.nodes[k - 1]?.id} (${direction})`;
          for (const p of geometryProblems(now, g, shapeRegistry(), out.sizes))
            problems.push(`${at}: ${p}`);
          for (const p of treeProblems(now, g, out.sizes, undefined, true))
            if (!p.includes('cuts the frame') && !p.includes('frame of'))
              problems.push(`${at}: ${p}`);
          if (was) {
            // Along a row nothing passes another; a parent drawn over the
            // next subtree's lower rows may be pushed past them when its
            // first child arrives, as a fresh layout tucks it in there.
            const sameRow = (a: Id, b: Id) => {
              const pa = g.nodes.find(n => n.id === a) as NodeBox;
              const pb = g.nodes.find(n => n.id === b) as NodeBox;
              return facing(pa, now)[1] === facing(pb, now)[1];
            };
            for (const s of swapped(was, g)) {
              const [a, b] = s.split(' ') as [Id, Id];
              if (sameRow(a, b)) problems.push(`${at}: ${s}`);
            }
            const before = new Map<Id, NodeBox>(was.nodes.map(n => [n.id, n]));
            for (const n of g.nodes) {
              const p = before.get(n.id);
              if (!p) continue;
              const [a0, d0] = facing(p, now);
              const [a1, d1] = facing(n, now);
              // Pushed on along its row, or down when a row grew; never
              // back.
              if (a1 < a0 - 0.02 || d1 < d0 - 0.02)
                problems.push(`${at}: ${n.id} moved back`);
              if (a1 !== a0 || d1 !== d0) moved++;
            }
          }
          const boxes = g.nodes;
          for (let a = 0; a < boxes.length; a++)
            for (let b = a + 1; b < boxes.length; b++)
              if (overlaps(boxes[a] as NodeBox, boxes[b] as NodeBox))
                problems.push(`${at}: ${boxes[a]?.id} over ${boxes[b]?.id}`);
          was = g;
        }
        expect(problems).toEqual([]);
        // Written a level at a time, most of what is drawn holds still; a
        // made-up tree adds nodes anywhere, so anything may be pushed.
        if (_ !== 'generated') expect(moved).toBeLessThan(doc.nodes.length * 3);
      }
    },
    30_000
  );
});
