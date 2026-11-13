// Builds the gallery, serves it, and drives the complete editor on its
// editor page in headless Chrome: what fills the shell's slots. In each of
// the four states (Galley and Lampblack, English and Arabic), with a node
// selected so the inspector is full: no console errors, axe clean,
// contrast, a ring in the hand on every tab stop, and F6 reaching the
// filled columns; then, in English and in Arabic, the inspector changing a
// label, a shape, a colour and a size by typing and by arrow keys, each
// with its number of undo steps, mixed values across two different nodes
// never written back, an unusable link said to be so, and an input
// method's Enter not committing; the element list selecting both ways,
// several at once, renaming, hiding and locking, reordering by key and by
// drag, and opening and closing a frame; the history list by name in
// both languages, going to a step in one change, redo rows, a new edit
// dropping them, arrow-key runs as one row, its keys and the dropped
// steps' note; the minimap
// showing the diagram in the theme's colours, moving the view by press and
// by key, its outline following a pan with no React render, and hiding;
// export of each format with the bytes checked (JSON reads back to the
// same document, SVG is the canvas's picture, PNG is a PNG), of the
// selection too; import of Mermaid and JSON pasted and dropped, each one
// undo step; and the columns in a narrow editor. Then the 2,000-node
// sample: the element list's rows in the page and its frames while
// scrolling, a selection's cost, going to a step over many moves, and the
// minimap's redraw and panning.
// Pictures of the four states go to the folder given with --pictures.
//
//   bun scripts/check-panels.ts                      (from examples/lineweight)
//   bun scripts/check-panels.ts --pictures /some/folder
//   bun scripts/check-panels.ts --engine webkit

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ALT,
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
import {
  buildExample,
  WAIT_MS,
  waitInPage,
} from '../../react-vite/scripts/chrome.ts';
import { frameInterval, percentile } from '../../react-vite/scripts/timing.ts';
import {
  contrastProblems,
  focus as focusIn,
  js,
  KEYS,
  KNOWN_IN_WEBKIT,
  press as pressIn,
  ringOfFocused,
  TAB_WALK,
} from './page-checks.ts';

const HERE = join(import.meta.dir, '..');
const WIDTH = 1440;
const HEIGHT = 900;
const MORE_KEYS = {
  F2: { key: 'F2', code: 'F2', keyCode: 113 },
  F6: { key: 'F6', code: 'F6', keyCode: 117 },
  Home: { key: 'Home', code: 'Home', keyCode: 36 },
  End: { key: 'End', code: 'End', keyCode: 35 },
} satisfies Record<string, Key>;

function argument(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: panels check SKIPPED`);
  process.exit(0);
}

const pictures =
  argument('pictures') ?? mkdtempSync(join(tmpdir(), 'lineweight-panels-'));
mkdirSync(pictures, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: WIDTH,
  height: HEIGHT,
});
const stopWatchdog = startWatchdog('lineweight panels check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
const until = waitInPage(e => browser.evaluate(e));
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

const AXE = await Bun.file(
  createRequire(join(HERE, 'package.json')).resolve('axe-core/axe.min.js')
).text();

// Every React commit is counted, through the hook React tells developer
// tools of its commits by, so a check can hold that something happened
// with no render at all.
await browser.addInitScript(`(() => {
  window.__commits = 0;
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true,
    renderers: new Map(),
    inject() { return 1; },
    onCommitFiberRoot() { window.__commits++; },
    onCommitFiberUnmount() {},
    onPostCommitFiberRoot() {},
    checkDCE() {},
  };
})()`);

const press = (key: Key, modifiers = 0): Promise<void> =>
  pressIn(browser, key, modifiers);
const focus = (selector: string): Promise<void> => focusIn(browser, selector);
const evaluate = <T>(source: string): Promise<T> => browser.evaluate<T>(source);
const exists = (selector: string): Promise<boolean> =>
  evaluate<boolean>(`!!document.querySelector(${js(selector)})`);

const NODES = '.drawsmith-diagram [data-drawsmith-kind=node]';
const DIALOG = '[data-slot=dialog-content]';
const INSPECTOR = '[data-slot=inspector]';
const TREE = '[data-slot=element-list] [role=tree]';
const STORE = 'window.lineweightEditor.store';
const SESSION = 'window.lineweightEditor.session()';

const mac = await evaluate<boolean>(
  "navigator.platform.startsWith('Mac') || /Mac OS X/.test(navigator.userAgent)"
);
const MOD = mac ? META : CTRL;

/** The middle of what `selector` finds, in client pixels. */
function centreOf(selector: string): Promise<Point> {
  return evaluate<Point>(`(() => {
    const e = document.querySelector(${js(selector)});
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = e.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
}

async function nodeCentre(id: string): Promise<Point> {
  return centreOf(`${NODES}[data-drawsmith-id="${id}"] .drawsmith-shape`);
}

async function click(at: Point, modifiers = 0, count = 1): Promise<void> {
  await browser.mouse('move', at, { modifiers });
  for (let i = 1; i <= count; i++) {
    await browser.mouse('down', at, { clickCount: i, modifiers });
    await browser.mouse('up', at, { clickCount: i, modifiers });
  }
  await Bun.sleep(80);
}

async function drag(from: Point, to: Point): Promise<void> {
  await browser.mouse('move', from);
  await browser.mouse('down', from, { clickCount: 1 });
  for (let i = 1; i <= 12; i++) {
    const t = i / 12;
    await browser.mouse(
      'move',
      { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t },
      { pressed: true }
    );
    await Bun.sleep(16);
  }
  await browser.mouse('up', to, { clickCount: 1 });
  await Bun.sleep(120);
}

/** A field of the inspector, by the field it sets. */
const field = (name: string): string => `${INSPECTOR} [data-field="${name}"]`;

/** Types `text` into a field in place of what it holds. */
async function typeInto(selector: string, text: string): Promise<void> {
  await focus(selector);
  await evaluate(`document.querySelector(${js(selector)}).select()`);
  await browser.insertText(text);
  await Bun.sleep(40);
}

/** A value of the store's document, read in the page. */
function docValue<T>(expression: string): Promise<T> {
  return evaluate<T>(`(doc => ${expression})(${STORE}.getState().doc)`);
}

const nodeOf = (id: string, path: string): Promise<unknown> =>
  docValue(`doc.nodes.find(n => n.id === ${js(id)})?.${path}`);

/** How many undo steps it takes to get back to a document for which
 *  `back` is true, up to five; -1 when none does. */
async function undoSteps(back: string): Promise<number> {
  for (let n = 0; n <= 5; n++) {
    if (await docValue<boolean>(back)) return n;
    await evaluate(`${STORE}.undo()`);
    await Bun.sleep(30);
  }
  return -1;
}

const select = async (...ids: string[]): Promise<void> => {
  await evaluate(`${STORE}.select(${js(ids)})`);
  await Bun.sleep(120);
};

async function load(
  query: string,
  nodes = 7,
  wait = WAIT_MS
): Promise<boolean> {
  browser.errors.length = 0;
  await browser.goto(`${server.origin}/editor.html${query}`);
  const ready = await until(
    `document.readyState === 'complete' && !!window.lineweightEditor && document.querySelectorAll(${js(NODES)}).length >= ${Math.min(nodes, 7)} && (${SESSION}?.getGeometry()?.nodes.length ?? 0) >= ${nodes}`,
    wait
  );
  await browser.evaluate('document.fonts.ready.then(() => true)');
  await Bun.sleep(500);
  return ready;
}

/** Closes what floats and empties the selection. */
async function settle(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    if (
      !(await exists(
        `${DIALOG}, [data-slot=select-content], [data-slot=dropdown-menu-content]`
      ))
    )
      break;
    await press(KEYS.Escape);
    await Bun.sleep(150);
  }
  await evaluate(`${STORE}.clearSelection()`);
  await Bun.sleep(80);
}

