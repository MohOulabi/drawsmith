// Draws every built-in shape as a pair, the small picture a palette shows
// beside the node it adds, so a person can see that the two agree:
//
//   bun scripts/svg/corners.ts <dir>
//
// It writes two sheets into <dir>, one in the default theme and one on the
// rounder scale the engine drew before (rect 6, round 12, lifeline 9, soft
// 4, fine 1.5), as HTML and as PNG
// pictures taken in headless Chrome, ten shapes to a picture. Each row shows the preview at the
// palette's size, the same preview at the node's size, and the node as the
// scene draws it at 100%; the last column is the picture palettes drew
// before, the outline worked out at the picture's own size, for contrast.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BUILTIN_SHAPES } from '../../src/model/constants.ts';
import type { DiagramDoc } from '../../src/model/types.ts';
import { renderDiagram } from '../../src/render/render.ts';
import { shapeRegistry } from '../../src/shapes/registry.ts';
import { withCorners } from '../../src/shapes/with-corners.ts';
import { shapePreview } from '../../src/svg/shapes/elements.ts';
import { svgElementToString } from '../../src/svg/shapes/serialize.ts';
import {
  createTheme,
  DEFAULT_THEME,
  type Theme,
} from '../../src/theme/theme.ts';
import { findChrome, openChrome } from '../text/lib/chrome.ts';

const dir = process.argv[2];
if (!dir) {
  console.error('usage: bun scripts/svg/corners.ts <dir>');
  process.exit(1);
}

/** The widest a palette picture is drawn, about as an editor's shape
 *  palette draws one. */
const BOX = 28;
const INK = '#334155';

function previewSvg(theme: Theme, name: string, scale: number): string {
  const def = withCorners(shapeRegistry(), theme.node.radii).get(name);
  const p = shapePreview(def, {
    fill: '#ffffff',
    stroke: INK,
    strokeWidth: theme.node.strokeWidth,
    textSize: theme.node.shapeTextSize,
  });
  const w = Math.max(4, Math.round(p.w * scale));
  const h = Math.max(4, Math.round(p.h * scale));
  return (
    `<svg class="preview" viewBox="${p.viewBox}" width="${w}" height="${h}" overflow="visible">` +
    p.elements.map(svgElementToString).join('') +
    '</svg>'
  );
}

/** What palettes drew before: the outline at the picture's size. */
function oldSvg(name: string): string {
  const def = shapeRegistry().get(name);
  const { w, h } = def.size;
  const s = Math.min(BOX / w, (BOX * 0.72) / h);
  const pw = Math.max(4, Math.round(w * s));
  const ph = Math.max(4, Math.round(h * s));
  return (
    `<svg viewBox="-1 -1 ${pw + 2} ${ph + 2}" width="${pw + 2}" height="${ph + 2}" fill="none" stroke="${INK}" stroke-width="1.25" stroke-linejoin="round">` +
    `<path d="${def.outline(pw, ph, { id: '', shape: name } as never)}"/></svg>`
  );
}

async function nodeSvg(theme: Theme, name: string): Promise<string> {
  const { w, h } = shapeRegistry().get(name).size;
  const doc = {
    version: 1,
    nodes: [{ id: 'n', shape: name, x: 0, y: 0, w, h }],
    edges: [],
  } as DiagramDoc;
  const r = await renderDiagram(doc, {
    theme,
    colors: 'light',
    background: false,
  });
  return r.status === 'ok' ? r.svg : `<p>${r.status}</p>`;
}

async function sheet(title: string, theme: Theme): Promise<string> {
  const rows: string[] = [];
  for (const name of BUILTIN_SHAPES) {
    const { w, h } = shapeRegistry().get(name).size;
    const small = Math.min(BOX / w, (BOX * 0.72) / h);
    rows.push(
      `<tr><th>${name}</th><td>${previewSvg(theme, name, small)}</td>` +
        `<td>${previewSvg(theme, name, 1)}</td>` +
        `<td>${await nodeSvg(theme, name)}</td><td>${oldSvg(name)}</td></tr>`
    );
  }
  const r = theme.node.radii;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>
body{font:13px system-ui,sans-serif;margin:16px;background:#fff;color:#111}
table{border-collapse:collapse}
th,td{padding:8px 14px;border-bottom:1px solid #e5e7eb;vertical-align:middle;text-align:left}
thead th{font-weight:600;color:#555}
.preview *{vector-effect:non-scaling-stroke}
</style></head><body>
<h1 style="font-size:16px">${title}</h1>
<p>Corner scale: rect ${r.rect}, round ${r.round}, lifeline ${r.lifeline}, soft ${r.soft}, fine ${r.fine}. Stroke ${theme.node.strokeWidth} px in every column but the last.</p>
<table><thead><tr><th>shape</th><th>preview, palette size</th><th>preview, node size</th><th>node, as drawn</th><th>before: outline at picture size</th></tr></thead>
<tbody>${rows.join('\n')}</tbody></table></body></html>`;
}

const out = resolve(dir);
mkdirSync(out, { recursive: true });
const sheets: [string, string, Theme][] = [
  ['corners-default', 'Previews and nodes, default theme', DEFAULT_THEME],
  [
    'corners-scale',
    'Previews and nodes, corner scale rect 6, round 12, lifeline 9',
    createTheme({
      node: { radii: { rect: 6, round: 12, lifeline: 9, soft: 4, fine: 1.5 } },
    }),
  ],
];
const files: string[] = [];
for (const [file, title, theme] of sheets) {
  const path = resolve(out, `${file}.html`);
  writeFileSync(path, await sheet(title, theme));
  files.push(path);
  console.log(`wrote ${path}`);
}

const chrome = findChrome();
if (!chrome) throw new Error('Chrome not found (set CHROME_PATH)');
const s = await openChrome(chrome);
try {
  await s.page.setViewport({ width: 900, height: 800, deviceScaleFactor: 2 });
  /* One picture per ten rows, each small enough to look at. */
  const per = 10;
  const parts = Math.ceil(BUILTIN_SHAPES.length / per);
  for (const path of files) {
    await s.page.goto(pathToFileURL(path).href, { waitUntil: 'load' });
    for (let i = 0; i < parts; i++) {
      await s.page.evaluate(
        (from, to) => {
          document.querySelectorAll('tbody tr').forEach((row, j) => {
            (row as HTMLElement).hidden = j < from || j >= to;
          });
        },
        i * per,
        (i + 1) * per
      );
      const png = path.replace(/\.html$/, `-${i + 1}.png`);
      await s.page.screenshot({ path: png as `${string}.png`, fullPage: true });
      console.log(`saved ${png}`);
    }
  }
} finally {
  await s.browser.close();
}
