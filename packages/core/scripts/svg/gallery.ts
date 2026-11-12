// Writes one HTML page of rendered samples, light and dark side by side, so
// a person can open it and judge the look:
//
//   bun scripts/svg/gallery.ts <out.html> [--embed-fonts] [--shots <dir>]
//
// --shots also opens the page in headless Chrome and saves one PNG per
// diagram and colour mode into <dir>, for looking at many diagrams quickly.
//
// The samples are the built-in test documents and every JSON document in
// the corpus, placed by a simple grid (layout is its own module), and the
// corpus documents that use icons, drawn with the built-in icon set. The page
// loads the bundled fonts from packages/core/fonts by file URL, so open it
// from this machine, or pass --embed-fonts to put them in the page (about
// 4 MB) so it works served from anywhere.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { renderSvg } from '../../src/svg/render/render-svg.ts';
import { samples } from '../../src/svg/test-docs.ts';
import { findChrome, openChrome } from '../text/lib/chrome.ts';
import { corpusInputs, mermaidSources } from './lib/corpus.ts';
import { type LaidOut, sceneOf, sceneOfMermaid } from './lib/laid-out.ts';
import { draw, type Input } from './lib/pipeline.ts';

const args = process.argv.slice(2);
const shotsAt = args.indexOf('--shots');
const shots = shotsAt >= 0 ? args[shotsAt + 1] : undefined;
const out = args.find(
  (a, i) => !a.startsWith('--') && (shotsAt < 0 || i !== shotsAt + 1)
);
const embed = process.argv.includes('--embed-fonts');
if (!out) {
  console.error('usage: bun scripts/svg/gallery.ts <out.html>');
  process.exit(1);
}

const fonts = resolve(import.meta.dir, '..', '..', 'fonts');
const face = (file: string, weight: number, style = 'normal'): string =>
  `@font-face{font-family:'Inter Arabic';font-weight:${weight};font-style:${style};` +
  `src:url('${fontUrl(file)}') format('truetype')}`;

function fontUrl(file: string): string {
  const path = resolve(fonts, file);
  return embed
    ? `data:font/ttf;base64,${readFileSync(path).toString('base64')}`
    : pathToFileURL(path).href;
}

function anchor(name: string): string {
  return name.replace(/[^a-z0-9]+/gi, '-');
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
}

function section(name: string, light: string, dark: string, note = ''): string {
  const id = anchor(name);
  return (
    `<section id="${id}"><h2><a href="#${id}">${escapeHtml(name)}</a></h2>` +
    (note ? `<p class="note">${escapeHtml(note)}</p>` : '') +
    `<div class="pair"><div class="cell light">${light}</div>` +
    `<div class="cell dark">${dark}</div></div></section>`
  );
}

function laidOut(name: string, out: LaidOut): string {
  const note = out.notes.join(' · ');
  if (!out.scene) return section(name, '', '', note || 'not laid out');
  return section(
    name,
    renderSvg(out.scene, { colors: 'light' }),
    renderSvg(out.scene, { colors: 'dark' }),
    note
  );
}

const started = performance.now();
const sections: string[] = ['<h1 class="part">Laid out: Mermaid</h1>'];
for (const m of mermaidSources())
  sections.push(laidOut(`mermaid/${m.name}`, await sceneOfMermaid(m.text)));
sections.push(
  '<h1 class="part">Laid out with the built-in icons of @drawsmith/icons</h1>'
);
/* Mermaid architecture diagrams, and sequence diagrams with actors (whose
   heads are the set's `user` icon). */
const iconic = mermaidSources().filter(
  m => m.name.startsWith('architecture') || /^\s*actor\s/m.test(m.text)
);
for (const m of iconic)
  sections.push(
    laidOut(`icons/mermaid/${m.name}`, await sceneOfMermaid(m.text, 'builtin'))
  );
for (const input of corpusInputs().filter(i => i.doc.nodes.some(n => n.icon)))
  sections.push(
    laidOut(`icons/json/${input.name}`, await sceneOf(input.doc, 'builtin'))
  );
sections.push('<h1 class="part">Laid out: JSON corpus</h1>');
const gridded: Input[] = [];
for (const input of corpusInputs()) {
  const out = await sceneOf(input.doc);
  if (out.scene) sections.push(laidOut(`json/${input.name}`, out));
  else gridded.push(input);
}
sections.push('<h1 class="part">On a grid: samples</h1>');
const inputs: Input[] = [...samples(), ...gridded];
for (const input of inputs)
  sections.push(
    section(
      input.name,
      draw(input, { colors: 'light' }),
      draw(input, { colors: 'dark' })
    )
  );
const ms = Math.round(performance.now() - started);

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Drawsmith gallery</title>
<style>
${face('InterArabic-Regular.ttf', 400)}
${face('InterArabic-Medium.ttf', 500)}
${face('InterArabic-SemiBold.ttf', 600)}
${face('InterArabic-Bold.ttf', 700)}
${face('InterArabic-Italic.ttf', 400, 'italic')}
body{margin:0;padding:24px;font:14px system-ui,sans-serif;background:#d9dede;color:#14201f}
h1{font-size:18px;margin:0 0 4px}
p{margin:0 0 20px;color:#475553}
section{margin:0 0 36px}
h1.part{font-size:16px;margin:40px 0 16px;border-top:1px solid #aab;padding-top:16px}
.note{font-size:12px;color:#556;margin:0 0 6px}
h2{font-size:13px;font-weight:600;margin:0 0 8px;text-transform:none;color:#334}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:start}
.cell{overflow:auto;border-radius:10px;box-shadow:0 1px 3px rgba(0,0,0,.15)}
.cell.light{background:#f4f6f6}.cell.dark{background:#0e1514}
.cell svg{display:block}
body.fit .cell svg{max-width:100%;height:auto}
label{display:inline-flex;gap:6px;margin:0 0 20px}
</style></head><body>
<h1>Drawsmith gallery</h1>
<p>Light and dark, drawn in ${ms} ms. The first two parts go through the real layout; the last is placed on a plain grid, so placement there says nothing about layout.</p>
<label><input type="checkbox" onchange="document.body.classList.toggle('fit',this.checked)"> Fit to width</label>
${sections.join('\n')}
<script>
// With a #name in the address, show that diagram alone.
function only(){const id=location.hash.slice(1);for(const s of document.querySelectorAll('section'))s.hidden=!!id&&s.id!==id}
addEventListener('hashchange',only);only();
</script>
</body></html>
`;
writeFileSync(out, html);
console.log(`wrote the gallery to ${resolve(out)}`);

if (shots) {
  const chrome = findChrome();
  if (!chrome) throw new Error('Chrome not found (set CHROME_PATH)');
  mkdirSync(shots, { recursive: true });
  const s = await openChrome(chrome);
  try {
    await s.page.setViewport({ width: 2400, height: 1200 });
    await s.page.goto(pathToFileURL(resolve(out)).href, { waitUntil: 'load' });
    await s.page.evaluate(() => document.fonts.ready);
    /* Every diagram whole, not clipped by its scrolling cell. */
    await s.page.addStyleTag({
      content: '.pair{display:block}.cell{overflow:visible;width:max-content}',
    });
    const ids = await s.page.$$eval('section', all => all.map(x => x.id));
    for (const id of ids)
      for (const mode of ['light', 'dark']) {
        const svg = await s.page.$(`#${id} .cell.${mode} svg`);
        await svg?.screenshot({ path: resolve(shots, `${id}-${mode}.png`) });
      }
    console.log(`saved ${ids.length * 2} screenshots to ${resolve(shots)}`);
  } finally {
    await s.browser.close();
  }
}
