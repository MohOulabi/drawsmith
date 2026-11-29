// Pictures of `low` and `high` on a rectangle, a rounded node, a diamond,
// a cylinder and a frame, light and dark, from Chrome and from the PNG
// renderer, at 1x and 4x, to look at by hand. Not a check. Run from
// examples/lineweight after a build; `--tag` names the files:
//   bun scripts/study/shadow-look.ts --out <dir> [--tag now] [--no-chrome]
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openBrowser, serveFolder } from '@drawsmith/checks/browser';
import { renderDiagram } from '@drawsmith/core/render';
import { renderPng } from '@drawsmith/export/node';

const arg = (k: string): string | undefined =>
  process.argv.includes(k)
    ? process.argv[process.argv.indexOf(k) + 1]
    : undefined;
const OUT = arg('--out') as string;
const FORMS = [arg('--tag') ?? 'now'];
mkdirSync(OUT, { recursive: true });
const CORE = join(
  import.meta.dir,
  '..',
  '..',
  '..',
  '..',
  'packages',
  'core',
  'dist'
);

const shapes = ['rect', 'round', 'diamond', 'cylinder'] as const;
const nodes: Record<string, unknown>[] = [];
const groups: Record<string, unknown>[] = [];
['low', 'high'].forEach((shadow, row) => {
  const y = 30 + row * 170;
  shapes.forEach((shape, i) => {
    const w = shape === 'diamond' ? 110 : shape === 'cylinder' ? 90 : 130;
    const h = shape === 'diamond' ? 80 : shape === 'cylinder' ? 80 : 56;
    nodes.push({
      id: `${shadow}-${shape}`,
      label: `${shape} ${shadow}`,
      shape,
      x: 30 + i * 170,
      y,
      w,
      h,
      style: { shadow },
    });
  });
  groups.push({
    id: `f-${shadow}`,
    label: `Frame ${shadow}`,
    style: { shadow },
  });
  nodes.push({
    id: `m-${shadow}`,
    label: 'Member',
    group: `f-${shadow}`,
    x: 750,
    y: y + 30,
    w: 120,
    h: 50,
  });
});
const doc = { version: 1, kind: 'flowchart', groups, nodes, edges: [] };

const folder = mkdtempSync(join(tmpdir(), 'shadow-look-'));
cpSync(join(CORE, 'fonts.css'), join(folder, 'fonts.css'));
cpSync(join(CORE, 'fonts'), join(folder, 'fonts'), { recursive: true });
const sizes: Record<string, { w: number; h: number }> = {};
for (const form of FORMS) {
  for (const mode of ['light', 'dark'] as const) {
    const drawn = await renderDiagram(JSON.stringify(doc), { colors: mode });
    if (drawn.status !== 'ok') throw new Error(drawn.status);
    const vb =
      /viewBox="([^"]+)"/.exec(drawn.svg)?.[1]?.split(' ').map(Number) ?? [];
    sizes[`${form}.${mode}`] = {
      w: Math.ceil(vb[2] ?? 0),
      h: Math.ceil(vb[3] ?? 0),
    };
    writeFileSync(join(OUT, `look.${mode}.${form}.svg`), drawn.svg);
    for (const scale of [1, 4])
      writeFileSync(
        join(OUT, `look.${mode}.png-renderer.${scale}x.${form}.png`),
        (await renderPng(drawn.svg, { scale, colors: mode })).png
      );
    writeFileSync(
      join(folder, `${mode}.${form}.html`),
      `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/fonts.css"><style>html,body{margin:0;background:${mode === 'dark' ? '#1d1817' : '#fffefe'}}svg{display:block}</style></head><body>${drawn.svg}</body></html>`
    );
  }
}
if (!process.argv.includes('--no-chrome')) {
  const server = serveFolder(folder);
  const browser = await openBrowser('chrome', { width: 1280, height: 900 });
  try {
    for (const form of FORMS)
      for (const mode of ['light', 'dark'] as const) {
        await browser.goto(`${server.origin}/${mode}.${form}.html`);
        await Bun.sleep(500);
        await browser.evaluate('document.fonts.ready.then(() => true)');
        await Bun.sleep(300);
        const s = sizes[`${form}.${mode}`] as { w: number; h: number };
        for (const scale of [1, 4])
          await Bun.write(
            join(OUT, `look.${mode}.chrome.${scale}x.${form}.png`),
            await browser.screenshot(
              { x: 0, y: 0, width: s.w, height: s.h },
              scale
            )
          );
      }
    console.log(browser.version);
  } finally {
    await browser.close();
    server.stop();
  }
}
rmSync(folder, { recursive: true, force: true });
console.log('done', OUT);
