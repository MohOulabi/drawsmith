// Builds the gallery, serves it, and holds its editor page to the table of
// slots and states in registry/README.md: every part is driven through its
// states (selected, armed, open, disabled, mixed, refused, hidden, locked,
// backdrop, current, narrow, busy, dragged over, a group and a frame) while
// every `data-slot`
// drawn, and every `data-*` attribute on it with each value it takes, is
// recorded as it appears; then each slot the table lists must have been drawn with
// each of its states. With `?hooks` the page draws the element list's and
// the history list's rows, the rail's shapes and a context menu row of its
// own, and each must show as the host drew it, with its row classes.
//
//   bun scripts/check-slots.ts                    (from examples/lineweight)
//   bun scripts/check-slots.ts --engine webkit

import { join } from 'node:path';
import {
  CTRL,
  type Driver,
  ENGINE_NAME,
  engineArgument,
  META,
  missing,
  openBrowser,
  type Point,
  serveFolder,
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import { buildExample } from '@drawsmith/checks/chrome';
import {
  focus,
  js,
  KEYS,
  KNOWN_IN_WEBKIT,
  press,
} from '@drawsmith/checks/page-checks';
import { readSlotTable } from '../../../scripts/lib/registry-slots.ts';
import { editorPage, FLOATING, NODES, SESSION, STORE } from './editor-page.ts';

const HERE = join(import.meta.dir, '..');
const WIDTH = 1440;
const HEIGHT = 900;
const F2 = { key: 'F2', code: 'F2', keyCode: 113 };
const DELETE = { key: 'Delete', code: 'Delete', keyCode: 46 };

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: slots check SKIPPED`);
  process.exit(0);
}

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: WIDTH,
  height: HEIGHT,
});
const stopWatchdog = startWatchdog('lineweight slots check', async () => {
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

/* Every slot drawn and every data attribute on it, with each value, as
   they appear: read once over the page and then on every change. */
const WATCH = `(() => {
  const seen = window.__slots = {};
  const note = el => {
    const slot = el.getAttribute('data-slot');
    if (!slot) return;
    const attrs = seen[slot] ??= {};
    for (const a of el.attributes)
      if (a.name.startsWith('data-') && a.name !== 'data-slot')
        (attrs[a.name] ??= {})[a.value] = true;
  };
  const all = root => {
    if (root.nodeType !== 1) return;
    note(root);
    for (const el of root.querySelectorAll('[data-slot]')) note(el);
  };
  all(document.body);
  new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'attributes') note(m.target);
      else for (const n of m.addedNodes) all(n);
    }
  }).observe(document.body, { subtree: true, childList: true, attributes: true });
  return true;
})()`;

/** slot to attribute to the values seen, over every page opened. */
const seen = new Map<string, Map<string, Set<string>>>();
async function harvest(): Promise<void> {
  const now = await evaluate<Record<
    string,
    Record<string, Record<string, true>>
  > | null>('window.__slots ?? null');
  for (const [slot, attrs] of Object.entries(now ?? {})) {
    const into = seen.get(slot) ?? new Map<string, Set<string>>();
    seen.set(slot, into);
    for (const [attr, values] of Object.entries(attrs)) {
      const set = into.get(attr) ?? new Set<string>();
      into.set(attr, set);
      for (const v of Object.keys(values)) set.add(v);
    }
  }
}

async function open(query: string, nodes?: number): Promise<boolean> {
  await harvest().catch(() => {});
  const ok = await page.load(query, nodes);
  await evaluate(WATCH);
  return ok;
}

async function closeFloating(): Promise<void> {
  for (let i = 0; i < 4 && (await exists(FLOATING)); i++) {
    await key(KEYS.Escape);
    await Bun.sleep(150);
  }
}

const mac = await evaluate<boolean>(
  "navigator.platform.startsWith('Mac') || /Mac OS X/.test(navigator.userAgent)"
);
const MOD = mac ? META : CTRL;

try {
  console.log('\n-- driving every part through its states');
  check('the editor page loads', await open(''));

  // Nothing selected, then one node, then two that differ, then an edge.
  await page.select();
  await page.select('cart');
  await evaluate(
    `${SESSION}.perform({ type: 'command', name: 'styleSelection', args: { style: { color: 'rose', fill: '#e8d9b0' } } })`
  );
  // A colour field's popover: the swatches with one chosen, the
  // document's own colours, and the picker.
  await click(
    await centreOf(
      '[data-slot=inspector] [data-field=fill] [data-slot=colour-trigger]'
    )
  );
  await need(
    '!!document.querySelector("[data-slot=colour-used] [data-slot=colour-swatch]")',
    3000
  );
  await closeFloating();
  // The icon field's picker: the grid with the keys on an icon, a search
  // that finds nothing, and Custom with a name no set has.
  await click(await centreOf('[data-slot=inspector] [data-slot=icon-trigger]'));
  await need('!!document.querySelector("[data-slot=icon-option]")', 3000);
  // An icon chosen, so its settings are drawn under the field.
  await click(await centreOf('[data-slot=icon-option][data-icon=database]'));
  await need('!!document.querySelector("[data-slot=icon-settings]")', 3000);
  await evaluate('document.querySelector("[data-slot=icon-grid]").focus()');
  await key(KEYS.ArrowRight);
  await focus(browser, '[data-slot=icon-search]');
  await browser.insertText('nothing has this name');
  await need('!!document.querySelector("[data-slot=icon-empty]")', 3000);
  await evaluate(
    'document.querySelector("[data-slot=icon-set][data-set=custom]").click()'
  );
  await need('!!document.querySelector("[data-slot=icon-source]")', 3000);
  await focus(browser, '[data-slot=icon-source]');
  await browser.insertText('nosuchicon');
  await need('!!document.querySelector("[data-slot=icon-problem]")', 3000);
  await closeFloating();
  await page.select('cart', 'paid');
  const edge = await evaluate<string>(`${STORE}.getState().doc.edges[0].id`);
  await page.select(edge);
  // Its arrowheads, drawn in the list they are chosen from.
  await click(
    await centreOf(
      '[data-slot=inspector] [data-field=toHead] [data-slot=select-trigger]'
    )
  );
  await need('!!document.querySelector("[data-slot=select-content]")', 3000);
  await closeFloating();
  // A link the inspector will not set.
  await page.select('cart');
  await focus(browser, '[data-slot=inspector] input[data-field=link]');
  await browser.insertText('javascript:alert(1)');
  await Bun.sleep(100);
  await key(KEYS.Escape);

  // The rail: a tool on, a shape armed, More shapes with the keys on an
  // option, the armed one, and nothing found.
  await click(await centreOf('[data-tool=connect]'));
  await click(await centreOf('[data-tool=select]'));
  await click(await centreOf('[data-tool=select]'));
  await click(await centreOf('[role=toolbar] [data-shape=rect]'));
  await focus(browser, '[data-action=more-shapes]');
  await key(KEYS.Enter);
  await need("document.activeElement?.dataset.slot === 'shape-search'", 3000);
  await key(KEYS.ArrowDown);
  await browser.insertText('zzzz');
  await need('!!document.querySelector("[data-slot=shape-empty]")', 3000);
  await closeFloating();
  await key(KEYS.Escape);

  // The zoom menu.
  await click(await centreOf('[data-slot=zoom-readout]'));
  await need(
    '!!document.querySelector("[data-slot=dropdown-menu-content]")',
    3000
  );
  await closeFloating();

  // The context menu on a node, its keys on a row, and the colour
  // submenu with its pigments.
  await page.select();
  await page.rightClick(await page.nodeCentre('cart'));
  await need(
    '!!document.querySelector("[data-slot=context-menu-content]")',
    3000
  );
  await key(KEYS.ArrowDown);
  await click(await centreOf('[data-action=colour]'));
  await need(
    '!!document.querySelector("[data-slot=context-menu-sub-content]")',
    3000
  );
  await closeFloating();

  // The picker a new line dropped on empty canvas opens.
  {
    await page.select();
    const c = await page.nodeCentre('cart');
    await browser.mouse('move', c);
    await Bun.sleep(150);
    const point = await evaluate<Point | null>(`(() => {
      const s = ${SESSION};
      const p = s.getOverlay().connect?.ports.find(p => p.id === 'cart' && p.port === 'bottom');
      if (!p) return null;
      const q = s.viewport.toClient(p.x, p.y);
      return { x: q.x, y: q.y };
    })()`);
    const to = await page.emptyPoint();
    if (point) {
      await browser.mouse('move', point);
      await Bun.sleep(100);
      await browser.mouse('down', point, { clickCount: 1 });
      for (let i = 1; i <= 12; i++) {
        await browser.mouse(
          'move',
          {
            x: point.x + ((to.x - point.x) * i) / 12,
            y: point.y + ((to.y - point.y) * i) / 12,
          },
          { pressed: true }
        );
        await Bun.sleep(16);
      }
      await browser.mouse('up', to, { clickCount: 1 });
    }
    check(
      'a line dropped on empty canvas opens the node picker',
      await until('!!document.querySelector("[data-slot=node-picker]")', 3000)
    );
    await key(KEYS.Escape);
    await Bun.sleep(150);
  }

  // The command palette, with a row the keys are on and nothing found.
  await page.click(await page.emptyPoint());
  await key(KEYS.K, MOD);
  await need("document.activeElement?.dataset.slot === 'command-input'", 3000);
  await key(KEYS.ArrowDown);
  await browser.insertText('zzzz');
  await need('!!document.querySelector("[data-slot=command-empty]")', 3000);
  await closeFloating();

  // The element list: a frame closed and opened, a row hidden and locked
  // and given back, a frame locked and given back, renamed in place and left, and dragged far enough to
  // show where it would land.
  const row = (id: string) => `[data-slot=element-row][data-id=${js(id)}]`;
  await click(
    await centreOf(`${row('storefront')} [data-slot=element-disclosure]`)
  );
  await click(
    await centreOf(`${row('storefront')} [data-slot=element-disclosure]`)
  );
  await page.select('ship');
  for (const toggle of ['hidden', 'locked'])
    for (let i = 0; i < 2; i++)
      await click(await centreOf(`${row('ship')} [data-toggle=${toggle}]`));
  // A frame locked and given back: its members' lock toggles show the
  // lock it holds them with meanwhile.
  for (let i = 0; i < 2; i++) {
    await click(await centreOf(`${row('storefront')} [data-toggle=locked]`));
    await Bun.sleep(150);
  }
  await focus(browser, '[data-slot=element-tree]');
  await key(F2);
  await need('!!document.querySelector("[data-slot=rename]")', 3000);
  await key(KEYS.Escape);
  const from = await centreOf(row('email'));
  const to = await centreOf(row('release'));
  await browser.mouse('move', from);
  await browser.mouse('down', from, { clickCount: 1 });
  for (let i = 1; i <= 6; i++)
    await browser.mouse(
      'move',
      { x: from.x, y: from.y + ((to.y - from.y) * i) / 6 },
      { pressed: true }
    );
  await Bun.sleep(100);
  await browser.mouse('move', from, { pressed: true });
  await browser.mouse('up', from, { clickCount: 1 });
  await Bun.sleep(100);

  // A find in the element list: what matched marked in a name, words
  // matched after a name they are not in, the count, and nothing found.
  await evaluate(
    `${STORE}.apply([{ op: 'update', id: 'ship', set: { name: 'Dispatch' } }], { source: 'user' })`
  );
  await focus(browser, '[data-slot=element-search]');
  await browser.insertText('ship');
  await need(
    '!!document.querySelector("[data-slot=element-row][data-match] [data-slot=element-match-text] [data-slot=element-match]") && !!document.querySelector("[data-slot=element-search-count]")',
    3000
  );
  await browser.insertText('zzzz');
  await need('!!document.querySelector("[data-slot=element-no-match]")', 3000);
  await key(KEYS.Escape);
  await evaluate(`${STORE}.undo()`);
  await Bun.sleep(100);

  // A node sent behind the lines: its row in the section of its own, and
  // that step taken back.
  await evaluate(
    `${STORE}.apply([{ op: 'update', id: 'paid', set: { backdrop: true } }], { source: 'user' })`
  );
  await need(
    '!!document.querySelector("[data-slot=element-section]") && !!document.querySelector("[data-slot=element-row][data-backdrop]")',
    3000
  );
  await evaluate(`${STORE}.undo()`);
  await Bun.sleep(100);

  // One frame selected, then the same drawn no longer: the inspector's
  // section for each kind, and that step taken back.
  await evaluate(`${STORE}.select(['storefront'])`);
  await need(
    '!!document.querySelector("[data-section=frame][data-kind=frame]")',
    3000
  );
  await evaluate(
    `${STORE}.apply([{ op: 'update', id: 'storefront', set: { frame: false } }], { source: 'user' })`
  );
  await need(
    '!!document.querySelector("[data-section=frame][data-kind=group]")',
    3000
  );
  await evaluate(`${STORE}.undo(); ${STORE}.clearSelection()`);
  await Bun.sleep(100);

  // The history list: steps undone and the place now, the keys on a row,
  // and the note once the limit drops older steps.
  await evaluate(`${STORE}.undo()`);
  await focus(browser, '[data-slot=history-rows]');
  await key(KEYS.ArrowDown);
  for (let i = 0; i < 105; i++)
    await evaluate(
      `${SESSION}.perform({ type: 'command', name: 'relabel', args: { id: 'pick', label: 'p' + ${i} } })`
    );
  await need('!!document.querySelector("[data-slot=history-dropped]")', 3000);

  // An empty diagram, and back.
  await evaluate(`(() => {
    window.__doc = ${STORE}.getState().doc;
    ${STORE}.load({ version: 1, nodes: [], edges: [] });
  })()`);
  await need('!!document.querySelector("[data-slot=element-empty]")', 3000);
  await evaluate(`${STORE}.load(window.__doc)`);
  await need(`document.querySelectorAll(${js(NODES)}).length >= 7`, 10_000);

  // The minimap hidden and shown.
  await click(await centreOf('[data-action=hide-minimap]'));
  await click(await centreOf('[data-action=show-minimap]'));

  // The text view.
  await click(await centreOf('[data-toggle=text]'));
  await click(await centreOf('[data-toggle=text]'));

  // Export: Mermaid (made after its writer loads), of the selection.
  await page.select('cart', 'checkout');
  await click(await centreOf('[data-action=export]'));
  await need('!!document.querySelector("[data-slot=export-body]")', 3000);
  await click(await centreOf('[data-format=mermaid]'));
  await click(await centreOf('[data-scope=selection]'));
  await need('!!document.querySelector("[data-slot=export-warnings]")', 5000);
  // A PNG of it, its ground left out, with its preview and size.
  await click(await centreOf('[data-format=png]'));
  await need(
    '!!document.querySelector("[data-slot=export-preview-image]")',
    20_000
  );
  await click(await centreOf('[data-option=background] [data-choice=clear]'));
  await need(
    '!!document.querySelector("[data-slot=export-preview][data-clear]")',
    3000
  );
  await closeFloating();
  // A drawing too wide for a PNG at twice its size, and back.
  await evaluate(`(() => {
    window.__doc = ${STORE}.getState().doc;
    ${STORE}.load({ version: 1, nodes: [{ id: 'a', label: 'A', x: 0, y: 0 }, { id: 'b', label: 'B', x: 9000, y: 0 }], edges: [] });
  })()`);
  await need(`${SESSION}.getGeometry()?.nodes.length === 2`, 5000);
  await click(await centreOf('[data-action=export]'));
  await need('!!document.querySelector("[data-slot=export-limit]")', 10_000);
  await closeFloating();
  await evaluate(`${STORE}.load(window.__doc)`);
  await need(`document.querySelectorAll(${js(NODES)}).length >= 7`, 10_000);

  // Import: a file dragged over, text that is not a diagram, and Mermaid
  // the importer changes something in.
  await click(await centreOf('[data-action=import]'));
  await need('!!document.querySelector("[data-slot=import-text]")', 3000);
  await evaluate(`(() => {
    const t = new DataTransfer();
    t.items.add(new File(['x'], 'a.mmd', { type: 'text/plain' }));
    const at = document.querySelector('[data-slot=import-drop]');
    at.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: t }));
  })()`);
  await need(
    '!!document.querySelector("[data-slot=import-drop][data-dragging]")',
    3000
  );
  await evaluate(
    "document.querySelector('[data-slot=import-drop]').dispatchEvent(new DragEvent('dragleave', { bubbles: true }))"
  );
  await focus(browser, '[data-slot=import-text]');
  await browser.insertText('Some words that are not a diagram.');
  await need(
    '!!document.querySelector("[data-slot=import-said][data-refused]")',
    3000
  );
  await evaluate(
    "(() => { const t = document.querySelector('[data-slot=import-text]'); t.select(); })()"
  );
  await browser.insertText('flowchart LR\n  a --> b\n  click a callback\n');
  await need('!!document.querySelector("[data-slot=import-summary]")', 3000);
  // A draw.io diagram that asks for a font this page has not loaded.
  await evaluate(
    "(() => { const t = document.querySelector('[data-slot=import-text]'); t.select(); })()"
  );
  await browser.insertText(
    '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="a" value="Plan" style="rounded=0;fontFamily=Drawsmith Missing Face;" vertex="1" parent="1"><mxGeometry x="0" y="0" width="120" height="60" as="geometry"/></mxCell></root></mxGraphModel>'
  );
  await need('!!document.querySelector("[data-slot=import-fonts]")', 3000);
  await closeFloating();

  // Templates: the dialog with its pictures drawn and a template chosen,
  // and the card an empty canvas shows.
  await click(await centreOf('[data-action=templates]'));
  await need(
    "[...document.querySelectorAll('[data-slot=template-picture]')].length > 0 && [...document.querySelectorAll('[data-slot=template-picture]')].every(p => p.dataset.state === 'ready')",
    60_000
  );
  await click(await centreOf('[data-slot=template][data-id=sequence]'));
  await need(
    '!!document.querySelector("[data-slot=template][data-id=sequence][data-state=checked]")',
    3000
  );
  await closeFloating();
  await evaluate(`(() => {
    window.__doc = ${STORE}.getState().doc;
    ${STORE}.load({ version: 1, nodes: [], edges: [] });
  })()`);
  await need('!!document.querySelector("[data-slot=empty-canvas]")', 5000);
  await evaluate(`${STORE}.load(window.__doc)`);
  await need(`document.querySelectorAll(${js(NODES)}).length >= 7`, 10_000);

  // The parts that float over the canvas: the bar for each kind of
  // selection, and a card with a link.
  check(
    'the editor page loads with the bar and the cards',
    await open('?bar&cards')
  );
  await evaluate(`${SESSION}.viewport.fit()`);
  await Bun.sleep(300);
  for (const ids of [['ship'], ['link:4'], ['cart', 'ship']]) {
    await page.select(...ids);
    await need('!!document.querySelector("[data-slot=selection-bar]")', 3000);
  }
  await evaluate(
    `${SESSION}.perform({ type: 'command', name: 'styleSelection', args: { ids: ['ship'], style: { link: 'https://example.com/ship' } } })`
  );
  await evaluate(`${STORE}.clearSelection()`);
  const ship = await page.nodeCentre('ship');
  await browser.mouse('move', { x: ship.x - 5, y: ship.y - 5 });
  await browser.mouse('move', ship);
  await need('!!document.querySelector("[data-slot=hover-card-link]")', 3000);
  await browser.mouse('move', await page.emptyPoint());

  // A narrow editor, with a column open over the canvas.
  await browser.setScreen({ width: 640, height: 800, scale: 1, mobile: false });
  await need(
    '!!document.querySelector("[data-slot=editor-frame][data-narrow]")',
    3000
  );
  await click(await centreOf('[data-toggle=panels]'));
  await key(KEYS.Escape);
  await browser.setScreen({
    width: WIDTH,
    height: HEIGHT,
    scale: 1,
    mobile: false,
  });
  await Bun.sleep(300);

  // A file of pages: the strip and its tabs, a name being written, a
  // page deleted with the line that brings it back, a tab being dragged.
  check('the editor page loads with pages', await open('?pages', 3));
  await click(await centreOf('[data-slot=page-tab][data-page=checkout]'));
  await evaluate(
    'document.querySelector("[data-slot=page-tab][data-page=checkout]").focus()'
  );
  await key(F2);
  await need('!!document.querySelector("[data-slot=page-name-field]")', 3000);
  await key(KEYS.Escape);
  const tabFrom = await centreOf('[data-slot=page-tab][data-page=overview]');
  const tabTo = await centreOf('[data-slot=page-tab][data-page=payments]');
  await browser.mouse('move', tabFrom);
  await browser.mouse('down', tabFrom, { clickCount: 1 });
  for (let i = 1; i <= 6; i++)
    await browser.mouse(
      'move',
      { x: tabFrom.x + ((tabTo.x - tabFrom.x) * i) / 6, y: tabFrom.y },
      { pressed: true }
    );
  await need('!!document.querySelector("[data-slot=page-landing]")', 3000);
  await browser.mouse('move', tabFrom, { pressed: true });
  await browser.mouse('up', tabFrom, { clickCount: 1 });
  await evaluate(
    'document.querySelector("[data-slot=page-tab][data-page=checkout]").focus()'
  );
  await key(DELETE);
  await need('!!document.querySelector("[data-slot=page-deleted]")', 3000);
  await click(await centreOf('[data-action=undo-delete-page]'));
  await harvest();

  const missingParts: string[] = [];
  for (const r of readSlotTable()) {
    const got = seen.get(r.slot);
    if (!got) {
      missingParts.push(`${r.slot} never drawn`);
      continue;
    }
    for (const s of r.states) {
      const values = got.get(s.attribute);
      if (!values) missingParts.push(`${r.slot} never ${s.attribute}`);
      else
        for (const v of s.values)
          if (!values.has(v))
            missingParts.push(`${r.slot} never ${s.attribute}=${v}`);
    }
  }
  check(
    'every slot registry/README.md lists is drawn, with each of its states',
    missingParts.length === 0,
    missingParts.join('; ')
  );
  check(
    'no console errors or warnings while driven',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );

  // A host's own rows, shapes and menu row.
  console.log('\n-- the parts as a host draws them');
  check("the editor page loads with the host's parts", await open('?hooks'));
  await page.select('checkout');
  await evaluate(
    `${SESSION}.perform({ type: 'command', name: 'relabel', args: { id: 'cart', label: 'Basket' } })`
  );
  await click(await centreOf('[role=toolbar] [data-shape=rect]'));
  const own = await evaluate<{
    rows: number;
    rowClass: boolean;
    selectedMark: boolean;
    steps: number;
    stepClass: boolean;
    shapes: number;
    armed: boolean;
  }>(`(() => {
    const rows = [...document.querySelectorAll('[data-slot=element-row]')];
    const steps = [...document.querySelectorAll('[data-slot=history-row]')];
    return {
      rows: rows.filter(r => r.querySelector('[data-host=element-row]')).length,
      rowClass: rows.length > 0 && rows.every(r => r.classList.contains('host-row')),
      selectedMark: document.querySelector('[data-slot=element-row][data-id=checkout] [data-host=element-row]')?.textContent.startsWith('●') ?? false,
      steps: steps.filter(r => r.querySelector('[data-host=history-row]')).length,
      stepClass: steps.length > 0 && steps.every(r => r.classList.contains('host-step')),
      shapes: document.querySelectorAll('[data-slot=tool-rail] [data-host=shape]').length,
      armed: !!document.querySelector('[data-slot=tool-rail] [data-shape=rect] [data-host=shape][data-armed]'),
    };
  })()`);
  await key(KEYS.Escape);
  await page.rightClick(await page.nodeCentre('cart'));
  await need(
    '!!document.querySelector("[data-slot=context-menu-content]")',
    3000
  );
  const menuRow = await evaluate<string>(
    "document.querySelector('[data-slot=context-menu-content] [data-host=menu-row]')?.textContent ?? ''"
  );
  await closeFloating();
  check(
    "a host draws the element list's rows (with their state) and the history list's, with its row classes",
    own.rows >= 7 &&
      own.rowClass &&
      own.selectedMark &&
      own.steps >= 2 &&
      own.stepClass,
    JSON.stringify(own)
  );
  check(
    "a host draws the rail's shapes, told which is armed, and adds a row to the context menu",
    own.shapes >= 7 && own.armed && menuRow === '1',
    JSON.stringify({ shapes: own.shapes, armed: own.armed, menuRow })
  );
  check(
    "no console errors or warnings with the host's parts",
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
