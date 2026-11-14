// Builds the gallery, serves it, and holds the complete editor to what a
// host gives it of its own: a colour picker in the inspector's slot (shown
// in every colour field's popover in place of the registry's, used, one
// undo step); keys of its own for moving
// between regions (F8 in place of F6, read on the canvas and in the
// panels alike, with F6 then left alone); two editors on one page, whose
// selection, history, keys and floating parts never reach each other; and
// a document the page keeps itself (`doc` with `onChange`), which stays
// byte for byte the editor's own over edits made by hand and over a run of
// random edits matched against a store beside it, with no load and no
// history lost; and an export format of its own, offered the picture
// choices it takes and given them.
//
//   bun scripts/check-host.ts                     (from examples/lineweight)
//   bun scripts/check-host.ts --engine webkit

import { join } from 'node:path';
import {
  CTRL,
  type Driver,
  ENGINE_NAME,
  engineArgument,
  type Key,
  META,
  missing,
  openBrowser,
  type Point,
  SHIFT,
  serveFolder,
} from '../../react-vite/scripts/browser.ts';
import {
  createChecks,
  startWatchdog,
} from '../../react-vite/scripts/checks.ts';
import { buildExample } from '../../react-vite/scripts/chrome.ts';
import { editorPage, NODES, SESSION, STORE } from './editor-page.ts';
import { focus, js, KEYS, KNOWN_IN_WEBKIT, press } from './page-checks.ts';

