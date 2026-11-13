import { describe, expect, it } from 'vitest';
import type { NodeBox } from '../../geometry/types';
import { fromMermaid } from '../../mermaid/from-mermaid';
import type { Id } from '../../model/types';
import { here, listFiles, readText } from '../../schema/test-files';
import { overlaps } from '../test-checks';
import { growByLines, laidOut, swapped } from '../test-growing';

/* Mind maps arriving a line at a time, each drawing grown from the one
   before, as the viewer draws a model's reply. */

const CORPUS = here('../../../../corpus/mermaid');
const FILES = listFiles(`${CORPUS}/mindmap`, '.mmd').map(
  f => [f.slice(CORPUS.length + 1), readText(f)] as [string, string]
);

describe('a mind map grown from the drawing on screen', () => {
  it.each(FILES)(
    '%s: is its own fresh layout when nothing is new',
    async (_, text) => {
      for (const direction of ['LR', 'RL'] as const) {
        const read = fromMermaid(text);
        if (read.status !== 'ok') throw new Error(read.status);
        const doc = { ...read.doc, direction };
        const fresh = await laidOut(doc);
        const again = await laidOut(doc, fresh.geometry);
        expect(again.method).toBe('radial');
        // Every node in its place; lines through them within a rounding,
        // since the places read back were rounded.
        expect(JSON.stringify(again.geometry.nodes)).toBe(
          JSON.stringify(fresh.geometry.nodes)
        );
        const was = new Map(fresh.geometry.edges.map(e => [e.id, e]));
        for (const e of again.geometry.edges)
          e.points.forEach((q, i) => {
            const p = was.get(e.id)?.points[i];
            expect(Math.abs((p?.x ?? 0) - q.x)).toBeLessThan(0.02);
            expect(Math.abs((p?.y ?? 0) - q.y)).toBeLessThan(0.02);
          });
      }
    }
  );

  it.each(FILES)('%s: keeps what is drawn as lines arrive', async (_, text) => {
    const steps = await growByLines(text);
    expect(steps.length).toBeGreaterThan(5);
    const problems: string[] = [];
    const moves = new Map<Id, number>();
    for (let i = 1; i < steps.length; i++) {
      const was = steps[i - 1]?.geometry;
      const now = steps[i];
      if (!was || !now) continue;
      const at = `after "${now.line.trim()}"`;
      for (const s of swapped(was, now.geometry)) problems.push(`${at}: ${s}`);
      const before = new Map(was.nodes.map(n => [n.id, n]));
      const root = now.geometry.nodes[0] as NodeBox;
      for (const n of now.geometry.nodes) {
        const p = before.get(n.id);
        if (!p) continue;
        // A drawn node keeps its side of the root and its distance out.
        if (p.x !== n.x) problems.push(`${at}: ${n.id} moved sideways`);
        if (p.y !== n.y) moves.set(n.id, (moves.get(n.id) ?? 0) + 1);
        if (n.id !== root.id && p.x < root.x !== n.x < root.x)
          problems.push(`${at}: ${n.id} changed sides`);
      }
      const boxes = now.geometry.nodes;
      for (let a = 0; a < boxes.length; a++)
        for (let b = a + 1; b < boxes.length; b++)
          if (overlaps(boxes[a] as NodeBox, boxes[b] as NodeBox))
            problems.push(`${at}: ${boxes[a]?.id} over ${boxes[b]?.id}`);
    }
    expect(problems).toEqual([]);
    // Read a line at a time, a mind map's text adds each node below the
    // last on its own branch, so a node moves at most once, to clear a
    // sibling subtree that grew.
    expect(Math.max(0, ...moves.values())).toBeLessThanOrEqual(1);
  });
});
