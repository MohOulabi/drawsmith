// Builds the gallery, serves it, and drives the export dialog of its editor
// page, with the host's PNG and PDF exporters beside the editor's own.
//
// In Galley and in Lampblack it exports a selection as PNG and as SVG: the
// second PNG from the dialog is the first byte for byte (the first waited
// for its faces, which Safari draws an image before), each preview is the
// file the download saves, byte for byte, its size is the one the dialog
// says, the PNG is the selection with its margin at twice the size on the
// diagram's own ground, and every pixel the PNG and the SVG (drawn at twice
// its size) put down matches the canvas within a stated tolerance, since a
// browser sets edges a shade differently into a canvas than on screen.
// Labels are left out of that comparison: the canvas sets them with the
// page's own rendering of its faces, and the export draws them from the
// faces embedded in it.
//
// Then each choice, by pointer and by key: the whole diagram or the
// selection, the ground kept (the theme's colour in its corner) or left out
// (alpha 0 there, over a checker in the preview), light and dark from one
// canvas (dark the same picture a dark canvas exports), 1x, 2x and 3x to
// the pixel, live states drawn or left out, the choices remembered for the
// editor's life and nowhere else, the faces a PNG embeds from the page (a
// variable face with its weight range, faces split by script with their
// ranges and only for the scripts drawn), the warning at the PNG's limit
// on the 2,000-node sample, what Mermaid lists as lost of a host's
// shapes before the download (light, dark and Arabic) and JSON listing
// nothing, draw.io's file with its host shapes as their stand-in and what
// it loses (English and Arabic), the rows of a host exporter's own inputs (side by side and as
// a list, each value reaching the exporter and kept for the editor's
// life), Mermaid's diagram type (each type the writer can write, with
// what it leaves out, starting at the one that leaves out least or the
// document was read as, by pointer and by key, the text and what is lost
// following it), Arabic, axe with the
// dialog open, a PDF (its rows, the paper row starting at the diagram's
// size, the file a PDF with its fonts embedded and nothing to warn of, and
// A4 chosen giving an A4 page), a narrow editor and a read-only one. Pictures go to the folder given with
// --pictures (or a temporary one).
//
//   bun scripts/check-export.ts                    (from gallery)
//   bun scripts/check-export.ts --engine webkit

import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { axeViolations, describeViolation } from '@drawsmith/checks/axe';
import {
  type Driver,
  ENGINE_NAME,
  engineArgument,
  missing,
  openBrowser,
  type Point,
  serveFolder,
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import { buildExample } from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';
import {
  focus,
  js,
  KEYS,
  KNOWN_IN_WEBKIT,
  press,
} from '@drawsmith/checks/page-checks';
import type { DiagramDoc } from '@drawsmith/core';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { MERMAID_WRITE_TYPES, toMermaid } from '@drawsmith/core/mermaid/write';
import { renderSvg } from '@drawsmith/core/svg';
import { DEFAULT_LABELS } from '@drawsmith/react/edit';
import { EDITOR_AR } from '@drawsmith/registry/src/components/editor/engine-labels-ar.ts';
import { EDITOR_LABELS } from '@drawsmith/registry/src/components/editor/labels.tsx';
import { EDITOR_LABELS_AR } from '@drawsmith/registry/src/components/editor/labels-ar.ts';
import { SCENE_WORD_LOSSES } from '../../packages/core/src/svg/scene-words.losses.ts';
import { sceneWords } from '../../packages/core/src/svg/test-docs.ts';
import { editorPage, SESSION, STORE } from './editor-page.ts';

const HERE = join(import.meta.dir, '..');
const WIDTH = 1440;
const HEIGHT = 900;
/** Room the dialog leaves round a selection, in diagram units: the
 *  selection helper's, the default theme's canvas padding. */
const MARGIN = 20;
/* What is held: on average the pixels the picture draws are within MEAN
   of the screenshot a channel, and at most SHARE percent of them differ by
   more than CHANNEL, which a shape or a glyph out of place would. */
const MEAN = 6;
const CHANNEL = 128;
const SHARE = 0.5;
/** Units of room round the canvas's region, since the picture's corner
 *  may be a unit from the boxes' where an arrowhead reaches past them. */
const SLACK = 2;
/** How far, a channel, the same picture exported from a light canvas in
 *  dark colours may be from the one a dark canvas exports. */
const SAME_PICTURE = 2;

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
const { evaluate, until, need, centreOf, click } = page;

// Every file the dialog saves, caught at its link: the link's name and the
// blob behind its address are noted and the file is never written. Every
// blob given an address is kept by it, so a preview's source can be read.
await browser.addInitScript(`(() => {
  window.__urls = new Map();
  window.__saved = [];
  const make = URL.createObjectURL.bind(URL);
  URL.createObjectURL = b => {
    const url = make(b);
    if (b instanceof Blob) window.__urls.set(url, b);
    return url;
  };
  HTMLAnchorElement.prototype.click = function () {
    if (this.download) window.__saved.push({ name: this.download, blob: window.__urls.get(this.href) });
  };
  window.__bytes = async b => new Uint8Array(await b.arrayBuffer());
  window.__same = async (a, b) => {
    if (!a || !b) return false;
    const [x, y] = await Promise.all([a, b].map(window.__bytes));
    return x.length === y.length && x.every((v, i) => v === y[i]);
  };
  // A PNG's pixels as they are; an SVG's drawn at 'scale' times its size.
  window.__pixels = async (blob, scale = 1) => {
    if (blob.type === 'image/png') {
      const bitmap = await createImageBitmap(blob);
      const c = new OffscreenCanvas(bitmap.width, bitmap.height);
      const g = c.getContext('2d');
      g.drawImage(bitmap, 0, 0);
      return g.getImageData(0, 0, bitmap.width, bitmap.height);
    }
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.src = url;
    await image.decode();
    const w = Math.round(image.naturalWidth * scale);
    const h = Math.round(image.naturalHeight * scale);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(image, 0, 0, w, h);
    return g.getImageData(0, 0, w, h);
  };
})()`);

/** Three nodes in a row with no frame behind them; the first two in the
 *  serif and the monospace families of the page's font set, the third in
 *  the variable family the page loads for its own text. */
const ROW = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'order', label: 'Order', x: 0, y: 0, style: { font: 'serif' } },
    {
      id: 'payment',
      label: 'Payment taken',
      x: 260,
      y: 0,
      style: { font: 'mono' },
    },
    {
      id: 'ship',
      label: 'Ship',
      x: 540,
      y: 0,
      style: { font: 'Fustat Variable' },
    },
  ],
  edges: [
    { id: 'op', from: 'order', to: 'payment', label: 'paid' },
    { id: 'ps', from: 'payment', to: 'ship' },
  ],
};
const SELECTED = ['order', 'payment'];
/** Three nodes of the host's shape (`?shapes`), two of them with the
 *  host's settings, and one plain node. */
const HOSTED = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    {
      id: 'api',
      label: 'API',
      shape: 'custom:service',
      x: 0,
      y: 0,
      meta: { team: 'core' },
    },
    {
      id: 'queue',
      label: 'Queue',
      shape: 'custom:service',
      x: 240,
      y: 0,
      meta: { team: 'ops' },
    },
    { id: 'worker', label: 'Worker', shape: 'custom:service', x: 480, y: 0 },
    { id: 'store', label: 'Store', x: 720, y: 0 },
  ],
  edges: [
    { id: 'aq', from: 'api', to: 'queue' },
    { id: 'qw', from: 'queue', to: 'worker' },
    { id: 'ws', from: 'worker', to: 'store' },
  ],
};
/** A user journey as Mermaid reads it, which says where it came from,
 *  with its nodes placed in a row for each section. */
const JOURNEY: DiagramDoc = (() => {
  const read = fromMermaid(
    'journey\n  section Morning\n    Plan the day: 4: Me\n    Write: 5: Me\n  section Evening\n    Go home: 2: Me, Cat\n'
  );
  if (read.status !== 'ok') throw new Error('the journey was not read');
  return {
    ...read.doc,
    nodes: read.doc.nodes.map((n, i) => ({
      ...n,
      x: (i % 3) * 240,
      y: Math.floor(i / 3) * 160,
    })),
  };
})();
/** The first section and its first task. */
const JOURNEY_PART = JOURNEY.nodes
  .filter(n => /Morning|Plan the day/.test(n.label ?? ''))
  .map(n => n.id);
