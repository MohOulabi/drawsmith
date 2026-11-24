// Draws snapping at work as plain SVG in one HTML page: some twenty named
// cases, each with the still boxes, where the pointer asked the moving set
// to go and where it was snapped to, and the guides the answer carries.
//
//   bun scripts/snap/picture.ts <out.html> [--shots <dir>]
//
// Still boxes are grey with their ids. The moving set where it started is
// a faint dashed outline, where the pointer asked for it a red dashed
// outline, and where it was snapped to solid blue. Alignment guides are
// magenta lines; gap markers are orange, with their size; size markers
// are green, one beyond each box of the size. --shots also
// opens each case in headless Chrome and saves one PNG per case.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  createSnap,
  type SnapBox,
  type SnapGuide,
  type SnapHandle,
  type SnapOptions,
  type SnapPort,
  type SnapRect,
  snapPort,
} from '../../src/snap/index.ts';

const args = process.argv.slice(2);
const out = args[0];
const shotsAt = args.indexOf('--shots');
const shots = shotsAt >= 0 ? args[shotsAt + 1] : undefined;
if (!out || out.startsWith('--')) {
  console.log('usage: bun scripts/snap/picture.ts <out.html> [--shots <dir>]');
  process.exit(1);
}

function box(id: string, x: number, y: number, w = 100, h = 50): SnapBox {
  return { id, x, y, w, h };
}

interface Drawn {
  still: SnapBox[];
  start: SnapRect[];
  asked: SnapRect[];
  snapped: SnapRect[];
  guides: readonly SnapGuide[];
  ports?: SnapPort[];
  points?: { asked: [number, number]; snapped: [number, number] };
  note: string;
}

interface Case {
  id: string;
  title: string;
  run(): Drawn;
}

function shift(rects: SnapRect[], dx: number, dy: number): SnapRect[] {
  return rects.map(r => ({ x: r.x + dx, y: r.y + dy, w: r.w, h: r.h }));
}

function moveCase(
  id: string,
  title: string,
  still: SnapBox[],
  moving: SnapRect[],
  dx: number,
  dy: number,
  options: SnapOptions = {}
): Case {
  return {
    id,
    title,
    run() {
      const a = createSnap(still, options).move(moving, dx, dy);
      return {
        still,
        start: moving,
        asked: shift(moving, dx, dy),
        snapped: shift(moving, a.dx, a.dy),
        guides: a.guides,
        note:
          `asked (${dx}, ${dy}), snapped (${a.dx}, ${a.dy}); ` +
          `across: ${a.x ?? 'none'}, down: ${a.y ?? 'none'}`,
      };
    },
  };
}

function resizeCase(
  id: string,
  title: string,
  still: SnapBox[],
  b: SnapRect,
  handle: SnapHandle,
  dx: number,
  dy: number,
  options: SnapOptions = {}
): Case {
  return {
    id,
    title,
    run() {
      const a = createSnap(still, options).resize(b, handle, dx, dy);
      const asked = createSnap([]).resize(b, handle, dx, dy).box;
      return {
        still,
        start: [b],
        asked: [asked],
        snapped: [a.box],
        guides: a.guides,
        note:
          `handle ${handle}, asked (${dx}, ${dy}); box ` +
          `${a.box.x},${a.box.y} ${a.box.w}x${a.box.h}; ` +
          `across: ${a.x ?? 'none'}, down: ${a.y ?? 'none'}`,
      };
    },
  };
}

const ROW = [box('a', 0, 0), box('b', 150, 0)];
const GRID = [
  box('a', 0, 0),
  box('b', 160, 0, 80, 50),
  box('c', 300, 0, 120, 50),
  box('d', 0, 120, 120, 70),
  box('e', 200, 140, 60, 40),
];

