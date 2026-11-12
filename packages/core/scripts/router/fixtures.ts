// Writes the router's test fixtures: corpus diagrams laid out by the real
// chain (fromMermaid or coerceDoc, measure, layoutDoc), turned into the
// router's input exactly as the routing module builds it (obstacles with
// their outlines, frames, sides and exact ports from the document's ports,
// a run per end from its arrowhead, label sizes, the router options).
//
//   bun scripts/router/fixtures.ts [name-filter]
//
// The router may import nothing from the rest of the package, so its tests
// cannot lay a diagram out themselves. This script does it once and writes
// one JSON Lines file per diagram into src/router/__fixtures__: a header
// line with the options, then one line per frame, shape outline, node and
// edge. Each edge carries the route ELK's layout draws for it (`current`),
// so the picture script can show both side by side. Run it again after a
// change to layout or routing.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { coerceDoc } from '../../src/coerce/coerce.ts';
import type { Geometry } from '../../src/geometry/types.ts';
import { layoutDoc } from '../../src/layout/index.ts';
import { testSizes } from '../../src/layout/test-sizes.ts';
import { fromMermaid } from '../../src/mermaid/index.ts';
import type { DiagramDoc } from '../../src/model/types.ts';
import { DocRouting } from '../../src/routing/input.ts';
import { defaultShapeRegistry } from '../../src/shapes/registry.ts';
import { measure } from '../../src/svg/measure/measure.ts';
import { DEFAULT_FACES } from '../../src/text/faces/default.ts';
import { createTableMeasurer } from '../../src/text/measure.ts';

const ROOT = join(import.meta.dir, '..', '..', '..', '..');
const OUT = join(import.meta.dir, '..', '..', 'src', 'router', '__fixtures__');
const measurer = createTableMeasurer(DEFAULT_FACES);
const shapes = defaultShapeRegistry;

interface Source {
  name: string;
  path: string;
  /** Keep only the first `cut` nodes, the edges between them and the
   *  frames they use: a smaller diagram of the same character. */
  cut?: number;
  /** Sized with the layout tests' simple sizes and routed where ELK put
   *  each node, as the routing module's corpus test does. */
  placed?: true;
}