/** The document that uses each word a scene item carries, and its link. */
const WORDS: DiagramDoc = sceneWords().doc;
const WORDS_LINK = WORDS.nodes.find(n => n.id === 'linked')?.link ?? '';
const DIALOG = '[data-dialog=export]';
const DOWNLOAD = `${DIALOG} [data-action=export-download]`;

const settle = () =>
  evaluate(
    'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))'
  );

async function loadRow(query: string): Promise<boolean> {
  const ok = await page.load(query);
  await evaluate(`${STORE}.load(${js(ROW)})`);
  await need(`${SESSION}.getGeometry()?.nodes.length === 3`, 10_000);
  await settle();
  return ok;
}

async function loadHosted(query: string): Promise<boolean> {
  const ok = await page.load(query);
  await evaluate(`${STORE}.load(${js(HOSTED)})`);
  await need(`${SESSION}.getGeometry()?.nodes.length === 4`, 10_000);
  await settle();
  return ok;
}

/** What Mermaid's writer says of `doc` beyond what it loses of a host's
 *  shapes, which the dialog lists after its own lines as the writer says
 *  it. */
function writerWarnings(
  doc: object,
  words: Pick<typeof EDITOR_LABELS, 'exportWarningCodes'> = EDITOR_LABELS
): string[] {
  return toMermaid(doc as DiagramDoc)
    .warnings.filter(w => !w.hostShape)
    .map(w => {
      // In a dictionary with a sentence for the code, the dialog says it
      // in that language; else as the writer words it.
      const say = words.exportWarningCodes[w.code];
      return say
        ? `${say({ format: 'mermaid', code: w.code, ...(w.id === undefined ? {} : { id: w.id }) })}.`
        : w.message;
    });
}

/** What the dialog lists as what the chosen format will not keep, its
 *  heading and the exporter's grade; null when it lists nothing. */
function lostList(): Promise<{
  grade: string;
  heading: string;
  items: string[];
} | null> {
  return evaluate(`(() => {
    const list = document.querySelector('${DIALOG} [data-slot=export-warnings]');
    if (!list) return null;
    return {
      grade: list.dataset.grade,
      heading: list.querySelector('h3')?.textContent ?? '',
      items: [...list.querySelectorAll('li')].map(li => li.textContent.trim()),
    };
  })()`);
}

/** The text the dialog shows for a format that is not a picture. */
function shownText(): Promise<string> {
  return evaluate<string>(
    `document.querySelector('${DIALOG} [data-slot=export-text]')?.value ?? ''`
  );
}

/** The value shown in the row of an exporter's own input: the radio
 *  chosen, or what a list says. */
function inputValue(input: string): Promise<string | null> {
  return evaluate<string | null>(`(() => {
    const row = document.querySelector('${DIALOG} [data-input=${input}]');
    if (!row) return null;
    const on = row.querySelector('[role=radio][data-state=checked]');
    return on ? on.dataset.choice : (row.dataset.value ?? null);
  })()`);
}

/** Opens the list of an exporter's own input and takes `value` from it. */
async function chooseFromList(input: string, value: string): Promise<boolean> {
  await click(
    await centreOf(`${DIALOG} [data-input=${input}] [data-slot=select-trigger]`)
  );
  await need('!!document.querySelector("[data-slot=select-content]")', 3000);
  await settle();
  await click(
    await centreOf(`[data-slot=select-content] [data-choice=${value}]`)
  );
  await until('!document.querySelector("[data-slot=select-content]")', 3000);
  return made();
}

async function openDialog(): Promise<boolean> {
  await click(
    await centreOf('[data-editor-region=toolbar] [data-action=export]')
  );
  return until(`!!document.querySelector(${js(DIALOG)})`, 3000);
}

async function closeDialog(): Promise<boolean> {
  await press(browser, KEYS.Escape);
  return until(`!document.querySelector(${js(DIALOG)})`, 3000);
}

/** Waits for the file to be made and its preview to show it. */
async function made(ms = 30_000): Promise<boolean> {
  const done = await until(
    `!!document.querySelector('[data-slot=export-body]') && !document.querySelector('[data-slot=export-body][data-busy]')`,
    ms
  );
  await settle();
  await Bun.sleep(120);
  await settle();
  return done;
}

async function chooseFormat(id: string): Promise<boolean> {
  await click(await centreOf(`${DIALOG} [data-format=${id}]`));
  return made();
}

/** The radio of `value` in the row of `option`. */
function choiceOf(option: string, value: string): string {
  return option === 'scope'
    ? `${DIALOG} [data-scope=${value}]`
    : `${DIALOG} [data-option=${option}] [data-choice="${value}"]`;
}

async function pick(option: string, value: string): Promise<boolean> {
  await click(await centreOf(choiceOf(option, value)));
  return made();
}

/** The value chosen in the row of `option`. */
function chosen(option: string): Promise<string | null> {
  return evaluate<string | null>(`(() => {
    const row = document.querySelector('${DIALOG} [data-option=${option}]');
    const on = row?.querySelector('[role=radio][data-state=checked]');
    return on ? (on.dataset.choice ?? on.dataset.scope) : null;
  })()`);
}

/** Moves the choice in the row of `option` by an arrow key, from the one
 *  chosen. */
async function arrow(
  option: string,
  key: (typeof KEYS)['ArrowLeft']
): Promise<boolean> {
  await evaluate(
    `document.querySelector('${DIALOG} [data-option=${option}] [role=radio][data-state=checked]').focus()`
  );
  // Held a moment, as a person holds it: a radio is chosen as focus
  // reaches it while an arrow key is down, and the focus moves a task
  // after the key goes down.
  await browser.key('down', key);
  await Bun.sleep(60);
  await browser.key('up', key);
  return made();
}

/** Downloads the file and gives its index among those saved. */
async function save(): Promise<number> {
  const before = await evaluate<number>('window.__saved.length');
  await click(await centreOf(DOWNLOAD));
  await need(`window.__saved.length > ${before}`, 10_000);
  return before;
}

/** Whether the preview shows the very file saved as number `n`. */
function previewIs(n: number): Promise<boolean> {
  return evaluate<boolean>(`(() => {
    const img = document.querySelector('${DIALOG} [data-slot=export-preview-image]');
    return window.__same(img && window.__urls.get(img.src), window.__saved[${n}].blob);
  })()`);
}

/** The PNG saved as number `n`: its size and the colour of its corner. */
function pngOf(
  n: number
): Promise<{ w: number; h: number; corner: number[]; type: string }> {
  return evaluate(`(async () => {
    const blob = window.__saved[${n}].blob;
    const p = await window.__pixels(blob);
    return { w: p.width, h: p.height, corner: [...p.data.slice(0, 4)], type: blob.type };
  })()`);
}

function textOf(n: number): Promise<string> {
  return evaluate<string>(`window.__saved[${n}].blob.text()`);
}

function facts(): Promise<string> {
  return evaluate<string>(
    `document.querySelector('${DIALOG} [data-slot=export-facts]')?.textContent ?? ''`
  );
}

async function shoot(name: string): Promise<void> {
  await settle();
  await Bun.write(
    join(pictures, `${name}.${ENGINE}.png`),
    await browser.screenshot(undefined, 1)
  );
}

/** The `--drawsmith-background` an SVG of the dialog carries, as RGB. */
function groundOf(svg: string): number[] {
  const hex =
    /--drawsmith-background:\s*#([0-9a-f]{6})/i.exec(svg)?.[1] ?? '000000';
  return [0, 2, 4].map(i => Number.parseInt(hex.slice(i, i + 2), 16));
}

const near = (a: number[], b: number[], d = 1) =>
  a.length >= 3 && b.every((v, i) => Math.abs(v - (a[i] ?? -99)) <= d);

/** The pixels the dark canvas exports, kept to hold a light canvas's dark
 *  export to them. */
let darkCanvasPng = '';