async function picture(name: string): Promise<void> {
  await Bun.sleep(250);
  writeFileSync(join(pictures, `${name}.png`), await browser.screenshot());
}

const regionOfFocus = (): Promise<string> =>
  evaluate<string>(
    "document.activeElement?.closest('[data-editor-region]')?.dataset.editorRegion ?? (document.activeElement?.tagName ?? 'none')"
  );

const STATES = [
  { name: 'light', query: '', rtl: false },
  { name: 'dark', query: '?theme=dark', rtl: false },
  { name: 'ar', query: '?lang=ar', rtl: true },
  { name: 'dark-ar', query: '?theme=dark&lang=ar', rtl: true },
];

const WORDS = {
  en: { mixed: 'Mixed', madder: 'Madder' },
  ar: { mixed: 'مختلطة', madder: 'فُوّة' },
};

try {
  for (const state of STATES) {
    console.log(`\n-- ${state.name}`);
    await browser.setScreen({
      width: WIDTH,
      height: HEIGHT,
      scale: 1,
      mobile: false,
    });
    check(
      `${state.name}: the page loads and the complete editor draws the sample`,
      (await load(state.query)) &&
        (await exists(INSPECTOR)) &&
        (await exists(TREE)) &&
        (await exists('[data-slot=history-list]')) &&
        (await exists('[data-slot=minimap][data-open=true]'))
    );
    // The node the reference pictures show selected.
    await select('release');
    await picture(`editor-${state.name}`);

    await browser.evaluate(AXE);
    const violations = await evaluate<string[]>(
      "axe.run(document, { resultTypes: ['violations'] }).then(r => r.violations.map(v => v.id + ' x' + v.nodes.length + ': ' + v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ')))"
    );
    check(
      `${state.name}: axe finds no violations with every part filled`,
      violations.length === 0,
      violations.join('; ')
    );
    const contrast = await contrastProblems(browser);
    check(
      `${state.name}: text at 4.5 to 1 (large 3 to 1), control borders at 3 to 1, with every part filled`,
      contrast.length === 0,
      contrast.slice(0, 6).join('; ')
    );

    // Every stop Tab reaches, through the columns, has a ring in the hand.
    await browser.evaluate(
      "(() => { const s = document.createElement('span'); s.tabIndex = -1; document.body.prepend(s); s.focus(); s.addEventListener('blur', () => s.remove()); })()"
    );
    const rings: string[] = [];
    const seen = new Set<string>();
    const regions = new Set<string>();
    let stops = 0;
    for (let i = 0; i < 160; i++) {
      await press(KEYS.Tab, TAB_WALK[ENGINE]);
      const at = await evaluate<string>(
        "(() => { const e = document.activeElement; if (!e || e === document.body) return ''; const r = e.getBoundingClientRect(); return e.tagName + (e.id || '') + (e.dataset.field || '') + ':' + Math.round(r.left) + ',' + Math.round(r.top); })()"
      );
      if (!at || seen.has(at)) break;
      seen.add(at);
      stops++;
      regions.add(await regionOfFocus());
      const ring = await ringOfFocused(browser);
      if (!ring.inDiagram && !ring.ok) rings.push(`${ring.name} (${ring.why})`);
    }
    check(
      `${state.name}: every one of ${stops} tab stops, the columns' included, has a hand-coloured ring at 3 to 1`,
      stops >= 20 &&
        regions.has('lists') &&
        regions.has('panels') &&
        rings.length === 0,
      `${[...regions].join(',')}; ${rings.slice(0, 6).join('; ')}`
    );

    // F6 reaches the filled columns: the element list's tree, and the
    // inspector's first field.
    await evaluate(`${SESSION}.focus()`);
    const reached: string[] = [];
    for (let i = 0; i < 5; i++) {
      await press(MORE_KEYS.F6);
      reached.push(
        await evaluate<string>(
          "(() => { const e = document.activeElement; const r = e?.closest('[data-editor-region]')?.dataset.editorRegion ?? 'none'; return r + (e?.getAttribute('role') === 'tree' ? ':tree' : e?.closest('[data-slot=inspector]') ? ':inspector' : ''); })()"
        )
      );
    }
    check(
      `${state.name}: F6 reaches the element list and the inspector`,
      reached.includes('lists:tree') && reached.includes('panels:inspector'),
      reached.join(' > ')
    );
    check(
      `${state.name}: no console errors or warnings`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }

  for (const state of [STATES[0], STATES[3]] as const) {
    if (!state) continue;
    const tag = state.name;
    const w = state.rtl ? WORDS.ar : WORDS.en;
    console.log(`\n-- driven, ${tag}`);
    await load(state.query);

    // The inspector: a label typed and set on Enter, one undo step.
    await select('cart');
    const label0 = await nodeOf('cart', 'label');
    await typeInto(field('label'), 'Basket');
    await press(KEYS.Enter);
    await Bun.sleep(120);
    const label1 = await nodeOf('cart', 'label');
    check(
      `${tag}: the label is set on Enter, and one undo puts it back`,
      label1 === 'Basket' &&
        (await undoSteps(
          `doc.nodes.find(n => n.id === 'cart').label === ${js(label0)}`
        )) === 1,
      `${label0} > ${label1}`
    );

    // Escape puts a typed label back; an input method's Enter does not
    // commit.
    await typeInto(field('label'), 'Trolley');
    await press(KEYS.Escape);
    const afterEscape = await evaluate<string>(
      `document.querySelector(${js(field('label'))}).value`
    );
    await typeInto(field('label'), 'Wagon');
    await evaluate(`(() => {
      const el = document.querySelector(${js(field('label'))});
      el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'n' }));
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 229, bubbles: true, cancelable: true }));
    })()`);
    await Bun.sleep(80);
    const afterIme = await nodeOf('cart', 'label');
    await press(KEYS.Escape);
    check(
      `${tag}: Escape puts the typed label back, and the Enter that ends a composition sets nothing`,
      afterEscape === label0 && afterIme === label0,
      `${afterEscape}, ${afterIme}`
    );

    // A shape from the picker, one undo step.
    await click(
      await centreOf(`${INSPECTOR} [data-slot=shape-picker] [data-shape=round]`)
    );
    const shape = await nodeOf('cart', 'shape');
    const shapePressed = await evaluate<string | null>(
      `document.querySelector('${INSPECTOR} [data-slot=shape-picker] [data-shape=round]').getAttribute('data-state')`
    );
    check(
      `${tag}: a shape chosen from its picture is set and shown chosen, one undo step`,
      shape === 'round' &&
        shapePressed === 'on' &&
        (await undoSteps(
          `(doc.nodes.find(n => n.id === 'cart').shape ?? 'rect') === 'rect'`
        )) === 1,
      `${shape}, ${shapePressed}`
    );

    // A colour from the swatches, named by its pigment, one undo step.
    await click(
      await centreOf(`${INSPECTOR} [data-section=colour] [data-pigment=rose]`)
    );
    const colour = await nodeOf('cart', 'style?.color');
    const named = await evaluate<string>(
      `document.querySelector('${INSPECTOR} [data-section=colour] [data-slot=pigment-name]').textContent`
    );
    check(
      `${tag}: a pigment is set, named, and taken back in one undo step`,
      colour === 'rose' &&
        named === w.madder &&
        (await undoSteps(
          `doc.nodes.find(n => n.id === 'cart').style?.color === undefined`
        )) === 1,
      `${colour}, ${named}`
    );

    // A size typed, then a run of arrow keys, each one undo step.
    const w0 = await evaluate<number>(
      `Number(document.querySelector(${js(field('w'))}).value)`
    );
    await typeInto(field('w'), String(w0 + 40));
    await press(KEYS.Enter);
    await Bun.sleep(150);
    const typedW = await nodeOf('cart', 'w');
    for (let i = 0; i < 5; i++) await press(KEYS.ArrowUp);
    await Bun.sleep(150);
    const steppedW = await nodeOf('cart', 'w');
    const stepsBack = await undoSteps(
      `doc.nodes.find(n => n.id === 'cart').w === ${w0 + 40}`
    );
    const typedBack = await undoSteps(
      `doc.nodes.find(n => n.id === 'cart').w !== ${w0 + 40}`
    );
    check(
      `${tag}: a width typed is set on Enter, five arrow keys add five, and each is one undo step`,
      typedW === w0 + 40 &&
        steppedW === w0 + 45 &&
        stepsBack === 1 &&
        typedBack === 1,
      `${w0} > ${typedW} > ${steppedW}, back ${stepsBack} then ${typedBack}`
    );

    // Two nodes that differ: mixed values, never written back by moving
    // through the fields.
    await select('cart');
    await click(
      await centreOf(`${INSPECTOR} [data-section=colour] [data-pigment=rose]`)
    );
    await select('cart', 'paid');
    const mixed = await evaluate<{
      name: string;
      checked: number;
      shapes: number;
      title: string;
    }>(`({
      name: document.querySelector('${INSPECTOR} [data-section=colour] [data-slot=pigment-name]').textContent,
      checked: document.querySelectorAll('${INSPECTOR} [data-section=colour] [data-slot=swatch][data-state=checked]').length,
      shapes: document.querySelectorAll('${INSPECTOR} [data-slot=shape-picker] [data-state=on]').length,
      title: document.querySelector('[data-slot=inspector-title]').textContent,
    })`);
    const version = await evaluate<number>(`${STORE}.getState().version`);
    await focus(field('fontSize'));
    for (let i = 0; i < 6; i++) await press(KEYS.Tab, TAB_WALK[ENGINE]);
    await focus(field('strokeWidth'));
    await press(KEYS.Escape);
    await evaluate('document.activeElement.blur()');
    await Bun.sleep(100);
    const unchanged =
      (await evaluate<number>(`${STORE}.getState().version`)) === version;
    check(
      `${tag}: two different nodes read as mixed, and moving through the fields writes nothing`,
      mixed.name === w.mixed &&
        mixed.checked === 0 &&
        mixed.shapes === 0 &&
        unchanged,
      JSON.stringify({ ...mixed, unchanged })
    );
    await evaluate(`${STORE}.undo()`);

    // A link that cannot be one is said to be so in ink, and not set; a
    // usable one is.
    await select('cart');
    await typeInto(field('link'), 'javascript:alert(1)');
    await press(KEYS.Enter);
    const bad = await evaluate<{
      invalid: string | null;
      said: string;
      colour: string;
      ink: string;
    }>(`(() => {
      const el = document.querySelector(${js(field('link'))});
      const said = document.getElementById(el.getAttribute('aria-describedby'));
      return {
        invalid: el.getAttribute('aria-invalid'),
        said: said?.textContent ?? '',
        colour: said ? getComputedStyle(said).color : '',
        ink: getComputedStyle(document.querySelector('[data-slot=inspector-title]')).color,
      };
    })()`);
    const badLink = await nodeOf('cart', 'link');
    await typeInto(field('link'), '/runbooks/stock');
    await press(KEYS.Enter);
    await Bun.sleep(100);
    const goodLink = await nodeOf('cart', 'link');
    check(
      `${tag}: an unusable link is framed, said to be so in ink with words, and not set; a usable one is set`,
      bad.invalid === 'true' &&
        bad.said.length > 20 &&
        bad.colour === bad.ink &&
        badLink === undefined &&
        goodLink === '/runbooks/stock',
      JSON.stringify({ ...bad, badLink, goodLink })
    );
    await evaluate(`${STORE}.undo()`);

    // Where labels sit, across and down, set like any style field: each
    // press one undo step, and two nodes that differ read as neither.
    await select('cart');
    await click(await centreOf(`${field('align')} [data-value=right]`));
    await click(await centreOf(`${field('valign')} [data-value=bottom]`));
    const placed = await nodeOf('cart', 'style');
    await select('cart', 'ship');
    const across = await evaluate<string>(
      `[...document.querySelectorAll(${js(`${field('align')} [data-state=on]`)})].map(b => b.dataset.value).join()`
    );
    check(
      `${tag}: label alignment across and down is set as style, one undo step each, and reads as neither across two nodes that differ`,
      JSON.stringify(placed) !== undefined &&
        (placed as { align?: string })?.align === 'right' &&
        (placed as { valign?: string })?.valign === 'bottom' &&
        across === '' &&
        (await undoSteps(
          "doc.nodes.find(n => n.id === 'cart').style?.align === undefined && doc.nodes.find(n => n.id === 'cart').style?.valign === undefined"
        )) === 2,
      `${JSON.stringify(placed)} / ${across}`
    );

    // With nothing selected: the diagram's direction, one undo step.
    await settle();
    const dir0 = await docValue<string | undefined>('doc.direction');
    const flip = dir0 === 'RL' ? 'LR' : 'RL';
    await click(
      await centreOf(`${INSPECTOR} [data-field=direction] [data-value=${flip}]`)
    );
    await until(`${STORE}.getState().doc.direction === ${js(flip)}`, 3000);
    check(
      `${tag}: with nothing selected the inspector sets the diagram's direction, one undo step`,
      (await docValue<string>('doc.direction')) === flip &&
        (await undoSteps(`doc.direction === ${js(dir0)}`)) === 1,
      `${dir0} > ${flip}`
    );

    // The element list: a row selects on the canvas.
    await settle();
    const row = (id: string) => `${TREE} [role=treeitem][data-id="${id}"]`;
    await click(await centreOf(row('ship')));
    const fromRow = await evaluate<string[]>(`${STORE}.getState().selection`);
    // The canvas selects the row.
    await click(await nodeCentre('checkout'));
    const toRow = await evaluate<string | null>(
      `document.querySelector(${js(row('checkout'))})?.getAttribute('aria-selected') ?? null`
    );
    // Cmd or Ctrl adds a row; Shift too.
    await click(await centreOf(row('cart')), MOD);
    await click(await centreOf(row('email')), SHIFT);
    const several = await evaluate<string[]>(`${STORE}.getState().selection`);
    check(
      `${tag}: a row selects on the canvas, the canvas selects its row, and ${mac ? 'Cmd' : 'Ctrl'} and Shift add rows`,
      fromRow.join() === 'ship' &&
        toRow === 'true' &&
        ['checkout', 'cart', 'email'].every(id => several.includes(id)),
      `${fromRow} / ${toRow} / ${several}`
    );

    // Rename in place by F2, and by double click with Escape leaving it.
    await settle();
    await click(await centreOf(row('ship')));
    await focus(TREE);
    await press(MORE_KEYS.F2);
    const renameOpen = await until(
      "document.activeElement?.dataset.slot === 'rename'",
      2000
    );
    await evaluate('document.activeElement.select()');
    await browser.insertText('Dispatch');
    await press(KEYS.Enter);
    await Bun.sleep(120);
    const renamed = await nodeOf('ship', 'label');
    const backToTree = await evaluate<boolean>(
      "document.activeElement?.getAttribute('role') === 'tree'"
    );
    await click(await centreOf(row('pick')), 0, 2);
    const byDouble = await until(
      "document.activeElement?.dataset.slot === 'rename'",
      2000
    );
    await browser.insertText('Picked');
    await press(KEYS.Escape);
    await Bun.sleep(100);
    check(
      `${tag}: F2 renames a row in place, a double click opens the same field, and Escape leaves the name`,
      renameOpen &&
        renamed === 'Dispatch' &&
        backToTree &&
        byDouble &&
        (await nodeOf('pick', 'label')) ===
          (state.rtl ? 'التجميع والتغليف' : 'Pick and pack'),
      `${renamed}, ${backToTree}, ${byDouble}`
    );
    await evaluate(`${STORE}.undo()`);

    // Hide and lock from the row's own buttons.
    await click(await centreOf(`${row('email')} [data-toggle=hidden]`));
    await click(await centreOf(`${row('email')} [data-toggle=locked]`));
    const hidden = await nodeOf('email', 'hidden');
    const locked = await nodeOf('email', 'locked');
    const pressedNow = await evaluate<string>(
      `[...document.querySelectorAll(${js(`${row('email')} [aria-pressed=true]`)})].map(b => b.dataset.toggle).join()`
    );
    check(
      `${tag}: a row's buttons hide and lock its element and show it pressed`,
      hidden === true && locked === true && pressedNow === 'hidden,locked',
      `${hidden}, ${locked}, ${pressedNow}`
    );
    await evaluate(`${STORE}.undo(); ${STORE}.undo()`);

    // Reorder by key: Alt with Up moves a row one place towards the front.
    const order = () =>
      docValue<string>(
        "doc.nodes.filter(n => n.group === 'fulfilment').map(n => n.id).join()"
      );
    const before = await order();
    await settle();
    await click(await centreOf(row('pick')));
    await focus(TREE);
    await press(KEYS.ArrowUp, ALT);
    await Bun.sleep(120);
    const byKey = await order();
    await evaluate(`${STORE}.undo()`);
    // And by drag: the back row dragged onto the front one.
    await Bun.sleep(120);
    const from = await centreOf(row('pick'));
    const to = await centreOf(row('ship'));
    await drag(from, { x: to.x, y: to.y - 4 });
    const byDrag = await order();
    check(
      `${tag}: Alt+Up and a drag move a row among its neighbours, each one step`,
      byKey !== before &&
        byDrag !== before &&
        (await undoSteps(
          `doc.nodes.filter(n => n.group === 'fulfilment').map(n => n.id).join() === ${js(before)}`
        )) === 1,
      `${before} > ${byKey} / ${byDrag}`
    );

    // A frame closes by the key that points back and opens by the other.
    await settle();
    await click(await centreOf(row('recovery')));
    await focus(TREE);
    const back = state.rtl ? KEYS.ArrowRight : KEYS.ArrowLeft;
    const forth = state.rtl ? KEYS.ArrowLeft : KEYS.ArrowRight;
    await press(back);
    const closed = await evaluate<{ expanded: string | null; rows: boolean }>(
      `({ expanded: document.querySelector(${js(row('recovery'))}).getAttribute('aria-expanded'), rows: !!document.querySelector(${js(row('release'))}) })`
    );
    await press(forth);
    const opened = await evaluate<{ expanded: string | null; rows: boolean }>(
      `({ expanded: document.querySelector(${js(row('recovery'))}).getAttribute('aria-expanded'), rows: !!document.querySelector(${js(row('release'))}) })`
    );
    check(
      `${tag}: a frame's row closes and opens by key, mirrored in ${state.rtl ? 'Arabic' : 'English'}`,
      closed.expanded === 'false' &&
        !closed.rows &&
        opened.expanded === 'true' &&
        opened.rows,
      JSON.stringify({ closed, opened })
    );

    // The history list: each step by name in the editor's words, newest
    // first, a press on a row going there in one change, redoable rows
    // above the place now, a new edit dropping them, a run of arrow keys
    // one row, the keys, and the note when the limit drops older steps.
    await settle();
    await evaluate(`${STORE}.load(${STORE}.getState().doc)`);
    await Bun.sleep(150);
    const historyRows = (): Promise<{ place: string; title: string }[]> =>
      evaluate(
        "[...document.querySelectorAll('[data-slot=history-list] [role=option]')].sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top)).map(r => ({ place: r.dataset.history, title: r.querySelector('[data-slot=history-title]').textContent }))"
      );
    const run = (name: string, args: unknown): Promise<unknown> =>
      evaluate(
        `${SESSION}.perform({ type: 'command', name: ${js(name)}, args: ${JSON.stringify(args)} })`
      );
    const docBytes = (): Promise<string> =>
      evaluate<string>(`JSON.stringify(${STORE}.getState().doc)`);
    const cartLabel = String(await nodeOf('cart', 'label'));
    const shipLabel = String(await nodeOf('ship', 'label'));
    const basket = state.rtl ? 'سلة التسوق' : 'Basket';
    const states = [await docBytes()];
    await run('moveBy', { ids: ['cart'], by: { x: 20, y: 0 } });
    states.push(await docBytes());
    await run('relabel', { id: 'cart', label: basket });
    states.push(await docBytes());
    await run('connect', { from: 'ship', to: 'cart' });
    states.push(await docBytes());
    await run('styleSelection', { ids: ['cart'], style: { fill: 'sky' } });
    states.push(await docBytes());
    await Bun.sleep(150);
    const titles = state.rtl
      ? [
          `تنسيق ${basket}`,
          `توصيل ${shipLabel} بـ${basket}`,
          `إعادة التسمية إلى ${basket}`,
          `نقل ${cartLabel}`,
          'كما فُتح',
        ]
      : [
          `Restyled ${basket}`,
          `Connected ${shipLabel} to ${basket}`,
          `Renamed ${basket}`,
          `Moved ${cartLabel}`,
          'As it was opened',
        ];
    const listed = await historyRows();
    check(
      `${tag}: the history list names each step in ${state.rtl ? 'Arabic' : 'English'}, newest first`,
      JSON.stringify(listed.map(r => r.title)) === JSON.stringify(titles) &&
        listed.map(r => r.place).join() ===
          'now,undoable,undoable,undoable,start',
      JSON.stringify(listed)
    );

    // A press on an earlier row: one change, the document repeated undo
    // gives.
    await evaluate(
      `window.__told = 0; window.__offTold = ${STORE}.subscribe(() => window.__told++)`
    );
    await click(
      await centreOf('[data-slot=history-list] [role=option]:nth-child(3)')
    );
    const told = await evaluate<number>('window.__told');
    await evaluate('window.__offTold()');
    const jumped = await docBytes();
    const backRows = await historyRows();
    const quiet = await evaluate<{ redo: string; now: string }>(`(() => {
      const c = s => getComputedStyle(document.querySelector('[data-slot=history-list] [data-history=' + s + ']')).color;
      return { redo: c('redoable'), now: c('undoable') };
    })()`);
    check(
      `${tag}: a press on an earlier row takes the diagram there in one change, the steps after it above in a quieter tone`,
      told === 1 &&
        jumped === states[2] &&
        backRows.map(r => r.place).join() ===
          'redoable,redoable,now,undoable,start' &&
        backRows[2]?.title === titles[2] &&
        quiet.redo !== quiet.now,
      `${told} notices, ${jumped === states[2]}, ${backRows.map(r => r.place).join()}, ${JSON.stringify(quiet)}`
    );

    // Forward to the newest row; then back by undo, which lands where the
    // jump did, byte for byte.
    await click(
      await centreOf('[data-slot=history-list] [data-history=redoable]')
    );
    const forward = await docBytes();
    await evaluate(`${STORE}.undo(); ${STORE}.undo()`);
    const undone = await docBytes();
    check(
      `${tag}: a press on a redoable row goes forward, and repeated undo gives what the jump gave`,
      forward === states[4] && undone === jumped,
      `${forward === states[4]} / ${undone === jumped}`
    );

    // A new edit after going back drops the rows ahead.
    await run('relabel', { id: 'ship', label: `${shipLabel}!` });
    await Bun.sleep(120);
    const fresh = await historyRows();
    check(
      `${tag}: a new edit after going back drops the redoable rows`,
      !fresh.some(r => r.place === 'redoable') &&
        fresh.length === 4 &&
        fresh[0]?.place === 'now',
      fresh.map(r => `${r.place}:${r.title}`).join(' | ')
    );

    // A run of arrow keys on the canvas is one row.
    await select('cart');
    await evaluate(`${SESSION}.focus()`);
    for (let i = 0; i < 3; i++) await press(KEYS.ArrowRight);
    await Bun.sleep(1_200);
    const nudged = await historyRows();
    const cartNow = String(await nodeOf('cart', 'label'));
    check(
      `${tag}: a run of arrow keys is one row`,
      nudged.length === fresh.length + 1 &&
        nudged[0]?.title ===
          (state.rtl ? `نقل ${cartNow}` : `Moved ${cartNow}`),
      nudged.map(r => r.title).join(' | ')
    );

    // By keys: Down moves the row reached, which the list names; Enter
    // goes to it and says so; End reaches the start.
    await settle();
    await focus('[data-slot=history-list] [role=listbox]');
    await press(KEYS.ArrowDown);
    const reached = await evaluate<{ active: string; title: string }>(`(() => {
      const l = document.querySelector('[data-slot=history-list] [role=listbox]');
      const r = document.getElementById(l.getAttribute('aria-activedescendant'));
      return { active: r?.dataset.history ?? '', title: r?.querySelector('[data-slot=history-title]').textContent ?? '' };
    })()`);
    await press(KEYS.Enter);
    await Bun.sleep(150);
    const spoken = await evaluate<string>(
      "document.querySelector('[data-slot=history-list] [role=status]').textContent"
    );
    const stood = await historyRows();
    await press(MORE_KEYS.Home);
    await press(MORE_KEYS.End);
    await press(KEYS.Enter);
    await Bun.sleep(150);
    const atStart = await evaluate<boolean>(`!${STORE}.getState().canUndo`);
    check(
      `${tag}: Down reaches a row and names it, Enter goes there and says so, End and Enter go to the start`,
      reached.active === 'undoable' &&
        spoken.includes(reached.title) &&
        stood[1]?.place === 'now' &&
        stood[1]?.title === reached.title &&
        atStart,
      `${JSON.stringify(reached)} / ${spoken} / ${atStart}`
    );

    // Past the limit, older steps are dropped and the list says so; only
    // the rows in view are in the page.
    for (let i = 0; i < 105; i++)
      await evaluate(
        `${SESSION}.perform({ type: 'command', name: 'relabel', args: { id: 'pick', label: 'p' + ${i} } })`
      );
    await Bun.sleep(200);
    const limit = await evaluate<{
      note: string;
      rows: number;
      count: number;
    }>(`({
      note: document.querySelector('[data-slot=history-dropped]')?.textContent ?? '',
      rows: document.querySelectorAll('[data-slot=history-list] [role=option]').length,
      count: ${STORE}.getState().history.undo.length,
    })`);
    const dropped = await evaluate<number>(
      `${STORE}.getState().history.dropped`
    );
    check(
      `${tag}: past the limit the list says older steps were dropped, and draws only the rows in view`,
      dropped > 0 &&
        limit.count === 100 &&
        limit.note.length > 0 &&
        (state.rtl
          ? limit.note.includes(dropped.toLocaleString('ar'))
          : limit.note.startsWith(`${dropped} older steps were dropped`)) &&
        limit.rows < 60,
      JSON.stringify({ ...limit, dropped })
    );
    await evaluate(`${STORE}.load(JSON.parse(${js(states[0] as string)}))`);
    await Bun.sleep(300);

    // The minimap: the diagram drawn, in the theme's colours.
    await settle();
    const drawn = await evaluate<{ inked: number; fill: boolean }>(`(() => {
      const c = document.querySelector('[data-slot=minimap] canvas');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const probe = document.createElement('span');
      probe.style.color = 'var(--lw-ground-sunk)';
      document.querySelector('[data-slot=minimap]').append(probe);
      const want = getComputedStyle(probe).color.match(/\\d+/g).map(Number);
      probe.remove();
      let inked = 0, fill = false;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] > 0) inked++;
        if (d[i + 3] === 255 && Math.abs(d[i] - want[0]) < 3 && Math.abs(d[i + 1] - want[1]) < 3 && Math.abs(d[i + 2] - want[2]) < 3) fill = true;
      }
      return { inked, fill };
    })()`);
    check(
      `${tag}: the minimap draws the diagram, its nodes in the theme's own colours`,
      drawn.inked > 200 && drawn.fill,
      JSON.stringify(drawn)
    );

    // A press on it moves the view there.
    const visible = () =>
      evaluate<{ x: number; y: number; w: number; h: number }>(
        `${SESSION}.viewport.visibleRect()`
      );
    const v0 = await visible();
    const map = await evaluate<{
      left: number;
      top: number;
      width: number;
      height: number;
    }>(
      "(() => { const r = document.querySelector('[data-slot=minimap-view]').getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; })()"
    );
    await click({
      x: map.left + map.width * 0.15,
      y: map.top + map.height * 0.2,
    });
    await Bun.sleep(100);
    const v1 = await visible();
    // And the arrow keys pan it.
    await focus('[data-slot=minimap-view]');
    await press(KEYS.ArrowRight);
    await Bun.sleep(100);
    const v2 = await visible();
    check(
      `${tag}: a press on the minimap moves the view there, and the arrow keys pan it`,
      Math.abs(v1.x - v0.x) + Math.abs(v1.y - v0.y) > 20 && v2.x > v1.x,
      `${JSON.stringify(v0)} > ${JSON.stringify(v1)} > ${JSON.stringify(v2)}`
    );
    check(
      `${tag}: the minimap is named for assistive technology, with its role and how to use it`,
      await evaluate<boolean>(
        "(() => { const v = document.querySelector('[data-slot=minimap-view]'); return v.getAttribute('role') === 'application' && !!v.getAttribute('aria-label') && !!v.getAttribute('aria-roledescription') && !!document.getElementById(v.getAttribute('aria-describedby'))?.textContent; })()"
      )
    );

    // Its outline follows a pan with no React render.
    // Closer in, so the view is smaller than the diagram and its outline
    // has room to move.
    await evaluate(`${SESSION}.viewport.zoomTo(1.6)`);
    await Bun.sleep(200);
    const outline0 = await evaluate<string>(
      "document.querySelector('[data-slot=minimap-frame]').style.transform"
    );
    const commits = await evaluate<number>(`new Promise(resolve => {
      const at = window.__commits;
      let n = 0;
      const step = () => {
        ${SESSION}.viewport.panBy(-4, -2);
        if (++n < 30) requestAnimationFrame(step);
        else requestAnimationFrame(() => requestAnimationFrame(() => resolve(window.__commits - at)));
      };
      requestAnimationFrame(step);
    })`);
    const outline1 = await evaluate<string>(
      "document.querySelector('[data-slot=minimap-frame]').style.transform"
    );
    check(
      `${tag}: the minimap's outline follows a pan with no React render`,
      outline0 !== outline1 && commits === 0,
      `${outline0} > ${outline1}, ${commits} commits`
    );

    // Its button hides it and shows it again.
    await click(await centreOf('[data-action=hide-minimap]'));
    const hiddenMap = await exists('[data-slot=minimap][data-open=false]');
    await click(await centreOf('[data-action=show-minimap]'));
    check(
      `${tag}: the minimap's button hides it and shows it again`,
      hiddenMap && (await exists('[data-slot=minimap][data-open=true] canvas'))
    );

    // Export: every format, with the bytes as saved.
    await evaluate(`(() => {
      window.__saved = [];
      const make = URL.createObjectURL.bind(URL);
      URL.createObjectURL = blob => { window.__saved.push({ blob }); return make(blob); };
      // The file is never written to disk: the link's name is noted
      // instead of followed.
      HTMLAnchorElement.prototype.click = function () { window.__saved.at(-1).name = this.download; };
    })()`);
    await settle();
    await click(
      await centreOf('[data-editor-region=toolbar] [data-action=export]')
    );
    await until(
      `!!document.querySelector('${DIALOG}[data-dialog=export]')`,
      3000
    );
    const exportOf = async (format: string) => {
      await click(await centreOf(`${DIALOG} [data-format=${format}]`));
      await until(
        `!document.querySelector('${DIALOG} [data-action=export-download]').disabled`,
        10_000
      );
      await click(await centreOf(`${DIALOG} [data-action=export-download]`));
      return evaluate<{
        name: string;
        type: string;
        text: string;
        size: number;
        head: number[];
      }>(`(async () => {
        const s = window.__saved.at(-1);
        const bytes = new Uint8Array(await s.blob.arrayBuffer());
        return { name: s.name, type: s.blob.type, text: s.blob.type.startsWith('image/png') ? '' : await s.blob.text(), size: bytes.length, head: [...bytes.slice(0, 4)] };
      })()`);
    };
    await typeInto(`${DIALOG} [data-slot=export-name]`, 'runbook');
    const json = await exportOf('json');
    const sameDoc = await evaluate<boolean>(
      `JSON.stringify(JSON.parse(${js(json.text)})) === JSON.stringify(${STORE}.getState().doc)`
    );
    const mermaid = await exportOf('mermaid');
    const svg = await exportOf('svg');
    const sameSvg = await evaluate<{ same: boolean; detail: string }>(`(() => {
      const scene = ${SESSION}.getScene();
      const box = new DOMParser().parseFromString(${js(svg.text)}, 'image/svg+xml');
      const items = [...box.querySelectorAll('[data-drawsmith-kind][data-drawsmith-id]')].map(e => e.dataset.drawsmithKind + ':' + e.dataset.drawsmithId).sort();
      const want = [...new Set(scene.items.filter(i => i.id !== undefined).map(i => i.kind + ':' + i.id))].sort();
      const got = [...new Set(items)];
      const vb = box.documentElement.getAttribute('viewBox');
      const v = scene.viewBox;
      const wantBox = [v.x, v.y, v.w, v.h].join(' ');
      return { same: got.join() === want.join() && vb.split(/[ ,]+/).map(Number).join(' ') === wantBox, detail: got.length + ' of ' + want.length + ', ' + vb + ' / ' + wantBox };
    })()`);
    // The surface the canvas draws nodes on, as the page has it, must be
    // the one written into the picture.
    const surface = await evaluate<string>(
      "getComputedStyle(document.querySelector('[data-slot=editor]')).getPropertyValue('--lw-ground-raised').trim().toLowerCase()"
    );
    const png = await exportOf('png');
    check(
      `${tag}: JSON exported reads back to the same document, under the name given`,
      json.name === 'runbook.json' &&
        json.type === 'application/json' &&
        sameDoc,
      `${json.name}, ${json.type}, ${sameDoc}`
    );
    check(
      `${tag}: Mermaid exported is the diagram as Mermaid`,
      mermaid.name === 'runbook.mmd' &&
        /^flowchart (LR|RL)/.test(mermaid.text) &&
        mermaid.text.includes('subgraph'),
      `${mermaid.name}: ${mermaid.text.split('\n')[0]}`
    );
    check(
      `${tag}: SVG exported is the canvas's picture, in the colours it draws with`,
      svg.name === 'runbook.svg' &&
        sameSvg.same &&
        svg.text.toLowerCase().includes(surface),
      `${svg.name}: ${sameSvg.detail}, surface ${surface}`
    );
    check(
      `${tag}: the host's PNG format is offered beside them and saves a PNG`,
      png.name === 'runbook.png' &&
        png.type === 'image/png' &&
        png.head.join() === '137,80,78,71' &&
        png.size > 2000,
      `${png.name}, ${png.type}, ${png.size} bytes`
    );
    await press(KEYS.Escape);
    await until(`!document.querySelector(${js(DIALOG)})`, 3000);
    const backToButton = await until(
      "document.activeElement?.dataset.action === 'export'",
      2000
    );

    // Of the selection.
    await select('cart', 'checkout');
    await click(
      await centreOf('[data-editor-region=toolbar] [data-action=export]')
    );
    await until(
      `!!document.querySelector('${DIALOG}[data-dialog=export]')`,
      3000
    );
    const scoped = await evaluate<string | null>(
      `document.querySelector('${DIALOG} [data-scope=selection]')?.getAttribute('data-state') ?? null`
    );
    const part = await exportOf('json');
    const partDoc = JSON.parse(part.text) as {
      nodes: { id: string }[];
      edges: { from: string; to: string }[];
    };
    check(
      `${tag}: export closes back to its button, and of a selection exports just that`,
      backToButton &&
        scoped === 'checked' &&
        partDoc.nodes
          .map(n => n.id)
          .sort()
          .join() === 'cart,checkout' &&
        partDoc.edges.length === 1,
      `${backToButton}, ${scoped}, ${partDoc.nodes.map(n => n.id)} ${partDoc.edges.length}`
    );
    await press(KEYS.Escape);
    await until(`!document.querySelector(${js(DIALOG)})`, 3000);

    // Import: Mermaid pasted, added beside as one undo step.
    await settle();
    const count0 = await docValue<number>('doc.nodes.length');
    const openImport = async () => {
      await click(
        await centreOf('[data-editor-region=toolbar] [data-action=import]')
      );
      await until(
        `!!document.querySelector('${DIALOG}[data-dialog=import]')`,
        3000
      );
    };
    const summary = () =>
      until(
        `!!document.querySelector('${DIALOG} [data-slot=import-summary]')`,
        5000
      ).then(() =>
        evaluate<string>(
          `document.querySelector('${DIALOG} [data-slot=import-summary]').textContent`
        )
      );
    await openImport();
    await focus(`${DIALOG} [data-slot=import-text]`);
    await browser.insertText('flowchart LR\n  north[North] --> south[South]\n');
    const pastedMermaid = await summary();
    await click(await centreOf(`${DIALOG} [data-action=import-beside]`));
    await until(`!document.querySelector(${js(DIALOG)})`, 10_000);
    await until(
      `${STORE}.getState().doc.nodes.length === ${count0 + 2}`,
      10_000
    );
    const beside = await docValue<boolean>(
      "['north', 'south'].every(id => doc.nodes.some(n => n.id === id))"
    );
    const besideBack = await undoSteps(`doc.nodes.length === ${count0}`);

    // JSON dropped, replacing the diagram as one undo step.
    const small = {
      version: 1,
      nodes: [
        { id: 'a', label: 'Alpha', x: 0, y: 0 },
        { id: 'b', label: 'Beta', x: 200, y: 0 },
        { id: 'c', label: 'Gamma', x: 400, y: 0 },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    };
    const drop = (text: string, name: string) =>
      evaluate(`(() => {
        const t = new DataTransfer();
        t.items.add(new File([${js(text)}], ${js(name)}, { type: 'text/plain' }));
        const at = document.querySelector('${DIALOG} [data-slot=import-text]').parentElement;
        at.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: t }));
        at.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: t }));
      })()`);
    await openImport();
    await drop(JSON.stringify(small), 'small.json');
    const droppedJson = await summary();
    await click(await centreOf(`${DIALOG} [data-action=import-replace]`));
    await until(`!document.querySelector(${js(DIALOG)})`, 10_000);
    await until(`${STORE}.getState().doc.nodes.length === 3`, 10_000);
    const replaced = await docValue<string>('doc.nodes.map(n => n.id).join()');
    const replacedBack = await undoSteps(`doc.nodes.length === ${count0}`);
    // And the other two routes: JSON pasted, Mermaid dropped.
    await openImport();
    await focus(`${DIALOG} [data-slot=import-text]`);
    await browser.insertText(JSON.stringify(small));
    const pastedJson = await summary();
    await evaluate(`(() => {
      const t = document.querySelector('${DIALOG} [data-slot=import-text]');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, '');
      t.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await Bun.sleep(80);
    await drop('sequenceDiagram\n  A->>B: hello\n', 'hello.mmd');
    const droppedMermaid = await summary();
    // Something that is not a diagram is said to be so, in ink.
    await evaluate(`(() => {
      const t = document.querySelector('${DIALOG} [data-slot=import-text]');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, '{ not json');
      t.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    const refused = await until(
      `!!document.querySelector('${DIALOG} [data-slot=field-problem]') && document.querySelector('${DIALOG} [data-action=import-beside]').disabled`,
      3000
    );
    await press(KEYS.Escape);
    await until(`!document.querySelector(${js(DIALOG)})`, 3000);
    check(
      `${tag}: Mermaid pasted is described and added beside, one undo step`,
      pastedMermaid.length > 0 && beside && besideBack === 1,
      `${pastedMermaid} / ${beside} / ${besideBack}`
    );
    check(
      `${tag}: JSON dropped is described and replaces the diagram, one undo step`,
      droppedJson.length > 0 && replaced === 'a,b,c' && replacedBack === 1,
      `${droppedJson} / ${replaced} / ${replacedBack}`
    );
    check(
      `${tag}: JSON pasted and Mermaid dropped are read too, and text that is no diagram is refused in words`,
      pastedJson.length > 0 && droppedMermaid.length > 0 && refused,
      `${pastedJson} / ${droppedMermaid} / ${refused}`
    );

    // A narrow editor: the columns open over the canvas, whole.
    await browser.setScreen({
      width: 640,
      height: 800,
      scale: 1,
      mobile: false,
    });
    await until(
      '!!document.querySelector("[data-slot=editor-frame][data-narrow]")',
      3000
    );
    await select('release');
    await click(await centreOf('[data-toggle=panels]'));
    const panel = await evaluate<{
      shown: boolean;
      fits: boolean;
      inField: boolean;
    }>(`(() => {
      const p = document.querySelector('[data-editor-region=panels]');
      return { shown: !p.hidden, fits: p.scrollWidth <= p.clientWidth + 1, inField: !!document.activeElement?.closest('[data-slot=inspector]') };
    })()`);
    await picture(`editor-${tag}-narrow-panels`);
    await press(KEYS.Escape);
    await click(await centreOf('[data-toggle=lists]'));
    const lists = await evaluate<{
      shown: boolean;
      tree: boolean;
      history: boolean;
    }>(`(() => {
      const l = document.querySelector('[data-editor-region=lists]');
      const r = s => { const e = l.querySelector(s); return !!e && e.getBoundingClientRect().height > 40; };
      return { shown: !l.hidden, tree: r('[role=tree]'), history: r('[data-slot=history-list]') };
    })()`);
    await picture(`editor-${tag}-narrow-lists`);
    await press(KEYS.Escape);
    check(
      `${tag}: in a narrow editor the inspector opens over the canvas with nothing cut off, and the lists open whole`,
      panel.shown &&
        panel.fits &&
        panel.inField &&
        lists.shown &&
        lists.tree &&
        lists.history,
      JSON.stringify({ panel, lists })
    );
    await browser.setScreen({
      width: WIDTH,
      height: HEIGHT,
      scale: 1,
      mobile: false,
    });
    await Bun.sleep(200);
    check(
      `${tag}: no console errors or warnings while driven`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }

  // Two thousand nodes.
  console.log('\n-- 2,000 nodes');
  await browser.setScreen({
    width: WIDTH,
    height: HEIGHT,
    scale: 1,
    mobile: false,
  });
  const large = await load('?sample=large', 2000, 120_000);
  check('the 2,000-node sample is drawn in the complete editor', large);
  await Bun.sleep(800);
  const total = await evaluate<{
    count: string;
    rows: number;
    height: number;
  }>(`({
    count: document.querySelector('[data-slot=element-count]').textContent,
    rows: document.querySelectorAll('${TREE} [role=treeitem]').length,
    height: document.querySelector('${TREE} > div').getBoundingClientRect().height,
  })`);
  check(
    'the element list counts every element and keeps only the rows in view in the page',
    total.rows > 10 && total.rows < 80 && total.height > 2000 * 30,
    `${total.count} elements, ${total.rows} rows in the page, ${Math.round(total.height)} px tall`
  );

  // Scrolling the list: the gap between frames, against the display's.
  const interval = await frameInterval(evaluate);
  const gaps = await evaluate<number[]>(`new Promise(resolve => {
    const tree = document.querySelector('${TREE}');
    const gaps = [];
    let last = 0, n = 0;
    const step = now => {
      if (last) gaps.push(now - last);
      last = now;
      tree.scrollTop += 180;
      if (++n < 120) requestAnimationFrame(step); else resolve(gaps);
    };
    requestAnimationFrame(step);
  })`);
  const gapP95 = percentile(gaps, 95);
  const rowsAfter = await evaluate<number>(
    `document.querySelectorAll('${TREE} [role=treeitem]').length`
  );
  console.log(
    `     scrolling the element list at 2,000 elements: p95 gap ${gapP95.toFixed(1)} ms between frames, the display's ${interval.toFixed(1)} ms; ${rowsAfter} rows in the page`
  );
  check(
    'scrolling the element list at 2,000 elements keeps pace with the display (p95 gap within two of its frames)',
    gapP95 <= interval * 2 + 1 && rowsAfter < 80,
    `p95 ${gapP95.toFixed(1)} ms, interval ${interval.toFixed(1)} ms`,
    { timing: true }
  );

  // A selection made on the canvas, as the list and the inspector take it.
  const selectCost = await evaluate<number[]>(`(async () => {
    const ids = ${STORE}.getState().doc.nodes.slice(0, 12).map(n => n.id);
    const out = [];
    for (const id of ids) {
      const t0 = performance.now();
      ${STORE}.select([id]);
      await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
      out.push(performance.now() - t0);
    }
    return out;
  })()`);
  const selectMedian = percentile(selectCost, 50);
  console.log(
    `     a selection at 2,000 elements, until the list, the inspector and the canvas have drawn it: median ${selectMedian.toFixed(1)} ms`
  );
  check(
    'a selection at 2,000 elements is shown in the list and the inspector within 100 ms',
    selectMedian < 100,
    `median ${selectMedian.toFixed(1)} ms`,
    { timing: true }
  );

  // Going to a step at 2,000 nodes: twenty moves of one node each and one
  // of two hundred, then the history list's jump back to the start and
  // forward to the newest, each one change drawn as one picture without
  // laying the diagram out again.
  const jumps = await evaluate<
    {
      store: number;
      picture: number;
      pictures: number;
      later: number;
      same: boolean;
    }[]
  >(`(async () => {
    const store = ${STORE};
    const session = ${SESSION};
    const ids = store.getState().doc.nodes.map(n => n.id);
    const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    store.load(store.getState().doc);
    await frame();
    const start = JSON.stringify(store.getState().doc);
    for (let i = 0; i < 20; i++) {
      session.perform({ type: 'command', name: 'moveBy', args: { ids: [ids[i * 97]], by: { x: 30, y: 10 } } });
      await frame();
    }
    session.perform({ type: 'command', name: 'moveBy', args: { ids: ids.slice(0, 200), by: { x: -40, y: 0 } } });
    await frame();
    await new Promise(r => setTimeout(r, 600));
    const end = JSON.stringify(store.getState().doc);
    const out = [];
    for (const to of ['start', 'end']) {
      // The session draws a change of moves alone at once, from the
      // store's own notice: one scene then, whatever the number of steps.
      // Items it carried by a transform are built again after, a frame's
      // worth at a time, which may hand out the same picture again.
      const pictures = new Set();
      const before = session.getScene();
      const off = session.subscribe(() => pictures.add(session.getScene()));
      const t0 = performance.now();
      const h = store.getState().history;
      store.goTo(to === 'start' ? null : h.redo[h.redo.length - 1].id);
      const t1 = performance.now();
      const sync = pictures.size;
      await frame();
      const t2 = performance.now();
      await new Promise(r => setTimeout(r, 400));
      off();
      pictures.delete(before);
      const doc = store.getState().doc;
      const drawn = session.getGeometry().nodes.find(b => b.id === ids[0]);
      const node = doc.nodes.find(n => n.id === ids[0]);
      out.push({ store: t1 - t0, picture: t2 - t0, pictures: sync, later: pictures.size - sync, same: JSON.stringify(doc) === (to === 'start' ? start : end) && drawn.x === node.x && drawn.y === node.y });
    }
    return out;
  })()`);
  console.log(
    `     going to a step at 2,000 nodes over 21 moves: back ${jumps[0]?.store.toFixed(1)} ms in the store, ${jumps[0]?.picture.toFixed(1)} ms to the picture; forward ${jumps[1]?.store.toFixed(1)} ms, ${jumps[1]?.picture.toFixed(1)} ms`
  );
  check(
    'going back and forward over 21 steps at 2,000 nodes is one change drawn as one picture each way, under 250 ms to the picture',
    jumps.length === 2 &&
      jumps.every(j => j.same && j.pictures === 1 && j.picture < 250),
    JSON.stringify(jumps),
    { timing: true }
  );

  // The minimap at 2,000 nodes: each redraw, and panning with it shown.
  await evaluate(`(() => {
    const draws = [];
    window.__mapDraws = draws;
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (...a) {
      if (this.canvas.closest('[data-slot=minimap]')) {
        const t0 = performance.now();
        queueMicrotask(() => draws.push(performance.now() - t0));
      }
      return clear.apply(this, a);
    };
  })()`);
  for (const theme of ['dark', 'light', 'dark', 'light']) {
    await evaluate(
      `document.documentElement.setAttribute('data-theme', '${theme}')`
    );
    await Bun.sleep(150);
  }
  const draws = await evaluate<number[]>('window.__mapDraws.slice()');
  const drawMedian = percentile(draws, 50);
  const panned = await evaluate<{
    draws: number;
    commits: number;
  }>(`new Promise(resolve => {
    const d0 = window.__mapDraws.length, c0 = window.__commits;
    let n = 0;
    const step = () => {
      ${SESSION}.viewport.panBy(n % 40 < 20 ? -6 : 6, 2);
      if (++n < 90) requestAnimationFrame(step);
      else requestAnimationFrame(() => resolve({ draws: window.__mapDraws.length - d0, commits: window.__commits - c0 }));
    };
    requestAnimationFrame(step);
  })`);
  console.log(
    `     minimap redraw at 2,000 nodes: median ${drawMedian.toFixed(2)} ms over ${draws.length}; panning 90 frames: ${panned.draws} redraws, ${panned.commits} React commits`
  );
  check(
    'a minimap redraw at 2,000 nodes takes under 8 ms',
    draws.length >= 3 && drawMedian < 8,
    `${draws.length} redraws, median ${drawMedian.toFixed(2)} ms`,
    { timing: true }
  );
  check(
    'panning at 2,000 nodes never redraws the minimap and renders nothing in React',
    panned.draws === 0 && panned.commits === 0,
    JSON.stringify(panned)
  );
  check(
    'no console errors at 2,000 nodes',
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