const CASES: Case[] = [
  moveCase(
    'nothing-in-reach',
    'Nothing in reach: the movement comes back as asked, with no guides',
    [box('a', 0, 0), box('b', 0, 200)],
    [box('m', 250, 60, 60, 40)],
    17,
    23
  ),
  moveCase(
    'both-axes',
    'Each axis snaps on its own: left edge to b, top to a',
    [box('a', 0, 0), box('b', 300, 200, 80, 40)],
    [box('m', 150, 100, 60, 30)],
    153,
    -98
  ),
  moveCase(
    'centres',
    'Centres line up with a column, every box on the line named',
    [box('a', 0, 0), box('b', 0, 200), box('c', 20, 300, 60, 30)],
    [box('m', 200, 100, 40, 40)],
    -168,
    4
  ),
  moveCase(
    'like-with-like',
    "A top two units from a's middle stays where it is: edges meet edges, centres meet centres",
    [box('a', 0, 0)],
    [box('m', 300, 100, 60, 40)],
    0,
    -73
  ),
  moveCase(
    'centre-to-centre',
    "The same box a little lower: its middle meets a's middle",
    [box('a', 0, 0)],
    [box('m', 300, 100, 60, 40)],
    0,
    -93
  ),
  moveCase(
    'between-two',
    'Equal gaps on both sides between two boxes',
    [box('a', 0, 0), box('c', 300, 0)],
    [box('m', 150, 120)],
    4,
    -118
  ),
  moveCase(
    'row-of-three',
    'A row of three: the third box takes the gap of the first two',
    ROW,
    [box('m', 0, 150)],
    303,
    -149
  ),
  moveCase(
    'longer-row',
    'Continuing a row backwards: every equal gap along it is marked',
    [box('a', 0, 0), box('b', 130, 0), box('c', 260, 0)],
    [box('m', 0, 140)],
    -128,
    -137
  ),
  moveCase(
    'column',
    'A column: spacing down, and left edges lined up across',
    [box('a', 0, 0), box('b', 0, 80)],
    [box('m', 220, 250)],
    -217,
    -88
  ),
  moveCase(
    'moving-set',
    'Two boxes moved as one set: the box round them lines up with a above',
    [box('a', 400, 0, 100, 60)],
    [box('m1', 0, 150, 40, 40), box('m2', 60, 170, 40, 40)],
    397,
    0
  ),
  moveCase(
    'guide-beats-grid',
    'Grid of 20 on: a guide in reach wins over a nearer grid line',
    [box('a', 103, 0)],
    [box('m', 0, 120, 50, 50)],
    101,
    9,
    { grid: 20 }
  ),
  moveCase(
    'grid-only',
    'Grid of 20, no box in reach: the corner goes to the grid',
    [box('a', 0, 0)],
    [box('m', 160, 120, 50, 50)],
    43,
    37,
    { grid: 20 }
  ),
  moveCase(
    'zoomed-out',
    'Zoomed out to 0.5: the reach doubles to 12, so a left edge 10 off still snaps',
    [box('a', 100, 0)],
    [box('m', 0, 100, 30, 30)],
    110,
    0,
    { zoom: 0.5 }
  ),
  moveCase(
    'busy',
    'A busy patch: the nearest of many candidates on each axis',
    GRID,
    [box('m', 420, 100, 80, 50)],
    -122,
    18
  ),
  moveCase(
    'three-lines',
    'As wide as a and set under it: the left edge, the centre and the right edge all line up',
    [box('a', 0, 0, 140, 50)],
    [box('m', 60, 130, 140, 50)],
    -57,
    0
  ),
  moveCase(
    'two-lines',
    'Narrower than a: its left edge lines up, and only the lines that hold are drawn',
    [box('a', 0, 0, 140, 50), box('b', 90, 240, 50, 40)],
    [box('m', 60, 130, 90, 50)],
    -57,
    0
  ),
  moveCase(
    'line-and-gaps',
    'A row continued and level with it: the gaps and the three lines across together',
    [box('a', 0, 0), box('b', 150, 0)],
    [box('m', 0, 150)],
    302,
    -147
  ),
  moveCase(
    'bend-one-line',
    "A bend, a box of no size: one line on b's edge, where its start and its end are the same place",
    [box('a', 0, 0), box('b', 200, 120)],
    [{ x: 120, y: 40, w: 0, h: 0 }],
    77,
    30
  ),
  resizeCase(
    'resize-corner',
    'Resizing by the bottom-right corner: right edge to q, bottom to r',
    [box('q', 203, 0, 40, 40), box('r', 0, 157, 60, 40)],
    box('b', 0, 0, 100, 100),
    'se',
    100,
    55
  ),
  resizeCase(
    'resize-spacing',
    'Resizing the right edge to match the gap on the left',
    [box('a', 0, 0), box('c', 400, 0)],
    box('m', 150, 0, 150, 50),
    'e',
    47,
    0
  ),
  resizeCase(
    'resize-same-width',
    'Resizing to the width of a, in the same column: a marker under each',
    [box('a', 0, 0, 140, 50)],
    box('m', 20, 130),
    'e',
    37,
    0
  ),
  resizeCase(
    'resize-same-height',
    'Resizing to the height of a, in the same row: a marker beside each',
    [box('a', 0, 0, 100, 80)],
    box('m', 160, 10),
    's',
    0,
    27
  ),
  resizeCase(
    'resize-size-and-edge',
    'Straight under a: its right edge and its width are one place, the line decides and both are drawn',
    [box('a', 0, 0, 140, 50)],
    box('m', 0, 130),
    'e',
    37,
    0
  ),
  resizeCase(
    'resize-size-off',
    'The same resize with sameSize off: the edge stays where it was asked',
    [box('a', 0, 0, 140, 50)],
    box('m', 20, 130),
    'e',
    37,
    0,
    { sameSize: false }
  ),
  {
    id: 'ports',
    title: 'An edge end near ports: it attaches to the nearest in reach',
    run() {
      const ports: SnapPort[] = [
        { id: 'top', x: 50, y: 0 },
        { id: 'right', x: 100, y: 25 },
        { id: 'bottom', x: 50, y: 50 },
        { id: 'left', x: 0, y: 25 },
      ];
      const asked: [number, number] = [96, 29];
      const a = snapPort({ x: asked[0], y: asked[1] }, ports);
      return {
        still: [box('n', 0, 0)],
        start: [],
        asked: [],
        snapped: [],
        guides: [],
        ports,
        points: { asked, snapped: [a.x, a.y] },
        note: `asked (96, 29), attached to ${a.port} at (${a.x}, ${a.y}); in reach: ${a.near.join(', ')}`,
      };
    },
  },
];

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function rect(r: SnapRect, attrs: string): string {
  return `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" ${attrs}/>`;
}

