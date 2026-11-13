// Builds the gallery, serves it, and exports a selection from its editor
// page as a PNG through the export dialog, with the host's PNG format, in
// Galley and in Lampblack: the second PNG from the dialog is the first byte
// for byte (the first waited for its faces, which Safari draws an image
// before), the picture is the selection with its margin at twice the
// size on the diagram's own ground, and every pixel it draws outside the
// labels matches the canvas within a stated tolerance, since a browser sets
// edges a shade differently into a canvas than on screen. Labels are left
// out: the canvas draws them in Lineweight's family, which the page
// gives, while the engine measured them with its own tables and an export
// draws them in the family it measured with. The two pictures of each
// go to the folder given with --pictures (or a temporary one).
//
//   bun scripts/check-export.ts                    (from examples/lineweight)
//   bun scripts/check-export.ts --engine webkit

import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type Driver,
  ENGINE_NAME,
  engineArgument,
  missing,
  openBrowser,
  type Point,
  serveFolder,
} from '../../react-vite/scripts/browser.ts';
import {
  createChecks,
  startWatchdog,
} from '../../react-vite/scripts/checks.ts';
import { buildExample } from '../../react-vite/scripts/chrome.ts';
import { editorPage, SESSION, STORE } from './editor-page.ts';
import { js, KEYS, KNOWN_IN_WEBKIT, press } from './page-checks.ts';

const HERE = join(import.meta.dir, '..');
const WIDTH = 1440;
const HEIGHT = 900;
/** Room the PNG format leaves round a selection, in diagram units. */
const MARGIN = 20;
/* What is held: on average the pixels the PNG draws are within MEAN of
   the screenshot a channel, and at most SHARE percent of them differ by
   more than CHANNEL, which a shape or a glyph out of place would. */
const MEAN = 6;
const CHANNEL = 128;
const SHARE = 0.5;
/** Units of room round the canvas's region, since the format's corner may
 *  be a unit from the boxes' where an arrowhead reaches past them. */
const SLACK = 2;