try {
  for (const theme of ['light', 'dark'] as const) {
    console.log(`\n-- the selection against the canvas, ${theme}`);
    await browser.setScreen({
      width: WIDTH,
      height: HEIGHT,
      scale: 1,
      mobile: false,
    });
    check(
      `${theme}: the editor page loads`,
      await loadRow(theme === 'dark' ? '?theme=dark' : '')
    );
    await page.select(...SELECTED);
    await settle();
    await openDialog();
    const firstFocus = await evaluate<string>(
      'document.activeElement?.dataset.format ?? document.activeElement?.tagName ?? ""'
    );
    await chooseFormat('png');
    const scoped = await chosen('scope');
    const ready = await until(
      `!document.querySelector(${js(DOWNLOAD)})?.disabled`,
      30_000
    );
    const first = await save();
    const second = await save();
    const same = await evaluate<boolean>(
      `window.__same(window.__saved[${first}].blob, window.__saved[${second}].blob)`
    );
    check(
      `${theme}: the dialog opens on its first exporter, offers the selection first, and saves it as a PNG`,
      firstFocus === 'json' && scoped === 'selection' && ready,
      `${firstFocus}, ${scoped}, ${ready}`
    );
    check(
      `${theme}: a second PNG is the first byte for byte: the first was drawn with its faces loaded`,
      same
    );
    const pngPreview = await previewIs(first);
    const pngFacts = await facts();
    if (theme === 'light') await shoot('dialog-png-selection-light');
    else await shoot('dialog-png-selection-dark');
    const png = await pngOf(first);
    if (theme === 'dark')
      darkCanvasPng = await evaluate<string>(`(async () => {
        const b = await window.__bytes(window.__saved[${first}].blob);
        let s = '';
        for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
        return btoa(s);
      })()`);
    await evaluate(
      `(async () => { window.__pngPixels = await window.__pixels(window.__saved[${first}].blob); return true; })()`
    );

    // The SVG of the same selection, in the same dialog.
    await chooseFormat('svg');
    const svgAt = await save();
    const svgPreview = await previewIs(svgAt);
    const svgFacts = await facts();
    const svgText = await textOf(svgAt);
    await shoot(`dialog-svg-selection-${theme}`);
    const viewBox = (/viewBox="([^"]+)"/.exec(svgText)?.[1] ?? '')
      .split(/[\s,]+/)
      .map(Number);
    const units = { w: viewBox[2] ?? 0, h: viewBox[3] ?? 0 };
    await evaluate(
      `(async () => { window.__svgPixels = await window.__pixels(window.__saved[${svgAt}].blob, 2); return true; })()`
    );
    check(
      `${theme}: each preview is the very file saved, byte for byte, and the size said is the file's`,
      pngPreview &&
        svgPreview &&
        pngFacts ===
          `${png.w.toLocaleString('en')} × ${png.h.toLocaleString('en')} pixels` &&
        svgFacts ===
          `${units.w.toLocaleString('en')} × ${units.h.toLocaleString('en')} units` &&
        png.w === Math.ceil(units.w * 2) &&
        png.h === Math.ceil(units.h * 2),
      `${pngPreview}, ${svgPreview}, "${pngFacts}" (${png.w} by ${png.h}), "${svgFacts}" (${units.w} by ${units.h})`
    );
    check(
      `${theme}: the escape key closes the dialog and gives focus back to its button`,
      (await closeDialog()) &&
        (await until(
          "document.activeElement?.dataset.action === 'export'",
          2000
        ))
    );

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
        png.corner[3] === 255 &&
        near(png.corner, groundOf(svgText)),
      `${png.w} by ${png.h}, want ${2 * view.w} by ${2 * view.h}, corner ${png.corner.join(', ')}, ground ${groundOf(svgText).join(', ')}`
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
    await Bun.write(
      join(pictures, `exported-${theme}.${ENGINE}.png`),
      Buffer.from(
        await evaluate<string>(`(async () => {
          const b = await window.__bytes(window.__saved[${first}].blob);
          let s = '';
          for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
          return btoa(s);
        })()`),
        'base64'
      )
    );
    await evaluate(
      `(async () => { window.__shot = await window.__pixels(new Blob([Uint8Array.from(atob(${js(Buffer.from(shot).toString('base64'))}), c => c.charCodeAt(0))], { type: 'image/png' })); return true; })()`
    );

    // Every pixel the picture draws, against the screenshot, with the
    // picture laid where it fits best. Its own ground (the colour of its
    // corner) is left out: there the canvas may show what was not
    // selected, and the canvas's ground round the diagram is the page's.
    for (const [what, pixels] of [
      ['PNG', '__pngPixels'],
      ['SVG', '__svgPixels'],
    ] as const) {
      const compared = await evaluate<{
        w: number;
        h: number;
        differ: number;
        drawn: number;
        mean: number;
        at: string;
      }>(`(() => {
        const shot = window.__shot;
        const png = window.${pixels};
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
        `${theme}: the ${what} of the selection matches the canvas outside the labels: drawn pixels within ${MEAN}/255 on average, ${SHARE}% or fewer off by more than ${CHANNEL}/255`,
        labels.length >= 3 &&
          compared.drawn > 0 &&
          compared.mean <= MEAN &&
          share <= SHARE,
        `mean ${compared.mean.toFixed(2)}/255; ${compared.differ} of ${compared.drawn} pixels off (${share.toFixed(3)}%), laid ${compared.at} units from the boxes' corner; shot ${compared.w} by ${compared.h}`
      );
    }
    check(
      `${theme}: no console errors or warnings`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }

  console.log('\n-- each choice, by pointer and by key');
  await loadRow('');
  const storage = await evaluate<string>(
    'JSON.stringify([Object.keys(localStorage), Object.keys(sessionStorage)])'
  );
  await page.select(...SELECTED);
  await openDialog();
  await chooseFormat('png');
  const plainRows = await evaluate<string[]>(
    `[...document.querySelectorAll('${DIALOG} [data-slot=export-option]')].map(e => e.dataset.option)`
  );
  const described = await evaluate<boolean>(`(() => {
    const group = document.querySelector('${DIALOG} [data-option=scope] [role=radiogroup]');
    const note = document.querySelector('${DIALOG} [data-slot=export-scope-note]');
    return !!note && note.textContent.length > 20 && (group?.getAttribute('aria-describedby') ?? '').split(' ').includes(note.id);
  })()`);
  check(
    'a PNG offers what, background, colours and size, and no live states on a canvas with none; the selection says what it brings',
    plainRows.join() === 'scope,background,colors,scale' && described,
    `${plainRows.join()}, ${described}`
  );

  // What: the whole diagram by pointer, the selection again by key.
  const selectionFacts = await facts();
  await pick('scope', 'diagram');
  const wholeFacts = await facts();
  const wholeAt = await save();
  const whole = await pngOf(wholeAt);
  await arrow('scope', KEYS.ArrowLeft);
  const backFacts = await facts();
  check(
    'the whole diagram by pointer and the selection again by key: each its own picture',
    (await chosen('scope')) === 'selection' &&
      wholeFacts !== selectionFacts &&
      backFacts === selectionFacts &&
      wholeFacts ===
        `${whole.w.toLocaleString('en')} × ${whole.h.toLocaleString('en')} pixels` &&
      (await previewIs(wholeAt)) === false,
    `${selectionFacts} / ${wholeFacts} / ${backFacts}`
  );

  // The size in drawing units, from the SVG, then each scale to the pixel.
  await chooseFormat('svg');
  const svgRows = await evaluate<string[]>(
    `[...document.querySelectorAll('${DIALOG} [data-slot=export-option]')].map(e => e.dataset.option)`
  );
  const lightSvgAt = await save();
  const lightSvg = await textOf(lightSvgAt);
  const vb = (/viewBox="([^"]+)"/.exec(lightSvg)?.[1] ?? '')
    .split(/[\s,]+/)
    .map(Number);
  await chooseFormat('png');
  const sizes: string[] = [];
  let sized = svgRows.join() === 'scope,background,colors';
  for (const [scale, how] of [
    [1, 'pointer'],
    [2, 'key'],
    [3, 'pointer'],
  ] as const) {
    if (how === 'pointer') await pick('scale', String(scale));
    else await arrow('scale', KEYS.ArrowRight);
    const n = await save();
    const p = await pngOf(n);
    const want = {
      w: Math.ceil((vb[2] ?? 0) * scale),
      h: Math.ceil((vb[3] ?? 0) * scale),
    };
    const said = await facts();
    sizes.push(
      `${scale}x ${p.w} by ${p.h} (want ${want.w} by ${want.h}) "${said}"`
    );
    sized &&=
      (await chosen('scale')) === String(scale) &&
      p.w === want.w &&
      p.h === want.h &&
      said ===
        `${want.w.toLocaleString('en')} × ${want.h.toLocaleString('en')} pixels` &&
      (await previewIs(n));
  }
  check(
    'SVG offers no size; 1x, 2x and 3x, by pointer and by key, are the picture to the pixel, as said, as previewed',
    sized,
    `${svgRows.join()}; ${sizes.join('; ')}`
  );

  // Background: left out by pointer, kept again by key.
  await pick('scale', '2');
  await pick('background', 'clear');
  const clearAt = await save();
  const clear = await pngOf(clearAt);
  const checker = await evaluate<boolean>(`(() => {
    const p = document.querySelector('${DIALOG} [data-slot=export-preview][data-clear]');
    return !!p && getComputedStyle(p).backgroundImage.includes('gradient');
  })()`);
  await shoot('dialog-transparent-light');
  const clearPreview = await previewIs(clearAt);
  await arrow('background', KEYS.ArrowLeft);
  const keptAt = await save();
  const kept = await pngOf(keptAt);
  const ground = groundOf(lightSvg);
  check(
    'with the background left out the PNG has alpha 0 where nothing is drawn, over a checker in the preview; kept, it has the ground colour',
    (await chosen('background')) === 'kept' &&
      clear.corner[3] === 0 &&
      checker &&
      clearPreview &&
      kept.corner[3] === 255 &&
      near(kept.corner, ground),
    `clear corner ${clear.corner.join(', ')}, checker ${checker}, kept corner ${kept.corner.join(', ')}, ground ${ground.join(', ')}`
  );

  // Colours: dark by pointer, light by key, from this light canvas.
  await pick('colors', 'dark');
  const darkAt = await save();
  const dark = await pngOf(darkAt);
  await arrow('colors', KEYS.ArrowLeft);
  const lightAt = await save();
  const light = await pngOf(lightAt);
  const sameAsDarkCanvas = await evaluate<{
    most: number;
    size: boolean;
  }>(`(async () => {
    const a = await window.__pixels(window.__saved[${darkAt}].blob);
    const b = await window.__pixels(new Blob([Uint8Array.from(atob(${js(darkCanvasPng)}), c => c.charCodeAt(0))], { type: 'image/png' }));
    if (a.width !== b.width || a.height !== b.height) return { most: 255, size: false };
    let most = 0;
    for (let i = 0; i < a.data.length; i++) most = Math.max(most, Math.abs(a.data[i] - b.data[i]));
    return { most, size: true };
  })()`);
  await chooseFormat('svg');
  await pick('colors', 'dark');
  const darkSvg = await textOf(await save());
  const lum = (c: number[]) => (c[0] ?? 0) + (c[1] ?? 0) + (c[2] ?? 0);
  check(
    `light and dark from one light canvas: each on its own ground, and dark the picture a dark canvas exports (within ${SAME_PICTURE}/255)`,
    (await chosen('colors')) === 'dark' &&
      near(light.corner, ground) &&
      near(dark.corner, groundOf(darkSvg)) &&
      lum(dark.corner) < lum(light.corner) - 300 &&
      sameAsDarkCanvas.size &&
      sameAsDarkCanvas.most <= SAME_PICTURE,
    `light ${light.corner.join(', ')}, dark ${dark.corner.join(', ')} (ground ${groundOf(darkSvg).join(', ')}), against the dark canvas ${JSON.stringify(sameAsDarkCanvas)}`
  );
  await shoot('dialog-svg-dark-colours');

  // The faces a PNG embeds from the page, caught as the SVG it draws.
  await pick('colors', 'canvas');
  await chooseFormat('png');
  await pick('scope', 'diagram');
  await evaluate('window.__drawn = window.__urls.size');
  await pick('scale', '1');
  const faces = await evaluate<
    { family: string; weight: string; range: string }[]
  >(`(async () => {
    const all = [...window.__urls.values()].slice(window.__drawn).filter(b => b.type === 'image/svg+xml');
    const text = all.length ? await all[0].text() : '';
    return [...text.matchAll(/@font-face\\{([^}]*)\\}/g)].map(m => {
      const rule = m[1];
      return {
        family: /font-family:'([^']*)'/.exec(rule)?.[1] ?? '',
        weight: /font-weight:([^;]*)/.exec(rule)?.[1] ?? '',
        range: /unicode-range:([^;]*)/.exec(rule)?.[1] ?? '',
      };
    });
  })()`);
  const variable = faces.filter(f => f.family === 'Fustat Variable');
  const mono = faces.filter(f => f.family === 'Cascadia Mono');
  const serif = faces.filter(f => f.family === 'Source Serif 4');
  const once = new Set(faces.map(f => `${f.family} ${f.weight} ${f.range}`));
  check(
    'a PNG embeds the page’s variable face with its weight range, and faces split by script with their ranges, each once and only for the scripts drawn',
    variable.length === 1 &&
      variable[0]?.weight === '200 800' &&
      /U\+0*-0*FF\b/i.test(variable[0]?.range ?? '') &&
      mono.length > 0 &&
      serif.length > 0 &&
      faces.every(f => f.range !== '') &&
      faces.every(f => !/U\+0?600-/i.test(f.range)) &&
      once.size === faces.length,
    faces
      .map(f => `${f.family} ${f.weight} [${f.range.slice(0, 24)}]`)
      .join('; ')
  );

  // Remembered: the exporter and the choices, for the editor's life only.
  await pick('background', 'clear');
  await pick('colors', 'dark');
  await pick('scale', '3');
  await closeDialog();
  await openDialog();
  await made();
  const again = await evaluate<string>(`(() => {
    const on = s => document.querySelector('${DIALOG} ' + s + ' [role=radio][data-state=checked]');
    const f = document.querySelector('${DIALOG} [data-format][data-state=checked]')?.dataset.format;
    return [f, ...['background', 'colors', 'scale'].map(o => on('[data-option=' + o + ']')?.dataset.choice)].join();
  })()`);
  const storedAfter = await evaluate<string>(
    'JSON.stringify([Object.keys(localStorage), Object.keys(sessionStorage)])'
  );
  await closeDialog();
  await loadRow('');
  await openDialog();
  await made();
  const fresh = await evaluate<string>(
    `document.querySelector('${DIALOG} [data-format][data-state=checked]')?.dataset.format ?? ''`
  );
  await chooseFormat('png');
  const freshChoices = [
    await chosen('background'),
    await chosen('colors'),
    await chosen('scale'),
  ].join();
  check(
    'a second export starts where the first left off; a new page starts afresh, and nothing went into the browser’s storage',
    again === 'png,clear,dark,3' &&
      storedAfter === storage &&
      fresh === 'json' &&
      freshChoices === 'kept,canvas,2',
    `${again}; storage ${storage} > ${storedAfter}; fresh ${fresh} ${freshChoices}`
  );
  await shoot('dialog-png-diagram-light');

  // axe with the dialog open, the ground left out.
  await pick('background', 'clear');
  const violations = (await axeViolations(browser)).map(describeViolation);
  check(
    'axe finds no violations with the dialog open on a PNG',
    violations.length === 0,
    violations.join('; ')
  );
  await closeDialog();

  // Live states, on a canvas that has some.
  console.log('\n-- live states');
  await loadRow('?marks');
  await evaluate(`${SESSION}.setMarks({ order: 'flagged', op: 'flagged' })`);
  await settle();
  await openDialog();
  await chooseFormat('svg');
  const markRows = await evaluate<string[]>(
    `[...document.querySelectorAll('${DIALOG} [data-slot=export-option]')].map(e => e.dataset.option)`
  );
  const drawnSvg = await textOf(await save());
  await pick('marks', 'left-out');
  const leftSvg = await textOf(await save());
  await chooseFormat('png');
  const leftPng = await save();
  await arrow('marks', KEYS.ArrowLeft);
  const drawnPng = await save();
  const pngDiffer = await evaluate<number>(`(async () => {
    const a = await window.__pixels(window.__saved[${leftPng}].blob);
    const b = await window.__pixels(window.__saved[${drawnPng}].blob);
    let n = 0;
    for (let i = 0; i < a.data.length; i += 4)
      if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 60) n++;
    return n;
  })()`);
  await shoot('dialog-png-marks-light');
  check(
    'with marks on the canvas, live states are offered and drawn by default; left out by pointer and drawn again by key, in SVG and PNG',
    markRows.includes('marks') &&
      drawnSvg.includes('var(--drawsmith-rose)') &&
      !leftSvg.includes('var(--drawsmith-rose)') &&
      (await chosen('marks')) === 'drawn' &&
      pngDiffer > 200,
    `${markRows.join()}; ${pngDiffer} pixels differ`
  );
  await closeDialog();

  // The limit, on the 2,000-node sample.
  console.log('\n-- the limit of a PNG');
  check(
    'the 2,000-node sample is drawn',
    await page.load('?sample=large', 2000)
  );
  await openDialog();
  await chooseFormat('png');
  let limited = '';
  let limitScale = '';
  for (const s of ['1', '2', '3']) {
    await pick('scale', s);
    if (await page.exists(`${DIALOG} [data-slot=export-limit]`)) {
      limitScale = s;
      limited = await evaluate<string>(
        `document.querySelector('${DIALOG} [data-slot=export-limit]').textContent`
      );
      break;
    }
  }
  const blocked = await evaluate<boolean>(
    `document.querySelector(${js(DOWNLOAD)}).disabled`
  );
  await shoot('dialog-limit');
  const fits = /It fits at (\d)×/.exec(limited)?.[1];
  check(
    'the whole sample is past a PNG’s limit at any size: the dialog says so before any download',
    limitScale === '1' &&
      blocked &&
      fits === undefined &&
      /no size/.test(limited),
    `at ${limitScale}x: "${limited}", download disabled ${blocked}`
  );
  await closeDialog();

  // Two drawings past the limit at a larger scale: one too wide at 3x
  // for a PNG's side, one with too many pixels in all at 2x.
  const limits: string[] = [];
  let named = true;
  for (const [what, far, scale, want] of [
    ['too wide', { x: 7000, y: 0 }, '3', '2'],
    ['too many pixels', { x: 5000, y: 5000 }, '2', '1'],
  ] as const) {
    await evaluate(
      `${STORE}.load(${js({
        version: 1,
        kind: 'flowchart',
        nodes: [
          { id: 'a', label: 'Near', x: 0, y: 0 },
          { id: 'b', label: 'Far', ...far },
        ],
        edges: [],
      })})`
    );
    await need(`${SESSION}.getGeometry()?.nodes.length === 2`, 10_000);
    await settle();
    await openDialog();
    await made();
    await pick('scale', scale);
    const said = await evaluate<string>(
      `document.querySelector('${DIALOG} [data-slot=export-limit]')?.textContent ?? ''`
    );
    const off = await evaluate<boolean>(
      `document.querySelector(${js(DOWNLOAD)}).disabled`
    );
    if (what === 'too wide') await shoot('dialog-limit-scale');
    const fitting = /It fits at (\d)×/.exec(said)?.[1];
    if (fitting) await pick('scale', fitting);
    const gone =
      !(await page.exists(`${DIALOG} [data-slot=export-limit]`)) &&
      !(await evaluate<boolean>(
        `document.querySelector(${js(DOWNLOAD)}).disabled`
      ));
    named &&=
      off &&
      fitting === want &&
      gone &&
      (what === 'too wide'
        ? said.includes('16,384 pixels a side')
        : said.includes('40,000,000 pixels'));
    limits.push(
      `${what}: "${said}", disabled ${off}, cleared at ${fitting}x ${gone}`
    );
    await closeDialog();
  }
  check(
    'a drawing past the limit at a larger scale is told the scale that fits, by side and by pixels in all; at that scale the warning is gone',
    named,
    limits.join('; ')
  );

  // What Mermaid will not keep of a host's shapes, listed before the
  // download, in the dialog's words; nothing for a format that keeps
  // everything.
  console.log("\n-- what a format loses of a host's shapes");
  for (const [tag, query] of [
    ['light', '?shapes'],
    ['dark', '?shapes&theme=dark'],
    ['Arabic', '?shapes&lang=ar'],
  ] as const) {
    await loadHosted(query);
    await openDialog();
    await chooseFormat('mermaid');
    const lost = await lostList();
    const text = await evaluate<string>(
      `document.querySelector('${DIALOG} [data-slot=export-text]')?.value ?? ''`
    );
    await shoot(`dialog-mermaid-lost-${tag.toLowerCase()}`);
    const items = lost?.items ?? [];
    // One line for each kind of loss over every host shape, in the
    // dialog's words: here the three nodes drawn as the stand-in, and the
    // two whose settings go; then the writer's own warning that positions
    // are left out, as it words it. The Arabic count is read as the page
    // writes its digits, which this runtime may write otherwise.
    const [words, engine] =
      tag === 'Arabic'
        ? [EDITOR_LABELS_AR, EDITOR_AR]
        : [EDITOR_LABELS, DEFAULT_LABELS];
    const shapeLine = words.exportLostShape({
      count: 3,
      shapes: 1,
      groups: [
        {
          standIn: engine.shape('stadium'),
          shapes: [engine.shape('custom:service')],
        },
      ],
    });
    const sameShapeLine =
      tag === 'Arabic'
        ? shapeLine.replace(/\S+(?= عقد )/, '') ===
          (items[0] ?? '').replace(/\S+(?= عقد )/, '')
        : items[0] === shapeLine;
    check(
      `${tag}: Mermaid lists, before the download, in one line each, that the host's three nodes are drawn as their stand-in and two lose their settings, then the writer's warning that positions are left out, and the text carries the shape as a class`,
      lost?.grade === 'nearest' &&
        sameShapeLine &&
        items[1] === words.exportLostSettings(2) &&
        items[2] === writerWarnings(HOSTED, words)[0] &&
        items.length === 3 &&
        /\n {2}api\(\[API\]\)\n/.test(text) &&
        text.includes('class api,queue,worker drawsmith-custom-service'),
      `${JSON.stringify(lost)}; ${JSON.stringify(text.slice(0, 160))}`
    );
    if (tag === 'light') {
      await chooseFormat('json');
      const whole = await lostList();
      check(
        'Drawsmith JSON keeps everything and lists nothing',
        whole === null,
        JSON.stringify(whole)
      );
    }
    await closeDialog();
  }
  await loadRow('');
  await openDialog();
  await chooseFormat('mermaid');
  const plain = await lostList();
  check(
    "a diagram with no host shape lists only the writer's own warnings for Mermaid",
    JSON.stringify(plain?.items ?? []) === JSON.stringify(writerWarnings(ROW)),
    JSON.stringify(plain)
  );
  await closeDialog();

  // draw.io: the file, laid out as the canvas is, its host shapes written
  // as their stand-in, and what it will not keep listed as the writer
  // says it, under the format's name in either language.
  console.log('\n-- draw.io');
  for (const [tag, query, words] of [
    ['light', '?shapes', EDITOR_LABELS],
    ['Arabic', '?shapes&lang=ar', EDITOR_LABELS_AR],
  ] as const) {
    await loadHosted(query);
    await openDialog();
    const name = await evaluate<string>(
      `(() => { const r = document.querySelector('${DIALOG} [data-format=drawio]'); return (r && document.querySelector('label[for="' + r.id + '"]')?.textContent?.trim()) ?? ''; })()`
    );
    await chooseFormat('drawio');
    const lost = await lostList();
    const text = await shownText();
    await shoot(`dialog-drawio-${tag.toLowerCase()}`);
    const items = lost?.items ?? [];
    check(
      `${tag}: draw.io is offered by its name, writes a draw.io file with the host's nodes as their stand-in, and lists what it loses as the writer says it`,
      name === words.formatDrawio &&
        lost?.grade === 'nearest' &&
        text.startsWith('<mxfile host="Drawsmith">') &&
        /<mxCell id="api" value="API" style="shape=mxgraph\.flowchart\.terminator;/.test(
          text
        ) &&
        items.some(i =>
          i.includes(
            tag === 'Arabic'
              ? EDITOR_AR.shape('custom:service')
              : 'custom:service'
          )
        ) &&
        !text.includes('notation'),
      `${name}; ${JSON.stringify(lost)}; ${JSON.stringify(text.slice(0, 200))}`
    );
    await closeDialog();
  }

  // An exporter's own inputs: rows after the picture's, few choices side
  // by side and many as a list, each value given to the exporter.
  console.log("\n-- an exporter's own inputs");
  await loadRow('?format');
  await openDialog();
  await chooseFormat('host');
  const rowOrder = await evaluate<string[]>(
    `[...document.querySelectorAll('${DIALOG} [data-slot=export-option], ${DIALOG} [data-slot=export-input]')].map(e => e.dataset.option ?? 'input:' + e.dataset.input)`
  );
  const hostText = async (): Promise<{ inputs?: Record<string, unknown> }> =>
    JSON.parse(await shownText()) as { inputs?: Record<string, unknown> };
  const firstInputs = (await hostText()).inputs;
  check(
    "a host exporter's inputs are rows after the picture's, starting at the value it names and at the one it works out from the diagram",
    rowOrder.join() === 'background,colors,scale,input:detail,input:order' &&
      JSON.stringify(firstInputs) ===
        JSON.stringify({ detail: 'full', order: 'name' }) &&
      (await inputValue('detail')) === 'full' &&
      (await inputValue('order')) === 'name',
    `${rowOrder.join()}; ${JSON.stringify(firstInputs)}`
  );
  await click(
    await centreOf(`${DIALOG} [data-input=detail] [data-choice=short]`)
  );
  await made();
  const byPointer = (await hostText()).inputs;
  await chooseFromList('order', 'kind');
  const byList = (await hostText()).inputs;
  await shoot('dialog-host-inputs');
  const inputViolations = (await axeViolations(browser)).map(describeViolation);
  check(
    'a choice by pointer and one from the list each reach the exporter, and axe finds nothing',
    byPointer?.detail === 'short' &&
      byPointer?.order === 'name' &&
      byList?.detail === 'short' &&
      byList?.order === 'kind' &&
      inputViolations.length === 0,
    `${JSON.stringify(byPointer)}; ${JSON.stringify(byList)}; ${inputViolations.join('; ')}`
  );
  // Another exporter has none of these rows; back at this one they are as
  // they were left, and so they are when the dialog opens again.
  await chooseFormat('svg');
  const svgInputs = await evaluate<number>(
    `document.querySelectorAll('${DIALOG} [data-slot=export-input]').length`
  );
  await chooseFormat('host');
  const keptInputs = (await hostText()).inputs;
  await closeDialog();
  await openDialog();
  await made();
  const reopened = (await hostText()).inputs;
  await closeDialog();
  check(
    "the inputs are the exporter's alone, and what was chosen is kept for the editor's life",
    svgInputs === 0 &&
      JSON.stringify(keptInputs) ===
        JSON.stringify({ detail: 'short', order: 'kind' }) &&
      JSON.stringify(reopened) === JSON.stringify(keptInputs),
    `${svgInputs}; ${JSON.stringify(keptInputs)}; ${JSON.stringify(reopened)}`
  );

  // Mermaid's type: every type the writer has, starting at the one it
  // would choose, the text and what is lost following the choice.
  console.log('\n-- the Mermaid type');
  await loadRow('');
  const untouched = await evaluate<string>(
    `JSON.stringify(${STORE}.getState().doc)`
  );
  await openDialog();
  await chooseFormat('mermaid');
  const typeRow = await evaluate<{ name: string; shown: string }>(`(() => {
    const row = document.querySelector('${DIALOG} [data-input=type]');
    return {
      name: row?.querySelector('span')?.textContent ?? '',
      shown: (() => {
        const t = row?.querySelector('[data-slot=select-trigger] [data-slot=select-value]') ?? row?.querySelector('[data-slot=select-trigger]');
        const note = t?.querySelector('[data-slot=export-choice-note]')?.textContent ?? '';
        return (t?.textContent ?? '').replace(note, '').trim();
      })(),
    };
  })()`);
  const flowText = await shownText();
  check(
    'Mermaid has a row for the diagram type, which starts at the type the writer would choose',
    typeRow.name === EDITOR_LABELS.mermaidType &&
      typeRow.shown === EDITOR_LABELS.mermaidTypes.flowchart &&
      (await inputValue('type')) === 'flowchart' &&
      flowText === toMermaid(ROW as DiagramDoc).text,
    `${JSON.stringify(typeRow)}; ${JSON.stringify(flowText.slice(0, 60))}`
  );
  await click(
    await centreOf(`${DIALOG} [data-input=type] [data-slot=select-trigger]`)
  );
  await need('!!document.querySelector("[data-slot=select-content]")', 3000);
  await settle();
  const offered = await evaluate<
    { value: string; label: string; note: string }[]
  >(
    `[...document.querySelectorAll('[data-slot=select-content] [role=option]')].map(o => {
      const note = o.querySelector('[data-slot=export-choice-note]')?.textContent ?? '';
      return { value: o.dataset.choice, label: o.textContent.replace(note, '').trim(), note };
    })`
  );
  await shoot('dialog-mermaid-type-list');
  await click(await centreOf('[data-slot=select-content] [data-choice=state]'));
  await made();
  const asState = toMermaid(ROW as DiagramDoc, { type: 'state' });
  const stateText = await shownText();
  const stateLost = await lostList();
  await shoot('dialog-mermaid-type-state');
  check(
    'the list names the types the writer can write in its order, each with what it leaves out and the flowchart keeping everything, none disabled; choosing one writes that type, and the text and what is lost follow it',
    JSON.stringify(offered.map(o => o.value)) ===
      JSON.stringify(
        MERMAID_WRITE_TYPES.filter(t => offered.some(o => o.value === t))
      ) &&
      offered.every(
        o =>
          o.label ===
            EDITOR_LABELS.mermaidTypes[
              o.value as keyof typeof EDITOR_LABELS.mermaidTypes
            ] &&
          (o.note === EDITOR_LABELS.mermaidTypeWhole ||
            o.note.startsWith('leaves out '))
      ) &&
      offered.find(o => o.value === 'flowchart')?.note ===
        EDITOR_LABELS.mermaidTypeWhole &&
      (await evaluate<number>(
        `document.querySelectorAll('${DIALOG} [data-input=type] [aria-disabled=true], ${DIALOG} [data-input=type] [disabled]').length`
      )) === 0 &&
      (await inputValue('type')) === 'state' &&
      stateText === asState.text &&
      JSON.stringify(stateLost?.items ?? []) ===
        JSON.stringify(asState.warnings.map(w => w.message)),
    `${JSON.stringify(offered.map(o => o.value))}; ${JSON.stringify(stateText.slice(0, 60))}; ${JSON.stringify(stateLost)}`
  );
  // By key: the list opens on the type chosen, and Down then Enter takes
  // the next.
  await focus(
    browser,
    `${DIALOG} [data-input=type] [data-slot=select-trigger]`
  );
  await press(browser, KEYS.Enter);
  await need('!!document.querySelector("[data-slot=select-content]")', 3000);
  await settle();
  await press(browser, KEYS.ArrowDown);
  await press(browser, KEYS.Enter);
  await until('!document.querySelector("[data-slot=select-content]")', 3000);
  await made();
  const byKey = await inputValue('type');
  const afterState = offered[offered.findIndex(o => o.value === 'state') + 1]
    ?.value as (typeof MERMAID_WRITE_TYPES)[number];
  const keyText = await shownText();
  const savedAt = await save();
  const savedText = await textOf(savedAt);
  const typeViolations = (await axeViolations(browser)).map(describeViolation);
  await closeDialog();
  await openDialog();
  await made();
  const typeKept = await inputValue('type');
  await closeDialog();
  check(
    "by key the next type is chosen; the file saved is the text shown, the choice is kept for the editor's life, nothing is written to the document, and axe finds nothing",
    byKey === afterState &&
      keyText === toMermaid(ROW as DiagramDoc, { type: afterState }).text &&
      savedText === keyText &&
      typeKept === afterState &&
      untouched ===
        (await evaluate<string>(`JSON.stringify(${STORE}.getState().doc)`)) &&
      typeViolations.length === 0,
    `${byKey}; ${typeKept}; ${typeViolations.join('; ')}`
  );

  // A document read from Mermaid starts at the type it was read as, the
  // whole of it and a selection of it alike.
  await page.load('');
  await evaluate(`${STORE}.load(${js(JOURNEY)})`);
  await need(
    `${SESSION}.getGeometry()?.nodes.length === ${JOURNEY.nodes.length}`,
    10_000
  );
  await settle();
  await openDialog();
  await chooseFormat('mermaid');
  const wholeType = await inputValue('type');
  const wholeText = await shownText();
  await closeDialog();
  await page.select(...JOURNEY_PART);
  await openDialog();
  await made();
  const partType = await inputValue('type');
  const partText = await shownText();
  const partScope = await chosen('scope');
  await closeDialog();
  check(
    'a user journey read from Mermaid is offered as a user journey, whole and as a selection, with the document as it was',
    wholeType === 'journey' &&
      wholeText === toMermaid(JOURNEY).text &&
      wholeText.startsWith('journey\n') &&
      partScope === 'selection' &&
      partType === 'journey' &&
      partText.startsWith('journey\n') &&
      partText !== wholeText &&
      partText.includes('Plan the day') &&
      !partText.includes('Go home') &&
      JSON.stringify(JOURNEY.notation) ===
        (await evaluate<string>(
          `JSON.stringify(${STORE}.getState().doc.notation)`
        )),
    `${wholeType}, ${partScope}, ${partType}; ${JSON.stringify(partText)}`
  );

  await loadRow('?lang=ar');
  await openDialog();
  await chooseFormat('mermaid');
  const arType = await evaluate<{ name: string; shown: string }>(`(() => {
    const row = document.querySelector('${DIALOG} [data-input=type]');
    return {
      name: row?.querySelector('span')?.textContent ?? '',
      shown: (() => {
        const t = row?.querySelector('[data-slot=select-trigger] [data-slot=select-value]') ?? row?.querySelector('[data-slot=select-trigger]');
        const note = t?.querySelector('[data-slot=export-choice-note]')?.textContent ?? '';
        return (t?.textContent ?? '').replace(note, '').trim();
      })(),
    };
  })()`);
  await click(
    await centreOf(`${DIALOG} [data-input=type] [data-slot=select-trigger]`)
  );
  await need('!!document.querySelector("[data-slot=select-content]")', 3000);
  await settle();
  const arOffered = await evaluate<{ value: string; label: string }[]>(
    `[...document.querySelectorAll('[data-slot=select-content] [role=option]')].map(o => {
      const note = o.querySelector('[data-slot=export-choice-note]')?.textContent ?? '';
      return { value: o.dataset.choice, label: o.textContent.replace(note, '').trim() };
    })`
  );
  await shoot('dialog-mermaid-type-list-ar');
  await press(browser, KEYS.Escape);
  await until('!document.querySelector("[data-slot=select-content]")', 3000);
  await closeDialog();
  check(
    "in Arabic the row and every type are in the Arabic dictionary's words",
    arType.name === EDITOR_LABELS_AR.mermaidType &&
      arType.shown === EDITOR_LABELS_AR.mermaidTypes.flowchart &&
      arOffered.length > 0 &&
      arOffered.every(
        o =>
          o.label ===
          EDITOR_LABELS_AR.mermaidTypes[
            o.value as keyof typeof EDITOR_LABELS_AR.mermaidTypes
          ]
      ),
    `${JSON.stringify(arType)}; ${arOffered.map(o => o.label).join(', ')}`
  );

  // Arabic, right to left, with the arrows mirrored.
  console.log('\n-- Arabic');
  await loadRow('?lang=ar');
  await page.select(...SELECTED);
  await openDialog();
  await chooseFormat('png');
  const arabic = await evaluate<{ dir: string; words: string }>(`(() => {
    const d = document.querySelector(${js(DIALOG)});
    return { dir: getComputedStyle(d).direction, words: d.querySelector('[data-option=background]').textContent };
  })()`);
  await arrow('scale', KEYS.ArrowLeft);
  const mirrored = await chosen('scale');
  const arFacts = await facts();
  await shoot('dialog-png-selection-ar');
  const arViolations = (await axeViolations(browser)).map(describeViolation);
  check(
    'in Arabic the dialog reads right to left in its own words, Left moves to the next choice, and axe finds nothing',
    arabic.dir === 'rtl' &&
      arabic.words.includes(EDITOR_LABELS_AR.exportBackground) &&
      arabic.words.includes(EDITOR_LABELS_AR.backgroundClear) &&
      mirrored === '3' &&
      arFacts.includes(
        EDITOR_LABELS_AR.exportPixels(1, 1).split(' ').pop() ?? ''
      ) &&
      arViolations.length === 0,
    `${JSON.stringify(arabic)}, ${mirrored}, "${arFacts}", ${arViolations.join('; ')}`
  );
  await closeDialog();

  // A narrow editor, and a read-only one.
  console.log('\n-- narrow and read-only');
  await browser.setScreen({ width: 640, height: 800, scale: 1, mobile: false });
  await loadRow('');
  await openDialog();
  await chooseFormat('png');
  const fitsNarrow = await evaluate<{
    inside: boolean;
    scrolls: boolean;
  }>(`(() => {
    const d = document.querySelector(${js(DIALOG)});
    const r = d.getBoundingClientRect();
    return { inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, scrolls: d.scrollWidth > d.clientWidth };
  })()`);
  await shoot('dialog-png-narrow');
  check(
    'in a narrow editor the dialog stays on screen with nothing wider than it',
    fitsNarrow.inside && !fitsNarrow.scrolls,
    JSON.stringify(fitsNarrow)
  );
  await closeDialog();
  await browser.setScreen({
    width: WIDTH,
    height: HEIGHT,
    scale: 1,
    mobile: false,
  });
  // The document that uses each word a scene item carries: a link,
  // opacity on a node, a line and a frame, and a shadow on three nodes and
  // a frame. The canvas draws the link's
  // node with nothing to follow, the SVG the dialog saves is `renderSvg`
  // of the session's scene byte for byte, and the PNG, which cannot hold a
  // link, is that picture.
  console.log('\n-- a link and opacity');
  await page.load('');
  await evaluate(`${STORE}.load(${js(WORDS)})`);
  await need(`${SESSION}.getGeometry()?.nodes.length === 11`, 10_000);
  await evaluate(`${STORE}.select([])`);
  await settle();
  const drawnWords = await evaluate<{
    links: number;
    href: string | null;
    style: string | null;
    faded: string[];
    cast: string[];
    filters: number;
  }>(`(() => {
    const root = document.querySelector('.drawsmith-canvas');
    const over = root.querySelector('[data-drawsmith-kind=node][data-drawsmith-id=over]');
    const scene = ${SESSION}.getScene();
    return {
      links: root.querySelectorAll('svg a').length,
      href: scene.items.find(i => i.part === 'node' && i.id === 'linked')?.href ?? null,
      style: over ? getComputedStyle(over).opacity : null,
      faded: [...root.querySelectorAll('[data-drawsmith-kind][opacity]')].map(g => g.dataset.drawsmithPart + ' ' + g.dataset.drawsmithId + ' ' + g.getAttribute('opacity')),
      cast: [...root.querySelectorAll('[data-drawsmith-kind][data-drawsmith-shadow]')].map(g => { const c = g.querySelector('.drawsmith-shadow-copies'); return g.dataset.drawsmithPart + ' ' + g.dataset.drawsmithId + ' ' + g.dataset.drawsmithShadow + (c && c.parentElement === g && g.firstElementChild === c && c.querySelectorAll('path').length >= 3 && getComputedStyle(c).display !== 'none' ? ' drawn' : ' not drawn'); }),
      filters: root.querySelectorAll('filter, [filter]').length,
    };
  })()`);
  await shoot('words-canvas');
  check(
    `the canvas draws a linked node with nothing to follow, as ${js(SCENE_WORD_LOSSES.canvas.loses)} says`,
    drawnWords.links === 0 && drawnWords.href === WORDS_LINK,
    `${drawnWords.links} links drawn, the scene's is ${drawnWords.href}`
  );
  check(
    'the canvas draws a faded frame, line and node at their opacity',
    drawnWords.style === '0.4' &&
      js(drawnWords.faded) ===
        js([
          'frame faded 0.5',
          'edge half 0.5',
          'node over 0.4',
          'node low-faded 0.5',
        ]),
    `${drawnWords.style}; ${drawnWords.faded.join(', ')}`
  );
  check(
    'the canvas draws a shadow under the frame and the two nodes with an outline that name one, each by copies of its outline first in its group, with no filter',
    js(drawnWords.cast) ===
      js([
        'frame cast high drawn',
        'node low-faded low drawn',
        'node small high drawn',
      ]) && drawnWords.filters === 0,
    `${drawnWords.cast.join(', ')}; ${drawnWords.filters} filters`
  );
  const wordsScene = await evaluate<string>(
    `JSON.stringify(${SESSION}.getMarkedScene())`
  );
  const wordsTheme = await evaluate<string>(`JSON.stringify(${SESSION}.theme)`);
  await openDialog();
  await chooseFormat('svg');
  const wordsSvgAt = await save();
  const wordsSvg = await textOf(wordsSvgAt);
  const wantSvg = `${renderSvg(JSON.parse(wordsScene), {
    colors: 'light',
    background: true,
    theme: JSON.parse(wordsTheme),
  })}\n`;
  const wordsOf = (svg: string): string[] =>
    svg.match(/<a href="[^"]*">| opacity="[^"]*"/g) ?? [];
  check(
    'the SVG the dialog saves is renderSvg of the scene, byte for byte',
    wordsSvg === wantSvg,
    wordsSvg === wantSvg
      ? ''
      : `${wordsSvg.length} characters against ${wantSvg.length}`
  );
  check(
    'that SVG keeps the link round its node and every opacity',
    js(wordsOf(wordsSvg)) ===
      js([
        ' opacity="0.5"',
        ' opacity="0.5"',
        ' opacity="0.5"',
        ' opacity="0.5"',
        `<a href="${WORDS_LINK.replace('&', '&amp;')}">`,
        ' opacity="0.4"',
        ' opacity="0.5"',
      ]),
    wordsOf(wordsSvg).join(' ')
  );
  const savedCopies = (
    wordsSvg.match(/ data-drawsmith-shadow-copies="[^"]*"/g) ?? []
  ).length;
  check(
    'that SVG keeps every shadow: three groups of copies, and no filter',
    savedCopies === 3 && !wordsSvg.includes('filter'),
    `${savedCopies} groups of copies, filter ${wordsSvg.includes('filter')}`
  );
  await shoot('words-dialog-svg');
  await chooseFormat('png');
  await until(`!document.querySelector(${js(DOWNLOAD)})?.disabled`, 30_000);
  const wordsPngAt = await save();
  await shoot('words-dialog-png');
  // The PNG against that SVG drawn at twice its size, at points clear of
  // any text: where the faded node lies over the other, on each alone, in
  // the faded frame and on the ground.
  const wordsPixels = await evaluate<{
    w: number;
    h: number;
    sw: number;
    sh: number;
    points: Record<string, [number[], number[]]>;
  }>(`(async () => {
    const png = await window.__pixels(window.__saved[${wordsPngAt}].blob);
    const svg = await window.__pixels(window.__saved[${wordsSvgAt}].blob, 2);
    const text = await window.__saved[${wordsSvgAt}].blob.text();
    const vb = /viewBox="([^"]+)"/.exec(text)[1].split(/[\\s,]+/).map(Number);
    const g = ${SESSION}.getGeometry();
    const box = id => g.nodes.find(n => n.id === id);
    const over = box('over'), under = box('under'), small = box('small');
    const frame = g.groups.find(f => f.id === 'faded');
    const x0 = Math.max(over.x, under.x), x1 = Math.min(over.x + over.w, under.x + under.w);
    const y0 = Math.max(over.y, under.y), y1 = Math.min(over.y + over.h, under.y + under.h);
    const at = (x, y) => {
      const px = Math.round((x - vb[0]) * 2), py = Math.round((y - vb[1]) * 2);
      const read = p => [...p.data.slice((py * p.width + px) * 4, (py * p.width + px) * 4 + 4)];
      return [read(png), read(svg)];
    };
    return {
      w: png.width, h: png.height, sw: svg.width, sh: svg.height,
      points: {
        both: at(x0 + (x1 - x0) * 0.8, y0 + (y1 - y0) * 0.6),
        over: at(over.x + over.w * 0.9, over.y + over.h * 0.85),
        under: at(under.x + under.w * 0.1, under.y + under.h * 0.2),
        frame: at(frame.x + 8, frame.y + frame.h - 8),
        shadow: at(small.x + small.w / 2, small.y + small.h + 2),
        ground: at(vb[0] + 3, vb[1] + 3),
      },
    };
  })()`);
  const apart = (a: number[], b: number[]): number =>
    Math.max(...a.slice(0, 3).map((v, i) => Math.abs(v - (b[i] ?? 0))));
  const pngAt = (name: string): number[] => wordsPixels.points[name]?.[0] ?? [];
  const off = Object.entries(wordsPixels.points).filter(
    ([, [png, svg]]) => apart(png, svg) > 6
  );
  check(
    'the PNG the dialog saves is that picture: the same size at 2x and the same colour at each point read',
    wordsPixels.w === wordsPixels.sw &&
      wordsPixels.h === wordsPixels.sh &&
      off.length === 0,
    `${wordsPixels.w} by ${wordsPixels.h} against ${wordsPixels.sw} by ${wordsPixels.sh}; ${off.map(([name, [png, svg]]) => `${name}: ${png.join(' ')} against ${svg.join(' ')}`).join('; ')}`
  );
  check(
    'in the PNG the faded node shows the node under it, and the faded frame the ground',
    apart(pngAt('both'), pngAt('over')) > 10 &&
      apart(pngAt('both'), pngAt('under')) > 10 &&
      apart(pngAt('over'), pngAt('ground')) > 2 &&
      apart(pngAt('frame'), pngAt('ground')) > 10,
    Object.entries(wordsPixels.points)
      .map(([name, [png]]) => `${name} ${png.join(' ')}`)
      .join('; ')
  );
  check(
    'in the PNG the small node casts its shadow on the ground under it',
    (pngAt('ground')[0] ?? 0) - (pngAt('shadow')[0] ?? 0) >= 12,
    `shadow ${pngAt('shadow').join(' ')}, ground ${pngAt('ground').join(' ')}`
  );
  await closeDialog();

  console.log('\n-- a PDF');
  await loadRow('');
  await page.select(...SELECTED);
  await openDialog();
  await chooseFormat('pdf');
  const pdfRows = await evaluate<string[]>(
    `[...document.querySelectorAll('${DIALOG} [data-slot=export-option]')].map(e => e.dataset.option)`
  );
  const paperChoices = await evaluate<string[]>(
    `[...document.querySelectorAll('${DIALOG} [data-input=paper] [data-choice]')].map(e => e.dataset.choice)`
  );
  check(
    'a PDF offers what, background and colours, no size in pixels, and a paper row of its own that starts at the diagram size',
    pdfRows.join() === 'scope,background,colors' &&
      paperChoices.join() === 'fit,a4,letter,a3' &&
      (await inputValue('paper')) === 'fit',
    `${pdfRows.join()} / ${paperChoices.join()} / ${await inputValue('paper')}`
  );
  /** The PDF saved as number `n`: its type, how it starts, its page box
   *  and whether it embeds a font. */
  const pdfOf = (n: number) =>
    evaluate<{
      type: string;
      head: string;
      box: number[];
      fonts: boolean;
    }>(`(async () => {
      const blob = window.__saved[${n}].blob;
      const text = new TextDecoder('latin1').decode(await window.__bytes(blob));
      const at = text.indexOf('/MediaBox [') + 11;
      const box = text.slice(at, text.indexOf(']', at)).split(' ').map(Number);
      return { type: blob.type, head: text.slice(0, 8), box, fonts: text.includes('/FontFile2') };
    })()`);
  const fitAt = await save();
  const fit = await pdfOf(fitAt);
  const warned = await evaluate<string>(
    `document.querySelector('${DIALOG} [data-slot=export-warnings]')?.textContent ?? ''`
  );
  check(
    'the PDF is the selection at its own size, with its text in an embedded font, and nothing to warn of',
    fit.type === 'application/pdf' &&
      fit.head === '%PDF-1.7' &&
      fit.fonts &&
      warned === '' &&
      (fit.box[2] ?? 0) > 50 &&
      (fit.box[2] ?? 0) < 2000,
    `${fit.type} ${fit.head} ${fit.box.join(' ')} fonts ${fit.fonts} warned ${warned}`
  );
  await click(
    await centreOf(`${DIALOG} [data-input=paper] [data-choice="a4"]`)
  );
  await made();
  const a4 = await pdfOf(await save());
  const sides = [a4.box[2] ?? 0, a4.box[3] ?? 0].sort((x, y) => x - y);
  check(
    'A4 chosen in the paper row gives an A4 page',
    (await inputValue('paper')) === 'a4' &&
      sides[0] === 595.28 &&
      sides[1] === 841.89,
    `${await inputValue('paper')} ${a4.box.join(' ')}`
  );
  await closeDialog();

  await page.load('?readonly');
  const before = await evaluate<string>(
    `JSON.stringify(${STORE}.getState().doc)`
  );
  await openDialog();
  await chooseFormat('png');
  await pick('background', 'clear');
  const readOnlyAt = await save();
  const readOnly = await pngOf(readOnlyAt);
  await closeDialog();
  check(
    'a read-only editor exports, and exporting changes nothing',
    readOnly.type === 'image/png' &&
      readOnly.corner[3] === 0 &&
      before ===
        (await evaluate<string>(`JSON.stringify(${STORE}.getState().doc)`)),
    `${readOnly.type} ${readOnly.w} by ${readOnly.h}`
  );
  check(
    'no console errors or warnings while the choices were driven',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );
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