function draw(d: Drawn): string {
  const all = [...d.still, ...d.start, ...d.asked, ...d.snapped];
  let x0 = Math.min(...all.map(r => r.x));
  let y0 = Math.min(...all.map(r => r.y));
  let x1 = Math.max(...all.map(r => r.x + r.w));
  let y1 = Math.max(...all.map(r => r.y + r.h));
  for (const g of d.guides)
    if (g.kind === 'align') {
      const [lx, ly, hx, hy] =
        g.axis === 'x'
          ? [g.at, g.from, g.at, g.to]
          : [g.from, g.at, g.to, g.at];
      x0 = Math.min(x0, lx);
      y0 = Math.min(y0, ly);
      x1 = Math.max(x1, hx);
      y1 = Math.max(y1, hy);
    }
  for (const g of d.guides)
    if (g.kind === 'size')
      for (const b of g.boxes) {
        if (g.axis === 'x') y1 = Math.max(y1, b.at + 15);
        else x1 = Math.max(x1, b.at + 15);
      }
  const pad = 30;
  const w = x1 - x0 + 2 * pad;
  const h = y1 - y0 + 2 * pad;
  const parts: string[] = [];
  for (const b of d.still) {
    parts.push(rect(b, 'fill="#e5e7eb" stroke="#6b7280"'));
    parts.push(
      `<text x="${b.x + 6}" y="${b.y + 15}" class="id">${esc(b.id)}</text>`
    );
  }
  for (const r of d.start)
    parts.push(rect(r, 'fill="none" stroke="#9ca3af" stroke-dasharray="2 3"'));
  for (const r of d.asked)
    parts.push(rect(r, 'fill="none" stroke="#dc2626" stroke-dasharray="5 3"'));
  for (const r of d.snapped)
    parts.push(rect(r, 'fill="#3b82f6" fill-opacity="0.35" stroke="#1d4ed8"'));
  for (const g of d.guides) {
    if (g.kind === 'align') {
      const [ax, ay, bx, by] =
        g.axis === 'x'
          ? [g.at, g.from, g.at, g.to]
          : [g.from, g.at, g.to, g.at];
      parts.push(
        `<line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" class="align"/>`
      );
    } else if (g.kind === 'size')
      for (const b of g.boxes) {
        const at = b.at + 10;
        const ticks = [b.start, (b.start + b.end) / 2, b.end];
        const d =
          g.axis === 'x'
            ? `M${b.start} ${at}H${b.end}${ticks.map(x => `M${x} ${at - 5}v10`).join('')}`
            : `M${at} ${b.start}V${b.end}${ticks.map(y => `M${at - 5} ${y}h10`).join('')}`;
        parts.push(`<path d="${d}" class="sized"/>`);
      }
    else if (g.kind === 'gap')
      // A kind this script does not know is not drawn.
      for (const gap of g.gaps) {
        const [ax, ay, bx, by] =
          g.axis === 'x'
            ? [gap.start, gap.at, gap.end, gap.at]
            : [gap.at, gap.start, gap.at, gap.end];
        const tick =
          g.axis === 'x'
            ? `M${ax} ${ay - 5}V${ay + 5}M${bx} ${by - 5}V${by + 5}`
            : `M${ax - 5} ${ay}H${ax + 5}M${bx - 5} ${by}H${bx + 5}`;
        parts.push(
          `<line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" class="gap"/>` +
            `<path d="${tick}" class="gap"/>` +
            `<text x="${(ax + bx) / 2 + (g.axis === 'y' ? 6 : 0)}" y="${(ay + by) / 2 - (g.axis === 'x' ? 6 : 0)}" class="size" text-anchor="${g.axis === 'x' ? 'middle' : 'start'}">${g.size}</text>`
        );
      }
  }
  for (const p of d.ports ?? [])
    parts.push(`<circle cx="${p.x}" cy="${p.y}" r="4" class="port"/>`);
  if (d.points) {
    const [ax, ay] = d.points.asked;
    const [sx, sy] = d.points.snapped;
    parts.push(
      `<circle cx="${ax}" cy="${ay}" r="3" fill="#dc2626"/>` +
        `<line x1="${ax}" y1="${ay}" x2="${sx}" y2="${sy}" stroke="#dc2626" stroke-dasharray="2 2"/>` +
        `<circle cx="${sx}" cy="${sy}" r="6" fill="none" stroke="#1d4ed8" stroke-width="2"/>`
    );
  }
  const scale = Math.min(2, 520 / w, 340 / h);
  return (
    `<svg viewBox="${x0 - pad} ${y0 - pad} ${w} ${h}" ` +
    `width="${Math.round(w * scale)}" height="${Math.round(h * scale)}">` +
    `${parts.join('')}</svg>`
  );
}