function argument(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: export check SKIPPED`);
  process.exit(0);
}
const pictures =
  argument('pictures') ?? mkdtempSync(join(tmpdir(), 'lineweight-export-'));
mkdirSync(pictures, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: WIDTH,
  height: HEIGHT,
});
const stopWatchdog = startWatchdog('lineweight export check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);
const page = editorPage(browser, server.origin);
const { evaluate, until, centreOf, click } = page;

/** Three nodes in a row with no frame behind them. */
const ROW = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'order', label: 'Order', x: 0, y: 0 },
    { id: 'payment', label: 'Payment taken', x: 260, y: 0 },
    { id: 'ship', label: 'Ship', x: 540, y: 0 },
  ],
  edges: [
    { id: 'op', from: 'order', to: 'payment', label: 'paid' },
    { id: 'ps', from: 'payment', to: 'ship' },
  ],
};
const SELECTED = ['order', 'payment'];

const settle = () =>
  evaluate(
    'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))'
  );

try {
  for (const theme of ['light', 'dark'] as const) {
    console.log(`\n-- ${theme}`);
    await browser.setScreen({
      width: WIDTH,
      height: HEIGHT,
      scale: 1,
      mobile: false,
    });
    check(
      `${theme}: the editor page loads`,
      await page.load(theme === 'dark' ? '?theme=dark' : '')
    );
    await evaluate(`${STORE}.load(${js(ROW)})`);
    await until(`${SESSION}.getGeometry()?.nodes.length === 3`, 10_000);
    await page.select(...SELECTED);
    await settle();

    // The PNG, caught as the dialog downloads it.
    await evaluate(`(() => {
      window.exported = null;
      const make = URL.createObjectURL;
      URL.createObjectURL = function (b) {
        if (b instanceof Blob && b.type === 'image/png') window.exported = b;
        return make.call(URL, b);
      };
    })()`);
    await click(await centreOf('[data-action=export]'));
    await until('!!document.querySelector("[data-dialog=export]")', 3000);
    await click(await centreOf('[data-format=png]'));
    const download = '[data-dialog=export] [data-action=export-download]';
    const ready = await until(
      `!document.querySelector(${js(download)})?.disabled`,
      30_000
    );
    await click(await centreOf(download));
    const caught = await until('window.exported !== null', 30_000);
    check(
      `${theme}: the export dialog saves the selection as a PNG`,
      ready && caught
    );
    await evaluate('window.first = window.exported; window.exported = null');
    await click(await centreOf(download));
    const again = await until('window.exported !== null', 30_000);
    const same =
      again &&
      (await evaluate<boolean>(`(async () => {
        const [a, b] = await Promise.all([window.first, window.exported].map(p => p.arrayBuffer().then(x => new Uint8Array(x))));
        return a.length === b.length && a.every((v, i) => v === b[i]);
      })()`));
    check(
      `${theme}: a second PNG is the first byte for byte: the first was drawn with its faces loaded`,
      same
    );
    await press(browser, KEYS.Escape);
    await until('!document.querySelector("[data-dialog=export]")', 3000);

    const png = await evaluate<{
      w: number;
      h: number;
      corner: number[];
    }>(`(async () => {
      const bitmap = await createImageBitmap(window.first);
      const c = new OffscreenCanvas(bitmap.width, bitmap.height);
      const g = c.getContext('2d');
      g.drawImage(bitmap, 0, 0);
      window.exportedPixels = g.getImageData(0, 0, bitmap.width, bitmap.height);
      return { w: bitmap.width, h: bitmap.height, corner: [...g.getImageData(0, 0, 1, 1).data] };
    })()`);
    // The selection's boxes and the line between them, in diagram units.
    const view = await evaluate<{
      x: number;
      y: number;
      w: number;
      h: number;
    }>(`(() => {
      const g = ${SESSION}.getGeometry();
      const boxes = g.nodes.filter(n => ${js(SELECTED)}.includes(n.id));
      const pts = g.edges.find(e => e.id === 'op')?.points ?? [];
      const xs = [...boxes.flatMap(b => [b.x, b.x + b.w]), ...pts.map(p => p.x)];
      const ys = [...boxes.flatMap(b => [b.y, b.y + b.h]), ...pts.map(p => p.y)];
      const x = Math.floor(Math.min(...xs) - ${MARGIN});
      const y = Math.floor(Math.min(...ys) - ${MARGIN});
      return { x, y, w: Math.ceil(Math.max(...xs) + ${MARGIN}) - x, h: Math.ceil(Math.max(...ys) + ${MARGIN}) - y };
    })()`);
    check(
      `${theme}: the PNG is the selection with its margin at twice the size, on a ground of its own`,
      Math.abs(png.w - 2 * view.w) <= 4 &&
        Math.abs(png.h - 2 * view.h) <= 4 &&
        png.corner[3] === 255,
      `${png.w} by ${png.h}, want ${2 * view.w} by ${2 * view.h}, corner ${png.corner.join(', ')}`
    );

    // The same region of the canvas at twice the pixels, nothing selected
    // or hovered. Chrome draws the page at a device scale of 2; a WebKit
    // page keeps the scale it opened with, so the canvas is zoomed to 2.
    const box = {
      x: view.x - SLACK,
      y: view.y - SLACK,
      w: png.w / 2 + 2 * SLACK,
      h: png.h / 2 + 2 * SLACK,
    };
    await evaluate(`${STORE}.select([])`);
    await browser.mouse('move', { x: 2, y: 2 });
    const zoom = ENGINE === 'chrome' ? 1 : 2;
    if (zoom === 1)
      await browser.setScreen({
        width: WIDTH,
        height: HEIGHT,
        scale: 2,
        mobile: false,
      });
    await settle();
    const stage = await evaluate<{
      x: number;
      y: number;
      w: number;
      h: number;
    }>(
      "(() => { const r = document.querySelector('[data-editor-region=canvas]').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()"
    );
    await evaluate(`(() => {
      const ed = ${SESSION};
      ed.viewport.set({ x: 0, y: 0, zoom: ${zoom} });
      const at = ed.viewport.toClient(${box.x}, ${box.y});
      const want = { x: Math.round(${stage.x + stage.w / 2 - (box.w * zoom) / 2}), y: Math.round(${stage.y + stage.h / 2 - (box.h * zoom) / 2}) };
      ed.viewport.panBy(want.x - at.x, want.y - at.y);
    })()`);
    await settle();
    await Bun.sleep(300);
    const at = await evaluate<Point>(
      `(() => { const p = ${SESSION}.viewport.toClient(${box.x}, ${box.y}); return { x: p.x, y: p.y }; })()`
    );
    const shot = await browser.screenshot(
      { x: at.x, y: at.y, width: box.w * zoom, height: box.h * zoom },
      1
    );
    // Where the canvas draws text, in the screenshot's pixels, with room
    // for a glyph that reaches past its box.
    const labels = await evaluate<number[][]>(`(() => {
      const f = ${2 / zoom};
      return [...document.querySelectorAll('[data-editor-region=canvas] svg.drawsmith-diagram text')].map(t => {
        const r = t.getBoundingClientRect();
        return [(r.left - ${at.x}) * f - 6, (r.top - ${at.y}) * f - 6, (r.right - ${at.x}) * f + 6, (r.bottom - ${at.y}) * f + 6];
      }).filter(b => b[2] > 0 && b[3] > 0);
    })()`);
    await browser.setScreen({
      width: WIDTH,
      height: HEIGHT,
      scale: 1,
      mobile: false,
    });
    await Bun.write(join(pictures, `canvas-${theme}.${ENGINE}.png`), shot);
    const exportedBase64 = await evaluate<string>(`(async () => {
      const b = new Uint8Array(await window.first.arrayBuffer());
      let s = '';
      for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
      return btoa(s);
    })()`);
    await Bun.write(
      join(pictures, `exported-${theme}.${ENGINE}.png`),
      Buffer.from(exportedBase64, 'base64')
    );

    // Every pixel the PNG draws, against the screenshot, with the PNG laid
    // where it fits best. Its own ground (the colour of its corner) is
    // left out: there the canvas may show what was not selected, and the
    // canvas's ground round the diagram is the page's.
    const compared = await evaluate<{
      w: number;
      h: number;
      differ: number;
      drawn: number;
      mean: number;
      at: string;
    }>(`(async () => {
      const bytes = Uint8Array.from(atob(${js(Buffer.from(shot).toString('base64'))}), c => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const c = new OffscreenCanvas(bitmap.width, bitmap.height);
      const g = c.getContext('2d');
      g.drawImage(bitmap, 0, 0);
      const shot = g.getImageData(0, 0, bitmap.width, bitmap.height);
      const png = window.exportedPixels;
      const ground = png.data.subarray(0, 3);
      const labels = ${js(labels)};
      const inLabel = (x, y) => labels.some(b => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]);
      const count = (ox, oy) => {
        let differ = 0, drawn = 0, sum = 0;
        for (let y = 0; y < png.height; y++)
          for (let x = 0; x < png.width; x++) {
            const i = (y * png.width + x) * 4;
            let off = 0;
            for (let k = 0; k < 3; k++) off = Math.max(off, Math.abs(png.data[i + k] - ground[k]));
            if (off <= 2 || inLabel(x + ox, y + oy)) continue;
            drawn++;
            const j = ((y + oy) * shot.width + x + ox) * 4;
            let most = 0;
            for (let k = 0; k < 3; k++)
              most = Math.max(most, Math.abs(png.data[i + k] - shot.data[j + k]));
            sum += most;
            if (most > ${CHANNEL}) differ++;
          }
        return { differ, drawn, mean: sum / Math.max(1, drawn) };
      };
      let best = { differ: Infinity, drawn: 0, mean: 0, ox: 0, oy: 0 };
      for (let oy = 0; oy <= ${4 * SLACK}; oy += 2)
        for (let ox = 0; ox <= ${4 * SLACK}; ox += 2) {
          if (ox + png.width > shot.width || oy + png.height > shot.height) continue;
          const r = count(ox, oy);
          if (r.mean + r.differ < best.mean + best.differ) best = { ...r, ox, oy };
        }
      return { w: shot.width, h: shot.height, differ: best.differ, drawn: best.drawn, mean: best.mean, at: (best.ox / 2 - ${SLACK}) + ', ' + (best.oy / 2 - ${SLACK}) };
    })()`);
    const share = (100 * compared.differ) / Math.max(1, compared.drawn);
    check(
      `${theme}: the PNG matches the canvas outside the labels: drawn pixels within ${MEAN}/255 on average, ${SHARE}% or fewer off by more than ${CHANNEL}/255`,
      labels.length >= 3 &&
        compared.drawn > 0 &&
        compared.mean <= MEAN &&
        share <= SHARE,
      `mean ${compared.mean.toFixed(2)}/255; ${compared.differ} of ${compared.drawn} pixels off (${share.toFixed(3)}%), laid ${compared.at} units from the boxes' corner; shot ${compared.w} by ${compared.h}`
    );
    check(
      `${theme}: no console errors or warnings`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }
} catch (error) {
  checks.fail();
  console.log(`FAIL the check stopped: ${String(error)}`);
} finally {
  stopWatchdog();
  await browser.close();
  server.stop();
}

console.log(`\n${checks.summary()}`);
console.log(`Pictures: ${pictures}`);
process.exit(checks.failures() > 0 ? 1 : 0);
