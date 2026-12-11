// Bends every orthogonal line of the corpus through its own points, one at
// a time, routes it again fresh and in the editing router, and lists the
// ends left a few units out of line with their nearest bend: a small step
// just before the node (`bentSteps` in src/routing/test-steps.ts, whose
// counts bend-steps.test.ts holds).
//
//   bun scripts/router/steps.ts [name-filter]
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isSequence } from '../../src/layout/graph.ts';
import { layoutDoc } from '../../src/layout/layout-doc.ts';
import { fromMermaid } from '../../src/mermaid/from-mermaid.ts';
import type { DiagramDoc } from '../../src/model/types.ts';
import { bentSteps } from '../../src/routing/test-steps.ts';
import { shapeRegistry } from '../../src/shapes/registry.ts';
import { measure } from '../../src/svg/measure/measure.ts';
import { DEFAULT_FACES } from '../../src/text/faces/default.ts';
import { createTableMeasurer } from '../../src/text/measure.ts';

const CORPUS = join(import.meta.dir, '..', '..', '..', '..', 'corpus');
const shapes = shapeRegistry();
const measurer = createTableMeasurer(DEFAULT_FACES);

function files(dir: string, ext: string): string[] {
  return readdirSync(dir)
    .sort()
    .flatMap(f => {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) return files(p, ext);
      return f.endsWith(ext) ? [p] : [];
    });
}

const docs: [string, DiagramDoc][] = [
  ...files(join(CORPUS, 'json'), '.json').map(
    f => [f, JSON.parse(readFileSync(f, 'utf8')) as DiagramDoc] as const
  ),
  ...['flowchart', 'architecture', 'class', 'er', 'state'].flatMap(dir =>
    files(join(CORPUS, 'mermaid', dir), '.mmd').flatMap(f => {
      const out = fromMermaid(readFileSync(f, 'utf8'));
      return out.status === 'ok' ? [[f, out.doc] as const] : [];
    })
  ),
]
  .filter(([, d]) => !isSequence(d))
  .map(([f, d]) => [f.slice(CORPUS.length + 1), d]);

const filter = process.argv[2];
let count = 0;
for (const [name, given] of docs) {
  if (filter && !name.includes(filter)) continue;
  const sizes = measure(given, { shapes, measurer }).sizes;
  const laid = await layoutDoc(given, sizes, { shapes });
  if (!laid.ok) continue;
  // Every node where layout put it, and no line bent: the router draws
  // every line.
  const at = new Map(laid.geometry.nodes.map(n => [n.id, n]));
  const doc: DiagramDoc = {
    ...given,
    nodes: given.nodes.map(n => {
      const b = at.get(n.id);
      return b ? { ...n, x: b.x, y: b.y, w: b.w, h: b.h } : n;
    }),
    edges: given.edges.map(({ waypoints: _w, ...e }) => e),
  };
  const out = await layoutDoc(doc, sizes, { shapes });
  if (!out.ok) continue;
  for (const step of bentSteps(doc, out.geometry, sizes, shapes)) {
    console.log(`${name} ${step}`);
    count++;
  }
}
console.log(`${count} steps before a node`);
