// Takes the picture on each card of the examples gallery: the example's
// own page, built, in headless Chrome, its live part as it first shows,
// in light and in dark. A few examples are first put in the state their
// card is about (a box selected for the floating toolbar, say). Each is
// written as WebP to public/gallery/<name>-<mode>.webp, which the site's
// check holds every card to.
//
//   bun run build && bun scripts/gallery-pictures.ts      (from site/)
//   bun scripts/gallery-pictures.ts --only themes,drawio

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openBrowser } from '@drawsmith/checks/browser';
import { needOf, waitInPage } from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';
import { GALLERY } from '../gallery/entries.ts';
import { serveSite } from './serve.ts';

const HERE = join(import.meta.dir, '..');
const OUT = join(HERE, 'public/gallery');
/** The width of a picture, in pixels: about twice a card's. */
const WIDTH = 720;

/** What to do before a picture is taken, by the gallery's name: a press
 *  on the middle of a node, by its id. */
const PRESS: Record<string, string> = {
  'floating-parts': 'pay',
  'connected-copy': 'pay',
};

const only = argument('only')?.split(',');
mkdirSync(OUT, { recursive: true });
const server = serveSite(join(HERE, 'out'));
const browser = await openBrowser('chrome', { width: 1000, height: 900 });
const until = waitInPage(e => browser.evaluate(e));
const need = needOf(until);
try {
  for (const entry of GALLERY) {
    if (only && !only.includes(entry.name)) continue;
    for (const mode of ['light', 'dark'] as const) {
      await browser.emulateMedia({ colorScheme: mode });
      await browser.goto(`${server.origin}/examples/${entry.name}`);
      await need("document.readyState === 'complete'");
      await browser.evaluate(
        `(document.documentElement.classList.toggle('dark', ${mode === 'dark'}), document.documentElement.classList.toggle('light', ${mode === 'light'}), true)`
      );
      await need(
        "!!document.querySelector('.gallery-stage svg') && [...document.querySelectorAll('[data-drawsmith-status]')].every(d => d.dataset.drawsmithStatus !== 'loading')"
      );
      await browser.evaluate(
        "(document.querySelector('.gallery-stage').scrollIntoView({ block: 'center' }), true)"
      );
      // Text that arrives, and runs that play, are given time to finish.
      await Bun.sleep(entry.name === 'from-a-model' ? 4000 : 1500);
      const node = PRESS[entry.name];
      if (node) {
        const at = await browser.evaluate<{ x: number; y: number }>(
          `(() => { const r = document.querySelector('.gallery-stage [data-drawsmith-id="${node}"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`
        );
        await browser.mouse('move', at);
        if (entry.name === 'floating-parts') {
          await browser.mouse('down', at);
          await browser.mouse('up', at);
        }
        await Bun.sleep(600);
      }
      // The stage inside its border, in the page's own coordinates. The
      // card fits it whole, so nothing at its sides is cut off.
      const clip = await browser.evaluate<{
        x: number;
        y: number;
        width: number;
        height: number;
      }>(
        `(() => { const b = document.querySelector('.gallery-stage').getBoundingClientRect(); const r = { x: b.x + 2, y: b.y + 2, width: b.width - 4, height: b.height - 4 }; return { x: scrollX + r.x, y: scrollY + r.y, width: r.width, height: r.height }; })()`
      );
      const png = await browser.screenshot(clip, 2);
      const webp = await browser.evaluate<string>(
        `(async () => { const img = new Image(); img.src = 'data:image/png;base64,${Buffer.from(png).toString('base64')}'; await img.decode(); const c = document.createElement('canvas'); c.width = ${WIDTH}; c.height = Math.round(${WIDTH} * img.height / img.width); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height); return c.toDataURL('image/webp', 0.86).split(',')[1]; })()`
      );
      const file = join(OUT, `${entry.name}-${mode}.webp`);
      writeFileSync(file, Buffer.from(webp, 'base64'));
      console.log(`${entry.name}-${mode}.webp`);
    }
  }
} finally {
  await browser.close();
  server.stop();
}
