// Builds the example, serves it, and drives the page whose nodes are the
// page's own React components (custom.html) in a real, headless Chrome over
// the DevTools protocol, with real pointer events: the cards are drawn in
// the viewer and in the editor and sit exactly on their nodes at 50%, 100%
// and 200%, and after panning and zooming; panning renders no card again;
// dragging a card moves its node with the card on it in every frame; the
// button inside a node counts clicks while the node neither moves nor is
// selected; a double click on a card opens no text field; the pill sits on
// its edge; 200 nodes with cards drag at 60 frames a second; axe finds
// nothing in light and dark; and nothing is logged as an error.
//
// Chrome is found at CHROME_PATH or the standard paths; without it the
// check skips and says so. Screenshots go to the folder given with
// --shots (or a temporary one), to be looked at by a person.
//
//   bun scripts/check-custom.ts            (from examples/react-vite)
//   bun scripts/check-custom.ts --shots /some/folder
//
// run-checks: alone (it holds frame times)

import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { axeViolations } from '@drawsmith/checks/axe';
import {
  type Driver,
  ENGINE_NAME,
  engineArgument,
  type Key,
  type MouseOptions,
  missing,
  openBrowser,
  serveFolder,
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import { buildExample, needOf, waitInPage } from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';
import {
  createPace,
  FRAME_START,
  holdFrames,
  percentile,
} from '@drawsmith/checks/timing';
import type { Point } from '@drawsmith/core';
import { VIEWER_KNOWN_IN_WEBKIT } from './known-in-webkit.ts';

const HERE = join(import.meta.dir, '..');

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: custom content check SKIPPED`);
  process.exit(0);
}

const shots =
  argument('shots') ?? mkdtempSync(join(tmpdir(), 'drawsmith-custom-shots-'));
mkdirSync(shots, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const ORIGIN = server.origin;

const checks = createChecks(ENGINE, VIEWER_KNOWN_IN_WEBKIT);
const { check } = checks;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The largest difference between two lists of boxes by id, in pixels. */
function worst(
  a: Record<string, Box>,
  b: Record<string, Box>
): { off: number; missing: string[] } {
  let off = 0;
  const missing: string[] = [];
  for (const [id, p] of Object.entries(a)) {
    const q = b[id];
    if (!p || !q) {
      missing.push(id);
      continue;
    }
    off = Math.max(
      off,
      Math.abs(p.x - q.x),
      Math.abs(p.y - q.y),
      Math.abs(p.w - q.w),
      Math.abs(p.h - q.h)
    );
  }
  return { off, missing };
}

const CARDS = ['orders', 'payments', 'stock', 'shipping', 'counter'];

let driver: Driver | undefined;
const stopWatchdog = startWatchdog('check-custom.ts', async () => {
  await driver?.close();
  server.stop();
  rmSync(DIST, { recursive: true, force: true });
});
try {
  driver = await openBrowser(ENGINE, {
    width: 1400,
    height: 1000,
    userGesture: true,
  });
  const browser = driver;
  console.log(browser.version);

  const errors = browser.errors;
  await browser.addInitScript(FRAME_START);
  await browser.emulateMedia({ colorScheme: 'light' });
  await browser.setScreen({
    width: 1400,
    height: 1000,
    scale: 1,
    mobile: false,
  });

  const evaluate = <T>(expression: string): Promise<T> =>
    browser.evaluate<T>(expression);

  const settle = () =>
    evaluate(
      'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))'
    );

  const until = waitInPage(evaluate);

  const need = needOf(until);

  async function shot(name: string): Promise<void> {
    await settle();
    await Bun.write(join(shots, `${name}.png`), await browser.screenshot());
  }

  const PAGE = 'window.customPage';
  const ED = `${PAGE}.canvas.current.getSession()`;
  const STORE = `${PAGE}.store`;
  const VIEWER = `${PAGE}.diagram.current`;

  const MOUSE = {
    mouseMoved: 'move',
    mousePressed: 'down',
    mouseReleased: 'up',
  } as const;
  const mouse = (
    type: 'mousePressed' | 'mouseMoved' | 'mouseReleased',
    at: Point,
    options: MouseOptions = {}
  ) => browser.mouse(MOUSE[type], at, options);

  async function click(at: Point, clickCount = 1): Promise<void> {
    await mouse('mouseMoved', at);
    await mouse('mousePressed', at, { clickCount });
    await mouse('mouseReleased', at, { clickCount });
    await settle();
  }

  async function doubleClick(at: Point): Promise<void> {
    await mouse('mouseMoved', at);
    for (const clickCount of [1, 2]) {
      await mouse('mousePressed', at, { clickCount });
      await mouse('mouseReleased', at, { clickCount });
    }
    await settle();
  }

  async function key(k: string, code: string, vk: number): Promise<void> {
    const pressed: Key = { key: k, code, keyCode: vk };
    for (const type of ['down', 'up'] as const)
      await browser.key(type, pressed);
    await settle();
  }

  /** The client boxes of the content placed in a view, by node id. */
  const cardBoxes = (view: string, part = 'node') =>
    evaluate<Record<string, Box>>(`(() => {
      const out = {};
      for (const el of document.querySelectorAll('${view} .drawsmith-content > [data-drawsmith-part="${part}"]')) {
        const r = el.getBoundingClientRect();
        out[el.getAttribute('data-drawsmith-id')] = { x: r.left, y: r.top, w: r.width, h: r.height };
      }
      return out;
    })()`);
  /** The client boxes of the nodes as the editor's geometry has them. */
  const editorBoxes = (ids: string[] | null = null) =>
    evaluate<Record<string, Box>>(`(() => {
      const ed = ${ED};
      const z = ed.viewport.get().zoom;
      const want = ${JSON.stringify(ids)};
      const out = {};
      for (const b of ed.getGeometry().nodes) {
        if (want && !want.includes(b.id)) continue;
        const p = ed.viewport.toClient(b.x, b.y);
        out[b.id] = { x: p.x, y: p.y, w: b.w * z, h: b.h * z };
      }
      return out;
    })()`);
  /** How far a card in the editor is off its node's box in the editor's
   *  geometry, worst of `ids`, both read in one call so in one frame. */
  const editorOff = (ids: string[]) =>
    evaluate<number>(`(() => {
      const ed = ${ED};
      const z = ed.viewport.get().zoom;
      const want = ${JSON.stringify(ids)};
      let off = 0;
      for (const b of ed.getGeometry().nodes) {
        if (!want.includes(b.id)) continue;
        const el = document.querySelector('.custom-editor .drawsmith-content > [data-drawsmith-part="node"][data-drawsmith-id="' + b.id + '"]');
        if (!el) return 99;
        const r = el.getBoundingClientRect();
        const p = ed.viewport.toClient(b.x, b.y);
        off = Math.max(off, Math.abs(p.x - r.left), Math.abs(p.y - r.top), Math.abs(b.w * z - r.width), Math.abs(b.h * z - r.height));
      }
      return off;
    })()`);
  /** The client boxes of the viewer's drawn node shapes, by node id. */
  const viewerShapes = () =>
    evaluate<Record<string, Box>>(`(() => {
      const out = {};
      for (const g of document.querySelectorAll('.custom-viewer svg [data-drawsmith-kind="node"][data-drawsmith-id]')) {
        const shape = g.querySelector('.drawsmith-shape') ?? g;
        const r = shape.getBoundingClientRect();
        out[g.getAttribute('data-drawsmith-id')] = { x: r.left, y: r.top, w: r.width, h: r.height };
      }
      return out;
    })()`);
  /**
   * Watches a view for `ms` from the moment `start` runs in the page, and
   * reads every node's drawn shape and every card together: at every
   * animation frame and after every change to the view's elements, so a
   * single frame with a card off its node, a card with no node, or a
   * node that lost its card is caught. `mover` names a node whose movement
   * is counted.
   */
  const watchCards = (view: string, ms: number, start: string, mover: string) =>
    evaluate<{
      frames: number;
      moving: number;
      off: number;
      bad: string[];
      animations: number;
    }>(
      `new Promise(done => {
        const root = document.querySelector('${view}');
        const out = { frames: 0, moving: 0, off: 0, bad: [], animations: 0 };
        const carded = new Set();
        let last = '';
        const look = when => {
          const shapes = {};
          for (const g of root.querySelectorAll('svg.drawsmith-diagram [data-drawsmith-kind="node"][data-drawsmith-id]')) {
            const r = (g.querySelector('.drawsmith-shape') ?? g).getBoundingClientRect();
            shapes[g.getAttribute('data-drawsmith-id')] = r;
          }
          const cards = {};
          for (const el of root.querySelectorAll('.drawsmith-content > [data-drawsmith-part="node"]')) {
            cards[el.getAttribute('data-drawsmith-id')] = el.getBoundingClientRect();
          }
          for (const [id, c] of Object.entries(cards)) {
            carded.add(id);
            const p = shapes[id];
            if (!p) {
              out.bad.push(when + ': card ' + id + ' with no node');
              continue;
            }
            const d = Math.max(
              Math.abs(p.left - c.left), Math.abs(p.top - c.top),
              Math.abs(p.width - c.width), Math.abs(p.height - c.height));
            if (d > out.off) out.off = d;
          }
          for (const id of carded)
            if (shapes[id] && !cards[id]) out.bad.push(when + ': node ' + id + ' with no card');
          const now = JSON.stringify(shapes['${mover}']);
          // Movement is counted from before the start, so a change drawn
          // in the first frame counts too.
          if (when === 'before') last = now;
          if (when === 'frame') {
            out.animations = Math.max(out.animations, document.getAnimations().length);
            if (last && now !== last) out.moving++;
            last = now;
            out.frames++;
          }
        };
        const watch = new MutationObserver(() => look('change'));
        watch.observe(root, { subtree: true, childList: true, attributes: true });
        look('before');
        ${start};
        const end = performance.now() + ${ms};
        const tick = () => {
          look('frame');
          if (performance.now() < end) requestAnimationFrame(tick);
          else {
            watch.disconnect();
            done(out);
          }
        };
        requestAnimationFrame(tick);
      })`
    );
  const renders = () =>
    evaluate<Record<string, number>>(`({ ...${PAGE}.renders })`);
  const total = (r: Record<string, number>) =>
    Object.values(r).reduce((a, b) => a + b, 0);

  await browser.goto(`${ORIGIN}/custom.html`);
  const editorReady = () =>
    until(
      `!!${PAGE}?.canvas.current?.getSession() && ${ED}.getStatus() === 'ok' && !!${ED}.getGeometry()`
    );
  check('the editor draws the diagram', await editorReady());
  check(
    'the viewer and the editor each draw five cards',
    await until(
      `document.querySelectorAll('.custom-viewer [data-card]').length === 5 && document.querySelectorAll('.custom-editor [data-card]').length === 5`
    )
  );
  // The viewer's first fit glides; let it come to rest.
  await Bun.sleep(800);
  await shot('01-custom-light');

  check(
    'the plain node keeps its drawn label in both',
    await evaluate<boolean>(
      `['.custom-viewer', '.custom-editor'].every(v => [...document.querySelectorAll(v + ' svg [data-drawsmith-kind="node"][data-drawsmith-id="plain"] text')].some(t => t.textContent === 'A plain node'))`
    )
  );
  check(
    'a card node keeps its shape and loses its drawn label',
    await evaluate<boolean>(
      `['.custom-viewer', '.custom-editor'].every(v => { const g = document.querySelector(v + ' svg [data-drawsmith-kind="node"][data-drawsmith-id="orders"]'); return !!g && !!g.querySelector('path') && g.querySelectorAll('text').length === 0; })`
    )
  );

  // Where the cards sit, at three zooms, in both views.
  for (const zoom of [0.5, 1, 2]) {
    await evaluate(`${VIEWER}.zoomTo(${zoom})`);
    await evaluate(`${ED}.viewport.zoomTo(${zoom})`);
    await Bun.sleep(700);
    await settle();
    const shapes = await viewerShapes();
    const cards = await cardBoxes('.custom-viewer');
    const inViewer = worst(
      Object.fromEntries(CARDS.map(id => [id, shapes[id] as Box])),
      cards
    );
    check(
      `viewer cards sit on their nodes at ${zoom * 100}%`,
      inViewer.off <= 1 && inViewer.missing.length === 0,
      `${inViewer.off.toFixed(2)} px off${inViewer.missing.length ? `, missing ${inViewer.missing}` : ''}`
    );
    const inEditor = worst(
      await editorBoxes(CARDS),
      await cardBoxes('.custom-editor')
    );
    check(
      `editor cards sit on their nodes at ${zoom * 100}%`,
      inEditor.off <= 1 && inEditor.missing.length === 0,
      `${inEditor.off.toFixed(2)} px off${inEditor.missing.length ? `, missing ${inEditor.missing}` : ''}`
    );
    await shot(`02-zoom-${zoom * 100}`);
  }
  await evaluate(`${VIEWER}.zoomTo(1)`);
  await evaluate(`${ED}.viewport.zoomTo(1)`);
  await Bun.sleep(700);

  // Panning moves the cards with the drawing and renders none of them.
  {
    const before = await renders();
    for (let i = 0; i < 20; i++) {
      await evaluate(`${ED}.viewport.panBy(7, 3)`);
      await settle();
    }
    const after = await renders();
    const off = worst(
      await editorBoxes(CARDS),
      await cardBoxes('.custom-editor')
    );
    check(
      'panning the editor keeps every card on its node',
      off.off <= 1,
      `${off.off.toFixed(2)} px off`
    );
    check(
      'and renders no card again',
      total(after) === total(before),
      `${total(before)} -> ${total(after)}`
    );
    const r = await evaluate<Box>(
      `(() => { const r = document.querySelector('.custom-viewer svg').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`
    );
    const v0 = await renders();
    await mouse('mouseMoved', { x: r.x + 20, y: r.y + 20 });
    await mouse('mousePressed', { x: r.x + 20, y: r.y + 20 });
    for (let i = 1; i <= 12; i++) {
      await mouse(
        'mouseMoved',
        { x: r.x + 20 + i * 8, y: r.y + 20 + i * 3 },
        { pressed: true }
      );
      await settle();
    }
    await mouse('mouseReleased', { x: r.x + 116, y: r.y + 56 });
    await settle();
    const shapes = await viewerShapes();
    const inViewer = worst(
      Object.fromEntries(CARDS.map(id => [id, shapes[id] as Box])),
      await cardBoxes('.custom-viewer')
    );
    check(
      'panning the viewer by a drag keeps every card on its node',
      inViewer.off <= 1,
      `${inViewer.off.toFixed(2)} px off`
    );
    check('and renders no card again', total(await renders()) === total(v0));
  }

  // A diagram that grows moves its nodes to their new places; the cards
  // ride along in every frame. Shapes and cards are read together in the
  // page, at every frame and after every change to the view's elements, so
  // no reading can fall between a drawing and the next.
  {
    await evaluate(`${VIEWER}.fit()`);
    await Bun.sleep(700);
    const seen = await watchCards(
      '.custom-viewer',
      1500,
      `${PAGE}.grow()`,
      'payments'
    );
    // Read in every frame: at 60 frames a second, 1.5 s is 90 frames.
    check(
      'cards ride along as a growing diagram glides to its new layout',
      seen.off <= 1 &&
        seen.bad.length === 0 &&
        seen.moving > 3 &&
        seen.frames >= 60,
      `${seen.frames} frames, ${seen.moving} with movement, worst ${seen.off.toFixed(2)} px off${seen.bad.length ? `; ${seen.bad.slice(0, 3).join('; ')}` : ''}`
    );
    check(
      'and the new card is drawn',
      await evaluate<boolean>(
        '!!document.querySelector(\'.custom-viewer [data-card="audit"]\')'
      )
    );
  }

  // Laying the editor's diagram out again glides its nodes to their new
  // places, with each card on its node in every frame; undoing it puts
  // them back.
  {
    await evaluate(`${ED}.viewport.fit()`);
    await Bun.sleep(700);
    const doc0 = await evaluate<string>(
      `JSON.stringify(${STORE}.getState().doc)`
    );
    const seen = await watchCards(
      '.custom-editor',
      900,
      `${ED}.perform({ type: 'command', name: 'autoLayout', args: { direction: 'TB' } })`,
      'payments'
    );
    check(
      'cards glide with their nodes when the editor lays them out again',
      seen.off <= 1 &&
        seen.bad.length === 0 &&
        seen.moving > 3 &&
        seen.frames >= 36,
      `${seen.frames} frames, ${seen.moving} with movement, worst ${seen.off.toFixed(2)} px off${seen.bad.length ? `; ${seen.bad.slice(0, 3).join('; ')}` : ''}`
    );
    await evaluate(`${STORE}.undo()`);
    await need(`!${ED}.isBusy()`, 5000);
    await Bun.sleep(600);
    check(
      'and undoing the auto layout puts the diagram back',
      (await evaluate<string>(`JSON.stringify(${STORE}.getState().doc)`)) ===
        doc0
    );
    await evaluate(`${ED}.viewport.zoomTo(1)`);
    await Bun.sleep(700);
  }

  // Dragging a card drags its node, with the card on it in every frame.
  {
    await key('Escape', 'Escape', 27);
    const start = (await editorBoxes(['orders'])).orders as Box;
    const from = { x: start.x + start.w / 2, y: start.y + start.h / 2 };
    const before = await renders();
    await mouse('mouseMoved', from);
    await mouse('mousePressed', from);
    let off = 0;
    let frames = 0;
    for (let i = 1; i <= 24; i++) {
      await mouse(
        'mouseMoved',
        { x: from.x + i * 6, y: from.y + i * 4 },
        { pressed: true }
      );
      await settle();
      off = Math.max(off, await editorOff(['orders']));
      frames++;
    }
    await mouse('mouseReleased', { x: from.x + 144, y: from.y + 96 });
    await settle();
    const end = (await editorBoxes(['orders'])).orders as Box;
    const after = await renders();
    check(
      'a press on a card selects its node',
      (
        await evaluate<string[]>(`[...${STORE}.getState().selection]`)
      ).join() === 'orders'
    );
    check(
      'dragging a card moves its node',
      Math.abs(end.x - start.x - 144) <= 12 &&
        Math.abs(end.y - start.y - 96) <= 12,
      `moved by ${(end.x - start.x).toFixed(0)}, ${(end.y - start.y).toFixed(0)}`
    );
    check(
      'and the card stays on its node in every frame of the drag',
      off <= 1,
      `${frames} frames, worst ${off.toFixed(2)} px off`
    );
    const others = Object.keys(after).filter(
      id => id !== 'orders' && after[id] !== before[id]
    );
    check(
      'and no other card is rendered again',
      others.length === 0,
      `${others.join(', ')}`
    );
    await shot('03-after-drag');
    await evaluate(`${STORE}.undo()`);
    await settle();
  }

  // The button inside a node takes its own clicks.
  for (const view of ['.custom-editor', '.custom-viewer']) {
    if (view === '.custom-editor') {
      await key('Escape', 'Escape', 27);
      await evaluate(`${STORE}.select([])`);
    }
    const doc0 = await evaluate<string>(
      `JSON.stringify(${STORE}.getState().doc)`
    );
    const b = await evaluate<Box>(
      `(() => { const r = document.querySelector('${view} [data-card="counter"] button').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`
    );
    const at = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    await click(at);
    await click(at);
    await click(at);
    const text = await evaluate<string>(
      `document.querySelector('${view} [data-card="counter"] button').textContent`
    );
    check(
      `the button in a node counts its clicks (${view === '.custom-editor' ? 'editor' : 'viewer'})`,
      text === 'Clicked 3 times',
      text
    );
    const where = view === '.custom-editor' ? 'editor' : 'viewer';
    if (view === '.custom-editor')
      check(
        'and the node is neither selected nor moved',
        (await evaluate<string[]>(`[...${STORE}.getState().selection]`))
          .length === 0 &&
          (await evaluate<string>(
            `JSON.stringify(${STORE}.getState().doc)`
          )) === doc0
      );
    // A drag that starts on the button moves nothing either, and selects
    // no text of the page.
    await evaluate('window.getSelection()?.removeAllRanges()');
    await mouse('mouseMoved', at);
    await mouse('mousePressed', at);
    // On over the card's words and out across the page, read while the
    // button is still held and again after.
    let during = '';
    for (let i = 1; i <= 16; i++) {
      await mouse(
        'mouseMoved',
        { x: at.x + i * 20, y: at.y + i * 12 },
        { pressed: true }
      );
      await settle();
      during ||= await evaluate<string>(
        `window.getSelection()?.toString() ?? ''`
      );
    }
    await mouse('mouseReleased', { x: at.x + 320, y: at.y + 192 });
    await settle();
    const selected = await evaluate<string>(
      `window.getSelection()?.toString() ?? ''`
    );
    check(
      `a drag from the button selects no text, while held or after (${where})`,
      selected === '' && during === '',
      JSON.stringify([during, selected])
    );
    if (view === '.custom-editor')
      check(
        'a drag from the button moves nothing',
        (await evaluate<string>(`JSON.stringify(${STORE}.getState().doc)`)) ===
          doc0
      );
  }

  // A card's label is not drawn, so a double click opens no field over it;
  // a plain node's does.
  {
    const card = (await editorBoxes(['payments'])).payments as Box;
    const at = { x: card.x + card.w / 2, y: card.y + card.h / 2 };
    await doubleClick(at);
    check(
      'a double click on a card opens no text field',
      !(await evaluate<boolean>(
        "!!document.querySelector('.custom-editor textarea')"
      ))
    );
    await key('F2', 'F2', 113);
    check(
      'nor does F2',
      !(await evaluate<boolean>(
        "!!document.querySelector('.custom-editor textarea')"
      ))
    );
    await evaluate(`${ED}.viewport.fit()`);
    await Bun.sleep(600);
    const plain = (await editorBoxes(['plain'])).plain as Box;
    const p = { x: plain.x + plain.w / 2, y: plain.y + plain.h / 2 };
    await doubleClick(p);
    check(
      'while one on the plain node does',
      await until("!!document.querySelector('.custom-editor textarea')", 3000)
    );
    await key('Escape', 'Escape', 27);
    await key('Escape', 'Escape', 27);
  }

  // The pill sits on its edge's label box.
  {
    const label = await evaluate<Box | null>(`(() => {
      const ed = ${ED};
      const z = ed.viewport.get().zoom;
      const l = ed.getGeometry().edges.find(e => e.id === 'paid')?.label;
      if (!l) return null;
      const p = ed.viewport.toClient(l.x, l.y);
      return { x: p.x, y: p.y, w: l.w * z, h: l.h * z };
    })()`);
    const pill = await evaluate<Box | null>(
      `(() => { const e = document.querySelector('.custom-editor [data-pill="paid"]'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`
    );
    const dx =
      label && pill
        ? Math.abs(label.x + label.w / 2 - (pill.x + pill.w / 2))
        : 99;
    const dy =
      label && pill
        ? Math.abs(label.y + label.h / 2 - (pill.y + pill.h / 2))
        : 99;
    check(
      'the pill is centred on its edge label',
      dx <= 1 && dy <= 1,
      `${dx.toFixed(2)}, ${dy.toFixed(2)} px off`
    );
    check(
      'and the plain label of the other edge is still drawn',
      await evaluate<boolean>(
        `[...document.querySelectorAll('.custom-editor svg [data-drawsmith-kind="edge"][data-drawsmith-id="ships"] text')].some(t => t.textContent === 'ships')`
      )
    );
  }

  // axe, light and dark.
  async function axe(when: string): Promise<void> {
    const found = await axeViolations({ evaluate });
    check(
      `axe: no violations, ${when}`,
      found.length === 0,
      found.map(v => `${v.id} x${v.nodes}: ${v.help} [${v.targets}]`).join('; ')
    );
  }
  await axe('light');
  check(
    'a card without controls is hidden from assistive technology, the counter is not',
    await evaluate<boolean>(
      `document.querySelector('.custom-editor .drawsmith-content [data-drawsmith-id="orders"]').getAttribute('aria-hidden') === 'true' && !document.querySelector('.custom-editor .drawsmith-content [data-drawsmith-id="counter"]').hasAttribute('aria-hidden')`
    )
  );
  await browser.emulateMedia({ colorScheme: 'dark' });
  await settle();
  await shot('04-custom-dark');
  await axe('dark');
  await browser.emulateMedia({ colorScheme: 'light' });

  // A turned card: its content turns with its node about the middle of
  // the box, laid out in the node's own frame.
  {
    await evaluate(
      `${STORE}.apply([{ op: 'update', id: 'stock', set: { angle: 30 } }])`
    );
    await until(
      `${ED}.getGeometry().nodes.find(n => n.id === 'stock')?.angle === 30`
    );
    await Bun.sleep(700);
    await settle();
    const turned = await evaluate<{
      rotate: string;
      width: number;
      cx: number;
      cy: number;
      nx: number;
      ny: number;
      ownWidth: number;
    } | null>(`(() => {
      const el = document.querySelector('.custom-editor .drawsmith-content [data-drawsmith-id="stock"]');
      const ed = ${ED};
      const b = ed.getGeometry().nodes.find(n => n.id === 'stock');
      if (!el || !b) return null;
      const r = el.getBoundingClientRect();
      const c = ed.viewport.toClient(b.x + b.w / 2, b.y + b.h / 2);
      return { rotate: getComputedStyle(el).rotate, width: el.offsetWidth, cx: r.left + r.width / 2, cy: r.top + r.height / 2, nx: c.x, ny: c.y, ownWidth: b.w };
    })()`);
    check(
      'a turned card turns with its node, about the middle of its box, at its own size',
      !!turned &&
        turned.rotate === '30deg' &&
        Math.abs(turned.width - turned.ownWidth) < 0.5 &&
        Math.hypot(turned.cx - turned.nx, turned.cy - turned.ny) <= 1,
      JSON.stringify(turned)
    );
    await shot('05-turned-card');
    await evaluate(`${STORE}.undo()`);
    await until(
      `!('angle' in ${ED}.getGeometry().nodes.find(n => n.id === 'stock'))`
    );
    await settle();
  }

  // 200 nodes, every one a card: dragging one stays at 60 frames a second.
  {
    await browser.goto(`${ORIGIN}/custom.html?n=200`);
    check('the page with 200 cards draws', await editorReady());
    check(
      'and draws a card for each node in sight',
      await until(
        `document.querySelectorAll('.custom-editor [data-card]').length > 50`
      )
    );
    await evaluate(`${ED}.viewport.zoomTo(1)`);
    await settle();
    await shot('05-200-cards');
    const startTiming = () =>
      evaluate(`(() => {
        const t = window.__timing = { busy: [], run: true, drew: false };
        const ed = ${ED};
        t.off = ed.subscribe(() => { t.drew = true; });
        const loop = () => {
          if (!t.run) return;
          // From the start of the frame's first callback (see timing.ts).
          const start = window.__frameStart || performance.now();
          const ch = new MessageChannel();
          ch.port1.onmessage = () => {
            if (t.drew) t.busy.push(performance.now() - start);
            t.drew = false;
          };
          ch.port2.postMessage(0);
          requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
      })()`);
    const stopTiming = () =>
      evaluate<number[]>(
        '(() => { const t = window.__timing; t.run = false; t.off(); return t.busy; })()'
      );
    async function timeDrag(
      id: string,
      all: boolean
    ): Promise<{ busy: number[]; off: number }> {
      if (all)
        await evaluate(
          `${STORE}.select(${STORE}.getState().doc.nodes.map(n => n.id))`
        );
      const b = (await editorBoxes([id]))[id] as Box;
      const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
      await mouse('mouseMoved', c);
      await mouse('mousePressed', c);
      await startTiming();
      let off = 0;
      let moved = false;
      for (let i = 1; i <= 120; i++) {
        const t = i / 120;
        await mouse(
          'mouseMoved',
          {
            x: c.x + 120 * Math.sin(t * Math.PI * 2),
            y: c.y + 80 * Math.sin(t * Math.PI * 4),
          },
          { pressed: true }
        );
        await Bun.sleep(16);
        if (i % 20 === 10) {
          const now = (await editorBoxes([id]))[id] as Box;
          if (now.x !== b.x || now.y !== b.y) moved = true;
          off = Math.max(off, await editorOff([id]));
        }
      }
      const busy = (await stopTiming()).slice(1);
      await mouse('mouseReleased', c);
      await settle();
      if (!moved) off = Number.POSITIVE_INFINITY;
      console.log(
        `     ${all ? 'all 200' : 'one'}: ${busy.length} frames; median ${percentile(busy, 50).toFixed(1)} ms, p95 ${percentile(busy, 95).toFixed(1)} ms, max ${Math.max(...busy).toFixed(1)} ms`
      );
      await evaluate(`${STORE}.undo()`);
      await settle();
      return { busy, off };
    }
    // The card nearest the middle of the view.
    const middle = await evaluate<string>(`(() => {
      const ed = ${ED};
      const r = document.querySelector('.custom-editor').getBoundingClientRect();
      const c = ed.viewport.toCanvas(r.left + r.width / 2, r.top + r.height / 2);
      let best = '';
      let d = Infinity;
      for (const b of ed.getGeometry().nodes) {
        const e = Math.hypot(b.x + b.w / 2 - c.x, b.y + b.h / 2 - c.y);
        if (e < d) { d = e; best = b.id; }
      }
      return best;
    })()`);
    const pace = createPace(evaluate);
    await pace.sample(30);
    const before = await renders();
    let offOne = 0;
    const one = await holdFrames(pace, async () => {
      const t = await timeDrag(middle, false);
      offOne = Math.max(offOne, t.off);
      return { busy: t.busy };
    });
    check(
      '60 frames a second dragging one card at 200 cards (p95 at or under 16.7 ms)',
      one.ok,
      one.detail,
      { timing: true, starved: one.starved }
    );
    check(
      'with the card on its node while it is dragged',
      offOne <= 1,
      `${offOne.toFixed(2)} px off`
    );
    const after = await renders();
    // Its own card is rendered again once, for being selected.
    const again = Object.keys(after).filter(
      id => id !== middle && after[id] !== before[id]
    );
    check(
      'and moving it renders no other card again',
      again.length === 0,
      again.slice(0, 5).join(', ')
    );
    await evaluate(`${STORE}.select([])`);
    const many = await holdFrames(pace, async () => ({
      busy: (await timeDrag(middle, true)).busy,
    }));
    check(
      '60 frames a second dragging all 200 cards (p95 at or under 16.7 ms)',
      many.ok,
      many.detail,
      { timing: true, starved: many.starved }
    );
    const p0 = await renders();
    for (let i = 0; i < 30; i++) {
      await evaluate(`${ED}.viewport.panBy(-9, -4)`);
      await settle();
    }
    const p1 = await renders();
    const panned = Object.keys(p1).filter(id => (p0[id] ?? 0) !== p1[id]);
    check(
      'panning at 200 cards renders no card that was in sight before',
      panned.every(id => p0[id] === undefined),
      `${panned.length} rendered: ${panned.slice(0, 5).join(', ')}`
    );
  }

  // Above the culling threshold: only cards near the view are mounted, and
  // a dragged card, drawn by a transform, stays on its node.
  {
    await browser.goto(`${ORIGIN}/custom.html?n=1000`);
    check('the page with 1,000 cards draws', await editorReady());
    await evaluate(`${ED}.viewport.zoomTo(1)`);
    await settle();
    await Bun.sleep(300);
    const mounted = await evaluate<number>(
      "document.querySelectorAll('.custom-editor [data-card]').length"
    );
    check(
      'only cards near the view are mounted',
      mounted > 10 && mounted < 400,
      `${mounted} of 1,000`
    );
    const id = await evaluate<string>(`(() => {
      const ed = ${ED};
      const r = document.querySelector('.custom-editor').getBoundingClientRect();
      const c = ed.viewport.toCanvas(r.left + r.width / 2, r.top + r.height / 2);
      let best = '';
      let d = Infinity;
      for (const b of ed.getGeometry().nodes) {
        const e = Math.hypot(b.x + b.w / 2 - c.x, b.y + b.h / 2 - c.y);
        if (e < d) { d = e; best = b.id; }
      }
      return best;
    })()`);
    const b = (await editorBoxes([id]))[id] as Box;
    const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    await mouse('mouseMoved', c);
    await mouse('mousePressed', c);
    let off = 0;
    for (let i = 1; i <= 16; i++) {
      await mouse(
        'mouseMoved',
        { x: c.x + i * 9, y: c.y + i * 5 },
        { pressed: true }
      );
      await settle();
      // Where the drawing shows the node, which may be its item moved by
      // a transform. Both are read in one call, so in one frame.
      const both = await evaluate<{ drawn: Box; card: Box }>(
        `(() => { const box = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }; return { drawn: box(document.querySelector('.custom-editor svg [data-drawsmith-kind="node"][data-drawsmith-id="${id}"] .drawsmith-shape')), card: box(document.querySelector('.custom-editor .drawsmith-content > [data-drawsmith-part="node"][data-drawsmith-id="${id}"]')) }; })()`
      );
      off = Math.max(off, worst({ [id]: both.drawn }, { [id]: both.card }).off);
    }
    await mouse('mouseReleased', { x: c.x + 144, y: c.y + 80 });
    await settle();
    const moved = (await editorBoxes([id]))[id] as Box;
    check(
      'a card dragged at 1,000 nodes stays on its drawn node in every frame',
      off <= 1 && Math.abs(moved.x - b.x - 144) <= 12,
      `worst ${off.toFixed(2)} px off, moved by ${(moved.x - b.x).toFixed(0)}`
    );
    await shot('06-1000-cards');
    // Far across the diagram, the cards there are mounted and those left
    // behind are not.
    await evaluate(`${ED}.viewport.panBy(-2400, -900)`);
    await settle();
    await Bun.sleep(300);
    const later = await evaluate<number>(
      "document.querySelectorAll('.custom-editor [data-card]').length"
    );
    check(
      'and after panning far across, still only those near the view',
      later > 10 &&
        later < 400 &&
        !(await evaluate<boolean>(
          `!!document.querySelector('.custom-editor [data-card="${id}"]')`
        )),
      `${later} of 1,000`
    );
  }

  // A reader who prefers reduced motion: the growing diagram and the tidy
  // land in one step, no animation runs, and every card is on its node in
  // every frame.
  {
    console.log('\nreduced motion');
    await browser.emulateMedia({ reducedMotion: 'reduce' });
    await browser.goto(`${ORIGIN}/custom.html`);
    check('the page draws again with reduced motion', await editorReady());
    await need(
      `document.querySelectorAll('.custom-viewer [data-card]').length === 5`
    );
    await Bun.sleep(300);
    await evaluate(`${ED}.viewport.fit()`);
    await settle();
    const tidied = await watchCards(
      '.custom-editor',
      1500,
      `${ED}.perform({ type: 'command', name: 'autoLayout', args: { direction: 'TB' } })`,
      'payments'
    );
    check(
      'with reduced motion, an auto layout moves its cards without a glide',
      tidied.animations === 0 &&
        tidied.off <= 1 &&
        tidied.bad.length === 0 &&
        tidied.moving >= 1 &&
        tidied.moving <= 3,
      `${tidied.frames} frames, ${tidied.moving} with movement, ${tidied.animations} animations, worst ${tidied.off.toFixed(2)} px off${tidied.bad.length ? `; ${tidied.bad.slice(0, 3).join('; ')}` : ''}`
    );
    const grown = await watchCards(
      '.custom-viewer',
      1500,
      `${PAGE}.grow()`,
      'payments'
    );
    check(
      'with reduced motion, a growing diagram moves its cards without a glide',
      grown.animations === 0 &&
        grown.off <= 1 &&
        grown.bad.length === 0 &&
        grown.moving >= 1 &&
        grown.moving <= 3,
      `${grown.frames} frames, ${grown.moving} with movement, ${grown.animations} animations, worst ${grown.off.toFixed(2)} px off${grown.bad.length ? `; ${grown.bad.slice(0, 3).join('; ')}` : ''}`
    );
    await browser.emulateMedia({ reducedMotion: null });
  }

  check(
    'no console errors',
    errors.length === 0,
    errors.slice(0, 5).join(' | ')
  );
} catch (error) {
  checks.fail();
  console.error(error);
} finally {
  stopWatchdog();
  await driver?.close();
  server.stop();
  rmSync(DIST, { recursive: true, force: true });
}

console.log(`\nscreenshots: ${shots}`);
console.log(`${ENGINE_NAME[ENGINE]}: ${checks.summary()}`);
console.log(checks.failures() ? `${checks.failures()} failed` : 'all passed');
process.exit(checks.failures() ? 1 : 0);
