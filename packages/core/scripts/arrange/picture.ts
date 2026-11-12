// Draws the layout keeper at work, before and after, as plain SVG in one
// HTML page: a queue added between two services, ten tables added to the
// 300-table ERD, a node that grows, a node added into a frame, and corpus
// flowcharts arriving line by line as a strip of frames.
//
//   bun scripts/arrange/picture.ts <out.html> [--shots <dir>]
//
// Boxes the keeper placed are green, boxes it moved are orange with a
// dashed outline where they were, and everything else is grey. --shots
// also opens the page in headless Chrome and saves one PNG per section.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Geometry, Rect } from '../../src/geometry/types.ts';
import { layoutDoc } from '../../src/layout/index.ts';
import type { LayoutDocOptions } from '../../src/layout/layout-doc.ts';
import { fromMermaid } from '../../src/mermaid/index.ts';
import type { DiagramDoc, DiagramNode } from '../../src/model/types.ts';
import { defaultShapeRegistry } from '../../src/shapes/registry.ts';
import { measure } from '../../src/svg/measure/measure.ts';
import { DEFAULT_FACES } from '../../src/text/faces/default.ts';
import { createTableMeasurer } from '../../src/text/measure.ts';
import { findChrome, openChrome } from '../text/lib/chrome.ts';

const ROOT = join(import.meta.dir, '..', '..', '..', '..');
const FIXTURES = join(
  import.meta.dir,
  '..',
  '..',
  'src',
  'arrange',
  '__fixtures__'
);
const measurer = createTableMeasurer(DEFAULT_FACES);
const shapes = defaultShapeRegistry;

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const out = args[0];
const shots = flag('--shots');
if (!out || out.startsWith('--')) {
  console.log(
    'usage: bun scripts/arrange/picture.ts <out.html> [--shots <dir>]'
  );
  process.exit(1);
}

interface Laid {
  geometry: Geometry;
  placed: Set<string>;
  moved: Set<string>;
}

async function lay(
  doc: DiagramDoc,
  options: LayoutDocOptions = {}
): Promise<Laid> {
  const sizes = measure(doc, { shapes, measurer }).sizes;
  const o = await layoutDoc(doc, sizes, { shapes, worker: false, ...options });
  if (!o.ok) throw new Error(`layout failed: ${o.reason}`);
  return {
    geometry: o.geometry,
    placed: new Set(o.arranged?.placed ?? []),
    moved: new Set(o.arranged?.moved ?? []),
  };
}

