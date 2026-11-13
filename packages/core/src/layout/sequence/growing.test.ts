import { describe, expect, it } from 'vitest';
import type { NodeBox } from '../../geometry/types';
import { fromMermaid } from '../../mermaid/from-mermaid';
import { here, listFiles, readText } from '../../schema/test-files';
import { growByLines, laidOut, swapped } from '../test-growing';
import { sequenceProblems } from './test-checks';

/* Sequence diagrams arriving a line at a time, each drawing grown from the
   one before, as the viewer draws a model's reply. */

const CORPUS = here('../../../../corpus/mermaid');
const FILES = [
  ...listFiles(`${CORPUS}/sequence`, '.mmd'),
  `${CORPUS}/messy/sequence-with-explanations.mmd`,
].map(f => [f.slice(CORPUS.length + 1), readText(f)] as [string, string]);

describe('a sequence diagram grown from the drawing on screen', () => {
  it.each(FILES)(
    '%s: is its own fresh layout when nothing is new',
    async (_, text) => {
      const read = fromMermaid(text);
      if (read.status !== 'ok') throw new Error(read.status);
      const fresh = await laidOut(read.doc);
      const again = await laidOut(read.doc, fresh.geometry);
      expect(again.method).toBe('sequence');
      expect(JSON.stringify(again.geometry)).toBe(
        JSON.stringify(fresh.geometry)
      );
    }
  );

  it.each(FILES)('%s: keeps what is drawn as lines arrive', async (_, text) => {
    const steps = await growByLines(text);
    expect(steps.length).toBeGreaterThan(3);
    const problems: string[] = [];
    let moves = 0;
    for (let i = 1; i < steps.length; i++) {
      const was = steps[i - 1]?.geometry;
      const now = steps[i];
      if (!was || !now) continue;
      const at = `after "${now.line.trim()}"`;
      expect(sequenceProblems(now.doc, now.geometry, false, now.sizes)).toEqual(
        []
      );
      for (const s of swapped(was, now.geometry)) problems.push(`${at}: ${s}`);
      const before = new Map(was.nodes.map(n => [n.id, n]));
      const lifeline = new Set(
        now.doc.nodes.filter(d => d.shape === 'lifeline').map(d => d.id)
      );
      const created = new Set(
        now.doc.nodes.filter(d => d.createAt !== undefined).map(d => d.id)
      );
      for (const n of now.geometry.nodes) {
        const p = before.get(n.id) as NodeBox | undefined;
        if (!p || !lifeline.has(n.id)) continue;
        // A lifeline's header moves only to the right, to make room for a
        // message, and never up or down; one created by a message is drawn
        // below the last row until that message arrives.
        if (n.x < p.x) problems.push(`${at}: ${n.id} moved left`);
        if (n.y !== p.y && !created.has(n.id))
          problems.push(`${at}: ${n.id} moved up or down`);
        if (n.x !== p.x) moves++;
      }
      // The rows drawn stay where they are.
      const lines = new Map(was.edges.map(e => [e.id, e.points[0]?.y]));
      for (const e of now.geometry.edges) {
        const y = lines.get(e.id);
        if (y !== undefined && e.points[0]?.y !== y)
          problems.push(`${at}: message ${e.id} moved`);
      }
    }
    expect(problems).toEqual([]);
    // Each lifeline moves at most once in all, in these diagrams.
    const lifelines = steps
      .at(-1)
      ?.doc.nodes.filter(n => n.shape === 'lifeline');
    expect(moves).toBeLessThanOrEqual(lifelines?.length ?? 0);
  });
});