const HERE = join(import.meta.dir, '..');
const WIDTH = 1440;
const HEIGHT = 900;
const MORE = {
  F6: { key: 'F6', code: 'F6', keyCode: 117 },
  F8: { key: 'F8', code: 'F8', keyCode: 119 },
  Delete: { key: 'Delete', code: 'Delete', keyCode: 46 },
  Z: { key: 'z', code: 'KeyZ', keyCode: 90 },
} satisfies Record<string, Key>;

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: host check SKIPPED`);
  process.exit(0);
}

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: WIDTH,
  height: HEIGHT,
});
const stopWatchdog = startWatchdog('lineweight host check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

const page = editorPage(browser, server.origin);
const { evaluate, until, exists, click, centreOf } = page;
const key = (k: Key, modifiers = 0) => press(browser, k, modifiers);

const mac = await evaluate<boolean>(
  "navigator.platform.startsWith('Mac') || /Mac OS X/.test(navigator.userAgent)"
);
const MOD = mac ? META : CTRL;

const INSPECTOR = '[data-slot=inspector]';
const FLOATING =
  '[data-slot=dialog-content], [data-slot=context-menu-content], [data-slot=dropdown-menu-content], [data-slot=popover-content]';

/** The region focus is in, by its name. */
const regionOfFocus = (): Promise<string> =>
  evaluate<string>(
    "document.activeElement?.closest('[data-editor-region]')?.dataset.editorRegion ?? (document.activeElement?.tagName ?? 'none')"
  );

/** How many undo steps it takes to get back to a document for which
 *  `back` is true, up to five; -1 when none does. */
async function undoSteps(store: string, back: string): Promise<number> {
  for (let n = 0; n <= 5; n++) {
    if (await evaluate<boolean>(`(doc => ${back})(${store}.getState().doc)`))
      return n;
    await evaluate(`${store}.undo()`);
    await Bun.sleep(30);
  }
  return -1;
}

/** Waits for what floats to close. */
async function closeFloating(): Promise<void> {
  for (let i = 0; i < 4 && (await exists(FLOATING)); i++) {
    await key(KEYS.Escape);
    await Bun.sleep(150);
  }
}

try {
  // A host's colour picker in the inspector's slot.
  console.log("\n-- the host's colour picker");
  check(
    'the editor page loads with the host picker',
    await page.load('?picker')
  );
  await page.select('cart');
  const POPOVER = '[data-slot=popover-content][data-colour-field]';
  await click(
    await centreOf(`${INSPECTOR} [data-field=color] [data-slot=colour-trigger]`)
  );
  await until(`!!document.querySelector('${POPOVER} [data-host=picker]')`);
  const shownInstead = await evaluate<{ pickers: number; own: number }>(
    `({ pickers: document.querySelectorAll('${POPOVER} [data-host=picker]').length, own: document.querySelectorAll('${POPOVER} [data-slot=colour-picker]').length })`
  );
  const named = await evaluate<boolean>(
    `(document.querySelector('${POPOVER} [data-host=picker]')?.getAttribute('aria-label') ?? '').length > 0`
  );
  const colourPicker = `${POPOVER} [data-host=picker]`;
  const version = await evaluate<number>(`${STORE}.getState().version`);
  await evaluate(`(() => {
    const p = document.querySelector(${js(colourPicker)});
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(p, '#d03050');
    p.dispatchEvent(new Event('input', { bubbles: true }));
    p.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  const set = await until(
    `${STORE}.getState().doc.nodes.find(n => n.id === 'cart')?.style?.color === '#d03050'`,
    3000
  );
  const drawn = await until(
    `[...document.querySelectorAll(${js(`${NODES}[data-drawsmith-id="cart"] [stroke]`)})].some(e => /d03050/i.test(e.getAttribute('stroke')))`,
    3000
  );
  const shown = await evaluate<string>(
    `document.querySelector(${js(colourPicker)}).value`
  );
  const steps = await evaluate<number>(
    `${STORE}.getState().version - ${version}`
  );
  check(
    "the host's picker is drawn in the colour field's popover in place of the registry's, named, and sets any colour on the node and the picture",
    shownInstead.pickers === 1 &&
      shownInstead.own === 0 &&
      named &&
      set &&
      drawn &&
      shown === '#d03050',
    JSON.stringify({ ...shownInstead, named, set, drawn, shown })
  );
  check(
    'and what it sets is one undo step',
    steps === 1 &&
      (await undoSteps(
        STORE,
        "doc.nodes.find(n => n.id === 'cart').style?.color === undefined"
      )) === 1,
    `${steps} changes`
  );
  await closeFloating();
  await page.select();
  await click(
    await centreOf(
      `${INSPECTOR} [data-field=background] [data-slot=colour-trigger]`
    )
  );
  check(
    "with nothing selected the diagram's background has the host's picker too",
    await until(
      `document.querySelector('${POPOVER}')?.dataset.colourField === 'background' && !!document.querySelector('${POPOVER} [data-host=picker]')`,
      3000
    )
  );
  await closeFloating();
  check(
    'no console errors or warnings with the host picker',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );

  // The host's own keys for moving between regions.
  console.log("\n-- the host's keys between regions");
  check('the editor page loads with the host keys', await page.load('?keys'));
  await evaluate(`${SESSION}.focus()`);
  const round: string[] = [];
  for (let i = 0; i < 5; i++) {
    await key(MORE.F8);
    round.push(await regionOfFocus());
  }
  await key(MORE.F8, SHIFT);
  const backOne = await regionOfFocus();
  check(
    "the host's F8 goes round the regions from the canvas and in the panels, and Shift+F8 goes back",
    round.join() === 'panels,toolbar,rail,lists,canvas' && backOne === 'lists',
    `${round.join(' > ')}, back ${backOne}`
  );
  await evaluate(`${SESSION}.focus()`);
  await key(MORE.F6);
  const onCanvas = await regionOfFocus();
  await focus(browser, '[data-action=undo]');
  await key(MORE.F6);
  const inBar = await regionOfFocus();
  check(
    'and F6, which the host did not bind, moves nothing',
    onCanvas === 'canvas' && inBar === 'toolbar',
    `${onCanvas}, ${inBar}`
  );
  check(
    'no console errors or warnings with the host keys',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );

  // Two editors on one page.
  console.log('\n-- two editors on one page');
  const A = 'window.lineweightEditors[0].store';
  const B = 'window.lineweightEditors[1].store';
  const SA = 'window.lineweightEditors[0].session()';
  const SB = 'window.lineweightEditors[1].session()';
  const root = (i: number) =>
    `document.querySelectorAll('[data-slot=editor]')[${i}]`;
  /** The middle of what `selector` finds inside editor `i`. */
  const centreIn = (i: number, selector: string) =>
    evaluate<Point>(`(() => {
      const e = ${root(i)}.querySelector(${js(selector)});
      e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = e.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
  const nodeIn = (i: number, id: string) =>
    centreIn(i, `${NODES}[data-drawsmith-id="${id}"] .drawsmith-shape`);
  /** Which editor focus is in: 0, 1, or -1 for neither. */
  const editorOfFocus = () =>
    evaluate<number>(
      "[...document.querySelectorAll('[data-slot=editor]')].findIndex(r => r.contains(document.activeElement))"
    );
  /** Which editors hold something floating: a list of their indices. */
  const floatingIn = () =>
    evaluate<number[]>(
      `[...document.querySelectorAll(${js(FLOATING)})].map(f => [...document.querySelectorAll('[data-slot=editor]')].findIndex(r => r.contains(f)))`
    );
  const nodeCount = (store: string) =>
    evaluate<number>(`${store}.getState().doc.nodes.length`);

  const twoLoaded =
    (await page.load('?two')) &&
    (await until(
      `(window.lineweightEditors?.length ?? 0) === 2 && (${SB}?.getGeometry()?.nodes.length ?? 0) >= 7`
    ));
  check(
    'two editors are drawn, each with its own store and session',
    twoLoaded &&
      (await evaluate<boolean>(
        `${A} !== ${B} && ${SA} !== ${SB} && document.querySelectorAll('[data-slot=editor]').length === 2`
      ))
  );
  const ids = await evaluate<{ all: number; unique: number }>(
    "(() => { const ids = [...document.querySelectorAll('[id]')].map(e => e.id); return { all: ids.length, unique: new Set(ids).size }; })()"
  );
  check(
    'no id is used twice on the page',
    ids.all > 0 && ids.all === ids.unique,
    JSON.stringify(ids)
  );

  // A click in one selects there alone.
  await click(await nodeIn(0, 'cart'));
  const selected = await evaluate<{ a: string[]; b: string[]; row: boolean }>(
    `({ a: ${A}.getState().selection, b: ${B}.getState().selection, row: !!${root(1)}.querySelector('[data-slot=element-row][aria-selected=true]') })`
  );
  check(
    "a click in the first selects there, and the second's selection and list are untouched",
    selected.a.join() === 'cart' && selected.b.length === 0 && !selected.row,
    JSON.stringify(selected)
  );

  // Keys reach only the editor they are pressed in.
  const nodesB = await nodeCount(B);
  await key(MORE.Delete);
  await until(`${A}.getState().doc.nodes.length < ${nodesB}`, 3000);
  const afterDelete = { a: await nodeCount(A), b: await nodeCount(B) };
  await evaluate(`${SB}.focus()`);
  await key(MORE.Z, MOD);
  await Bun.sleep(200);
  const afterUndoInB = { a: await nodeCount(A), b: await nodeCount(B) };
  const bHistory = await evaluate<boolean>(`${B}.getState().canUndo`);
  check(
    'Delete in the first removes there alone, and undo in the second has nothing of the first to undo',
    afterDelete.a === nodesB - 1 &&
      afterDelete.b === nodesB &&
      afterUndoInB.a === nodesB - 1 &&
      afterUndoInB.b === nodesB &&
      !bHistory,
    JSON.stringify({ afterDelete, afterUndoInB, bHistory })
  );
  await evaluate(`${SA}.focus()`);
  await key(MORE.Z, MOD);
  check(
    'and undo in the first gives the first its node back',
    await until(`${A}.getState().doc.nodes.length === ${nodesB}`, 3000)
  );

  // The command palette opens inside the editor it was asked for in.
  await evaluate(`${SB}.focus()`);
  await key(KEYS.K, MOD);
  await until('!!document.querySelector("[data-slot=dialog-content]")', 3000);
  const palette = await floatingIn();
  const paletteFocus = await editorOfFocus();
  await closeFloating();
  const backTo = await editorOfFocus();
  check(
    'the second editor’s command palette opens inside it alone, with focus there, and closes back to it',
    palette.join() === '1' && paletteFocus === 1 && backTo === 1,
    JSON.stringify({ palette, paletteFocus, backTo })
  );

  // A context menu likewise.
  await page.rightClick(await nodeIn(0, 'paid'));
  await until(
    '!!document.querySelector("[data-slot=context-menu-content]")',
    3000
  );
  const menu = await floatingIn();
  const menuSelection = await evaluate<{ a: string[]; b: string[] }>(
    `({ a: ${A}.getState().selection, b: ${B}.getState().selection })`
  );
  await closeFloating();
  check(
    'a right click in the first opens its menu inside it alone, selecting there alone',
    menu.join() === '0' &&
      menuSelection.a.join() === 'paid' &&
      menuSelection.b.length === 0,
    JSON.stringify({ menu, menuSelection })
  );

  // F6 goes round the regions of one editor only.
  await evaluate(`${SA}.focus()`);
  const walked: number[] = [];
  for (let i = 0; i < 6; i++) {
    await key(MORE.F6);
    walked.push(await editorOfFocus());
  }
  check(
    'F6 in the first goes round its own regions and never into the second',
    walked.every(i => i === 0),
    walked.join()
  );
  check(
    'no console errors or warnings with two editors',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );

  // A document the page keeps.
  console.log('\n-- a document the page keeps');
  const HOST = 'window.lineweightHost';
  const same = () =>
    evaluate<boolean>(
      `JSON.stringify(${HOST}.doc()) === JSON.stringify(${STORE}.getState().doc)`
    );
  const settled = () =>
    until(
      `JSON.stringify(${HOST}.doc()) === JSON.stringify(${STORE}.getState().doc)`,
      3000
    );
  check(
    'the editor page loads over a document it keeps',
    (await page.load('?controlled')) &&
      (await until(`!!${HOST}`)) &&
      (await settled())
  );
  // Every load the editor makes is counted from here.
  const COUNT_LOADS = `(() => {
    const s = ${STORE};
    window.__loads = 0;
    const load = s.load.bind(s);
    s.load = (...a) => { window.__loads++; return load(...a); };
  })()`;
  await evaluate(COUNT_LOADS);

  // By hand: a delete, undo, redo, a move by key and a label typed.
  const byHand: string[] = [];
  await click(await page.nodeCentre('cart'));
  await key(MORE.Delete);
  byHand.push(`delete ${await settled()}`);
  await key(MORE.Z, MOD);
  byHand.push(`undo ${await settled()}`);
  await key(MORE.Z, MOD | SHIFT);
  byHand.push(`redo ${await settled()}`);
  await key(MORE.Z, MOD);
  await settled();
  await click(await page.nodeCentre('paid'));
  await key(KEYS.ArrowRight);
  await key(KEYS.ArrowRight);
  byHand.push(`move ${await settled()}`);
  await focus(browser, `${INSPECTOR} [data-field="label"]`);
  await evaluate('document.activeElement.select()');
  await browser.insertText('Settled?');
  await key(KEYS.Enter);
  byHand.push(`label ${await settled()}`);
  const handState = await evaluate<{
    label: string;
    canUndo: boolean;
    loads: number;
    reported: number;
  }>(
    `({ label: ${HOST}.doc().nodes.find(n => n.id === 'paid')?.label, canUndo: ${STORE}.getState().canUndo, loads: window.__loads, reported: ${HOST}.reported() })`
  );
  check(
    'edits by hand reach the page’s document byte for byte, each one, and passing it back loads nothing and keeps the history',
    byHand.every(b => b.endsWith('true')) &&
      handState.label === 'Settled?' &&
      handState.canUndo &&
      handState.loads === 0 &&
      handState.reported >= 5,
    `${byHand.join(', ')}; ${JSON.stringify(handState)}`
  );

  // Random edits, run alike on the editor's store and on a store of the
  // check's own that nothing holds, compared after each.
  const ROUND_TRIP = `(async (seed, count) => {
    const edit = ${HOST}.edit;
    const live = ${STORE};
    if (live.getState().canUndo || live.getState().selection.length) return { ok: false, at: -1, why: 'the editor did not start afresh' };
    const ref = edit.createDiagramStore({ doc: live.getState().doc });
    const next = (() => {
      let a = seed >>> 0;
      return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    })();
    const pick = () => {
      const { doc } = ref.getState();
      const ids = [...doc.nodes.map(n => n.id), ...doc.edges.map(e => e.id), ...(doc.groups ?? []).map(g => g.id)];
      const any = list => list[Math.floor(next() * list.length)];
      const some = () => ids.filter(() => next() < 0.3).slice(0, 4);
      const node = () => any(doc.nodes)?.id ?? 'none';
      switch (Math.floor(next() * 17)) {
        case 0: { const at = { x: Math.round(next() * 500), y: Math.round(next() * 500) }; const label = 'L' + Math.round(next() * 99); return s => s.run(edit.addNode, { at, node: { label } }); }
        case 1: { const from = node(), to = node(); return s => s.run(edit.connect, { from, to }); }
        case 2: return s => s.run(edit.deleteElements, {});
        case 3: { const id = any(ids) ?? 'none'; const label = next() < 0.2 ? '' : 'T' + Math.round(next() * 99); return s => s.run(edit.relabel, { id, label }); }
        case 4: { const fill = any(['teal', 'rose', 'amber', null]); return s => s.run(edit.styleSelection, { style: { fill } }); }
        case 5: { const by = { x: Math.round(next() * 40 - 20), y: 10 }; return s => s.run(edit.moveBy, { by }); }
        case 6: return s => s.run(edit.group, {});
        case 7: return s => s.run(edit.ungroup, {});
        case 8: return s => s.run(edit.setHidden, {});
        case 9: return s => s.run(edit.duplicate, {});
        case 10: return s => s.run(edit.bringToFront, {});
        case 11: { const id = node(), over = node(); return s => s.run(edit.reorderElement, { id, over }); }
        case 12: return s => s.undo();
        case 13: return s => s.redo();
        case 14: { const chosen = some(); return s => s.select(chosen); }
        case 15: { const all = next() < 0.5; return s => (all ? s.selectAll() : s.clearSelection()); }
        default: {
          const frames = 1 + Math.floor(next() * 3);
          const keep = next() < 0.7;
          return s => { const g = s.gesture(); for (let i = 0; i < frames; i++) g.run(edit.moveBy, { by: { x: 5, y: -5 } }); if (keep) g.commit(); else g.cancel(); };
        }
      }
    };
    const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    let changed = 0;
    for (let i = 0; i < count; i++) {
      const step = pick();
      const before = ref.getState().version;
      step(ref);
      if (ref.getState().version !== before) changed++;
      step(live);
      await frame();
      const host = JSON.stringify(${HOST}.doc());
      const mine = JSON.stringify(live.getState().doc);
      const theirs = JSON.stringify(ref.getState().doc);
      const l = live.getState(), r = ref.getState();
      if (host !== mine) return { ok: false, at: i, why: 'the page holds another document than the editor' };
      if (mine !== theirs) return { ok: false, at: i, why: 'the editor differs from the store beside it' };
      if (l.canUndo !== r.canUndo || l.canRedo !== r.canRedo) return { ok: false, at: i, why: 'the history differs' };
      if (JSON.stringify(l.selection) !== JSON.stringify(r.selection)) return { ok: false, at: i, why: 'the selection differs' };
    }
    return { ok: true, changed, loads: window.__loads };
  })`;
  for (const seed of [1, 2]) {
    const COUNT = 150;
    // Afresh, so the store beside it starts with the same empty history.
    await page.load('?controlled');
    await until(`!!${HOST}`);
    await settled();
    await evaluate(COUNT_LOADS);
    const result = await evaluate<{
      ok: boolean;
      at?: number;
      why?: string;
      changed?: number;
      loads?: number;
    }>(`${ROUND_TRIP}(${seed}, ${COUNT})`);
    check(
      `random edits (seed ${seed}) keep the page’s document byte for byte the editor’s and a free store’s, with the same history and no load`,
      result.ok &&
        (result.changed ?? 0) > COUNT / 2 &&
        result.loads === 0 &&
        (await same()),
      JSON.stringify(result)
    );
  }
  check(
    'no console errors or warnings over a document the page keeps',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );

  // A format of the host's own that takes every picture choice: offered
  // them when chosen, and given what was chosen with the very scene the
  // dialog's preview and size are of.
  console.log('\n-- an export format of the host');
  check(
    'the editor page loads with a format of its own',
    await page.load('?format')
  );
  const DIALOG = '[data-dialog=export]';
  const told = async () => {
    await until(
      `!!document.querySelector('${DIALOG} [data-slot=export-body]') && !document.querySelector('${DIALOG} [data-slot=export-body][data-busy]')`,
      10_000
    );
    await Bun.sleep(100);
    return JSON.parse(
      await evaluate<string>(
        `document.querySelector('${DIALOG} [data-slot=export-text]').value`
      )
    ) as {
      background: boolean;
      colorMode: string;
      scale: number;
      viewBox: { w: number } | null;
      items: number;
      marked: boolean;
      sameScene: boolean;
    };
  };
  const choose = (option: string, value: string) =>
    centreOf(`${DIALOG} [data-option=${option}] [data-choice="${value}"]`).then(
      at => click(at)
    );
  await click(
    await centreOf('[data-editor-region=toolbar] [data-action=export]')
  );
  await until(`!!document.querySelector('${DIALOG}')`, 3000);
  await click(await centreOf(`${DIALOG} [data-format=host]`));
  const plain = await told();
  const rows = await evaluate<string[]>(
    `[...document.querySelectorAll('${DIALOG} [data-slot=export-option]')].map(e => e.dataset.option)`
  );
  await choose('background', 'clear');
  await choose('colors', 'dark');
  await choose('scale', '3');
  const given = await told();
  await press(browser, KEYS.Escape);
  await until(`!document.querySelector('${DIALOG}')`, 3000);
  await page.select('cart', 'checkout');
  await click(
    await centreOf('[data-editor-region=toolbar] [data-action=export]')
  );
  await until(`!!document.querySelector('${DIALOG}')`, 3000);
  const part = await told();
  await press(browser, KEYS.Escape);
  check(
    "a host's format is offered the choices it takes and given them, with the scene of the whole diagram or the selection",
    rows.join() === 'background,colors,scale' &&
      plain.background &&
      plain.colorMode === 'light' &&
      plain.scale === 2 &&
      plain.items > 1 &&
      plain.sameScene &&
      !given.background &&
      given.colorMode === 'dark' &&
      given.scale === 3 &&
      part.scale === 3 &&
      (part.viewBox?.w ?? 0) < (given.viewBox?.w ?? 0) &&
      !part.sameScene,
    JSON.stringify({ rows, plain, given, part })
  );

  // With marks on the canvas, live states too.
  await page.load('?format&marks');
  await evaluate(`${SESSION}.setMarks({ cart: 'flagged' })`);
  await click(
    await centreOf('[data-editor-region=toolbar] [data-action=export]')
  );
  await until(`!!document.querySelector('${DIALOG}')`, 3000);
  await click(await centreOf(`${DIALOG} [data-format=host]`));
  const withMarks = await told();
  const markRows = await evaluate<string[]>(
    `[...document.querySelectorAll('${DIALOG} [data-slot=export-option]')].map(e => e.dataset.option)`
  );
  await choose('marks', 'left-out');
  const leftOut = await told();
  await press(browser, KEYS.Escape);
  check(
    "with marks on the canvas, a host's format is offered the live states and given its scene with them or without",
    markRows.includes('marks') &&
      withMarks.marked &&
      !leftOut.marked &&
      leftOut.sameScene,
    JSON.stringify({ markRows, withMarks, leftOut })
  );
  check(
    "no console errors or warnings with a host's format",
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