/** The document with every node at the place the geometry gives it. */
function pinAll(doc: DiagramDoc, g: Geometry): DiagramDoc {
  const at = new Map(g.nodes.map(n => [n.id, n]));
  return {
    ...doc,
    nodes: doc.nodes.map(n => {
      const b = at.get(n.id);
      return b ? { ...n, x: b.x, y: b.y } : n;
    }),
  };
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A plain drawing of geometry: frames dashed, nodes as boxes named by id,
 *  edges as lines. */
function svg(
  l: Laid,
  options: {
    width?: number;
    crop?: Rect;
    before?: Geometry;
    labels?: boolean;
  } = {}
): string {
  const g = l.geometry;
  const view = options.crop ?? g.bounds;
  const pad = 20;
  const vx = view.x - pad;
  const vy = view.y - pad;
  const vw = view.w + 2 * pad;
  const vh = view.h + 2 * pad;
  const width = options.width ?? Math.min(560, vw);
  const height = (width * vh) / vw;
  const k = vw / width;
  const parts: string[] = [];
  for (const f of g.groups)
    parts.push(
      `<rect x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" rx="6" fill="#f4f6fb" stroke="#8a94a6" stroke-dasharray="${5 * k} ${4 * k}" stroke-width="${k}"/>`
    );
  for (const e of g.edges)
    parts.push(
      `<polyline points="${e.points.map(p => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="#9aa3b2" stroke-width="${1.2 * k}"/>`
    );
  const old = new Map((options.before?.nodes ?? []).map(n => [n.id, n]));
  for (const n of g.nodes) {
    const was = old.get(n.id);
    if (l.moved.has(n.id) && was)
      parts.push(
        `<rect x="${was.x}" y="${was.y}" width="${was.w}" height="${was.h}" fill="none" stroke="#e08a1e" stroke-dasharray="${4 * k} ${3 * k}" stroke-width="${k}"/>`
      );
  }
  for (const n of g.nodes) {
    const fill = l.placed.has(n.id)
      ? '#3fae6a'
      : l.moved.has(n.id)
        ? '#f2a541'
        : '#d9dde5';
    parts.push(
      `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="4" fill="${fill}" stroke="#4b5363" stroke-width="${k}"/>`
    );
    if (options.labels !== false)
      parts.push(
        `<text x="${n.x + n.w / 2}" y="${n.y + n.h / 2}" font-size="${Math.min(14, n.h / 3)}" text-anchor="middle" dominant-baseline="middle" fill="#1d2330">${esc(n.id)}</text>`
      );
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${vx} ${vy} ${vw} ${vh}">${parts.join('')}</svg>`;
}

function figure(caption: string, body: string): string {
  return `<figure>${body}<figcaption>${esc(caption)}</figcaption></figure>`;
}

const sections: string[] = [];
function section(id: string, title: string, note: string, figures: string[]) {
  sections.push(
    `<section id="${id}"><h2>${esc(title)}</h2><p>${esc(note)}</p><div class="row">${figures.join('')}</div></section>`
  );
}

// 1. A queue between two services.
{
  const base: DiagramDoc = {
    version: 1,
    nodes: [
      { id: 'web', label: 'Web app' },
      { id: 'api', label: 'API' },
      { id: 'worker', label: 'Worker' },
      { id: 'db', label: 'Database', shape: 'cylinder' },
      { id: 'cache', label: 'Cache', shape: 'cylinder' },
    ],
    edges: [
      { id: 'e1', from: 'web', to: 'api' },
      { id: 'e2', from: 'api', to: 'worker' },
      { id: 'e3', from: 'worker', to: 'db' },
      { id: 'e4', from: 'api', to: 'cache' },
    ],
  };
  const before = await lay(base);
  const next: DiagramDoc = {
    ...pinAll(base, before.geometry),
    nodes: [
      ...pinAll(base, before.geometry).nodes,
      { id: 'queue', label: 'Queue' },
    ],
    edges: [
      base.edges[0],
      { id: 'e5', from: 'api', to: 'queue' },
      { id: 'e6', from: 'queue', to: 'worker' },
      base.edges[2],
      base.edges[3],
    ] as DiagramDoc['edges'],
  };
  const after = await lay(next);
  // The same change when the old nodes are held only by an earlier layout:
  // the queue goes in line and what follows is pushed down.
  const unpinned: DiagramDoc = {
    ...next,
    nodes: [...base.nodes, { id: 'queue', label: 'Queue' }],
  };
  const held = await lay(unpinned, { previous: before.geometry });
  section(
    'queue',
    'A queue between the API and the worker',
    'Pinned by their author, the API, worker, database and cache keep their places and the queue goes beside, level between the two it connects. Held only by the earlier layout, the queue goes in line and the worker and database are pushed along the flow just enough.',
    [
      figure('before', svg(before)),
      figure(
        'after, positions pinned',
        svg(after, { before: before.geometry })
      ),
      figure(
        'after, held by the earlier layout',
        svg(held, { before: before.geometry })
      ),
    ]
  );
}

// 2. Ten tables added to the 300-table ERD.
{
  const base = JSON.parse(
    readFileSync(join(ROOT, 'corpus/stress/erd-300.json'), 'utf8')
  ) as DiagramDoc;
  const at = new Map<string, number[]>();
  for (const line of readFileSync(
    join(FIXTURES, 'erd-300.jsonl'),
    'utf8'
  ).split('\n')) {
    if (!line) continue;
    const l = JSON.parse(line) as { box?: string; at?: number[] };
    if (l.box && l.at) at.set(l.box, l.at);
  }
  const nodes: DiagramNode[] = base.nodes.map(n => {
    const p = at.get(n.id) as number[];
    return { ...n, x: p[0], y: p[1] };
  });
  const edges = [...base.edges];
  const added = [...nodes];
  for (let i = 0; i < 10; i++) {
    const like = base.nodes[(i * 37) % base.nodes.length] as DiagramNode;
    const from = base.nodes[(i * 29 + 7) % base.nodes.length] as DiagramNode;
    added.push({
      id: `added_${i}`,
      label: `added_${i}`,
      shape: 'rect',
      stereotype: 'table',
      ...(like.compartments && { compartments: like.compartments }),
    });
    edges.push({ id: `added_link_${i}`, from: from.id, to: `added_${i}` });
  }
  const t = performance.now();
  const after = await lay({ ...base, nodes: added, edges });
  const ms = performance.now() - t;
  const crops = [0, 3, 7].map(i => {
    const n = after.geometry.nodes.find(x => x.id === `added_${i}`) as Rect;
    const from = after.geometry.nodes.find(
      x => x.id === edges.find(e => e.to === `added_${i}`)?.from
    ) as Rect;
    const x0 = Math.min(n.x, from.x) - 400;
    const y0 = Math.min(n.y, from.y) - 400;
    const x1 = Math.max(n.x + n.w, from.x + from.w) + 400;
    const y1 = Math.max(n.y + n.h, from.y + from.h) + 400;
    return figure(
      `around added_${i} and the table pointing to it`,
      svg(after, { crop: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, width: 420 })
    );
  });
  section(
    'erd',
    'Ten tables added to the 300-table ERD',
    `No old table moves; the ten new ones (green) go after the table that points to each. Laid out with routing in ${Math.round(ms)} ms.`,
    [
      figure(
        'the whole diagram after',
        svg(after, { width: 260, labels: false })
      ),
      ...crops,
    ]
  );
}

// 3. A node that grows.
{
  const base: DiagramDoc = {
    version: 1,
    direction: 'LR',
    nodes: [
      { id: 'a', label: 'Start' },
      { id: 'b', label: 'Check' },
      { id: 'c', label: 'Ship' },
      { id: 'd', label: 'Bill' },
      { id: 'e', label: 'Done' },
      { id: 'f', label: 'Notify' },
    ],
    edges: [
      { id: 'ab', from: 'a', to: 'b' },
      { id: 'bc', from: 'b', to: 'c' },
      { id: 'bd', from: 'b', to: 'd' },
      { id: 'ce', from: 'c', to: 'e' },
      { id: 'de', from: 'd', to: 'e' },
      { id: 'df', from: 'd', to: 'f' },
    ],
  };
  const before = await lay(base);
  const next: DiagramDoc = {
    ...base,
    nodes: base.nodes.map(n =>
      n.id === 'b'
        ? {
            ...n,
            label:
              'Check the order, the stock and the address\nagainst every rule we have',
          }
        : n
    ),
  };
  const after = await lay(next, { previous: before.geometry });
  section(
    'grow',
    'A node whose label grew',
    'b keeps its corner and grows; the boxes in its way are pushed just clear, and the push travels on.',
    [
      figure('before', svg(before)),
      figure('after', svg(after, { before: before.geometry })),
    ]
  );
}

// 4. A node added into a frame.
{
  const read = fromMermaid(
    readFileSync(
      join(ROOT, 'corpus/mermaid/flowchart/architecture.mmd'),
      'utf8'
    )
  );
  if (read.status !== 'ok') throw new Error('architecture.mmd did not read');
  const base = read.doc;
  const before = await lay(base);
  const pinned = pinAll(base, before.geometry);
  const next: DiagramDoc = {
    ...pinned,
    nodes: [
      ...pinned.nodes,
      { id: 'SEARCH', label: 'Search service', group: 'Services' },
      { id: 'IDX', label: 'Search index', shape: 'cylinder', group: 'Data' },
    ],
    edges: [
      ...pinned.edges,
      { id: 'n1', from: 'GW', to: 'SEARCH' },
      { id: 'n2', from: 'SEARCH', to: 'IDX' },
    ],
  };
  const after = await lay(next);
  section(
    'frame',
    'A service and an index added into their frames',
    'Each new node goes inside its group, whose frame grows to hold it; no node that was there moves.',
    [
      figure('before', svg(before, { width: 520 })),
      figure('after', svg(after, { before: before.geometry, width: 520 })),
    ]
  );
}

// 5. Flowcharts arriving line by line.
for (const name of ['architecture', 'k8s-cluster', 'microservices-mesh']) {
  const lines = readFileSync(
    join(ROOT, `corpus/mermaid/flowchart/${name}.mmd`),
    'utf8'
  ).split('\n');
  let previous: Geometry | undefined;
  const frames: string[] = [];
  for (let k = 1; k <= lines.length; k++) {
    const r = fromMermaid(`${lines.slice(0, k).join('\n')}\n`, {
      streaming: true,
    });
    if (r.status !== 'ok' || r.doc.nodes.length === 0) continue;
    const l = await lay(r.doc, previous ? { previous } : {});
    frames.push(
      figure(
        `line ${k}`,
        svg(l, {
          width: 170,
          ...(previous && { before: previous }),
          labels: false,
        })
      )
    );
    previous = l.geometry;
  }
  section(
    `stream-${name}`,
    `${name}.mmd arriving line by line`,
    'Each frame is laid out from the one before: new nodes green, nodes that moved orange.',
    frames
  );
}

const html =
  '<!doctype html><html><head><meta charset="utf-8"><title>Layout keeper</title><style>' +
  'body{font:14px system-ui,sans-serif;margin:24px;color:#1d2330}' +
  'section{margin-bottom:40px}.row{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start}' +
  'figure{margin:0;border:1px solid #e3e6ec;padding:8px;background:#fff}' +
  'figcaption{font-size:12px;color:#5b6475;margin-top:4px}' +
  '</style></head><body><h1>The layout keeper</h1>' +
  sections.join('') +
  '</body></html>';
const file = resolve(out);
writeFileSync(file, html);
console.log(`wrote ${file}`);

if (shots) {
  const chrome = findChrome();
  if (!chrome) console.log('no Chrome found; skipping screenshots');
  else {
    mkdirSync(shots, { recursive: true });
    const session = await openChrome(chrome);
    await session.page.setViewport({ width: 1400, height: 1000 });
    await session.page.goto(pathToFileURL(file).href);
    const names = await session.page.$$eval('section', s => s.map(x => x.id));
    for (const id of names) {
      const el = await session.page.$(`section[id="${id}"]`);
      if (!el) continue;
      const path = resolve(shots, `${id}.png`);
      await el.screenshot({ path: path as `${string}.png` });
      console.log(`  ${path}`);
    }
    await session.browser.close();
  }
}
