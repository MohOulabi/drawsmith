// Builds the gallery, serves it, and drives its editor page by the inputs
// the other checks leave out: fingers (handles drawn larger after a tap, a
// long press opening the editor's menu, a shape from the rail dragged in by
// a finger and held above it), an on-screen keyboard covering the text
// field, Mermaid, JSON and PlantUML pasted on the canvas, an input method's Enter in
// every field that acts on Enter, the arrow keys in every group they move
// through in both directions, and reduced motion for what floats and what
// glides.
//
// In WebKit fingers are pointer events the page makes itself (Playwright's
// WebKit only taps), and the on-screen keyboard, the paste and the
// composition are made by the page in both engines: the browser's own
// clipboard is never used.
//
//   bun scripts/check-input.ts                    (from examples/lineweight)
//   bun scripts/check-input.ts --engine webkit

import { join } from 'node:path';
import {
  CTRL,
  type Driver,
  ENGINE_NAME,
  engineArgument,
  type Finger,
  META,
  missing,
  openBrowser,
  type Point,
  serveFolder,
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import { buildExample } from '@drawsmith/checks/chrome';
import { pageTouch, safariComposition } from '@drawsmith/checks/events';
import {
  focus,
  js,
  KEYS,
  KNOWN_IN_WEBKIT,
  press,
} from '@drawsmith/checks/page-checks';
import { editorPage, FLOATING, SESSION, STORE } from './editor-page.ts';

const HERE = join(import.meta.dir, '..');
const WIDTH = 1440;
const HEIGHT = 900;
const F2 = { key: 'F2', code: 'F2', keyCode: 113 };
/** How far above a finger a node dragged in from the rail is held. */
const TOUCH_LIFT = 48;

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: input check SKIPPED`);
  process.exit(0);
}

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: WIDTH,
  height: HEIGHT,
});
const stopWatchdog = startWatchdog('lineweight input check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);
const page = editorPage(browser, server.origin);
const { evaluate, until, need, exists, centreOf, click } = page;
const key = (k: Parameters<typeof press>[1], modifiers = 0) =>
  press(browser, k, modifiers);
const settle = () =>
  evaluate(
    'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))'
  );

const mac = await evaluate<boolean>(
  "navigator.platform.startsWith('Mac') || /Mac OS X/.test(navigator.userAgent)"
);
const MOD = mac ? META : CTRL;

let touchId = 0;
async function touch(type: 'start' | 'move' | 'end', points: Point[]) {
  const fingers: Finger[] = points.map((p, i) => ({ ...p, id: touchId + i }));
  if (browser.touch) await browser.touch(type, fingers);
  else await evaluate(pageTouch(type, fingers));
}
async function tap(at: Point): Promise<void> {
  touchId += 2;
  await touch('start', [at]);
  await touch('end', []);
  await settle();
}
async function fingerDrag(from: Point, to: Point, rest = 0): Promise<void> {
  touchId += 2;
  await touch('start', [from]);
  if (rest) await Bun.sleep(rest);
  for (let i = 1; i <= 12; i++) {
    await touch('move', [
      {
        x: from.x + ((to.x - from.x) * i) / 12,
        y: from.y + ((to.y - from.y) * i) / 12,
      },
    ]);
    await Bun.sleep(16);
  }
  await touch('end', []);
  await settle();
}

/** The width on screen of the first resize handle drawn. */
const handleWidth = (): Promise<number> =>
  evaluate<number>(
    "document.querySelector('.drawsmith-handles [data-drawsmith-handle]')?.getBoundingClientRect().width ?? 0"
  );

const nodeIds = (): Promise<string[]> =>
  evaluate<string[]>(`${STORE}.getState().doc.nodes.map(n => n.id)`);

try {
  // Fingers.
  console.log('\n-- fingers');
  check('the editor page loads', await page.load(''));
  if (!browser.touch)
    console.log(
      "     fingers here are pointer events made by the page: Playwright's WebKit only taps"
    );
  await evaluate(`${SESSION}.viewport.set({ x: 160, y: 200, zoom: 1 })`);
  await settle();
  await click(await page.nodeCentre('cart'));
  const byMouse = await handleWidth();
  await tap(await page.nodeCentre('checkout'));
  const byFinger = await handleWidth();
  const tapped = await evaluate<string>(`${STORE}.getState().selection.join()`);
  check(
    'a tap selects a node, and its handles are drawn half as large again for a finger',
    tapped === 'checkout' &&
      byMouse > 0 &&
      Math.abs(byFinger / byMouse - 1.5) < 0.1,
    `selected ${tapped}, handle ${byMouse.toFixed(1)} px by mouse, ${byFinger.toFixed(1)} px by finger`
  );

  const held = await page.nodeCentre('paid');
  touchId += 2;
  await touch('start', [held]);
  await Bun.sleep(700);
  await touch('end', []);
  const menu = await until(
    '!!document.querySelector("[data-slot=context-menu-content]")',
    3000
  );
  const menuOf = await evaluate<{ subject: string; inside: boolean }>(
    "({ subject: document.querySelector('[data-slot=context-menu-content]')?.dataset.subject ?? '', inside: !!document.activeElement?.closest('[data-slot=context-menu-content]') })"
  );
  const selectedByHold = await evaluate<string>(
    `${STORE}.getState().selection.join()`
  );
  await key(KEYS.Escape);
  await need(
    '!document.querySelector("[data-slot=context-menu-content]")',
    3000
  );
  const backFromMenu = await until(
    "document.activeElement?.classList.contains('drawsmith-diagram')",
    2000
  );
  check(
    'a long press on a node selects it and opens the editor’s menu with focus inside, and Escape gives focus back to the canvas',
    menu &&
      menuOf.subject === 'many' &&
      menuOf.inside &&
      selectedByHold === 'paid' &&
      backFromMenu,
    JSON.stringify({ menu, ...menuOf, selectedByHold, backFromMenu })
  );

  const before = await nodeIds();
  const shape = await centreOf('[role=toolbar] [data-shape=diamond]');
  const drop = await page.emptyPoint();
  await fingerDrag(shape, drop);
  await need(`${STORE}.getState().doc.nodes.length > ${before.length}`, 3000);
  const added = (await nodeIds()).find(id => !before.includes(id));
  const placed = added
    ? await page.nodeCentre(added)
    : { x: Number.NaN, y: Number.NaN };
  check(
    `a shape dragged in from the rail by a finger is placed where it is let go, held ${TOUCH_LIFT} px above the finger`,
    added !== undefined &&
      (await evaluate<string>(
        `${STORE}.getState().doc.nodes.find(n => n.id === ${js(added ?? '')})?.shape ?? ''`
      )) === 'diamond' &&
      Math.abs(placed.x - drop.x) <= 12 &&
      Math.abs(drop.y - placed.y - TOUCH_LIFT) <= 12,
    `added ${added} at ${Math.round(placed.x)}, ${Math.round(placed.y)}, finger at ${Math.round(drop.x)}, ${Math.round(drop.y)}`
  );
  // The rail's text tool dragged in by a finger: a text element where it
  // is let go, with its field open.
  const beforeText = await nodeIds();
  const textTool = await centreOf('[data-tool=text]');
  await fingerDrag(textTool, await page.emptyPoint());
  const textField = await until(
    "!!document.querySelector('.drawsmith-text-field')",
    3000
  );
  await browser.insertText('Note');
  await press(browser, KEYS.Enter);
  await need(
    `${STORE}.getState().doc.nodes.some(n => n.label === 'Note')`,
    3000
  );
  const dropped = await evaluate<{ shape?: string; label?: string } | null>(
    `${STORE}.getState().doc.nodes.find(n => !${js(beforeText)}.includes(n.id)) ?? null`
  );
  check(
    'the text tool dragged in from the rail by a finger places a text element with its field open',
    textField && dropped?.shape === 'text' && dropped.label === 'Note',
    JSON.stringify(dropped)
  );
  await browser.stopTouch?.();
  check(
    'no console errors or warnings from fingers',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );

  // An on-screen keyboard over the text field.
  console.log('\n-- an on-screen keyboard');
  await page.load('');
  await page.select('email');
  const low = await page.nodeCentre('email');
  await evaluate(`${SESSION}.viewport.panBy(0, ${HEIGHT - 110 - low.y})`);
  await settle();
  await focus(browser, '.drawsmith-diagram');
  await page.select('email');
  await key(KEYS.Enter);
  const opened = await until(
    '!!document.querySelector(".drawsmith-text-field")',
    3000
  );
  const covered = HEIGHT - 380;
  await evaluate(`(() => {
    const vv = window.visualViewport;
    Object.defineProperty(vv, 'height', { configurable: true, get: () => ${covered} });
    vv.dispatchEvent(new Event('resize'));
  })()`);
  await settle();
  await Bun.sleep(300);
  const field = await evaluate<{ top: number; bottom: number }>(
    "(() => { const r = document.querySelector('.drawsmith-text-field').getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; })()"
  );
  await evaluate(`(() => {
    const vv = window.visualViewport;
    delete vv.height;
    vv.dispatchEvent(new Event('resize'));
  })()`);
  await key(KEYS.Escape);
  check(
    'a field opened near the foot of the view is moved clear of an on-screen keyboard that covers it',
    opened && field.bottom <= covered - 16 + 1 && field.top >= 0,
    `field ${Math.round(field.top)} to ${Math.round(field.bottom)}, keyboard from ${covered}`
  );

  // Mermaid, JSON and PlantUML pasted on the canvas.
  console.log('\n-- pasted on the canvas');
  await page.load('');
  await click(await page.emptyPoint());
  const paste = (text: string) =>
    evaluate<boolean>(`(() => {
      const t = new DataTransfer();
      t.setData('text/plain', ${js(text)});
      const e = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: t });
      if (!e.clipboardData) return false;
      document.querySelector('[data-editor-region=canvas] .drawsmith-diagram').dispatchEvent(e);
      return true;
    })()`);
  const count0 = (await nodeIds()).length;
  const madePaste = await paste(
    'flowchart LR\n  north[North] --> south[South]\n'
  );
  if (!madePaste)
    checks.notDriven(
      'Mermaid and JSON pasted on the canvas',
      'this engine makes no paste event that carries text from a page'
    );
  else {
    const mermaid = await until(
      `['north', 'south'].every(id => ${STORE}.getState().doc.nodes.some(n => n.id === id))`,
      10_000
    );
    const selected = await evaluate<string>(
      `[...${STORE}.getState().selection].sort().join()`
    );
    await evaluate(`${STORE}.undo()`);
    const undone = (await nodeIds()).length === count0;
    await paste(
      JSON.stringify({
        version: 1,
        nodes: [
          { id: 'east', label: 'East', x: 0, y: 0 },
          { id: 'west', label: 'West', x: 200, y: 0 },
        ],
        edges: [{ id: 'ew', from: 'east', to: 'west' }],
      })
    );
    const json = await until(
      `['east', 'west'].every(id => ${STORE}.getState().doc.nodes.some(n => n.id === id)) && ${STORE}.getState().doc.edges.some(e => e.id === 'ew')`,
      10_000
    );
    await evaluate(`${STORE}.undo()`);
    // PlantUML inside a chat reply, read by the reader for its type.
    await paste(
      'Here it is:\n@startuml\nclass Cart\nclass Item\nCart *-- Item\n@enduml\n'
    );
    const plantuml = await until(
      `['Cart', 'Item'].every(id => ${STORE}.getState().doc.nodes.some(n => n.id === id))`,
      10_000
    );
    await evaluate(`${STORE}.undo()`);
    check(
      'Mermaid pasted on the canvas is added and selected as one undo step, and JSON with an edge and PlantUML too',
      mermaid &&
        selected.includes('north') &&
        undone &&
        json &&
        plantuml &&
        (await nodeIds()).length === count0,
      JSON.stringify({ mermaid, selected, undone, json, plantuml })
    );
  }

  // An input method's Enter, as Safari sends it, in each field that acts
  // on Enter.
  console.log('\n-- an input method');
  await page.load('');
  const steps = () =>
    evaluate<number>(`${STORE}.getState().history.undo.length`);
  await click(await page.emptyPoint());
  const steps0 = await steps();
  await key(KEYS.K, MOD);
  await need("document.activeElement?.dataset.slot === 'command-input'", 3000);
  await browser.insertText('undo');
  const paletteCode = await evaluate<number>(safariComposition('x'));
  await Bun.sleep(200);
  const paletteOpen = await exists('[data-slot=command-input]');
  await key(KEYS.Escape);
  // A closing dialog holds focus until it has faded out.
  await need('!document.querySelector("[data-slot=dialog-content]")', 3000);
  await Bun.sleep(100);

  await focus(browser, '[data-action=more-shapes]');
  await key(KEYS.Enter);
  await need("document.activeElement?.dataset.slot === 'shape-search'", 3000);
  const shapes0 = (await nodeIds()).length;
  const searchCode = await evaluate<number>(safariComposition('clo'));
  await Bun.sleep(200);
  const searchOpen = await exists('[data-slot=shape-search]');
  const shapesAfter = (await nodeIds()).length;
  await key(KEYS.Escape);
  await need('!document.querySelector("[data-slot=shape-search]")', 3000);

  await page.select('ship');
  await focus(browser, '[data-slot=element-tree]');
  await key(F2);
  await need('!!document.querySelector("[data-slot=rename]")', 3000);
  const renameCode = await evaluate<number>(safariComposition('n'));
  await Bun.sleep(200);
  const renameOpen = await exists('[data-slot=rename]');
  await key(KEYS.Escape);
  check(
    'an Enter with key code 229 that ends a composition runs nothing in the command palette, adds nothing from More shapes, and does not end a rename',
    paletteCode === 229 &&
      searchCode === 229 &&
      renameCode === 229 &&
      paletteOpen &&
      searchOpen &&
      renameOpen &&
      shapesAfter === shapes0 &&
      (await steps()) === steps0,
    JSON.stringify({
      paletteOpen,
      searchOpen,
      renameOpen,
      shapes: [shapes0, shapesAfter],
    })
  );

  // The arrow keys in every group they move through, both ways.
  for (const rtl of [false, true]) {
    const tag = rtl ? 'ar' : 'en';
    const next = rtl ? KEYS.ArrowLeft : KEYS.ArrowRight;
    const back = rtl ? KEYS.ArrowRight : KEYS.ArrowLeft;
    console.log(`\n-- the arrow keys, ${tag}`);
    await page.load(rtl ? '?lang=ar' : '');
    const edge = await evaluate<string>(`${STORE}.getState().doc.edges[0].id`);
    const wrong: string[] = [];
    const tried = new Set<string>();
    for (const [what, select] of [
      ['a node', ['cart']],
      ['a line', [edge]],
      ['nothing', []],
      ['export', ['cart']],
    ] as const) {
      await page.select(...select);
      if (what === 'export') {
        await click(await centreOf('[data-action=export]'));
        await need('!!document.querySelector("[data-dialog=export]")', 3000);
      }
      // Each group, by a mark the page can find again after a change.
      const groups = await evaluate<string[]>(`(() => {
        const out = [];
        for (const e of document.querySelectorAll('[data-arrow-group], [data-arrow-item]')) {
          e.removeAttribute('data-arrow-group');
          e.removeAttribute('data-arrow-item');
        }
        const sel = '[role=toolbar][aria-orientation=horizontal], [data-slot=toggle-group], [data-slot=swatch-picker], [role=radiogroup]';
        const scope = document.querySelector('[data-dialog=export]') ?? document;
        let n = 0;
        for (const g of scope.querySelectorAll(sel)) {
          const r = g.getBoundingClientRect();
          if (r.width < 1 || !g.checkVisibility()) continue;
          const name = g.getAttribute('aria-label') || g.dataset.slot || g.getAttribute('role');
          g.setAttribute('data-arrow-group', String(n));
          out.push(n++ + ' ' + name + ' ' + (g.closest('[data-field]')?.dataset.field ?? ''));
        }
        return out;
      })()`);
      for (const group of groups) {
        const [id] = group.split(' ');
        const name = group.slice((id ?? '').length + 1);
        if (tried.has(name)) continue;
        tried.add(name);
        const items = `[data-arrow-group="${id}"]`;
        // The items in reading order, and the first one focused.
        const order = await evaluate<string[]>(`(() => {
          const g = document.querySelector(${js(items)});
          const own = [...g.querySelectorAll('button, [role=radio]')].filter(e => !e.disabled && e.closest('[data-arrow-group]') === g && e.getBoundingClientRect().width > 0);
          own.sort((a, b) => { const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(); return Math.abs(p.top - q.top) > 4 ? p.top - q.top : ${rtl ? 'q.left - p.left' : 'p.left - q.left'}; });
          own.forEach((e, i) => e.setAttribute('data-arrow-item', String(i)));
          return own.map(e => e.getAttribute('aria-label') || e.textContent.trim().slice(0, 20) || e.dataset.value || '');
        })()`);
        if (order.length < 2) continue;
        const at = () =>
          evaluate<string>(
            "document.activeElement?.getAttribute('data-arrow-item') ?? 'none'"
          );
        await focus(browser, `${items} [data-arrow-item="0"]`);
        await key(next);
        const forward = await at();
        await focus(browser, `${items} [data-arrow-item="0"]`);
        await key(back);
        const backward = await at();
        if (forward !== '1' || backward === '1')
          wrong.push(
            `${name}: ${next.key} reached ${forward}, ${back.key} ${backward} (${order.join(' > ')})`
          );
      }
      await page.select();
      for (let i = 0; i < 3 && (await exists(FLOATING)); i++)
        await key(KEYS.Escape);
    }
    check(
      `${tag}: in each of ${tried.size} groups, ${next.key} moves to the next control as read and ${back.key} does not`,
      tried.size >= 8 && wrong.length === 0,
      wrong.length ? wrong.join('; ') : [...tried].join(', ')
    );
  }

  // The menu, the bar, the palette and the lists.
  console.log('\n-- menus, bar and lists');
  await browser.grantClipboard?.();
  await page.load('');
  const undoCount = () =>
    evaluate<number>(`${STORE}.getState().history.undo.length`);
  // Tidy up from the bar: one undo step, at once.
  const beforeTidy = await undoCount();
  await page.select('ship');
  await evaluate(
    `${SESSION}.perform({ type: 'command', name: 'moveBy', args: { by: { x: 13, y: 7 } } })`
  );
  await page.select();
  const moved = await undoCount();
  await click(await centreOf('[data-command=tidy]'));
  await Bun.sleep(150);
  const tidied = await evaluate<string>(
    `${STORE}.getState().history.undo[0]?.name?.command ?? ''`
  );
  check(
    'Tidy up from the bar straightens the diagram at once, as one undo step',
    moved === beforeTidy + 1 &&
      (await undoCount()) === moved + 1 &&
      tidied.startsWith('tidy'),
    `steps ${beforeTidy} > ${moved} > ${await undoCount()}, ${tidied}`
  );
  // The menu on empty canvas offers tidying and auto layout.
  await page.select();
  await page.rightClick(await page.emptyPoint());
  await need(
    '!!document.querySelector("[data-slot=context-menu-content]")',
    3000
  );
  const canvasRows = await evaluate<string[]>(
    "[...document.querySelectorAll('[data-slot=context-menu-content] [data-command], [data-slot=context-menu-content] [data-action]')].map(e => e.dataset.command || e.dataset.action)"
  );
  await key(KEYS.Escape);
  check(
    'the menu on empty canvas offers select all, fit, tidy up, auto layout and the grid',
    ['selectAll', 'fit', 'tidy', 'autoLayout', 'toggleGrid'].every(r =>
      canvasRows.includes(r)
    ),
    canvasRows.join(', ')
  );
  // Copy style from one node, paste it on another, from the menu.
  await page.select('cart');
  await evaluate(
    `${SESSION}.perform({ type: 'command', name: 'styleSelection', args: { style: { fill: 'amber' } } })`
  );
  const chooseRow = async (on: string, row: string) => {
    await page.select();
    await page.rightClick(await page.nodeCentre(on));
    await need(
      '!!document.querySelector("[data-slot=context-menu-content]")',
      3000
    );
    await click(await centreOf(`[data-slot=context-menu-content] ${row}`));
    await need(
      '!document.querySelector("[data-slot=context-menu-content]")',
      3000
    );
  };
  await chooseRow('cart', '[data-action=copyStyle]');
  await chooseRow('ship', '[data-action=pasteStyle]');
  const pastedFill = await evaluate<string>(
    `${STORE}.getState().doc.nodes.find(n => n.id === 'ship')?.style?.fill ?? ''`
  );
  check(
    'copy style on one node and paste style on another, from the menu, gives it the look',
    pastedFill === 'amber',
    `ship's fill ${pastedFill}`
  );
  // Clear bends, only for a line with bends.
  const edge = await evaluate<{ id: string; from: string; to: string }>(
    `(() => { const e = ${STORE}.getState().doc.edges.find(e => e.from === 'cart'); return { id: e.id, from: e.from, to: e.to }; })()`
  );
  await evaluate(
    `${SESSION}.perform({ type: 'command', name: 'setWaypoints', args: { id: ${js(edge.id)}, waypoints: [{ x: 10, y: 300 }] } })`
  );
  await page.select(edge.id);
  await focus(browser, '.drawsmith-diagram');
  await key(KEYS.F10, 8);
  await need(
    '!!document.querySelector("[data-slot=context-menu-content]")',
    3000
  );
  const reset = await exists(
    '[data-slot=context-menu-content] [data-command=clearWaypoints]'
  );
  if (reset) await click(await centreOf('[data-command=clearWaypoints]'));
  await Bun.sleep(150);
  const bends = await evaluate<number>(
    `${STORE}.getState().doc.edges.find(e => e.id === ${js(edge.id)})?.waypoints?.length ?? 0`
  );
  check(
    'a line with bends offers Clear bends in its menu, which gives it back to the router',
    reset && bends === 0,
    `offered ${reset}, bends after ${bends}`
  );
  // A line with no name is named by its ends, in the list and the
  // inspector; a size left to the theme shows the theme's value.
  const names = await evaluate<{ row: string; title: string }>(
    `({ row: document.querySelector('[data-slot=element-row][data-id=${js(edge.id)}] [data-slot=element-name]')?.textContent ?? '', title: document.querySelector('[data-slot=inspector-title]')?.textContent ?? '' })`
  );
  const ends = await evaluate<string[]>(
    `[${js(edge.from)}, ${js(edge.to)}].map(id => ${STORE}.getState().doc.nodes.find(n => n.id === id).label)`
  );
  await page.select('checkout');
  const fontPlaceholder = await evaluate<string>(
    "document.querySelector('[data-slot=inspector] input[data-field=fontSize]')?.placeholder ?? ''"
  );
  check(
    'a line with no name is named by its ends in the list and the inspector, and a size left to the theme shows the theme’s',
    ends.every(e => names.row.includes(e) && names.title.includes(e)) &&
      Number(fontPlaceholder) > 0,
    `${JSON.stringify(names)}, font size placeholder ${fontPlaceholder}`
  );
  // The palette does not open while a label is typed into.
  await focus(browser, '.drawsmith-diagram');
  await key(KEYS.Enter);
  await need('!!document.querySelector(".drawsmith-text-field")', 3000);
  await key(KEYS.K, MOD);
  await Bun.sleep(300);
  const paletteOverField = await exists('[data-slot=command-input]');
  await key(KEYS.Escape);
  check(
    'the command palette’s key does nothing while a label is being typed',
    !paletteOverField
  );
  // Copy from the menu writes the selection to the clipboard.
  if (!browser.grantClipboard)
    checks.notDriven(
      'Copy from the menu writes the selection to the clipboard',
      'Playwright’s WebKit on a Mac writes the system pasteboard, which a check never touches'
    );
  else {
    await chooseRow('cart', '[data-action=copy]');
    const copied = await evaluate<string>(
      'navigator.clipboard.readText().catch(() => "")'
    );
    check(
      'Copy from the menu writes the selection to the clipboard',
      copied.includes('"cart"'),
      copied.slice(0, 60)
    );
  }

  // No English in the Arabic editor: every word it shows or names, with
  // the menus, the palette, More shapes and a full inspector open, against
  // the same in English.
  /** What could not be opened to be read, so a missing part fails the
   *  check rather than being read as having no English words. */
  const unopened: string[] = [];
  const shownWords = async (): Promise<string[]> => {
    const read = () =>
      evaluate<string[]>(`(() => {
        const out = new Set();
        const take = t => { t = (t || '').trim(); if (t) out.add(t); };
        const editor = document.querySelector('[data-slot=editor]');
        const walk = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode())
          if (!n.parentElement.closest('svg, pre, style, script, [data-slot=element-name], [data-slot=document-file], [data-slot=document-action], [data-slot=inspector-title]')) take(n.textContent);
        for (const e of editor.querySelectorAll('[aria-label], [title], [placeholder]'))
          if (!e.closest('svg')) { take(e.getAttribute('aria-label')); take(e.getAttribute('title')); take(e.getAttribute('placeholder')); }
        return [...out];
      })()`);
    const all = new Set<string>();
    const add = async () => {
      for (const w of await read()) all.add(w);
    };
    await page.select('cart');
    await add();
    await page.rightClick(await page.nodeCentre('cart'));
    if (
      !(await until(
        '!!document.querySelector("[data-slot=context-menu-content]")',
        3000
      ))
    )
      unopened.push('the context menu');
    await add();
    await key(KEYS.Escape);
    await page.select();
    await add();
    await focus(browser, '.drawsmith-diagram');
    await key(KEYS.K, MOD);
    if (
      !(await until(
        "document.activeElement?.dataset.slot === 'command-input'",
        3000
      ))
    )
      unopened.push('the command palette');
    await add();
    await key(KEYS.Escape);
    await need('!document.querySelector("[data-slot=dialog-content]")', 3000);
    await focus(browser, '[data-action=more-shapes]');
    await key(KEYS.Enter);
    if (
      !(await until(
        "!!document.querySelector('[data-slot=shape-search]')",
        3000
      ))
    )
      unopened.push('More shapes');
    await add();
    await key(KEYS.Escape);
    return [...all];
  };
  const english = new Set(
    (await shownWords()).filter(w => /[A-Za-z]{2}/.test(w))
  );
  await page.load('?lang=ar');
  // Names that are names in both languages.
  const NAMES = /^(Mermaid|JSON|SVG|PNG|UML|Drawsmith|Esc|⌘K|Ctrl\+K)$/i;
  const leaked = (await shownWords()).filter(
    w => english.has(w) && !NAMES.test(w)
  );
  check(
    `the Arabic editor shows and names none of the ${english.size} English words its English twin does`,
    english.size > 100 && leaked.length === 0 && unopened.length === 0,
    unopened.length
      ? `not opened: ${unopened.join(', ')}`
      : leaked.slice(0, 8).join(' | ')
  );

  // Reduced motion: nothing floats in or glides; without it, both do, so
  // the check has something to stop.
  console.log('\n-- reduced motion');
  for (const reduce of [false, true]) {
    await browser.emulateMedia({
      reducedMotion: reduce ? 'reduce' : 'no-preference',
    });
    await page.load('');
    const running =
      "document.getAnimations().filter(a => a.playState === 'running' && a.effect && a.effect.getComputedTiming().duration > 0).length";
    await click(await page.emptyPoint());
    await key(KEYS.K, MOD);
    await need(
      "document.activeElement?.dataset.slot === 'command-input'",
      3000
    );
    const palette = await evaluate<number>(running);
    await key(KEYS.Escape);
    await need('!document.querySelector("[data-slot=dialog-content]")', 3000);
    await Bun.sleep(400);
    await evaluate(
      `${SESSION}.perform({ type: 'command', name: 'autoLayout', args: { direction: 'TB' } })`
    );
    let glide = 0;
    for (let i = 0; i < 100; i++) {
      glide = Math.max(glide, await evaluate<number>(running));
      if (glide > 0 && !reduce) break;
      await Bun.sleep(20);
    }
    const moved = await evaluate<boolean>(
      `${STORE}.getState().history.undo[0]?.name?.command === 'autoLayout'`
    );
    const chevron = await evaluate<string>(
      "getComputedStyle(document.querySelector('[data-slot=element-disclosure] svg')).transitionDuration"
    );
    if (reduce)
      check(
        'reduced motion: the command palette opens and the diagram lays itself out with nothing animated, and the element list’s disclosure turns at once',
        moved && palette === 0 && glide === 0 && /^0s(, 0s)*$/.test(chevron),
        `palette ${palette}, layout ${glide} running, moved ${moved}, disclosure ${chevron}`
      );
    else
      check(
        'without reduced motion the palette fades in and the diagram glides to its new layout, so the check above has something to stop',
        moved && palette > 0 && glide > 0,
        `palette ${palette}, layout ${glide} running, moved ${moved}`
      );
  }
  await browser.emulateMedia({ reducedMotion: null });
  check(
    'no console errors or warnings',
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
process.exit(checks.failures() > 0 ? 1 : 0);