const SOURCES: Source[] = [
  ...[
    'architecture',
    'checkout-flow',
    'ci-cd-pipeline',
    'data-pipeline',
    'document-approval-shapes',
    'k8s-cluster',
    'long-labels-incident',
    'microservices-mesh',
    'ml-training-bt',
    'rtl-financing-request',
  ].map(n => ({ name: n, path: `corpus/mermaid/flowchart/${n}.mmd` })),
  ...[
    'flowchart/architecture',
    'network/aws-three-tier',
    'network/branch-office',
    'state/order-lifecycle',
    'er/saas-billing',
    'class/event-sourcing',
    'org/engineering-org',
  ].map(n => ({
    name: n.replace('/', '-'),
    path: `corpus/json/${n}.json`,
  })),
  { name: 'cycles-claims-150', path: 'corpus/stress/cycles-claims-150.json' },
  { name: 'fan-out-300', path: 'corpus/stress/fan-out-300.json' },
  { name: 'erd-300', path: 'corpus/stress/erd-300.json' },
  {
    name: 'erd-300-placed',
    path: 'corpus/stress/erd-300.json',
    placed: true,
  },
  { name: 'long-chain-800', path: 'corpus/stress/long-chain-800.json' },
  {
    name: 'services-200',
    path: 'corpus/stress/services-2000.json',
    cut: 200,
  },
  {
    name: 'services-500',
    path: 'corpus/stress/services-2000.json',
    cut: 500,
  },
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

function cutDoc(doc: DiagramDoc, n: number): DiagramDoc {
  const nodes = doc.nodes.slice(0, n);
  const ids = new Set(nodes.map(x => x.id));
  const groups = new Map((doc.groups ?? []).map(g => [g.id, g]));
  const used = new Set<string>();
  for (const x of nodes) {
    let g = x.group;
    while (g && !used.has(g)) {
      used.add(g);
      g = groups.get(g)?.parent;
    }
  }
  return {
    ...doc,
    nodes,
    groups: (doc.groups ?? []).filter(g => used.has(g.id)),
    edges: doc.edges.filter(e => ids.has(e.from) && ids.has(e.to)),
  };
}

/** The document with every node where `g` put it, so it is routed as
 *  given; old waypoints belong to old positions and go. */
function asPlaced(doc: DiagramDoc, g: Geometry): DiagramDoc {
  const boxes = new Map(g.nodes.map(n => [n.id, n]));
  const groups = new Map(g.groups.map(x => [x.id, x]));
  return {
    ...doc,
    nodes: doc.nodes.map(n => {
      const b = boxes.get(n.id);
      return b ? { ...n, x: b.x, y: b.y, w: b.w, h: b.h } : n;
    }),
    edges: doc.edges.map(({ waypoints: _w, ...e }) => e),
    ...(doc.groups && {
      groups: doc.groups.map(x => {
        const b = groups.get(x.id);
        return b ? { ...x, x: b.x, y: b.y, w: b.w, h: b.h } : x;
      }),
    }),
  };
}

const pairs = (pts: { x: number; y: number }[]): number[] =>
  pts.flatMap(p => [p.x, p.y]);
/** To 0.01, for outlines (the router reads them as given, so a
 *  hundredth of a unit changes no route that matters) and today's
 *  routes, which only the pictures draw. */
const r = (v: number): number => Math.round(v * 100) / 100 + 0;

async function write(src: Source): Promise<void> {
  let doc = read(src.path);
  if (src.cut) doc = cutDoc(doc, src.cut);
  const sizes = src.placed
    ? testSizes(doc)
    : measure(doc, { shapes, measurer }).sizes;
  const t = performance.now();
  const free = {
    ...doc,
    nodes: doc.nodes.map(({ x: _x, y: _y, ...n }) => n),
  };
  const out = await layoutDoc(free, sizes, { shapes, worker: false });
  const ms = performance.now() - t;
  if (!out.ok) throw new Error(`${src.name}: layout failed`);
  let g = out.geometry;
  const current = new Map(g.edges.map(e => [e.id, e.points]));
  if (src.placed) {
    doc = asPlaced(doc, g);
    const again = await layoutDoc(doc, sizes, { shapes, worker: false });
    if (!again.ok) throw new Error(`${src.name}: placing failed`);
    g = again.geometry;
  }
  const routing = new DocRouting(doc, g, sizes, { shapes });
  const input = routing.input();
  const lines: unknown[] = [
    {
      name: src.name,
      source:
        src.path +
        (src.cut ? ` (first ${src.cut} nodes)` : '') +
        (src.placed ? ' (placed where layout put it)' : ''),
      direction: doc.direction ?? 'TB',
      options: routing.options,
    },
  ];
  for (const f of input.frames ?? [])
    lines.push({ frame: f.id, box: [f.x, f.y, f.w, f.h] });
  // Outlines are written once each, relative to the box's corner, and
  // nodes name theirs by number: most nodes of a diagram share a few.
  const outlines = new Map<string, number>();
  const nodeLines: unknown[] = [];
  for (const n of input.obstacles) {
    let outline: number | undefined;
    if (n.outline) {
      const key = JSON.stringify(
        n.outline.map(poly =>
          pairs(poly.map(p => ({ x: r(p.x - n.x), y: r(p.y - n.y) })))
        )
      );
      outline = outlines.get(key);
      if (outline === undefined) {
        outline = outlines.size;
        outlines.set(key, outline);
        lines.push({ outline, polygons: JSON.parse(key) });
      }
    }
    nodeLines.push({
      node: n.id,
      box: [n.x, n.y, n.w, n.h],
      ...(outline !== undefined && { outline }),
    });
  }
  lines.push(...nodeLines);
  for (const e of input.edges)
    lines.push({
      edge: e.id,
      from: e.from,
      to: e.to,
      ...(e.loopSide && { loopSide: e.loopSide }),
      ...(e.waypoints && { waypoints: pairs(e.waypoints) }),
      ...(e.label && { label: [e.label.w, e.label.h] }),
      current: pairs(current.get(e.id) ?? []).map(r),
    });
  mkdirSync(OUT, { recursive: true });
  writeFileSync(
    join(OUT, `${src.name}.jsonl`),
    `${lines.map(l => JSON.stringify(l)).join('\n')}\n`
  );
  console.log(
    `${src.name}: ${input.obstacles.length} nodes, ` +
      `${input.frames?.length ?? 0} frames, ${input.edges.length} edges, ` +
      `laid out in ${Math.round(ms)} ms`
  );
}

const filter = process.argv[2];
for (const src of SOURCES)
  if (!filter || src.name.includes(filter)) await write(src);
