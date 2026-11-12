// Writes the layout keeper's test fixtures: corpus diagrams laid out by the
// real chain (fromMermaid or coerceDoc, measure, layoutDoc), reduced to the
// plain boxes, frames and connections the keeper reads.
//
//   bun scripts/arrange/fixtures.ts [name-filter]
//
// The keeper may import nothing from the rest of the package, so its tests
// cannot lay a diagram out themselves. This script does it once and writes
// one JSON Lines file per diagram into src/arrange/__fixtures__: a header
// line, then one line per frame, box and connection. Run it again after a
// change to layout.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { coerceDoc } from '../../src/coerce/coerce.ts';
import { layoutDoc } from '../../src/layout/index.ts';
import { fromMermaid } from '../../src/mermaid/index.ts';
import type { DiagramDoc } from '../../src/model/types.ts';
import { frameInsets, frameMinWidth } from '../../src/routing/frames.ts';
import { defaultShapeRegistry } from '../../src/shapes/registry.ts';
import { measure } from '../../src/svg/measure/measure.ts';
import { DEFAULT_FACES } from '../../src/text/faces/default.ts';
import { createTableMeasurer } from '../../src/text/measure.ts';

const ROOT = join(import.meta.dir, '..', '..', '..', '..');
const OUT = join(import.meta.dir, '..', '..', 'src', 'arrange', '__fixtures__');
const measurer = createTableMeasurer(DEFAULT_FACES);
const shapes = defaultShapeRegistry;

const SOURCES: { name: string; path: string }[] = [
  { name: 'erd-300', path: 'corpus/stress/erd-300.json' },
  { name: 'services-2000', path: 'corpus/stress/services-2000.json' },
  { name: 'architecture', path: 'corpus/mermaid/flowchart/architecture.mmd' },
  { name: 'k8s-cluster', path: 'corpus/mermaid/flowchart/k8s-cluster.mmd' },
];

function read(path: string): DiagramDoc {
  const text = readFileSync(join(ROOT, path), 'utf8');
  if (path.endsWith('.mmd')) {
    const out = fromMermaid(text);
    if (out.status !== 'ok') throw new Error(`${path}: ${out.status}`);
    return out.doc;
  }
  return coerceDoc(JSON.parse(text)).doc;
}

const r = (v: number): number => Math.round(v * 100) / 100 + 0;

async function write(src: { name: string; path: string }): Promise<void> {
  const doc = read(src.path);
  const measured = measure(doc, { shapes, measurer });
  const t = performance.now();
  const out = await layoutDoc(doc, measured.sizes, { shapes, worker: false });
  const ms = performance.now() - t;
  if (!out.ok) throw new Error(`${src.name}: layout failed`);
  const g = out.geometry;
  const titles = new Map(measured.sizes.groupTitles.map(t => [t.id, t]));
  const groups = new Map((doc.groups ?? []).map(x => [x.id, x]));
  const frameIds = new Set(g.groups.map(f => f.id));
  // The nearest enclosing group that is drawn.
  const drawn = (id: string | undefined): string | undefined => {
    let p = id;
    while (p && !frameIds.has(p)) p = groups.get(p)?.parent;
    return p;
  };
  const lines: unknown[] = [
    { name: src.name, source: src.path, flow: doc.direction ?? 'TB' },
  ];
  for (const f of g.groups) {
    const title = titles.get(f.id);
    const parent = drawn(groups.get(f.id)?.parent);
    lines.push({
      frame: f.id,
      pad: frameInsets(title),
      minW: frameMinWidth(title),
      ...(parent && { parent }),
    });
  }
  const docNodes = new Map(doc.nodes.map(n => [n.id, n]));
  for (const n of g.nodes) {
    const frame = drawn(docNodes.get(n.id)?.group);
    lines.push({
      box: n.id,
      at: [r(n.x), r(n.y), r(n.w), r(n.h)],
      ...(frame && { frame }),
    });
  }
  const ids = new Set([...g.nodes.map(n => n.id), ...frameIds]);
  for (const e of doc.edges)
    if (ids.has(e.from) && ids.has(e.to))
      lines.push({ from: e.from, to: e.to });
  mkdirSync(OUT, { recursive: true });
  writeFileSync(
    join(OUT, `${src.name}.jsonl`),
    `${lines.map(l => JSON.stringify(l)).join('\n')}\n`
  );
  console.log(
    `${src.name}: ${g.nodes.length} boxes, ${g.groups.length} frames, ` +
      `laid out in ${Math.round(ms)} ms`
  );
}

const filter = process.argv[2];
for (const src of SOURCES)
  if (!filter || src.name.includes(filter)) await write(src);
