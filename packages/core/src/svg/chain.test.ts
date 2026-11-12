/**
 * The whole chain on every Mermaid flowchart and sequence diagram of the
 * corpus: read, measure,
 * lay out, build the scene and write the SVG. Nothing throws, layout has
 * nothing to note, no auto-sized label overflows its node, and every edge
 * label's box lies inside the drawing's view box. (Some files are written
 * to exercise the import's warnings, so those are not counted here.)
 */
import { describe, expect, it } from 'vitest';
import type { Rect } from '../geometry/types';
import { layoutDoc } from '../layout/layout-doc';
import { fromMermaid } from '../mermaid/from-mermaid';
import { here, listFiles, readText } from '../schema/test-files';
import { measure } from './measure/measure';
import { renderSvg } from './render/render-svg';
import { buildScene } from './scene/build';
import { fitProblems } from './test-fits';
import { MEASURER, SHAPES } from './test-setup';

const DIR = here('../../../../corpus/mermaid');
const files = ['flowchart', 'sequence'].flatMap(d =>
  listFiles(`${DIR}/${d}`, '.mmd')
);

function inside(r: Rect, box: Rect): boolean {
  return (
    r.x >= box.x - 0.01 &&
    r.y >= box.y - 0.01 &&
    r.x + r.w <= box.x + box.w + 0.01 &&
    r.y + r.h <= box.y + box.h + 0.01
  );
}

// Laying out the corpus takes seconds on a busy machine.
describe('Mermaid flowcharts and sequence diagrams through the whole chain', {
  timeout: 60_000,
}, () => {
  it('reads the corpus', () => {
    expect(files.length).toBeGreaterThan(10);
  });

  for (const file of files)
    it(file.slice(DIR.length + 1), async () => {
      const read = fromMermaid(readText(file));
      if (read.status !== 'ok') throw new Error(`not read: ${read.status}`);
      const measured = measure(read.doc, {
        shapes: SHAPES,
        measurer: MEASURER,
      });
      expect(fitProblems(read.doc, measured)).toEqual([]);
      const laid = await layoutDoc(read.doc, measured.sizes, {
        shapes: SHAPES,
        worker: false,
      });
      expect(laid.notes.map(n => n.code)).toEqual([]);
      if (!laid.ok) throw new Error(`not laid out: ${laid.reason}`);
      const scene = buildScene(read.doc, measured, laid.geometry, {
        shapes: SHAPES,
      });
      expect(renderSvg(scene).startsWith('<svg')).toBe(true);
      for (const e of laid.geometry.edges)
        for (const r of [e.label, e.fromLabel, e.toLabel])
          if (r) expect(inside(r, scene.viewBox), e.id).toBe(true);
    });
});
