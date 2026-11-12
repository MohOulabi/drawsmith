/**
 * `buildSceneItems` gives the very records `buildScene` gives for the same
 * elements and geometry, whatever subset is asked for, on every Mermaid
 * diagram of the corpus: an editor that redraws only what moved must draw
 * exactly what a full redraw would.
 */
import { describe, expect, it } from 'vitest';
import { layoutDoc } from '../../layout/layout-doc';
import { fromMermaid } from '../../mermaid/from-mermaid';
import type { Id } from '../../model/types';
import { here, listFiles, readText } from '../../schema/test-files';
import { measure } from '../measure/measure';
import { MEASURER, SHAPES } from '../test-setup';
import { buildScene, buildSceneItems } from './build';

const files = listFiles(here('../../../../corpus/mermaid'), '.mmd');

/** A small deterministic generator, so a failure repeats. */
function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

// Laying out the corpus takes seconds on a busy machine.
describe('scene items for some elements', { timeout: 60_000 }, () => {
  it('reads the corpus', () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it('match the whole scene for every subset tried', async () => {
    for (const file of files) {
      const read = fromMermaid(readText(file));
      if (read.status !== 'ok') continue;
      const doc = read.doc;
      const measured = measure(doc, { shapes: SHAPES, measurer: MEASURER });
      const laid = await layoutDoc(doc, measured.sizes, {
        shapes: SHAPES,
        worker: false,
      });
      if (!laid.ok) continue;
      const scene = buildScene(doc, measured, laid.geometry, {
        shapes: SHAPES,
      });
      const ids: Id[] = [
        ...doc.nodes.map(n => n.id),
        ...doc.edges.map(e => e.id),
        ...(doc.groups ?? []).map(g => g.id),
      ];
      const next = random(ids.length);
      const subsets: Id[][] = [
        ids,
        [],
        ...[0, 1, 2].map(() => ids.filter(() => next() < 0.3)),
      ];
      for (const subset of subsets) {
        const want = new Set(subset);
        const items = buildSceneItems(doc, measured, laid.geometry, want, {
          shapes: SHAPES,
        });
        const expected = scene.items.filter(
          i => i.id !== undefined && want.has(i.id)
        );
        expect(items, file).toEqual(expected);
      }
    }
  });
});