const sections = CASES.map(c => {
  const d = c.run();
  const list = d.guides
    .map(g =>
      g.kind === 'align'
        ? `align ${g.axis} at ${g.at} (${g.side}): ${g.boxes.map(b => `${b.id} ${b.side}`).join(', ')}`
        : g.kind === 'gap'
          ? `gap ${g.axis} ${g.size}: ${g.gaps.map(x => `${x.before ?? 'moving'}→${x.after ?? 'moving'}`).join(', ')}`
          : g.kind === 'size'
            ? `size ${g.axis} ${g.size}: ${g.boxes.map(b => b.id ?? 'resized').join(', ')}`
            : `a guide of a kind not drawn here, on ${(g as SnapGuide).axis}`
    )
    .map(s => `<li>${esc(s)}</li>`)
    .join('');
  return (
    `<section id="${c.id}"><h2>${esc(c.title)}</h2>${draw(d)}` +
    `<p>${esc(d.note)}</p><ul>${list || '<li>no guides</li>'}</ul></section>`
  );
});

const html =
  '<!doctype html><html><head><meta charset="utf-8"><title>Snapping</title><style>' +
  'body{font:14px system-ui,sans-serif;margin:24px;color:#111;background:#fff}' +
  'main{display:flex;flex-wrap:wrap;gap:16px}' +
  'section{border:1px solid #ddd;padding:12px 16px;width:560px}' +
  'h2{font-size:15px;margin:0 0 8px}p,ul{margin:6px 0;font-size:12px;color:#444}' +
  'svg{display:block;background:#fafafa;margin:auto}' +
  '.id{font-size:11px;fill:#374151}.size{font-size:11px;fill:#c2410c}' +
  '.align{stroke:#db2777;stroke-width:1.5}.gap{stroke:#ea580c;stroke-width:1.5;fill:none}' +
  '.sized{stroke:#059669;stroke-width:1.5;fill:none}' +
  '.port{fill:#fff;stroke:#059669;stroke-width:2}' +
  /* With a case named in the address, only that case is shown, for the
     screenshots. */
  'body.one>h1,body.one>p,body.one section{display:none}body.one section.on{display:block}' +
  '</style></head><body><h1>Snapping</h1><p>Grey: still boxes. Faint dashes: ' +
  'where the moving set started. Red dashes: where the pointer asked. Blue: ' +
  'where it was snapped. Magenta: alignment guides. Orange: equal gaps. ' +
  'Green: sides of one size.</p>' +
  `<main>${sections.join('')}</main>` +
  '<script>const id=location.hash.slice(1);const s=id&&document.getElementById(id);' +
  "if(s){document.body.classList.add('one');s.classList.add('on')}</script>" +
  '</body></html>';

const file = resolve(out);
writeFileSync(file, html);
console.log(`wrote ${file}`);

const CHROMES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];

if (shots) {
  const chrome = CHROMES.find(p => p && existsSync(p));
  if (!chrome) console.log('no Chrome found; skipping screenshots');
  else {
    mkdirSync(shots, { recursive: true });
    for (const c of CASES) {
      const path = resolve(shots, `${c.id}.png`);
      spawnSync(chrome, [
        '--headless',
        '--hide-scrollbars',
        '--window-size=640,520',
        `--screenshot=${path}`,
        `${pathToFileURL(file).href}#${c.id}`,
      ]);
      console.log(`  ${path}`);
    }
  }
}
