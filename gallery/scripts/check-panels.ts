// Builds the gallery, serves it, and drives the complete editor on its
// editor page in headless Chrome: what fills the shell's slots. In each of
// the four states (Galley and Lampblack, English and Arabic), with a node
// selected so the inspector is full: no console errors, axe clean,
// contrast, a ring in the hand on every tab stop, and F6 reaching the
// filled columns; then, in English and in Arabic, the inspector changing a
// label, a shape, a colour (a pigment, a drag and a run of keys in the
// picker, a hex typed, the default), a size by typing and by arrow keys and
// an opacity by its slider's pointer and keys and by its number, a shadow
// by pointer and by keys drawn by copies of the outline and None taking it out,
// each with its number of undo steps, mixed values across two different nodes
// never written back, an unusable link said to be so, an input method's
// Enter not committing, and with nothing selected the direction and the
// grid's style and size; the element list selecting both ways,
// several at once, renaming, hiding and locking, reordering by key and by
// drag, and opening and closing a frame; the history list by name in
// both languages, going to a step in one change, redo rows, a new edit
// dropping them, arrow-key runs as one row, its keys and the dropped
// steps' note; the minimap
// showing the diagram in the theme's colours, moving the view by press and
// by key, its outline following a pan with no React render, and hiding;
// export of each format with the bytes checked (JSON reads back to the
// same document, Mermaid to the same diagram, SVG is the canvas's
// picture, PNG is a PNG), of the
// selection too; import of Mermaid and JSON pasted and dropped, and of a
// compressed draw.io file and a PlantUML file dropped, each one
// undo step; and the columns in a narrow editor. Then the 2,000-node
// sample: the element list's rows in the page and its frames while
// scrolling, a selection's cost, a letter typed into its find field,
// going to a step over many moves, and the
// minimap's redraw and panning. Backdrops, in English and Arabic: the
// context menu's two rows by pointer and by key, the element list's
// section of what is behind the lines with rows dragged into and out of
// it, the minimap drawing them first, axe, and read-only turning it off.
// A kanban board read from Mermaid in the element list, its cards listed
// in column order, with Select all taking the board, no position and size
// in the inspector for a card or a column, a card moved up its column by
// key in the list and the board written back in that order, and a mind
// map line's inspector with no Ends
// section and no arrowheads, in English and Arabic. The inspector's Stack
// row making a plain frame stack down in its drawn order, a drag to
// another turn, Across, the gap, None leaving everything where it is
// drawn and undo all the way back, and no row for a mind map's frame, in
// English and Arabic. A sequence message's label and kind in the
// inspector, the kind changed by a button, in English and Arabic.
// Fit to contents on a frame resized by a handle, in
// English and Arabic. The rows of a table and a class in the inspector by
// keys only and by a finger, each change named in the history list as
// the built-in command it ran, in English and Arabic.
// Pictures of the four states go to the folder given with --pictures.
//
//   bun scripts/check-panels.ts                      (from gallery)
//   bun scripts/check-panels.ts --pictures /some/folder
//   bun scripts/check-panels.ts --engine webkit
//
// run-checks: alone (it holds frame times)

import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { axeViolations, describeViolation } from '@drawsmith/checks/axe';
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
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import {
  buildExample,
  needOf,
  WAIT_MS,
  waitInPage,
} from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';
import { cpuTimes } from '@drawsmith/checks/machine';
import {
  contrastProblems,
  focus as focusIn,
  js,
  KEYS,
  KNOWN_IN_WEBKIT,
  press as pressIn,
  regionOfFocus as regionIn,
  ringOfFocused,
  TAB_WALK,
} from '@drawsmith/checks/page-checks';
import {
  frameInterval,
  percentile,
  whyStarved,
} from '@drawsmith/checks/timing';
import type { DiagramDoc } from '@drawsmith/core';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { toMermaid } from '@drawsmith/core/mermaid/write';
import { DEFAULT_LABELS, stepLabel } from '@drawsmith/react/edit';
import { EDITOR_AR } from '@drawsmith/registry/src/components/editor/engine-labels-ar.ts';
import { EDITOR_LABELS } from '@drawsmith/registry/src/components/editor/labels.tsx';
import { EDITOR_LABELS_AR } from '@drawsmith/registry/src/components/editor/labels-ar.ts';
import {
  PIGMENT_NAMES,
  PIGMENT_NAMES_AR,
} from '@drawsmith/registry/src/components/swatch-picker.tsx';

const HERE = join(import.meta.dir, '..');
const WIDTH = 1440;
const HEIGHT = 900;
const MORE_KEYS = {
  F2: { key: 'F2', code: 'F2', keyCode: 113 },
  F6: { key: 'F6', code: 'F6', keyCode: 117 },
  Home: { key: 'Home', code: 'Home', keyCode: 36 },
  End: { key: 'End', code: 'End', keyCode: 35 },
} satisfies Record<string, Key>;
const BACKSPACE: Key = { key: 'Backspace', code: 'Backspace', keyCode: 8 };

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
const need = needOf(until);
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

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
/** What floats over the editor: menus, dialogs and popovers. */
const FLOATING_ALL =
  '[data-slot=context-menu-content], [data-slot=dialog-content], [data-slot=popover-content], [data-slot=dropdown-menu-content], [data-slot=select-content]';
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

/** What Mermaid holds of a document, in a form two documents compare in:
 *  nodes with their label, shape and frame; frames with their title and
 *  parent; edges with their ends and label; and the direction. */
function diagramOf(doc: DiagramDoc): unknown {
  return {
    direction: doc.direction ?? 'TB',
    nodes: doc.nodes.map(n => [
      n.id,
      n.label ?? '',
      n.shape ?? 'rect',
      n.group ?? '',
    ]),
    groups: (doc.groups ?? []).map(g => [g.id, g.label ?? '', g.group ?? '']),
    edges: doc.edges.map(e => [e.id, e.from, e.to, e.label ?? '']),
  };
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

const regionOfFocus = (): Promise<string> => regionIn(browser);

const STATES = [
  { name: 'light', query: '', rtl: false },
  { name: 'dark', query: '?theme=dark', rtl: false },
  { name: 'ar', query: '?lang=ar', rtl: true },
  { name: 'dark-ar', query: '?theme=dark&lang=ar', rtl: true },
];

const WORDS = {
  en: {
    mixed: EDITOR_LABELS.mixed,
    madder: PIGMENT_NAMES.rose,
    byDefault: EDITOR_LABELS.byDefault,
    labelFill: EDITOR_LABELS.labelFill,
    noGradient: EDITOR_LABELS.noGradient,
    lineJumps: EDITOR_LABELS.lineJumps,
    arc: EDITOR_LABELS.jumpStyles.arc,
  },
  ar: {
    mixed: EDITOR_LABELS_AR.mixed,
    madder: PIGMENT_NAMES_AR.rose,
    byDefault: EDITOR_LABELS_AR.byDefault,
    labelFill: EDITOR_LABELS_AR.labelFill,
    noGradient: EDITOR_LABELS_AR.noGradient,
    lineJumps: EDITOR_LABELS_AR.lineJumps,
    arc: EDITOR_LABELS_AR.jumpStyles.arc,
  },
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

    const violations = (await axeViolations(browser)).map(describeViolation);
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

    // The colour fields: each a row that opens a popover by pointer and
    // by key, focus going back to it on close; a pigment chosen, named
    // and one undo step; a drag in the picker's area one undo step with a
    // hex on the node that the canvas draws; a run of arrow keys one
    // step, mirrored in Arabic; a hex typed; the document's own colours
    // offered; back to the default; axe, contrast and a ring on every
    // stop with the popover open.
    const COLOUR_POPOVER = '[data-slot=popover-content][data-colour-field]';
    const trigger = (name: string) =>
      `${field(name)} [data-slot=colour-trigger]`;
    const focusOnTrigger = (name: string) =>
      evaluate<boolean>(
        `document.activeElement === document.querySelector(${js(trigger(name))})`
      );
    const closePopover = async () => {
      await press(KEYS.Escape);
      await need(`!document.querySelector(${js(COLOUR_POPOVER)})`, 3000);
      await Bun.sleep(80);
    };
    await click(await centreOf(trigger('color')));
    await need(`!!document.querySelector(${js(COLOUR_POPOVER)})`, 3000);
    const byPointer =
      (await evaluate<boolean>(
        `!!document.activeElement?.closest(${js(COLOUR_POPOVER)})`
      )) &&
      (await evaluate<string>(
        `document.querySelector(${js(COLOUR_POPOVER)}).dataset.colourField`
      )) === 'color';
    await closePopover();
    const backAfterPointer = await focusOnTrigger('color');
    await focus(trigger('fill'));
    await press(KEYS.Enter);
    await need(`!!document.querySelector(${js(COLOUR_POPOVER)})`, 3000);
    const openedByKey = await evaluate<string>(
      `document.activeElement?.closest(${js(COLOUR_POPOVER)}) ? document.activeElement.dataset.colour : ''`
    );
    await closePopover();
    const backAfterKey = await focusOnTrigger('fill');
    check(
      `${tag}: a colour field opens its popover by pointer and by Enter, with focus inside on the colour in force, and Escape gives focus back to it`,
      byPointer &&
        backAfterPointer &&
        openedByKey === 'default' &&
        backAfterKey,
      JSON.stringify({
        byPointer,
        backAfterPointer,
        openedByKey,
        backAfterKey,
      })
    );

    // A pigment from the swatches, named by its pigment, one undo step.
    await click(await centreOf(trigger('color')));
    await need(`!!document.querySelector(${js(COLOUR_POPOVER)})`, 3000);
    await click(await centreOf(`${COLOUR_POPOVER} [data-colour=rose]`));
    const colour = await nodeOf('cart', 'style?.color');
    const checkedRose = await exists(
      `${COLOUR_POPOVER} [data-colour=rose][data-state=checked]`
    );
    await closePopover();
    const named = await evaluate<string>(
      `document.querySelector(${js(`${field('color')} [data-slot=colour-name]`)}).textContent`
    );
    check(
      `${tag}: a pigment is set, shown chosen and named, and taken back in one undo step`,
      colour === 'rose' &&
        checkedRose &&
        named === w.madder &&
        (await undoSteps(
          `doc.nodes.find(n => n.id === 'cart').style?.color === undefined`
        )) === 1,
      `${colour}, ${checkedRose}, ${named}`
    );

    // What the picker says while the element has no colour of its own:
    // an empty hex field with a placeholder, the sliders' words, and
    // whether the thumbs are drawn.
    const unsetPicker = () =>
      evaluate<{
        hex: string;
        placeholder: string;
        areaText: string;
        hueText: string;
        thumbs: boolean;
        swatch: string;
      }>(`(() => {
        const p = document.querySelector(${js(COLOUR_POPOVER)});
        const hex = p.querySelector('[data-slot=colour-hex]');
        const thumb = p.querySelector('[data-slot=colour-area-thumb]');
        const checked = p.querySelector('[data-slot=colour-swatch][data-state=checked]');
        const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        let swatch = '';
        if (checked) {
          c.fillStyle = getComputedStyle(checked).backgroundColor;
          c.fillRect(0, 0, 1, 1);
          swatch = '#' + [...c.getImageData(0, 0, 1, 1).data.slice(0, 3)].map(v => v.toString(16).padStart(2, '0')).join('');
        }
        return {
          hex: hex.value,
          placeholder: hex.placeholder,
          areaText: p.querySelector('[data-slot=colour-area]').getAttribute('aria-valuetext'),
          hueText: p.querySelector('[data-slot=colour-hue]').getAttribute('aria-valuetext'),
          thumbs: !!thumb && !thumb.hidden && thumb.getBoundingClientRect().width > 0,
          swatch,
        };
      })()`);

    // The default and a pigment state no colour of their own: the hex
    // field is empty, the default's thumbs are not drawn, and a pigment
    // starts from its colour as drawn, its hex only the placeholder.
    await click(await centreOf(trigger('fill')));
    await need(`!!document.querySelector(${js(COLOUR_POPOVER)})`, 3000);
    const byDefault = await unsetPicker();
    await picture(`colour-unset-default-${tag}`);
    await closePopover();
    await click(await centreOf(trigger('color')));
    await need(`!!document.querySelector(${js(COLOUR_POPOVER)})`, 3000);
    await click(await centreOf(`${COLOUR_POPOVER} [data-colour=rose]`));
    await Bun.sleep(120);
    const byPigment = await unsetPicker();
    await picture(`colour-unset-pigment-${tag}`);
    await closePopover();
    await evaluate(`${STORE}.undo()`);
    check(
      `${tag}: with the default the picker sets out no colour (empty hex saying ${w.byDefault}, no thumbs, the sliders saying so), and with a pigment it starts from the pigment as drawn with only its hex as the placeholder`,
      byDefault.hex === '' &&
        byDefault.placeholder === w.byDefault &&
        byDefault.areaText === w.byDefault &&
        byDefault.hueText === w.byDefault &&
        !byDefault.thumbs &&
        byPigment.hex === '' &&
        /^#[0-9a-f]{6}$/.test(byPigment.placeholder) &&
        byPigment.placeholder === byPigment.swatch &&
        byPigment.areaText === w.madder &&
        byPigment.thumbs,
      JSON.stringify({ byDefault, byPigment })
    );

    // A drag across the area: one undo step, a hex on the node, drawn.
    await click(await centreOf(trigger('fill')));
    await need(`!!document.querySelector(${js(COLOUR_POPOVER)})`, 3000);
    const area = await evaluate<{ x: number; y: number; w: number; h: number }>(
      `(() => { const r = document.querySelector(${js(`${COLOUR_POPOVER} [data-slot=colour-area]`)}).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`
    );
    const version0 = await evaluate<number>(`${STORE}.getState().version`);
    await drag(
      { x: area.x + area.w * 0.15, y: area.y + area.h * 0.1 },
      { x: area.x + area.w * 0.7, y: area.y + area.h * 0.35 }
    );
    const dragged = await nodeOf('cart', 'style?.fill');
    const changesMade = await evaluate<number>(
      `${STORE}.getState().history.undo.length`
    );
    const drawnFill = await until(
      `[...document.querySelectorAll(${js(`${NODES}[data-drawsmith-id="cart"] [fill]`)})].some(e => e.getAttribute('fill').toLowerCase() === ${js(String(dragged))})`,
      3000
    );
    const shownHex = await evaluate<string>(
      `document.querySelector(${js(`${COLOUR_POPOVER} [data-slot=colour-hex]`)}).value`
    );
    const draggedSteps = await undoSteps(
      `doc.nodes.find(n => n.id === 'cart').style?.fill === undefined`
    );
    check(
      `${tag}: a drag across the picker's area sets a hex fill the canvas draws, shown in the hex field, and is one undo step`,
      typeof dragged === 'string' &&
        /^#[0-9a-f]{6}$/.test(dragged) &&
        drawnFill &&
        shownHex === dragged &&
        draggedSteps === 1 &&
        (await evaluate<number>(`${STORE}.getState().version`)) > version0,
      JSON.stringify({
        dragged,
        drawnFill,
        shownHex,
        draggedSteps,
        changesMade,
      })
    );

    // A run of arrow keys on the area: one undo step, and the key
    // towards the end of the line adds saturation.
    await focus(`${COLOUR_POPOVER} [data-slot=colour-area]`);
    const sat0 = await evaluate<number>(
      "Number(document.activeElement.getAttribute('aria-valuenow'))"
    );
    const towardsEnd = state.rtl ? KEYS.ArrowLeft : KEYS.ArrowRight;
    for (let i = 0; i < 5; i++) await press(towardsEnd, SHIFT);
    for (let i = 0; i < 3; i++) await press(KEYS.ArrowDown);
    await Bun.sleep(120);
    const sat1 = await evaluate<number>(
      "Number(document.activeElement.getAttribute('aria-valuenow'))"
    );
    const stepped = await nodeOf('cart', 'style?.fill');
    const keySteps = await undoSteps(
      `doc.nodes.find(n => n.id === 'cart').style?.fill === undefined`
    );
    check(
      `${tag}: a run of arrow keys on the area is one undo step, and ${towardsEnd.key} adds saturation`,
      sat1 > sat0 &&
        typeof stepped === 'string' &&
        stepped.startsWith('#') &&
        keySteps === 1,
      JSON.stringify({ sat0, sat1, stepped, keySteps })
    );

    // A hex typed, set on Enter; the document's colours offered after.
    await typeInto(`${COLOUR_POPOVER} [data-slot=colour-hex]`, '#2F6F8F');
    await press(KEYS.Enter);
    await Bun.sleep(150);
    const typedFill = await nodeOf('cart', 'style?.fill');
    const offered = await until(
      `!!document.querySelector(${js(`${COLOUR_POPOVER} [data-slot=colour-used] [data-colour="#2f6f8f"][data-state=checked]`)})`,
      3000
    );
    const nameNow = await evaluate<string>(
      `document.querySelector(${js(`${field('fill')} [data-slot=colour-name]`)}).textContent`
    );
    check(
      `${tag}: a hex typed is set on Enter, named by its hex, and offered among the document's colours`,
      typedFill === '#2f6f8f' && offered && nameNow === '#2f6f8f',
      JSON.stringify({ typedFill, offered, nameNow })
    );

    // With the popover open: axe, contrast, and a ring on every stop.
    await picture(`colour-${tag}`);
    const openViolations = (await axeViolations(browser)).map(
      describeViolation
    );
    const openContrast = await contrastProblems(browser);
    // Focus given by a script shows no ring in WebKit, so the walk starts
    // from the keys: on to the next stop and back.
    await focus(`${COLOUR_POPOVER} [data-colour=default]`);
    await press(KEYS.Tab, TAB_WALK[ENGINE]);
    await press(KEYS.Tab, TAB_WALK[ENGINE] | SHIFT);
    const openRings: string[] = [];
    const openSeen = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const at = await evaluate<string>(
        `(() => { const e = document.activeElement; return e?.closest(${js(COLOUR_POPOVER)}) ? (e.dataset.slot || e.tagName) + (e.dataset.colour || '') : ''; })()`
      );
      if (!at || openSeen.has(at)) break;
      openSeen.add(at);
      const ring = await ringOfFocused(browser);
      if (!ring.ok) openRings.push(`${ring.name} (${ring.why})`);
      await press(KEYS.Tab, TAB_WALK[ENGINE]);
    }
    check(
      `${tag}: with a colour popover open, axe finds nothing, contrast holds, and its ${openSeen.size} stops each have a ring in the hand`,
      openViolations.length === 0 &&
        openContrast.length === 0 &&
        openSeen.size >= 4 &&
        openRings.length === 0,
      `${openViolations.join('; ')} ${openContrast.slice(0, 4).join('; ')} ${[...openSeen].join(',')} ${openRings.join('; ')}`
    );

    // Back to the theme's colour.
    await click(await centreOf(`${COLOUR_POPOVER} [data-colour=default]`));
    const cleared = await nodeOf('cart', 'style?.fill');
    await closePopover();
    check(
      `${tag}: the default swatch gives the fill back to the theme`,
      cleared === undefined &&
        (await evaluate<string>(
          `document.querySelector(${js(`${field('fill')} [data-slot=colour-name]`)}).textContent`
        )) === w.byDefault,
      String(cleared)
    );
    await evaluate(`${STORE}.undo()`);
    await evaluate(`${STORE}.undo()`);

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

    // The Angle field: a typed angle turns the node, a run of arrow keys is
    // one undo step, the quarter turn buttons turn it from where it is, and
    // the reset takes the field out of the document.
    {
      const L = state.rtl ? EDITOR_LABELS_AR : EDITOR_LABELS;
      const ANGLE = `${field('angle')} input`;
      const angleOf = (): Promise<number | undefined> =>
        nodeOf('cart', 'angle') as Promise<number | undefined>;
      const turnDrawn = (): Promise<string | null> =>
        evaluate<string | null>(`(() => {
          const g = document.querySelector(${js(`${NODES}[data-drawsmith-id="cart"]`)});
          const inner = g && [...g.querySelectorAll('g')].find(e => (e.getAttribute('transform') || '').startsWith('rotate('));
          return inner ? inner.getAttribute('transform').split(' ')[0] : null;
        })()`);
      const shownAngle = () =>
        evaluate<{
          value: string;
          sign: string;
          reset: boolean;
          name: string;
        }>(`(() => {
          const f = document.querySelector(${js(field('angle'))});
          return {
            value: f.querySelector('input').value,
            sign: f.textContent.includes(${js(L.degree)}) ? 'yes' : 'no',
            reset: !!f.querySelector('[data-action=reset-angle]'),
            name: f.querySelector('input').getAttribute('aria-label') || f.querySelector('label')?.textContent || '',
          };
        })()`);
      await select('cart');
      const upright = await shownAngle();
      await typeInto(ANGLE, '30');
      await press(KEYS.Enter);
      await Bun.sleep(200);
      const typedAngle = await angleOf();
      const typedTurn = await turnDrawn();
      const typedShown = await shownAngle();
      await picture(`angle-${tag}`);
      check(
        `${tag}: the Angle field reads 0 with a degree sign and no reset for an upright node, and a typed angle turns the node on the canvas`,
        upright.value === '0' &&
          upright.sign === 'yes' &&
          !upright.reset &&
          typedAngle === 30 &&
          typedTurn === 'rotate(30' &&
          typedShown.value === '30' &&
          typedShown.reset,
        JSON.stringify({ upright, typedAngle, typedTurn, typedShown })
      );
      for (let i = 0; i < 5; i++) await press(KEYS.ArrowUp);
      await Bun.sleep(150);
      const steppedAngle = await angleOf();
      const runBack = await undoSteps(
        `doc.nodes.find(n => n.id === 'cart').angle === 30`
      );
      check(
        `${tag}: five arrow keys turn the node five degrees, one undo step`,
        steppedAngle === 35 && runBack === 1,
        `${steppedAngle}, back in ${runBack}`
      );
      await click(await centreOf(`${field('angle')} [data-action=turn-right]`));
      await Bun.sleep(150);
      const right = await angleOf();
      await click(await centreOf(`${field('angle')} [data-action=turn-left]`));
      await Bun.sleep(150);
      await click(await centreOf(`${field('angle')} [data-action=turn-left]`));
      await Bun.sleep(150);
      const left = await angleOf();
      const names = await evaluate<string[]>(
        `[...document.querySelectorAll(${js(`${field('angle')} button`)})].map(b => b.getAttribute('aria-label'))`
      );
      check(
        `${tag}: the quarter turn buttons turn a quarter from the node's own angle, each one undo step, named in ${state.rtl ? 'Arabic' : 'English'}`,
        right === 120 &&
          left === 300 &&
          names.join('|') ===
            [
              L.turnLeft,
              L.turnRight,
              L.flipAcross,
              L.flipDown,
              L.resetAngle,
            ].join('|'),
        `${right}, ${left}, ${names.join('|')}`
      );
      await click(
        await centreOf(`${field('angle')} [data-action=reset-angle]`)
      );
      await Bun.sleep(150);
      const reset = await docValue<boolean>(
        `'angle' in doc.nodes.find(n => n.id === 'cart')`
      );
      const resetShown = await shownAngle();
      const resetDrawn = await turnDrawn();
      await evaluate(`${STORE}.undo()`);
      await Bun.sleep(150);
      const undone = await angleOf();
      check(
        `${tag}: the reset takes the angle out of the document and draws the node upright, and undo turns it back`,
        !reset &&
          resetShown.value === '0' &&
          !resetShown.reset &&
          resetDrawn === null &&
          undone === 300,
        JSON.stringify({ reset, resetShown, resetDrawn, undone })
      );
      const clean = await undoSteps(
        `!('angle' in doc.nodes.find(n => n.id === 'cart'))`
      );
      check(
        `${tag}: undo takes every turn back to the upright node`,
        clean === 4,
        `${clean} steps`
      );
      // The field goes round: down from 0 is 359, and up again is 0, which
      // takes the angle out of the document.
      await click(await centreOf(ANGLE));
      await press(KEYS.ArrowDown);
      await Bun.sleep(150);
      const below = await angleOf();
      await press(KEYS.ArrowUp);
      await Bun.sleep(150);
      const round = await angleOf();
      check(
        `${tag}: the Angle field goes round past 0 and 359 by the arrow keys`,
        below === 359 && round === undefined,
        `${below}, then ${round}`
      );
      // Of several nodes where one may not turn, the field turns the one
      // that may, and one quiet line says how many cannot.
      await evaluate(
        `${STORE}.apply([{ op: 'update', id: 'paid', set: { locked: true } }], { source: 'user' })`
      );
      await select('cart', 'paid');
      await until(
        `!!document.querySelector(${js(field('angle-refused'))})`,
        3000
      );
      const some = await evaluate<{ input: boolean; line: string }>(`(() => {
        const f = document.querySelector(${js(field('angle'))});
        const r = document.querySelector(${js(field('angle-refused'))});
        return { input: !!f?.querySelector('input'), line: r?.textContent ?? '' };
      })()`);
      await typeInto(ANGLE, '45');
      await press(KEYS.Enter);
      await Bun.sleep(200);
      const cartTurned = await angleOf();
      const paidTurned = await nodeOf('paid', 'angle');
      await picture(`angle-some-${tag}`);
      check(
        `${tag}: of a selection where one node is locked, the field turns the other and one line says one cannot be turned`,
        some.input &&
          some.line === L.cannotTurnSome(1) &&
          cartTurned === 45 &&
          paidTurned === undefined,
        JSON.stringify({ some, cartTurned, paidTurned })
      );
      await evaluate(`${STORE}.undo()`);
      await evaluate(`${STORE}.undo()`);
      await Bun.sleep(150);
      await select('cart');
    }

    // How opaque the node is drawn: the slider dragged and fadedByKeys by its
    // keys, each run one undo step, the number typed, the canvas following,
    // and 100 leaving nothing in the document.
    const THUMB = `${field('opacity')} [role=slider]`;
    const PERCENT = `${field('opacity')} input`;
    const opacityOf = (): Promise<number | undefined> =>
      nodeOf('cart', 'style?.opacity') as Promise<number | undefined>;
    const fadedIs = (value: string): string =>
      `doc.nodes.find(n => n.id === 'cart').style?.opacity === ${value}`;
    /** The slider as the page shows it, with the node as the canvas draws
     *  it. */
    const opacityShown = (): Promise<{
      now: string | null;
      text: string | null;
      name: string | null;
      number: string;
      drawn: string | null;
    }> =>
      evaluate(`(() => {
        const thumb = document.querySelector(${js(THUMB)});
        return {
          now: thumb.getAttribute('aria-valuenow'),
          text: thumb.getAttribute('aria-valuetext'),
          name: thumb.getAttribute('aria-label'),
          number: document.querySelector(${js(PERCENT)}).value,
          drawn: document.querySelector(${js(`${NODES}[data-drawsmith-id="cart"]`)}).getAttribute('opacity'),
        };
      })()`);
    /** Drags the thumb to `share` of the way along the track. */
    const slideTo = async (share: number): Promise<void> => {
      const track = await evaluate<{ left: number; width: number; y: number }>(
        `(() => { const r = document.querySelector(${js(`${field('opacity')} [data-slot=slider]`)}).getBoundingClientRect(); return { left: r.left, width: r.width, y: r.top + r.height / 2 }; })()`
      );
      await drag(await centreOf(THUMB), {
        x: track.left + track.width * (state.rtl ? 1 - share : share),
        y: track.y,
      });
    };
    await select('cart');
    const unfaded = await opacityShown();
    await slideTo(0.4);
    const slid = await opacityOf();
    const slidShown = await opacityShown();
    await picture(`opacity-${tag}`);
    const slidPercent = Math.round((slid ?? 1) * 100);
    const slidBack = await undoSteps(fadedIs('undefined'));
    check(
      `${tag}: the opacity slider reads 100% for a node that says nothing, a drag fades the node on the canvas to the whole percent it shows, and the drag is one undo step`,
      unfaded.now === '100' &&
        unfaded.text === '100%' &&
        unfaded.number === '100' &&
        unfaded.drawn === null &&
        unfaded.name ===
          (state.rtl ? EDITOR_LABELS_AR : EDITOR_LABELS).opacity &&
        slid !== undefined &&
        slidPercent > 25 &&
        slidPercent < 55 &&
        slid === slidPercent / 100 &&
        slidShown.now === String(slidPercent) &&
        slidShown.text === `${slidPercent}%` &&
        slidShown.number === String(slidPercent) &&
        Number(slidShown.drawn) === slid &&
        slidBack === 1,
      JSON.stringify({ unfaded, slid, slidShown, slidBack })
    );
    await slideTo(0.4);
    const fadedFrom = Math.round(((await opacityOf()) ?? 1) * 100);
    await focus(THUMB);
    for (let i = 0; i < 3; i++) await press(KEYS.ArrowUp);
    await Bun.sleep(120);
    const fadedByKeys = await opacityOf();
    const keysBack = await undoSteps(fadedIs(String(fadedFrom / 100)));
    await focus(THUMB);
    await press(MORE_KEYS.End);
    await Bun.sleep(120);
    const atEnd = await nodeOf('cart', 'style');
    const atEndShown = await opacityShown();
    check(
      `${tag}: three arrow keys on the slider add three percent as one undo step, and End at 100 takes the field out of the document`,
      fadedByKeys === (fadedFrom + 3) / 100 &&
        keysBack === 1 &&
        !('opacity' in ((atEnd as object | undefined) ?? {})) &&
        atEndShown.now === '100' &&
        atEndShown.drawn === null,
      JSON.stringify({ fadedFrom, fadedByKeys, keysBack, atEnd, atEndShown })
    );
    await evaluate(`${STORE}.undo()`);
    await evaluate(`${STORE}.undo()`);
    await Bun.sleep(80);
    const cleanAgain = (await opacityOf()) === undefined;
    await typeInto(PERCENT, '25');
    await press(KEYS.Enter);
    await Bun.sleep(120);
    const typedOpacity = await opacityOf();
    const typedShown = await opacityShown();
    await select('cart', 'paid');
    const differing = await evaluate<{
      mixed: boolean;
      text: string | null;
      placeholder: string;
      number: string;
    }>(`(() => {
      const at = document.querySelector(${js(field('opacity'))});
      const input = document.querySelector(${js(PERCENT)});
      return {
        mixed: at.hasAttribute('data-mixed'),
        text: document.querySelector(${js(THUMB)}).getAttribute('aria-valuetext'),
        placeholder: input.placeholder,
        number: input.value,
      };
    })()`);
    await select('cart');
    await typeInto(PERCENT, '100');
    await press(KEYS.Enter);
    await Bun.sleep(120);
    const typedFull = await nodeOf('cart', 'style');
    check(
      `${tag}: a percent typed beside the slider is set as a fraction and drawn, two nodes that differ read ${w.mixed}, and 100 typed takes the field out again`,
      cleanAgain &&
        typedOpacity === 0.25 &&
        typedShown.now === '25' &&
        typedShown.drawn === '0.25' &&
        differing.mixed &&
        differing.text === w.mixed &&
        differing.placeholder === w.mixed &&
        differing.number === '' &&
        !('opacity' in ((typedFull as object | undefined) ?? {})),
      JSON.stringify({
        cleanAgain,
        typedOpacity,
        typedShown,
        differing,
        typedFull,
      })
    );
    await evaluate(`${STORE}.undo()`);
    await evaluate(`${STORE}.undo()`);
    await Bun.sleep(80);

    // The shadow the node casts: None for a node that names none, a shadow
    // chosen from the list by pointer and by keys, each one undo step, the
    // canvas drawing it by copies of the node's outline in its group, and None
    // taking the field out of the document. A frame is offered one and a
    // line selected alone is not.
    {
      const L = state.rtl ? EDITOR_LABELS_AR : EDITOR_LABELS;
      const TRIGGER = `${field('shadow')} button`;
      const shadowOf = (): Promise<string | undefined> =>
        nodeOf('cart', 'style?.shadow') as Promise<string | undefined>;
      const castIs = (value: string): string =>
        `doc.nodes.find(n => n.id === 'cart').style?.shadow === ${value}`;
      /** The row as the page shows it, with the node as the canvas draws
       *  it: its shadow's name, and whether its copies are drawn first in
       *  its group. */
      const shadowShown = (): Promise<{
        row: string | null;
        drawn: string | null;
        copies: boolean;
      }> =>
        evaluate(`(() => {
          const row = document.querySelector(${js(TRIGGER)});
          const g = document.querySelector(${js(`${NODES}[data-drawsmith-id="cart"]`)});
          const copies = g?.firstElementChild;
          return {
            row: row ? row.textContent.trim() : null,
            drawn: g?.getAttribute('data-drawsmith-shadow') ?? null,
            copies: !!copies && copies.getAttribute('data-drawsmith-shadow-copies') === g.getAttribute('data-drawsmith-shadow') && copies.querySelectorAll('path').length >= 3,
          };
        })()`);
      /** Opens the list by pointer and picks the item that reads `text`. */
      const pick = async (text: string): Promise<string[]> => {
        await click(await centreOf(TRIGGER));
        await need("!!document.querySelector('[data-slot=select-item]')", 3000);
        const items = await evaluate<string[]>(
          "[...document.querySelectorAll('[data-slot=select-item]')].map(i => i.textContent.trim())"
        );
        await click(
          await evaluate<Point>(`(() => {
            const item = [...document.querySelectorAll('[data-slot=select-item]')].find(i => i.textContent.trim() === ${js(text)});
            const r = item.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
          })()`)
        );
        await Bun.sleep(200);
        return items;
      };
      await select('cart');
      const plain = await shadowShown();
      const offered = await pick(L.shadows.high);
      const high = await shadowOf();
      const highShown = await shadowShown();
      await picture(`shadow-${tag}`);
      const highBack = await undoSteps(castIs('undefined'));
      check(
        `${tag}: the shadow row reads ${L.noShadow} for a node that names none, offers the theme's shadows, and one picked by pointer is drawn by copies of the node's outline as one undo step`,
        plain.row === L.noShadow &&
          plain.drawn === null &&
          JSON.stringify(offered) ===
            JSON.stringify([L.noShadow, L.shadows.low, L.shadows.high]) &&
          high === 'high' &&
          highShown.row === L.shadows.high &&
          highShown.drawn === 'high' &&
          highShown.copies &&
          highBack === 1,
        JSON.stringify({ plain, offered, high, highShown, highBack })
      );
      await select('cart');
      await focus(TRIGGER);
      await press(KEYS.ArrowDown);
      await need("!!document.querySelector('[data-slot=select-item]')", 3000);
      await Bun.sleep(150);
      await press(KEYS.ArrowDown);
      await Bun.sleep(80);
      await press(KEYS.Enter);
      await Bun.sleep(200);
      const byKeys = await shadowOf();
      const byKeysShown = await shadowShown();
      await pick(L.noShadow);
      const cleared = await nodeOf('cart', 'style');
      const clearedShown = await shadowShown();
      await evaluate(`${STORE}.undo()`);
      await Bun.sleep(150);
      const restored = await shadowOf();
      const restoredShown = await shadowShown();
      const keysBack = await undoSteps(castIs('undefined'));
      check(
        `${tag}: a shadow chosen by keys is set and drawn, None takes the field out of the document and the drawing, and undo brings it back, each one step`,
        byKeys === 'low' &&
          byKeysShown.drawn === 'low' &&
          byKeysShown.copies &&
          !('shadow' in ((cleared as object | undefined) ?? {})) &&
          clearedShown.row === L.noShadow &&
          clearedShown.drawn === null &&
          restored === 'low' &&
          restoredShown.drawn === 'low' &&
          restoredShown.copies &&
          keysBack === 1,
        JSON.stringify({
          byKeys,
          byKeysShown,
          cleared,
          clearedShown,
          restored,
          restoredShown,
          keysBack,
        })
      );
      await select('storefront');
      const onFrame = await exists(field('shadow'));
      const line = await docValue<string>(
        "doc.edges.find(e => e.from === 'cart' && e.to === 'checkout').id"
      );
      await select(line);
      const onLine = await exists(field('shadow'));
      const lineSelected = await exists(field('opacity'));
      check(
        `${tag}: a frame is offered a shadow and a line selected alone is not`,
        onFrame && lineSelected && !onLine,
        JSON.stringify({ onFrame, lineSelected, onLine })
      );
      await settle();
    }

    // Two nodes that differ: mixed values, never written back by moving
    // through the fields.
    await select('cart');
    await click(await centreOf(trigger('color')));
    await need(`!!document.querySelector(${js(COLOUR_POPOVER)})`, 3000);
    await click(await centreOf(`${COLOUR_POPOVER} [data-colour=rose]`));
    await closePopover();
    await select('cart', 'paid');
    await click(await centreOf(trigger('color')));
    await need(`!!document.querySelector(${js(COLOUR_POPOVER)})`, 3000);
    const mixed = await evaluate<{
      name: string;
      checked: number;
      shapes: number;
      title: string;
    }>(`({
      name: document.querySelector('${field('color')} [data-slot=colour-name]').textContent,
      checked: document.querySelectorAll('${COLOUR_POPOVER} [data-slot=colour-swatch][data-state=checked]').length,
      shapes: document.querySelectorAll('${INSPECTOR} [data-slot=shape-picker] [data-state=on]').length,
      title: document.querySelector('[data-slot=inspector-title]').textContent,
    })`);
    const mixedPicker = await unsetPicker();
    await picture(`colour-unset-mixed-${tag}`);
    await closePopover();
    check(
      `${tag}: a mixed selection's picker sets out no colour: an empty hex saying ${w.mixed}, no thumbs, the sliders saying so`,
      mixedPicker.hex === '' &&
        mixedPicker.placeholder === w.mixed &&
        mixedPicker.areaText === w.mixed &&
        !mixedPicker.thumbs,
      JSON.stringify(mixedPicker)
    );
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

    // How a line or an outline is drawn: solid, dashed or dotted, each
    // press one undo step, the canvas drawing the pattern the theme gives.
    await settle();
    const cartLine = await docValue<string>(
      "doc.edges.find(e => e.from === 'cart' && e.to === 'checkout').id"
    );
    const drawnDash = (kind: string, id: string): Promise<string> =>
      evaluate<string>(
        `[...document.querySelectorAll(${js(`.drawsmith-diagram [data-drawsmith-kind=${kind}][data-drawsmith-id="${id}"] path[stroke-dasharray]`)})].map(p => p.getAttribute('stroke-dasharray')).join('|')`
      );
    await select('cart');
    await click(await centreOf(`${field('dash')} [data-value=dotted]`));
    await need(
      `${STORE}.getState().doc.nodes.find(n => n.id === 'cart').style?.dashStyle === 'dotted'`,
      3000
    );
    await Bun.sleep(150);
    const dottedNode = await drawnDash('node', 'cart');
    await select(cartLine);
    await click(await centreOf(`${field('dash')} [data-value=dotted]`));
    await need(
      `${STORE}.getState().doc.edges.find(e => e.id === ${js(cartLine)}).dashStyle === 'dotted'`,
      3000
    );
    await Bun.sleep(150);
    const dottedLine = await drawnDash('edge', cartLine);
    await picture(`${tag}-dotted`);
    await click(await centreOf(`${field('dash')} [data-value=dashed]`));
    await Bun.sleep(150);
    const dashedLine = await drawnDash('edge', cartLine);
    const shownDashed = await evaluate<string>(
      `document.querySelector(${js(`${field('dash')} [data-state=on]`)})?.dataset.value ?? ''`
    );
    await click(await centreOf(`${field('dash')} [data-value=solid]`));
    await Bun.sleep(150);
    const solidLine = await drawnDash('edge', cartLine);
    const lineLeft = await docValue<unknown[]>(
      `[doc.edges.find(e => e.id === ${js(cartLine)}).dash, doc.edges.find(e => e.id === ${js(cartLine)}).dashStyle]`
    );
    check(
      `${tag}: the line pattern draws a node and a line dotted, dashed and solid, one undo step each`,
      dottedNode === '1.5 3' &&
        dottedLine === '1.5 3' &&
        dashedLine === '4 4' &&
        shownDashed === 'dashed' &&
        solidLine === '' &&
        JSON.stringify(lineLeft) === '[null,null]' &&
        (await undoSteps(
          `doc.edges.find(e => e.id === ${js(cartLine)}).dash === undefined && doc.nodes.find(n => n.id === 'cart').style?.dashStyle === undefined`
        )) === 4,
      JSON.stringify({
        dottedNode,
        dottedLine,
        dashedLine,
        shownDashed,
        solidLine,
        lineLeft,
      })
    );
    await settle();

    // A line's label background: offered for a line and not for a node,
    // a pigment set in one undo step and drawn behind the line's label.
    const yesLine = await docValue<string>(
      "doc.edges.find(e => e.from === 'paid' && e.to === 'pick').id"
    );
    const groundTrigger = `${field('labelFill')} [data-slot=colour-trigger]`;
    const groundPopover = '[data-slot=popover-content][data-colour-field]';
    await select('cart');
    const groundOnNode = await exists(field('labelFill'));
    await select(yesLine);
    const groundWord = await evaluate<string>(
      `document.querySelector(${js(field('labelFill'))})?.textContent ?? ''`
    );
    await click(await centreOf(groundTrigger));
    await need(`!!document.querySelector(${js(groundPopover)})`, 3000);
    await click(await centreOf(`${groundPopover} [data-colour=amber]`));
    await need(
      `${STORE}.getState().doc.edges.find(e => e.id === ${js(yesLine)}).style?.labelFill === 'amber'`,
      3000
    );
    await closePopover();
    await Bun.sleep(150);
    const groundDrawn = await evaluate<string>(
      `document.querySelector(${js(`.drawsmith-diagram [data-drawsmith-part=edge-label][data-drawsmith-id="${yesLine}"] path`)})?.getAttribute('fill') ?? ''`
    );
    await picture(`${tag}-label-ground`);
    check(
      `${tag}: a line's label background is offered for a line only, set in one undo step and drawn behind its label`,
      !groundOnNode &&
        groundWord.includes(w.labelFill) &&
        groundDrawn === 'var(--drawsmith-amber)' &&
        (await undoSteps(
          `doc.edges.find(e => e.id === ${js(yesLine)}).style?.labelFill === undefined`
        )) === 1,
      JSON.stringify({ groundOnNode, groundWord, groundDrawn })
    );
    await settle();

    // A fill that fades: offered for a node and not for a line, the side
    // shown only once a second colour is set, each one undo step, and
    // drawn as a gradient the node's outline paints with.
    const fadeTrigger = `${field('gradient')} [data-slot=colour-trigger]`;
    const fadeOnLine = await exists(field('gradient'));
    await select('cart');
    const fadeWord = await evaluate<string>(
      `document.querySelector(${js(field('gradient'))})?.textContent ?? ''`
    );
    const sideBefore = await exists(field('gradientDirection'));
    await click(await centreOf(fadeTrigger));
    await need(`!!document.querySelector(${js(groundPopover)})`, 3000);
    await click(await centreOf(`${groundPopover} [data-colour=violet]`));
    await need(
      `${STORE}.getState().doc.nodes.find(n => n.id === 'cart').style?.gradient === 'violet'`,
      3000
    );
    await closePopover();
    await need(
      `!!document.querySelector(${js(`${field('gradientDirection')} [data-value=right]`)})`,
      3000
    );
    await click(
      await centreOf(`${field('gradientDirection')} [data-value=right]`)
    );
    await need(
      `${STORE}.getState().doc.nodes.find(n => n.id === 'cart').style?.gradientDirection === 'right'`,
      3000
    );
    await Bun.sleep(150);
    const fadeDrawn = await evaluate<{
      paint: string;
      stops: string[];
      across: boolean;
    }>(`(() => {
      const item = document.querySelector('.drawsmith-diagram [data-drawsmith-part=node][data-drawsmith-id="cart"]');
      const g = item?.querySelector('linearGradient');
      const paint = item?.querySelector('[data-drawsmith-shape] path')?.getAttribute('fill') ?? '';
      return {
        paint: g && paint.startsWith('url(#' + g.id + ')') ? 'gradient' : paint,
        stops: [...(g?.querySelectorAll('stop') ?? [])].map(s => s.getAttribute('stop-color') ?? ''),
        across: !!g && g.getAttribute('y1') === g.getAttribute('y2') && Number(g.getAttribute('x2')) > Number(g.getAttribute('x1')),
      };
    })()`);
    await picture(`${tag}-gradient`);
    check(
      `${tag}: a fill fades into a second colour to the side chosen, offered for a node only, one undo step each`,
      !fadeOnLine &&
        fadeWord.includes(w.noGradient) &&
        !sideBefore &&
        fadeDrawn.paint === 'gradient' &&
        fadeDrawn.stops[1] === 'var(--drawsmith-violet)' &&
        fadeDrawn.across &&
        (await undoSteps(
          `doc.nodes.find(n => n.id === 'cart').style?.gradient === undefined`
        )) === 2,
      JSON.stringify({ fadeOnLine, fadeWord, sideBefore, fadeDrawn })
    );
    await settle();

    // A line's jumps: offered for a line and not for a node, Arc picked by
    // pointer on a line that crosses one drawn before it, drawn there as an
    // arc, and taken back with the arc in one undo step.
    // A line added after the paid line, bent so that it runs down across
    // the paid line near its end, away from its label: the line Arc is
    // picked for.
    const paidPath = await evaluate<string>(
      `document.querySelector(${js(`.drawsmith-diagram [data-drawsmith-part=edge][data-drawsmith-id="${yesLine}"] path`)})?.getAttribute('d') ?? ''`
    );
    const [px0 = 0, py0 = 0, px1 = 0] = (
      paidPath.match(/-?[0-9.]+/g) ?? []
    ).map(Number);
    const crossX = Math.round(px0 + (px1 - px0) * 0.8);
    const jumper = 'jump-check';
    await evaluate(
      `${STORE}.apply([{ op: 'add', edge: { id: ${js(jumper)}, from: 'cart', to: 'release', waypoints: [{ x: ${crossX}, y: ${py0 - 70} }, { x: ${crossX}, y: ${py0 + 70} }] } }], { source: 'user' })`
    );
    await Bun.sleep(200);
    const crossing = paidPath === '' ? null : crossX;
    const jumpLine = `.drawsmith-diagram [data-drawsmith-part=edge][data-drawsmith-id="${jumper}"] path`;
    const jumpTrigger = `${field('jumps')} [data-slot=select-trigger]`;
    await select('cart');
    const jumpsOnNode = await exists(field('jumps'));
    await select(jumper);
    const jumpWord = await evaluate<string>(
      `document.querySelector(${js(field('jumps'))})?.textContent ?? ''`
    );
    const pathBefore = await evaluate<string>(
      `document.querySelector(${js(jumpLine)})?.getAttribute('d') ?? ''`
    );
    await click(await centreOf(jumpTrigger));
    await need("!!document.querySelector('[data-slot=select-item]')", 3000);
    await click(
      await evaluate<Point>(`(() => {
        const item = [...document.querySelectorAll('[data-slot=select-item]')].find(i => i.textContent.trim() === ${js(w.arc)});
        const r = item.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`)
    );
    await need(
      `${STORE}.getState().doc.edges.find(e => e.id === ${js(jumper)}).style?.jumps === 'arc'`,
      3000
    );
    await Bun.sleep(200);
    const pathAfter = await evaluate<string>(
      `document.querySelector(${js(jumpLine)})?.getAttribute('d') ?? ''`
    );
    await picture(`${tag}-line-jumps`);
    check(
      `${tag}: a line's jumps are offered for a line only, set in one undo step and drawn on the line where it crosses a line before it`,
      !jumpsOnNode &&
        jumpWord.includes(w.lineJumps) &&
        crossing !== null &&
        !/A/.test(pathBefore) &&
        /A/.test(pathAfter) &&
        (await undoSteps(
          `doc.edges.find(e => e.id === ${js(jumper)}).style?.jumps === undefined`
        )) === 1 &&
        (await evaluate<string>(
          `document.querySelector(${js(jumpLine)})?.getAttribute('d') ?? ''`
        )) === pathBefore &&
        (await undoSteps(`!doc.edges.some(e => e.id === ${js(jumper)})`)) === 1,
      JSON.stringify({ crossing, jumpsOnNode, jumpWord, pathBefore, pathAfter })
    );
    await settle();

    // With nothing selected: the diagram's direction, one undo step.
    await settle();
    const dir0 = await docValue<string | undefined>('doc.direction');
    const flip = dir0 === 'RL' ? 'LR' : 'RL';
    await click(
      await centreOf(`${INSPECTOR} [data-field=direction] [data-value=${flip}]`)
    );
    await need(`${STORE}.getState().doc.direction === ${js(flip)}`, 3000);
    check(
      `${tag}: with nothing selected the inspector sets the diagram's direction, one undo step`,
      (await docValue<string>('doc.direction')) === flip &&
        (await undoSteps(`doc.direction === ${js(dir0)}`)) === 1,
      `${dir0} > ${flip}`
    );

    // The grid's style and size, each one undo step, the canvas drawing
    // what the document says. The sample opens with dots every 20 units.
    await settle();
    const grid = () =>
      evaluate<{ style: string; size: number; drawn: string; cell: string }>(
        `(() => {
          const meta = ${STORE}.getState().doc.meta?.editor ?? {};
          const svg = document.querySelector('[data-editor-region=canvas] svg.drawsmith-diagram');
          const pattern = svg?.querySelector('.drawsmith-grid pattern');
          return { style: meta.grid ?? 'none', size: meta.gridSize ?? 10, drawn: (svg?.dataset.drawsmithGrid ?? 'none') + (pattern?.querySelector('path') ? ':path' : ''), cell: (pattern?.getAttribute('width') ?? '') + 'x' + (pattern?.getAttribute('height') ?? '') };
        })()`
      );
    const grid0 = await grid();
    await click(await centreOf(`${field('grid')} [data-value=lines]`));
    await need(`${STORE}.getState().doc.meta?.editor?.grid === 'lines'`, 3000);
    await Bun.sleep(120);
    const lines = await grid();
    await typeInto(field('gridSize'), '40');
    await press(KEYS.Enter);
    await need(`${STORE}.getState().doc.meta?.editor?.gridSize === 40`, 3000);
    await Bun.sleep(120);
    const sized = await grid();
    const sizeBack = await undoSteps(
      'doc.meta?.editor?.gridSize === 20 && doc.meta?.editor?.grid === "lines"'
    );
    const styleBack = await undoSteps('doc.meta?.editor?.grid === "dots"');
    await Bun.sleep(120);
    const gridBack = await grid();
    check(
      `${tag}: the grid's style and size are set from the inspector, one undo step each, and the canvas draws them`,
      grid0.style === 'dots' &&
        grid0.drawn === 'dots' &&
        grid0.cell === '20x20' &&
        lines.style === 'lines' &&
        lines.drawn === 'lines:path' &&
        sized.size === 40 &&
        sized.cell === '40x40' &&
        sizeBack === 1 &&
        styleBack === 1 &&
        gridBack.drawn === 'dots' &&
        gridBack.cell === '20x20',
      JSON.stringify({ grid0, lines, sized, sizeBack, styleBack, gridBack })
    );

    // Undo and redo from the panels: after a change made with an inspector
    // control, with focus left on it, the editor's keys undo and redo the
    // document with no press on the canvas; Ctrl as well as Cmd on a Mac,
    // as on the canvas. Inside a text field they stay the field's own.
    {
      const Z = { key: 'z', code: 'KeyZ', keyCode: 90 };
      const OTHER = mac ? CTRL : META;
      const inPanel = () =>
        evaluate<boolean>(
          `!!document.activeElement?.closest(${js(INSPECTOR)})`
        );
      const kinds: {
        name: string;
        change: () => Promise<void>;
        changed: string;
      }[] = [
        {
          name: 'a picture button',
          change: async () =>
            click(
              await centreOf(
                `${INSPECTOR} [data-slot=shape-picker] [data-shape=round]`
              )
            ),
          changed: "doc.nodes.find(n => n.id === 'cart').shape === 'round'",
        },
        {
          name: 'a choice from a list',
          change: async () => {
            await click(await centreOf(`${field('fontWeight')} button`));
            await need(
              `!!document.querySelector('[data-slot=select-item][data-value="700"], [data-slot=select-item]')`,
              3000
            );
            const items = await evaluate<string[]>(
              "[...document.querySelectorAll('[data-slot=select-item]')].map(i => i.textContent)"
            );
            await click(
              await evaluate<Point>(`(() => {
                const all = [...document.querySelectorAll('[data-slot=select-item]')];
                const r = all[all.length - 1].getBoundingClientRect();
                return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
              })()`)
            );
            await Bun.sleep(150);
            if (!items.length) throw new Error('the weight list did not open');
          },
          changed:
            "doc.nodes.find(n => n.id === 'cart').style?.fontWeight === 700",
        },
        {
          name: 'a toggle',
          change: async () =>
            click(await centreOf(`${field('align')} [data-value=left]`)),
          changed:
            "doc.nodes.find(n => n.id === 'cart').style?.align === 'left'",
        },
      ];
      for (const kind of kinds) {
        await select('cart');
        await kind.change();
        await Bun.sleep(120);
        const made = await docValue<boolean>(kind.changed);
        const focused = await inPanel();
        await press(Z, MOD);
        await Bun.sleep(150);
        const undone = !(await docValue<boolean>(kind.changed));
        await press(Z, MOD | SHIFT);
        await Bun.sleep(150);
        const redone = await docValue<boolean>(kind.changed);
        await press(Z, OTHER);
        await Bun.sleep(150);
        const other = !(await docValue<boolean>(kind.changed));
        check(
          `${tag}: after ${kind.name} in the inspector, undo and redo work from it at once, by either modifier`,
          made && focused && undone && redone && other,
          JSON.stringify({ made, focused, undone, redone, other })
        );
        await settle();
      }
      // Typed into a text field, the keys are the field's.
      await select('cart');
      await click(
        await centreOf(
          `${INSPECTOR} [data-slot=shape-picker] [data-shape=round]`
        )
      );
      await typeInto(field('label'), 'Basket');
      await press(Z, MOD);
      await Bun.sleep(150);
      const kept = await docValue<boolean>(
        "doc.nodes.find(n => n.id === 'cart').shape === 'round'"
      );
      await press(KEYS.Escape);
      check(
        `${tag}: undo typed in a text field of the inspector leaves the document alone`,
        kept &&
          (await undoSteps(
            "(doc.nodes.find(n => n.id === 'cart').shape ?? 'rect') === 'rect'"
          )) === 1
      );
      await settle();
    }

    // A line's label is backed in the ground it sits on, with the grid on
    // and off: the line breaks for the label, and no lighter chip shows.
    {
      const backing = () =>
        evaluate<{ label: string; ground: string; grid: string }>(`(() => {
          const path = document.querySelector('[data-editor-region=canvas] [data-drawsmith-part=edge-label] path');
          const canvas = document.querySelector('[data-editor-region=canvas] .drawsmith-canvas');
          const svg = canvas.querySelector('svg.drawsmith-diagram');
          return { label: getComputedStyle(path).fill, ground: getComputedStyle(canvas).backgroundColor, grid: svg?.dataset.drawsmithGrid ?? 'none' };
        })()`);
      const on = await backing();
      await click(await centreOf(`${field('grid')} [data-value=none]`));
      // No grid is the field's absence.
      const gridOff = await until(
        `(${STORE}.getState().doc.meta?.editor?.grid ?? 'none') === 'none'`,
        3000
      );
      await Bun.sleep(150);
      const off = await evaluate<{ label: string; ground: string }>(`(() => {
        const path = document.querySelector('[data-editor-region=canvas] [data-drawsmith-part=edge-label] path');
        const back = document.querySelector('[data-editor-region=canvas] [data-drawsmith-part=background] path');
        return { label: getComputedStyle(path).fill, ground: getComputedStyle(back).fill };
      })()`);
      await undoSteps('doc.meta?.editor?.grid === "dots"');
      check(
        `${tag}: a line's label is backed in the canvas's ground, with the grid on and off`,
        gridOff &&
          on.grid === 'dots' &&
          on.label === on.ground &&
          off.label === off.ground &&
          off.ground === on.ground,
        JSON.stringify({ on, off })
      );
      await settle();
    }

    // The font field offers the bundled family and the page's two, and
    // each draws the label in its face, measured again.
    {
      await select('pick');
      await click(await centreOf(`${field('font')} button`));
      await need("!!document.querySelector('[data-slot=select-item]')", 3000);
      const offered = await evaluate<string[]>(
        "[...document.querySelectorAll('[data-slot=select-item]')].map(i => i.textContent.trim())"
      );
      await press(KEYS.Escape);
      await Bun.sleep(120);
      const look = () =>
        evaluate<{ family: string; text: number }>(`(() => {
          const t = document.querySelector(${js(`${NODES}[data-drawsmith-id="pick"] text`)});
          return { family: getComputedStyle(t).fontFamily, text: t.getComputedTextLength() };
        })()`);
      const sans = await look();
      const drawn: Record<string, { family: string; text: number }> = {};
      for (const font of ['serif', 'mono']) {
        await evaluate(
          `${STORE}.apply([{ op: 'update', id: 'pick', set: { style: { font: ${js(font)} } } }])`
        );
        await Bun.sleep(400);
        drawn[font] = await look();
        await evaluate(`${STORE}.undo()`);
        await Bun.sleep(200);
      }
      const warned = await evaluate<string[]>(
        `${SESSION}.getWarnings().map(w => w.code)`
      );
      // The faces the page placed, loaded for what was drawn in them.
      const loaded = await evaluate<string[]>(
        "document.fonts.ready.then(() => [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/[\"']/g, '')))"
      );
      check(
        `${tag}: the font field offers the families drawn, and each changes the drawn face`,
        offered.length === 4 &&
          offered.includes('Source Serif 4') &&
          offered.includes('Cascadia Mono') &&
          drawn.serif?.family.startsWith('"Source Serif 4"') === true &&
          drawn.mono?.family.startsWith('"Cascadia Mono"') === true &&
          Math.abs(drawn.mono.text - sans.text) > 1 &&
          loaded.includes('Source Serif 4') &&
          loaded.includes('Cascadia Mono') &&
          !warned.includes('font-not-measured'),
        JSON.stringify({ offered, sans, drawn, warned, loaded })
      );
      await settle();
    }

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
    await need(
      `!!document.querySelector('${DIALOG}[data-dialog=export]')`,
      3000
    );
    const exportOf = async (format: string) => {
      await click(await centreOf(`${DIALOG} [data-format=${format}]`));
      await need(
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
    const textRows = async () =>
      evaluate<number>(
        `document.querySelectorAll('${DIALOG} [data-slot=export-option], ${DIALOG} [data-slot=export-preview]').length`
      );
    const jsonRows = await textRows();
    const sameDoc = await evaluate<boolean>(
      `JSON.stringify(JSON.parse(${js(json.text)})) === JSON.stringify(${STORE}.getState().doc)`
    );
    const mermaid = await exportOf('mermaid');
    const mermaidRows = await textRows();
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
      `${tag}: JSON exported reads back to the same document, under the name given, and JSON and Mermaid show no picture choices`,
      json.name === 'runbook.json' &&
        json.type === 'application/json' &&
        sameDoc &&
        jsonRows === 0 &&
        mermaidRows === 0,
      `${json.name}, ${json.type}, ${sameDoc}, picture choices shown with JSON ${jsonRows} and Mermaid ${mermaidRows}`
    );
    // Read back, the Mermaid is the same diagram: every node with its
    // label, shape and frame, every frame, every edge with its ends and
    // label, and the direction (what Mermaid holds; places it does not).
    const read = fromMermaid(mermaid.text);
    const doc = await docValue<DiagramDoc>('doc');
    const backDoc = read.status === 'ok' ? read.doc : undefined;
    const sameMermaid =
      backDoc !== undefined && js(diagramOf(backDoc)) === js(diagramOf(doc));
    check(
      `${tag}: Mermaid exported reads back to the same diagram`,
      mermaid.name === 'runbook.mmd' &&
        /^flowchart (LR|RL)/.test(mermaid.text) &&
        sameMermaid,
      sameMermaid
        ? `${mermaid.name}: ${mermaid.text.split('\n')[0]}`
        : `${read.status}: ${js(backDoc && diagramOf(backDoc)).slice(0, 300)} / ${js(diagramOf(doc)).slice(0, 300)}`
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
    await need(`!document.querySelector(${js(DIALOG)})`, 3000);
    const backToButton = await until(
      "document.activeElement?.dataset.action === 'export'",
      2000
    );

    // Of the selection.
    await select('cart', 'checkout');
    await click(
      await centreOf('[data-editor-region=toolbar] [data-action=export]')
    );
    await need(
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
    await need(`!document.querySelector(${js(DIALOG)})`, 3000);

    // Import: Mermaid pasted, added beside as one undo step.
    await settle();
    const count0 = await docValue<number>('doc.nodes.length');
    const openImport = async () => {
      await click(
        await centreOf('[data-editor-region=toolbar] [data-action=import]')
      );
      await need(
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
    await need(`!document.querySelector(${js(DIALOG)})`, 10_000);
    await need(
      `${STORE}.getState().doc.nodes.length === ${count0 + 2}`,
      10_000
    );
    const beside = await docValue<boolean>(
      "['north', 'south'].every(id => doc.nodes.some(n => n.id === id))"
    );
    // Focus goes to the canvas, where the keys reach what was added.
    const besideFocused = await until(
      "document.activeElement?.classList.contains('drawsmith-diagram') ?? false",
      2000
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
    await need(`!document.querySelector(${js(DIALOG)})`, 10_000);
    await need(`${STORE}.getState().doc.nodes.length === 3`, 10_000);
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
    // A draw.io file, its page compressed as draw.io saves it, dropped:
    // read, described with its warnings, and added beside as one undo
    // step.
    await evaluate(`(() => {
      const t = document.querySelector('${DIALOG} [data-slot=import-text]');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, '');
      t.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await Bun.sleep(80);
    await drop(compressedDrawio(), 'order-flow.drawio');
    const droppedDrawio = await summary();
    const drawioWarnings = await until(
      `!!document.querySelector('${DIALOG} [data-slot=import-warnings]')`,
      3000
    );
    const countDrawio = await docValue<number>('doc.nodes.length');
    await click(await centreOf(`${DIALOG} [data-action=import-beside]`));
    await need(`!document.querySelector(${js(DIALOG)})`, 10_000);
    await need(
      `${STORE}.getState().doc.nodes.length === ${countDrawio + 7}`,
      10_000
    );
    const drawioShapes = await docValue<string>(
      "['start', 'check', 'db'].map(id => doc.nodes.find(n => n.id === id)?.shape).join()"
    );
    const drawioBack = await undoSteps(`doc.nodes.length === ${countDrawio}`);
    // A PlantUML file dropped: read by the reader for its type, described
    // as PlantUML with the line it skipped, and added beside as one undo
    // step.
    await openImport();
    await drop(
      '@startuml\nclass Cart\nclass Item\nCart *-- Item\nnot a statement\n@enduml\n',
      'cart.puml'
    );
    const droppedPlantUML = await summary();
    const plantumlWarnings = await until(
      `!!document.querySelector('${DIALOG} [data-slot=import-warnings]')`,
      3000
    );
    const countPlantUML = await docValue<number>('doc.nodes.length');
    await click(await centreOf(`${DIALOG} [data-action=import-beside]`));
    await need(`!document.querySelector(${js(DIALOG)})`, 10_000);
    await need(
      `${STORE}.getState().doc.nodes.length === ${countPlantUML + 2}`,
      10_000
    );
    const plantumlBack = await undoSteps(
      `doc.nodes.length === ${countPlantUML}`
    );
    await openImport();
    // A draw.io file whose shapes share a warning: one line for them,
    // with the count and the first names, in the page's words.
    // Glass on its three fading shapes, which the reader still names.
    await drop(
      drawioFixture('looks.drawio').replaceAll(
        'gradientColor=',
        'glass=1;gradientColor='
      ),
      'week.drawio'
    );
    await need(
      `!!document.querySelector('${DIALOG} [data-slot=import-warnings]')`,
      3000
    );
    const repeated = await evaluate<string[]>(
      `[...document.querySelectorAll('${DIALOG} [data-slot=import-warnings] li')].map(li => li.textContent)`
    );
    await picture(`editor-${tag}-import-repeated`);
    // A file that asks for a font this page has not loaded says so in one
    // line, in the page's words, with nothing to fetch it.
    await drop(fontFile(), 'fonts.drawio');
    await need(
      `!!document.querySelector('${DIALOG} [data-slot=import-fonts]')`,
      3000
    );
    const fontLine = await evaluate<string>(
      `document.querySelector('${DIALOG} [data-slot=import-fonts]')?.textContent ?? ''`
    );
    await picture(`editor-${tag}-import-fonts`);
    check(
      `${tag}: a draw.io file that asks for a font the page has not loaded says so in one line`,
      fontLine ===
        (state.rtl ? EDITOR_LABELS_AR : EDITOR_LABELS).importFontsMissing([
          'Recursive',
        ]),
      fontLine
    );
    // In Arabic the line is the dictionary's own sentence, made from the
    // code and the style key the reader gives, with no English in it.
    const repeatedWanted = state.rtl
      ? `${new Intl.NumberFormat('ar').format(3)} أشكال: لم يُنقل من تنسيقه «glass»`
      : '3 shapes: glass is not carried';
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
    await need(`!document.querySelector(${js(DIALOG)})`, 3000);
    check(
      `${tag}: Mermaid pasted is described and added beside, one undo step, with focus on the canvas`,
      pastedMermaid.length > 0 && beside && besideFocused && besideBack === 1,
      `${pastedMermaid} / ${beside} / ${besideFocused} / ${besideBack}`
    );
    check(
      `${tag}: JSON dropped is described and replaces the diagram, one undo step`,
      droppedJson.length > 0 && replaced === 'a,b,c' && replacedBack === 1,
      `${droppedJson} / ${replaced} / ${replacedBack}`
    );
    check(
      `${tag}: a compressed draw.io file dropped is read, described with its warnings and added beside, one undo step`,
      /draw\.io/.test(droppedDrawio) &&
        drawioWarnings &&
        drawioShapes === 'stadium,diamond,cylinder' &&
        drawioBack === 1,
      `${droppedDrawio} / ${drawioWarnings} / ${drawioShapes} / ${drawioBack}`
    );
    check(
      `${tag}: a PlantUML file dropped is read, described with its warnings and added beside, one undo step`,
      /PlantUML/.test(droppedPlantUML) &&
        plantumlWarnings &&
        plantumlBack === 1,
      `${droppedPlantUML} / ${plantumlWarnings} / ${plantumlBack}`
    );
    check(
      `${tag}: warnings of one kind about several shapes are one line, counted, with the first names`,
      // The glass of three shapes as one line, and the shadow of a
      // line; the aside's italic is carried since labels hold it.
      repeated.length === 2 &&
        repeated.filter(l => l.startsWith(repeatedWanted)).length === 1 &&
        (!state.rtl ||
          !repeated.some(l => /not carried|is drawn|was read/.test(l))) &&
        !repeated.some(
          l => l.includes('glass') && !l.startsWith(repeatedWanted)
        ),
      JSON.stringify(repeated)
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
    await need(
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

  // Backdrops: a large node over the sample at the back, sent behind the
  // lines by one more Send backward from the context menu by pointer, and
  // brought in front by Bring forward by key, the rows' words telling
  // which, in English and Arabic; the palette finding the row by either
  // wording; the element list's section of what is behind the
  // lines, a row dragged into it and out of it; the minimap drawing it
  // first; axe with the section shown; and pictures of each.
  for (const lang of ['en', 'ar'] as const) {
    console.log(`\n-- backdrops (${lang})`);
    const query = lang === 'ar' ? '?lang=ar' : '';
    const engine = lang === 'ar' ? EDITOR_AR : DEFAULT_LABELS;
    const words = {
      send: engine.crossing.behind,
      bring: engine.crossing.front,
      forward: engine.commands.bringForward,
      section: (lang === 'ar' ? EDITOR_LABELS_AR : EDITOR_LABELS).behindLines,
    };
    // Tall enough that the element list shows every row at once, so a
    // row can be dragged to any other.
    await browser.setScreen({
      width: WIDTH,
      height: 1500,
      scale: 1,
      mobile: false,
    });
    check(`backdrops (${lang}): the editor is drawn`, await load(query));
    const bounds = await evaluate<{
      x: number;
      y: number;
      w: number;
      h: number;
    }>(
      `(() => { const b = ${SESSION}.getGeometry().bounds; return { x: b.x, y: b.y, w: b.w, h: b.h }; })()`
    );
    const sheet = {
      id: 'sheet',
      label: lang === 'ar' ? 'لوحة' : 'Sheet',
      x: Math.round(bounds.x - 60),
      y: Math.round(bounds.y - 60),
      w: Math.round(bounds.w + 120),
      h: Math.round(bounds.h + 120),
    };
    await evaluate(
      `${STORE}.apply([{ op: 'add', node: ${js(sheet)} }], { source: 'user' })`
    );
    await need(
      `(${SESSION}?.getGeometry()?.nodes ?? []).some(n => n.id === 'sheet')`
    );
    await select('sheet');
    await picture(`backdrop-${lang}-1-over-the-lines`);
    // At the back of the nodes above the lines, as Send to back leaves it.
    await evaluate(
      `${SESSION}.perform({ type: 'command', name: 'sendToBack' })`
    );
    await Bun.sleep(200);
    const steps = () =>
      evaluate<number>(`${STORE}.getState().history.undo.length`);
    /** The menu's rows, in order, as `command:text`. */
    const menuRows = () =>
      evaluate<string[]>(
        `[...document.querySelectorAll('[data-slot=context-menu-content] [role=menuitem]')].map(el => (el.dataset.command ?? el.dataset.action ?? '') + ':' + el.textContent.replace(/\\s+/g, ' ').trim())`
      );
    const row = (command: string) =>
      `[data-slot=context-menu-content] [data-command=${command}]`;
    // By pointer: a right click on the sheet, away from everything on it.
    const corner = await evaluate<Point>(`(() => {
      const ed = ${SESSION};
      const p = ed.viewport.toClient(${sheet.x + 20}, ${sheet.y + sheet.h - 20});
      return { x: p.x, y: p.y };
    })()`);
    await browser.mouse('move', corner);
    await browser.mouse('down', corner, { button: 'right', clickCount: 1 });
    await browser.mouse('up', corner, { button: 'right', clickCount: 1 });
    await need("!!document.querySelector('[data-slot=context-menu-content]')");
    const rows = await menuRows();
    const named = await evaluate<string>(
      `document.querySelector(${js(row('sendBackward'))})?.textContent.replace(/\\s+/g, ' ').trim() ?? ''`
    );
    check(
      `backdrops (${lang}): at the back, the Send backward row reads "${words.send}", in its place, and no separate row is offered`,
      named.startsWith(words.send) &&
        rows.findIndex(r => r.startsWith('sendBackward:')) ===
          rows.findIndex(r => r.startsWith('bringForward:')) + 1 &&
        !rows.some(r => r.startsWith('setBackdrop:')),
      rows.join(' | ')
    );
    await picture(`backdrop-${lang}-menu-at-the-edge`);
    const before = await steps();
    await evaluate(
      `document.querySelector(${js(row('sendBackward'))}).click()`
    );
    await Bun.sleep(300);
    check(
      `backdrops (${lang}): chosen by pointer, it sends the node behind the lines as one step`,
      (await nodeOf('sheet', 'backdrop')) === true &&
        (await steps()) === before + 1
    );
    const painted = await evaluate<boolean>(`(() => {
      const items = ${SESSION}.getScene().items.filter(i => i.id !== undefined);
      const at = items.findIndex(i => i.id === 'sheet');
      return at >= 0 && items.every((i, k) => !(i.kind === 'edge' && k < at));
    })()`);
    check(`backdrops (${lang}): every line is drawn above it`, painted);
    await picture(`backdrop-${lang}-2-behind-the-lines`);

    // The element list: the section, shown only with a backdrop, last.
    const section = await evaluate<{
      text: string;
      last: string[];
    } | null>(`(() => {
      const s = document.querySelector('[data-slot=element-section]');
      if (!s) return null;
      const rows = [...document.querySelectorAll('${TREE} [role=treeitem]')]
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      const top = s.getBoundingClientRect().top;
      return {
        text: s.textContent.trim(),
        last: rows.filter(r => r.getBoundingClientRect().top > top).map(r => r.dataset.id + (r.hasAttribute('data-backdrop') ? '*' : '')),
      };
    })()`);
    check(
      `backdrops (${lang}): the element list shows "${words.section}" at the bottom, holding the backdrop`,
      section?.text === words.section && section.last.join() === 'sheet*',
      JSON.stringify(section)
    );
    await picture(`backdrop-${lang}-3-element-list`);

    // The minimap draws the backdrop first: the lines still show on it.
    const variety = () =>
      evaluate<number>(`(() => {
        const c = document.querySelector('[data-slot=minimap] canvas');
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        // Painted pixels other than the commonest painted colour: the
        // backdrop's own fill is that, and what is drawn over it the rest.
        const seen = new Map();
        let painted = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] === 0) continue;
          painted++;
          const k = d[i] + ',' + d[i + 1] + ',' + d[i + 2] + ',' + d[i + 3];
          seen.set(k, (seen.get(k) ?? 0) + 1);
        }
        return painted - Math.max(0, ...seen.values());
      })()`);
    await Bun.sleep(200);
    const behind = await variety();

    // The palette finds both arrange rows by either wording.
    await focus('.drawsmith-canvas svg');
    await press({ key: 'k', code: 'KeyK', keyCode: 75 }, MOD);
    await need("!!document.querySelector('[cmdk-item]')");
    const finds = async (typed: string, id: string): Promise<boolean> => {
      await evaluate(`(() => {
        const input = document.querySelector('[cmdk-input]');
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        set.call(input, ${js(typed)});
        input.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      await Bun.sleep(150);
      return evaluate<boolean>(
        `!!document.querySelector('[cmdk-item][data-value=${js(id)}]')`
      );
    };
    const palette = {
      crossingWords: await finds(words.bring, 'command:bringForward'),
      ownWords: await finds(words.forward, 'command:bringForward'),
      shown: await evaluate<string>(
        `document.querySelector('[cmdk-item][data-value="command:bringForward"]')?.textContent ?? ''`
      ),
    };
    await press(KEYS.Escape);
    await Bun.sleep(150);
    check(
      `backdrops (${lang}): the palette's Bring forward reads "${words.bring}" and is found by that and by its own words`,
      palette.crossingWords &&
        palette.ownWords &&
        palette.shown.includes(words.bring),
      JSON.stringify(palette)
    );

    // By key: Shift+F10 on the selected backdrop, then the row reached by
    // the arrows and taken with Enter.
    await select('sheet');
    await focus('.drawsmith-canvas svg');
    await press(KEYS.F10, SHIFT);
    await need("!!document.querySelector('[data-slot=context-menu-content]')");
    const keyRows = await menuRows();
    await picture(`backdrop-${lang}-menu-after-crossing`);
    check(
      `backdrops (${lang}): on the front backdrop the Bring forward row reads "${words.bring}"`,
      keyRows.some(r => r.startsWith(`bringForward:${words.bring}`)) &&
        !keyRows.some(r => r.startsWith('setBackdrop:')),
      keyRows.join(' | ')
    );
    let reached = false;
    for (let i = 0; i < keyRows.length + 2 && !reached; i++) {
      await press(KEYS.ArrowDown);
      reached = await evaluate<boolean>(
        `document.activeElement?.dataset?.command === 'bringForward'`
      );
    }
    const keyBefore = await steps();
    await press(KEYS.Enter);
    await Bun.sleep(300);
    check(
      `backdrops (${lang}): chosen by key, it brings the node in front of the lines as one step`,
      reached &&
        (await nodeOf('sheet', 'backdrop')) === undefined &&
        (await steps()) === keyBefore + 1
    );
    const front = await variety();
    check(
      `backdrops (${lang}): the minimap shows the lines over a backdrop, and not under a node in front`,
      behind > front * 1.3,
      `${behind} pixels of detail behind the lines, ${front} in front`
    );
    check(
      `backdrops (${lang}): the section goes once nothing is behind the lines`,
      !(await exists('[data-slot=element-section]'))
    );

    // Dragging rows: the sheet onto the heading sends it behind; then out
    // onto another node at the top brings it in front.
    const rowCentre = (id: string) =>
      centreOf(`${TREE} [role=treeitem][data-id=${js(id)}]`);
    await evaluate(
      `${STORE}.apply([{ op: 'update', id: 'sheet', set: { backdrop: true } }], { source: 'user' })`
    );
    await need("!!document.querySelector('[data-slot=element-section]')");
    const out = await steps();
    await drag(await rowCentre('sheet'), await rowCentre('paid'));
    check(
      `backdrops (${lang}): the backdrop's row dragged out of the section brings it in front, one step`,
      (await nodeOf('sheet', 'backdrop')) === undefined &&
        (await steps()) === out + 1 &&
        !(await exists('[data-slot=element-section]'))
    );
    await evaluate(
      `${STORE}.apply([{ op: 'update', id: 'paid', set: { backdrop: true } }], { source: 'user' })`
    );
    await need("!!document.querySelector('[data-slot=element-section]')");
    const into = await steps();
    await drag(
      await rowCentre('sheet'),
      await centreOf('[data-slot=element-section]')
    );
    check(
      `backdrops (${lang}): a node row dragged onto the section sends it behind the lines, one step`,
      (await nodeOf('sheet', 'backdrop')) === true &&
        (await steps()) === into + 1
    );
    await evaluate(`${STORE}.undo()`);
    await Bun.sleep(200);
    check(
      `backdrops (${lang}): undo gives that step back`,
      (await nodeOf('sheet', 'backdrop')) === undefined
    );
    await evaluate(`${STORE}.redo()`);
    await Bun.sleep(200);

    const violations = (await axeViolations(browser)).map(describeViolation);
    check(
      `backdrops (${lang}): axe finds no violations with the section shown`,
      violations.length === 0,
      violations.join('; ')
    );
    await picture(`backdrop-${lang}-4-minimap-and-list`);
    check(
      `backdrops (${lang}): no console errors`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }
  await browser.setScreen({
    width: WIDTH,
    height: HEIGHT,
    scale: 1,
    mobile: false,
  });

  // A kanban board read from Mermaid is listed as its columns and their
  // cards, the board that is not drawn no row of its own, with no line
  // anywhere; Select all takes the board; a
  // card moved by key in the list takes another turn in its column, which
  // the canvas shows and Mermaid writes back. A mind map line's inspector
  // has no Ends section and no arrowheads, since the map draws neither. In
  // English and Arabic, with pictures of each.
  for (const lang of ['en', 'ar'] as const) {
    const tag = `board and map (${lang})`;
    console.log(`\n-- ${tag}`);
    const query = lang === 'ar' ? '?lang=ar' : '';
    const t =
      lang === 'ar'
        ? [
            'للتنفيذ',
            'كتابة ملاحظات الإصدار',
            'إصلاح الشعار',
            'تم',
            'الإطلاق',
            'الخطة',
            'البناء',
            'الاختبارات',
          ]
        : [
            'To do',
            'Write the release notes',
            'Fix the logo',
            'Done',
            'Ship it',
            'Plan',
            'Build',
            'Tests',
          ];
    const read = fromMermaid(
      `kanban\n  todo[${t[0]}]\n    a[${t[1]}]\n    b[${t[2]}]\n  done[${t[3]}]\n    d[${t[4]}]`
    );
    if (read.status !== 'ok') throw new Error('the board did not read');
    check(`${tag}: the editor is drawn`, await load(query));
    await evaluate(`${STORE}.load(${js(read.doc)})`);
    await need(`(${SESSION}?.getGeometry()?.nodes.length ?? 0) === 3`, WAIT_MS);
    await Bun.sleep(400);
    const rows = await evaluate<string[]>(
      `[...document.querySelectorAll('${TREE} [role=treeitem]')].map(r => r.dataset.id)`
    );
    check(
      `${tag}: the element list holds the columns and their cards, the undrawn board no row of its own`,
      read.doc.edges.length === 0 &&
        !rows.includes('board') &&
        ['todo', 'a', 'b', 'done', 'd'].every(id => rows.includes(id)),
      rows.join(' ')
    );
    await evaluate(`${STORE}.selectAll()`);
    await Bun.sleep(150);
    const all = await evaluate<string[]>(`[...${STORE}.getState().selection]`);
    check(
      `${tag}: Select all takes the board`,
      all.join(' ') === 'board',
      all.join(' ')
    );
    // A card and a column are placed by their stack: the inspector has no
    // Position and size for them.
    const placeShown: Record<string, boolean> = {};
    for (const id of ['a', 'todo']) {
      await select(id);
      await need(`!!document.querySelector(${js(INSPECTOR)})`, 3000);
      await settle();
      placeShown[id] = await evaluate<boolean>(
        `!!document.querySelector('${INSPECTOR} [data-section=place]')`
      );
    }
    check(
      `${tag}: the inspector shows no position and size for a card or a column`,
      !placeShown.a && !placeShown.todo,
      JSON.stringify(placeShown)
    );
    await picture(`board-${lang}-column-inspector`);
    await evaluate(`${STORE}.clearSelection()`);
    await settle();
    await picture(`board-${lang}-element-list`);

    // A column's cards are listed in its order, top to bottom, and Alt
    // with Up moves a card's row one turn up its column.
    const row = (id: string) => `${TREE} [role=treeitem][data-id="${id}"]`;
    const listed = rows.filter(id => ['a', 'b', 'd'].includes(id));
    check(
      `${tag}: the element list shows a column's cards in their order, first card first`,
      listed.join() === 'a,b,d',
      rows.join(' ')
    );
    const cards = () =>
      docValue<string>(
        "doc.nodes.filter(n => n.group === 'todo').map(n => n.id).join()"
      );
    await click(await centreOf(row('b')));
    await focus(TREE);
    await press(KEYS.ArrowUp, ALT);
    await until(
      `${STORE}.getState().doc.nodes.filter(n => n.group === 'todo').map(n => n.id).join() === 'b,a'`,
      3000
    );
    await settle();
    const below = await evaluate<boolean>(`(() => {
      const box = id => document.querySelector('${NODES}[data-drawsmith-id="' + id + '"] .drawsmith-shape').getBoundingClientRect();
      return box('a').top > box('b').bottom;
    })()`);
    const written = toMermaid(await docValue<DiagramDoc>('doc'));
    check(
      `${tag}: a card moved up by key in the list takes the turn before, drawn, listed and written so`,
      (await cards()) === 'b,a' &&
        below &&
        (await evaluate<string>(
          `[...document.querySelectorAll('${TREE} [role=treeitem]')].map(r => r.dataset.id).filter(id => id === 'a' || id === 'b').join()`
        )) === 'b,a' &&
        /\n {4}b\[[^\n]*\n {4}a\[/.test(written.text),
      `${await cards()} ${below} ${JSON.stringify(written.text)}`
    );
    await picture(`board-${lang}-reordered`);

    // Every node of the board is seated by its column, so Tidy up and
    // Auto layout are off, saying why, and the arrow keys on a selected
    // card move it a turn: Up within its column, Right into the next
    // column at the same turn, the run of presses one undo step.
    const L = lang === 'ar' ? EDITOR_LABELS_AR : EDITOR_LABELS;
    await evaluate(`${STORE}.clearSelection()`);
    await settle();
    const tidyOff = await evaluate<{ off: boolean; why: string }>(`(() => {
      const b = document.querySelector('[data-slot=bar-button][data-command=tidy]');
      const id = b?.getAttribute('aria-describedby');
      return { off: b?.getAttribute('aria-disabled') === 'true', why: (id && document.getElementById(id)?.textContent) || '' };
    })()`);
    const corner = await evaluate<Point>(`(() => {
      const boxes = ${SESSION}.getGeometry().groups;
      const left = Math.min(...boxes.map(b => b.x));
      const bottom = Math.max(...boxes.map(b => b.y + b.h));
      const p = ${SESSION}.viewport.toClient(left + 20, bottom + 24);
      return { x: p.x, y: p.y };
    })()`);
    await browser.mouse('move', corner);
    await browser.mouse('down', corner, { button: 'right', clickCount: 1 });
    await browser.mouse('up', corner, { button: 'right', clickCount: 1 });
    await need("!!document.querySelector('[data-slot=context-menu-content]')");
    const layoutRow = await evaluate<{ off: boolean; why: string }>(`(() => {
      const r = document.querySelector('[data-slot=context-menu-content] [data-command=autoLayout]');
      const id = r?.getAttribute('aria-describedby');
      return { off: r?.hasAttribute('data-disabled') ?? false, why: (id && document.getElementById(id)?.textContent) || '' };
    })()`);
    await picture(`board-${lang}-menu-auto-layout-off`);
    await press(KEYS.Escape);
    await settle();
    check(
      `${tag}: on a board Tidy up and Auto layout are off and say why`,
      tidyOff.off &&
        tidyOff.why === L.nothingToArrange &&
        layoutRow.off &&
        layoutRow.why === L.nothingToArrange,
      JSON.stringify({ tidyOff, layoutRow })
    );
    const done = () =>
      docValue<string>(
        "doc.nodes.filter(n => n.group === 'done').map(n => n.id).join()"
      );
    const stepsBefore = await evaluate<number>(
      `${STORE}.getState().history.undo.length`
    );
    await select('a');
    await evaluate(`${SESSION}.focus()`);
    await press(KEYS.ArrowUp);
    await until(
      `${STORE}.getState().doc.nodes.filter(n => n.group === 'todo').map(n => n.id).join() === 'a,b'`,
      3000
    );
    const upped = await cards();
    await press(KEYS.ArrowRight);
    await until(
      `${STORE}.getState().doc.nodes.filter(n => n.group === 'done').map(n => n.id).join() === 'a,d'`,
      3000
    );
    // The run ends once the keys rest.
    await Bun.sleep(900);
    const moved = { todo: await cards(), done: await done() };
    const stepsAfter = await evaluate<number>(
      `${STORE}.getState().history.undo.length`
    );
    await picture(`board-${lang}-card-by-keys`);
    await settle();
    await evaluate(`${STORE}.undo()`);
    await settle();
    check(
      `${tag}: arrow keys move a selected card up its column and into the next column, one undo step`,
      upped === 'a,b' &&
        moved.todo === 'b' &&
        moved.done === 'a,d' &&
        stepsAfter === stepsBefore + 1 &&
        (await cards()) === 'b,a' &&
        (await done()) === 'd',
      `${upped} ${JSON.stringify(moved)} ${stepsBefore}>${stepsAfter} ${await cards()}`
    );

    const map = fromMermaid(
      `mindmap\n  root((${t[5]}))\n    ${t[6]}\n      ${t[7]}`
    );
    if (map.status !== 'ok') throw new Error('the mind map did not read');
    await evaluate(`${STORE}.load(${js(map.doc)})`);
    await need(`(${SESSION}?.getGeometry()?.nodes.length ?? 0) === 3`, WAIT_MS);
    await Bun.sleep(400);
    const line = map.doc.edges[0]?.id as string;
    // A topic of the map is placed by its layout, which a typed place
    // would throw it out of: the inspector has no Position and size.
    await select(map.doc.nodes[1]?.id as string);
    await need(`!!document.querySelector('${INSPECTOR} [data-section]')`, 3000);
    await settle();
    check(
      `${tag}: the inspector shows no position and size for a mind map topic`,
      !(await exists(`${INSPECTOR} [data-section=place]`))
    );
    // Nor can it be turned, which the inspector says once in plain words
    // where the angle would be.
    const cannotTurn = async (id: string) => {
      await select(id);
      await until(
        `!!document.querySelector('${INSPECTOR} [data-field=angle]')`,
        3000
      );
      return evaluate<{
        reason: string;
        text: string;
        count: number;
        inputs: number;
      }>(`(() => {
        const all = document.querySelectorAll('${INSPECTOR} [data-field=angle]');
        const el = all[0];
        return { reason: el?.dataset.reason ?? '', text: el?.textContent ?? '', count: all.length, inputs: document.querySelectorAll('${INSPECTOR} [data-section=angle] input, ${INSPECTOR} [data-section=angle] button').length };
      })()`);
    };
    const mapTurn = await cannotTurn(map.doc.nodes[1]?.id as string);
    check(
      `${tag}: the inspector says once that a mind map topic cannot be turned, with no Angle field`,
      mapTurn.reason === 'mindmap' &&
        mapTurn.count === 1 &&
        mapTurn.inputs === 0 &&
        mapTurn.text.length > 10 &&
        (lang === 'ar') === /[\u0600-\u06ff]/.test(mapTurn.text),
      JSON.stringify(mapTurn)
    );
    await picture(`mindmap-${lang}-topic-inspector`);
    await settle();
    // The map reads only one way across or mirrored: selected, its
    // direction offers Right and Left, Right chosen, and Left mirrors it.
    const mapRegion = await evaluate<string>(
      `${STORE}.getState().doc.groups.find(g => g.layout?.name === 'radial').id`
    );
    await select(mapRegion);
    await need(
      `!!document.querySelector('${INSPECTOR} [data-section=region] [data-field=direction]')`,
      3000
    );
    const ways = () =>
      evaluate<{ offered: string; on: string }>(`(() => {
        const items = [...document.querySelectorAll('${INSPECTOR} [data-field=direction] [data-value]')];
        return {
          offered: items.map(i => i.dataset.value).join(),
          on: items.filter(i => i.getAttribute('data-state') === 'on').map(i => i.dataset.value).join(),
        };
      })()`);
    const offered = await ways();
    const rootX = async () =>
      (await nodeCentre(map.doc.nodes[1]?.id as string)).x -
      (await nodeCentre(map.doc.nodes[0]?.id as string)).x;
    const before = await rootX();
    await picture(`mindmap-${lang}-region-selected`);
    await click(
      await centreOf(`${INSPECTOR} [data-field=direction] [data-value=RL]`)
    );
    await need(
      `${STORE}.getState().doc.groups.find(g => g.id === ${js(mapRegion)}).layout.direction === 'RL'`,
      3000
    );
    const turned = await ways();
    await settle();
    const after = await rootX();
    check(
      `${tag}: a selected mind map's direction offers Right and Left only, shows Right in force, and Left mirrors the map`,
      offered.offered === 'LR,RL' &&
        offered.on === 'LR' &&
        turned.on === 'RL' &&
        Math.sign(before) === -Math.sign(after),
      `${JSON.stringify(offered)} ${before} ${after}`
    );
    await picture(`mindmap-${lang}-direction`);

    // The text and connect tools are on beside a mind map; a rectangle
    // placed on a topic becomes its child, never a second root, one undo
    // step.
    const toolWhy = await evaluate<string[]>(
      `[...document.querySelectorAll('[data-slot=tool-rail] [data-tool=text], [data-slot=tool-rail] [data-tool=connect]')].map(b => b.getAttribute('aria-disabled') === 'true' ? 'off' : 'on')`
    );
    // The map in view, mirrored as it is now.
    await evaluate(`${SESSION}.viewport.fit()`);
    await Bun.sleep(300);
    // The leaf, past which nothing is nearer.
    const topic = map.doc.nodes[2]?.id as string;
    const topicBox = await evaluate<{
      x: number;
      y: number;
      w: number;
      h: number;
    }>(`${SESSION}.getGeometry().nodes.find(n => n.id === ${js(topic)})`);
    const mapSteps = await evaluate<number>(
      `${STORE}.getState().history.undo.length`
    );
    await click(await centreOf('[data-slot=tool-rail] [data-shape=rect]'));
    const beside = await evaluate<Point>(`(() => {
      const b = ${js(topicBox)};
      const root = ${SESSION}.getGeometry().nodes.find(n => n.id === ${js(map.doc.nodes[0]?.id)});
      const out = b.x < root.x ? b.x + 4 : b.x + b.w - 4;
      const p = ${SESSION}.viewport.toClient(out, b.y + b.h / 2);
      return { x: p.x, y: p.y };
    })()`);
    await click(beside);
    await until(`${STORE}.getState().doc.nodes.length === 4`, 3000);
    const placed = await evaluate<{
      from: string | null;
      roots: number;
    }>(`(() => {
      const d = ${STORE}.getState().doc;
      const made = d.nodes.find(n => !${js(map.doc.nodes.map(n => n.id))}.includes(n.id));
      const line = made && d.edges.find(e => e.to === made.id);
      return { from: line ? line.from : null, roots: d.nodes.filter(n => !d.edges.some(e => e.to === n.id)).length };
    })()`);
    await Bun.sleep(400);
    await picture(`mindmap-${lang}-shape-placed`);
    check(
      `${tag}: beside a mind map the text and connect tools are on, and a shape placed on a topic becomes its child, one undo step`,
      toolWhy.every(w => w === 'on') &&
        toolWhy.length === 2 &&
        placed.from === topic &&
        placed.roots === 1 &&
        (await evaluate<number>(`${STORE}.getState().history.undo.length`)) ===
          mapSteps + 1,
      JSON.stringify({ toolWhy, placed })
    );
    await settle();
    await evaluate(`${STORE}.undo()`);
    await need(`${STORE}.getState().doc.nodes.length === 3`, 3000);
    await settle();
    await select(line);
    await need(`!!document.querySelector(${js(INSPECTOR)})`, 3000);
    const shown = await evaluate<{
      ends: boolean;
      heads: boolean;
      line: boolean;
    }>(`({
      ends: !!document.querySelector('${INSPECTOR} [data-section=ends]'),
      heads: !!document.querySelector('${INSPECTOR} [data-field=fromHead], ${INSPECTOR} [data-field=toHead]'),
      line: !!document.querySelector('${INSPECTOR} [data-section=line]'),
    })`);
    check(
      `${tag}: a mind map line's inspector shows no Ends section and no arrowheads`,
      !shown.ends && !shown.heads,
      JSON.stringify(shown)
    );
    await picture(`mindmap-${lang}-line-inspector`);
    // The same line in a flowchart has both.
    await evaluate(
      `${STORE}.load({ ...${js(map.doc)}, kind: 'flowchart', layout: 'layered' })`
    );
    await need(`(${SESSION}?.getGeometry()?.nodes.length ?? 0) === 3`, WAIT_MS);
    await Bun.sleep(400);
    await select(line);
    const plain = await evaluate<boolean>(
      `!!document.querySelector('${INSPECTOR} [data-section=ends]') && !!document.querySelector('${INSPECTOR} [data-field=toHead]')`
    );
    check(`${tag}: the same line in a flowchart shows both`, plain);
    // A lifeline stands where the sequence layout puts it: no Position
    // and size either.
    const seq = fromMermaid(
      `sequenceDiagram\n  participant p as ${t[6]}\n  participant q as ${t[7]}\n  p->>q: ${t[5]}`
    );
    if (seq.status !== 'ok') throw new Error('the sequence did not read');
    await evaluate(`${STORE}.load(${js(seq.doc)})`);
    await need(`(${SESSION}?.getGeometry()?.nodes.length ?? 0) === 2`, WAIT_MS);
    await Bun.sleep(400);
    await select('p');
    await need(`!!document.querySelector('${INSPECTOR} [data-section]')`, 3000);
    await settle();
    check(
      `${tag}: the inspector shows no position and size for a lifeline`,
      !(await exists(`${INSPECTOR} [data-section=place]`))
    );
    const lifeTurn = await cannotTurn('p');
    await picture(`sequence-${lang}-lifeline-inspector`);
    await settle();
    check(
      `${tag}: the inspector says a lifeline cannot be turned`,
      lifeTurn.reason === 'sequence' && lifeTurn.count === 1,
      JSON.stringify(lifeTurn)
    );
    // A selected message: its label, and its kind, a call, an
    // asynchronous message or a reply, set by one button, one undo step.
    const message = seq.doc.edges[0]?.id ?? '';
    await select(message);
    await need(
      `!!document.querySelector('${INSPECTOR} [data-section=message]')`,
      3000
    );
    const kinds = await evaluate<{
      values: string[];
      on: string;
      label: boolean;
    }>(`({
      values: [...document.querySelectorAll('${INSPECTOR} [data-field=messageType] [data-value]')].map(b => b.dataset.value),
      on: document.querySelector('${INSPECTOR} [data-field=messageType] [data-state=on]')?.dataset.value ?? '',
      label: !!document.querySelector('${INSPECTOR} [data-field=label]'),
    })`);
    check(
      `${tag}: a message's inspector shows its label and its kind, a call by default`,
      kinds.values.join() === 'sync,async,return' &&
        kinds.on === 'sync' &&
        kinds.label,
      JSON.stringify(kinds)
    );
    await picture(`sequence-${lang}-message-inspector`);
    // A message always ends on its lifelines: no side to set.
    check(
      `${tag}: a message's inspector offers no start or end side`,
      !(await exists(`${INSPECTOR} [data-section=ends]`)) &&
        !(await exists(`${INSPECTOR} [data-field=fromPort]`))
    );
    const kindWas = await docValue<string>(
      `doc.edges.find(e => e.id === ${js(message)})?.messageType ?? 'none'`
    );
    const kindBefore = await evaluate<number>(
      `${STORE}.getState().history.undo.length`
    );
    await click(
      await centreOf(`${INSPECTOR} [data-field=messageType] [data-value=async]`)
    );
    await Bun.sleep(120);
    const asyncKind = await docValue<string | undefined>(
      `doc.edges.find(e => e.id === ${js(message)})?.messageType`
    );
    const kindAfter = await evaluate<number>(
      `${STORE}.getState().history.undo.length`
    );
    await picture(`sequence-${lang}-message-inspector`);
    await evaluate(`${STORE}.undo()`);
    await Bun.sleep(60);
    const undone = await docValue<string | undefined>(
      `doc.edges.find(e => e.id === ${js(message)})?.messageType ?? 'none'`
    );
    check(
      `${tag}: choosing Async makes the message asynchronous, one undo step`,
      asyncKind === 'async' &&
        kindAfter === kindBefore + 1 &&
        undone === kindWas,
      JSON.stringify({ asyncKind, kindBefore, kindAfter, undone, kindWas })
    );
    // A rectangle placed between the two lifelines, inside the diagram,
    // becomes a participant there, never a loose box.
    await settle();
    await click(await centreOf('[data-slot=tool-rail] [data-shape=rect]'));
    const between = await evaluate<Point>(`(() => {
      const g = ${SESSION}.getGeometry().nodes;
      const p = g.find(n => n.id === 'p'), q = g.find(n => n.id === 'q');
      const c = ${SESSION}.viewport.toClient((p.x + p.w / 2 + q.x + q.w / 2) / 2, p.y + p.h + 8);
      return { x: c.x, y: c.y };
    })()`);
    await click(between);
    await until(`${STORE}.getState().doc.nodes.length === 3`, 3000);
    await Bun.sleep(400);
    const participants = await evaluate<string>(
      `${STORE}.getState().doc.nodes.map(n => n.shape === 'lifeline' ? (['p', 'q'].includes(n.id) ? n.id : 'new') : 'box:' + n.id).join()`
    );
    await picture(`sequence-${lang}-shape-placed`);
    check(
      `${tag}: a shape placed in a sequence diagram becomes a lifeline between the two it falls between`,
      participants === 'p,new,q',
      participants
    );
    await settle();
    await evaluate(`${STORE}.undo()`);
    await need(`${STORE}.getState().doc.nodes.length === 2`, 3000);
    await Bun.sleep(300);
    // The element list draws each node as what it is: a lifeline as its
    // head over its line, a node that is its icon as that icon (or a
    // plain node mark while it names none), a text element as a letter;
    // never the line's picture.
    const glyphOf = (id: string) =>
      evaluate<string>(`(() => {
        const svg = document.querySelector('${TREE} [role=treeitem][data-id="${id}"] svg');
        return svg?.dataset.glyph ?? svg?.dataset.slot ?? '';
      })()`);
    const lifelineGlyph = await glyphOf('p');
    await evaluate(
      `${STORE}.load(${js({
        version: 1,
        nodes: [
          { id: 'i', shape: 'icon', icon: 'bell', label: t[6], x: 0, y: 0 },
          { id: 'j', shape: 'icon', label: t[7], x: 200, y: 0 },
          { id: 'w', shape: 'text', label: t[5], x: 400, y: 0 },
        ],
        edges: [],
      })})`
    );
    await need(`(${SESSION}?.getGeometry()?.nodes.length ?? 0) === 3`, WAIT_MS);
    await Bun.sleep(300);
    const glyphs = {
      lifeline: lifelineGlyph,
      icon: await glyphOf('i'),
      none: await glyphOf('j'),
      text: await glyphOf('w'),
    };
    await picture(`elements-${lang}-icon-and-text`);
    check(
      `${tag}: the element list draws a lifeline, an icon node and a text element as what they are`,
      glyphs.lifeline === 'lifeline' &&
        glyphs.icon === 'icon-picture' &&
        glyphs.none === 'node' &&
        glyphs.text === 'text',
      JSON.stringify(glyphs)
    );
    check(
      `${tag}: no console errors`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }

  // The inspector's Stack row: a plain frame holding three placed nodes
  // is made to stack down, its nodes lining up in a column in the order
  // they were drawn top to bottom and losing their places, the frame
  // staying where it was; one is dragged to another turn; Across keeps
  // that order in a row; the gap is set; None gives each member the
  // place it is drawn at, so nothing moves; and undo goes all the way
  // back. A mind map's frame has no such row. In English in light and in
  // Arabic in dark, with pictures of each.
  for (const lang of ['en', 'ar'] as const) {
    const tag = `stack row (${lang})`;
    console.log(`\n-- ${tag}`);
    const L = lang === 'ar' ? EDITOR_LABELS_AR : EDITOR_LABELS;
    const t =
      lang === 'ar'
        ? ['المراحل', 'الفكرة', 'التصميم', 'الإطلاق']
        : ['Stages', 'Idea', 'Design', 'Launch'];
    const plain: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      groups: [{ id: 'f', label: t[0] }],
      nodes: [
        { id: 'mid', label: t[2], x: 260, y: 200, w: 140, h: 56, group: 'f' },
        { id: 'top', label: t[1], x: 120, y: 80, w: 140, h: 56, group: 'f' },
        { id: 'end', label: t[3], x: 180, y: 320, w: 140, h: 56, group: 'f' },
      ],
      edges: [],
    };
    const members = ['mid', 'top', 'end'];
    check(
      `${tag}: the editor is drawn`,
      await load(lang === 'ar' ? '?theme=dark&lang=ar' : '')
    );
    await evaluate(`${STORE}.load(${js(plain)})`);
    await need(`(${SESSION}?.getGeometry()?.nodes.length ?? 0) === 3`, WAIT_MS);
    await Bun.sleep(400);
    const start = await docValue<string>('JSON.stringify(doc)');
    /** The drawn boxes of the members and the frame. */
    const drawn = () =>
      evaluate<Record<string, { x: number; y: number; w: number; h: number }>>(
        `(() => { const g = ${SESSION}.getGeometry(); const out = {}; for (const b of [...g.nodes, ...g.groups]) out[b.id] = { x: b.x, y: b.y, w: b.w, h: b.h }; return out; })()`
      );
    const order = () =>
      docValue<string>(
        "doc.nodes.filter(n => n.group === 'f').map(n => n.id).join()"
      );
    const placed = () =>
      docValue<boolean>(
        "doc.nodes.filter(n => n.group === 'f').some(n => n.x !== undefined || n.y !== undefined)"
      );
    const choice = (way: string) =>
      `${field('stack')} button[data-value="${way}"]`;
    await select('f');
    await need(`!!document.querySelector(${js(field('stack'))})`, 3000);
    const words = await evaluate<string[]>(
      `[...document.querySelectorAll(${js(`${field('stack')} button`)})].map(b => b.textContent)`
    );
    check(
      `${tag}: a plain frame's inspector offers the Stack row with None, Down and Across, None chosen, and no gap`,
      words.join() ===
        [L.stackAxes.none, L.stackAxes.down, L.stackAxes.across].join() &&
        (await evaluate<string>(
          `document.querySelector(${js(field('stack'))}).dataset.value`
        )) === 'none' &&
        !(await exists(field('stack-gap'))),
      words.join()
    );
    await picture(`stack-${lang}-row-none`);
    const before = await drawn();

    // Down: a column in the old top to bottom order, no places, the frame
    // where it was.
    await click(await centreOf(choice('down')));
    await need(
      `${STORE}.getState().doc.groups[0].layout?.name === 'stack' && (${SESSION}?.getGeometry()?.nodes.length ?? 0) === 3`,
      3000
    );
    await Bun.sleep(300);
    const down = await drawn();
    const column = ['top', 'mid', 'end'].map(id => down[id]);
    check(
      `${tag}: Down lines the nodes up in a column in their old top to bottom order and takes their places away`,
      (await order()) === 'top,mid,end' &&
        !(await placed()) &&
        column.every(b => Math.abs((b?.x ?? 0) - (column[0]?.x ?? 1)) < 1) &&
        column.every(
          (b, i) => i === 0 || (b?.y ?? 0) > (column[i - 1]?.y ?? 0)
        ),
      `${await order()} ${JSON.stringify(column)}`
    );
    check(
      `${tag}: the frame stays where it was and the gap field shows the default`,
      Math.abs((down.f?.x ?? 0) - (before.f?.x ?? 1)) < 1 &&
        Math.abs((down.f?.y ?? 0) - (before.f?.y ?? 1)) < 1 &&
        (await evaluate<string>(
          `document.querySelector(${js(field('stack-gap'))})?.placeholder ?? ''`
        )) === '16',
      `${JSON.stringify(before.f)} ${JSON.stringify(down.f)}`
    );
    await picture(`stack-${lang}-row-down`);

    // A drag puts the last node first.
    const first = down.top as { x: number; y: number; w: number; h: number };
    const firstTop = await centreOf(
      `${NODES}[data-drawsmith-id="top"] .drawsmith-shape`
    );
    await drag(await nodeCentre('end'), {
      x: firstTop.x,
      y: firstTop.y - (first.h / 2) * 0.6,
    });
    await until(`${STORE}.getState().doc.nodes[0].id === 'end'`, 3000);
    await Bun.sleep(300);
    check(
      `${tag}: a node dragged to the top of the stack takes the first turn`,
      (await order()) === 'end,top,mid' && !(await placed()),
      await order()
    );

    // Across keeps that order, in a row.
    await select('f');
    await need(`!!document.querySelector(${js(choice('across'))})`, 3000);
    await click(await centreOf(choice('across')));
    await need(
      `${STORE}.getState().doc.groups[0].layout?.axis === 'across'`,
      3000
    );
    await Bun.sleep(300);
    const across = await drawn();
    const row = ['end', 'top', 'mid'].map(id => across[id]);
    check(
      `${tag}: Across keeps the order and puts the nodes in a row`,
      (await order()) === 'end,top,mid' &&
        row.every(b => Math.abs((b?.y ?? 0) - (row[0]?.y ?? 1)) < 1) &&
        row.every((b, i) => i === 0 || (b?.x ?? 0) > (row[i - 1]?.x ?? 0)),
      `${await order()} ${JSON.stringify(row)}`
    );

    // The gap.
    await typeInto(field('stack-gap'), '40');
    await press(KEYS.Enter);
    await need(`${STORE}.getState().doc.groups[0].layout?.gap === 40`, 3000);
    await Bun.sleep(300);
    const spaced = await drawn();
    const a = spaced.end as { x: number; w: number };
    const b = spaced.top as { x: number };
    check(
      `${tag}: the gap set in its field is written and drawn between the nodes`,
      Math.abs(b.x - (a.x + a.w) - 40) < 1,
      JSON.stringify(spaced)
    );
    await picture(`stack-${lang}-row-across`);

    // None: each member is placed where it is drawn, and nothing moves.
    await click(await centreOf(choice('none')));
    await need(`${STORE}.getState().doc.groups[0].layout === undefined`, 3000);
    await Bun.sleep(400);
    const after = await drawn();
    const kept = members.every(id => {
      const was = spaced[id];
      const now = after[id];
      return (
        !!was &&
        !!now &&
        Math.abs(was.x - now.x) < 1 &&
        Math.abs(was.y - now.y) < 1
      );
    });
    const places = await docValue<{ id: string; x?: number; y?: number }[]>(
      'doc.nodes.map(n => ({ id: n.id, x: n.x, y: n.y }))'
    );
    check(
      `${tag}: None gives each node the place it is drawn at, and nothing moves`,
      kept &&
        places.every(
          p =>
            Math.abs((p.x ?? -1e9) - (spaced[p.id]?.x ?? 0)) <= 1 &&
            Math.abs((p.y ?? -1e9) - (spaced[p.id]?.y ?? 0)) <= 1
        ) &&
        Math.abs((after.f?.x ?? 0) - (spaced.f?.x ?? 1)) < 1 &&
        Math.abs((after.f?.y ?? 0) - (spaced.f?.y ?? 1)) < 1,
      `${JSON.stringify(spaced)} ${JSON.stringify(after)}`
    );

    // Undo all the way back: None, the gap, Across, the drag and Down.
    let steps = 0;
    while (
      steps < 8 &&
      (await docValue<string>('JSON.stringify(doc)')) !== start
    ) {
      await evaluate(`${STORE}.undo()`);
      await Bun.sleep(60);
      steps++;
    }
    check(
      `${tag}: undo goes back to the plain frame in five steps`,
      steps === 5 && (await docValue<string>('JSON.stringify(doc)')) === start,
      String(steps)
    );

    // A mind map's frame is not offered a stack: the map places its topics.
    await evaluate(
      `${STORE}.load(${js({
        version: 1,
        kind: 'mindmap',
        groups: [{ id: 'g', label: t[0] }],
        nodes: [
          { id: 'r', label: t[1], group: 'g' },
          { id: 'c', label: t[2] },
        ],
        edges: [{ id: 'e', from: 'r', to: 'c' }],
      })})`
    );
    await need(`(${SESSION}?.getGeometry()?.nodes.length ?? 0) === 2`, WAIT_MS);
    await select('g');
    await need(
      `!!document.querySelector(${js(INSPECTOR)} + ' [data-section=frame]')`,
      3000
    );
    check(
      `${tag}: a mind map's frame has no Stack row`,
      !(await exists(field('stack')))
    );
    check(
      `${tag}: no console errors`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }

  // Fit to contents: a frame resized by a handle keeps its bounds and no
  // longer follows its members, and the inspector's Frame section then
  // offers a button that takes the bounds off, so the frame hugs its
  // members again, as one undo step. In English in light and in Arabic in
  // dark, with pictures of each.
  for (const lang of ['en', 'ar'] as const) {
    const tag = `fit to contents (${lang})`;
    console.log(`\n-- ${tag}`);
    const L = lang === 'ar' ? EDITOR_LABELS_AR : EDITOR_LABELS;
    const t =
      lang === 'ar' ? ['الطلبات', 'استلام', 'شحن'] : ['Orders', 'Take', 'Ship'];
    check(
      `${tag}: the editor is drawn`,
      await load(lang === 'ar' ? '?theme=dark&lang=ar' : '')
    );
    await evaluate(
      `${STORE}.load(${js({
        version: 1,
        kind: 'flowchart',
        groups: [{ id: 'f', label: t[0] }],
        nodes: [
          { id: 'a', label: t[1], x: 120, y: 120, w: 140, h: 56, group: 'f' },
          { id: 'b', label: t[2], x: 340, y: 120, w: 140, h: 56, group: 'f' },
        ],
        edges: [],
      } satisfies DiagramDoc)})`
    );
    await need(`(${SESSION}?.getGeometry()?.nodes.length ?? 0) === 2`, WAIT_MS);
    await Bun.sleep(400);
    const frameBox = () =>
      evaluate<{ x: number; y: number; w: number; h: number } | null>(
        `(() => { const b = ${SESSION}.getGeometry()?.groups.find(g => g.id === 'f'); return b ? { x: b.x, y: b.y, w: b.w, h: b.h } : null; })()`
      );
    const same = (
      p: { x: number; y: number; w: number; h: number } | null,
      q: { x: number; y: number; w: number; h: number } | null
    ) =>
      !!p &&
      !!q &&
      Math.abs(p.x - q.x) < 1 &&
      Math.abs(p.y - q.y) < 1 &&
      Math.abs(p.w - q.w) < 1 &&
      Math.abs(p.h - q.h) < 1;
    const fitted = await frameBox();
    const button = `${INSPECTOR} [data-section=frame] [data-action=fit-to-contents]`;
    await select('f');
    await need(
      `!!document.querySelector(${js(`${INSPECTOR} [data-section=frame]`)})`,
      3000
    );
    check(
      `${tag}: a frame that follows its members is offered no Fit to contents`,
      !(await exists(button))
    );

    // A drag on the bottom right handle makes it larger, which stores
    // bounds of its own.
    const handle = await centreOf('[data-drawsmith-handle="se"]');
    await drag(handle, { x: handle.x + 120, y: handle.y + 90 });
    await need(`${STORE}.getState().doc.groups[0].w !== undefined`, 3000);
    await Bun.sleep(300);
    const resized = await frameBox();
    check(
      `${tag}: a frame resized by a handle keeps its larger bounds`,
      !!resized &&
        !!fitted &&
        resized.w > fitted.w + 60 &&
        resized.h > fitted.h + 60,
      `${JSON.stringify(fitted)} ${JSON.stringify(resized)}`
    );
    await need(`!!document.querySelector(${js(button)})`, 3000);
    const text = await evaluate<string>(
      `document.querySelector(${js(button)}).textContent`
    );
    check(
      `${tag}: the Frame section now offers "${L.fitToContents}"`,
      text === L.fitToContents,
      text
    );
    await picture(`fit-to-contents-${lang}-offered`);

    // Pressed, the frame hugs its members again as one step.
    const steps = await evaluate<number>(
      `${STORE}.getState().history.undo.length`
    );
    await click(await centreOf(button));
    await need(`${STORE}.getState().doc.groups[0].w === undefined`, 3000);
    await Bun.sleep(400);
    const hugged = await frameBox();
    check(
      `${tag}: pressed, it takes the bounds off and the frame hugs its members as it did, in one step named "${L.fitToContents}"`,
      same(hugged, fitted) &&
        (await docValue<boolean>(
          "['x', 'y', 'w', 'h'].every(k => doc.groups[0][k] === undefined)"
        )) &&
        (await evaluate<number>(`${STORE}.getState().history.undo.length`)) ===
          steps + 1 &&
        (await evaluate<string>(
          `${STORE}.getState().history.undo[0].name.label`
        )) === L.fitToContents,
      `${JSON.stringify(fitted)} ${JSON.stringify(hugged)}`
    );
    check(
      `${tag}: the button goes once the frame follows its members`,
      !(await exists(button))
    );
    await picture(`fit-to-contents-${lang}-fitted`);

    // Undo gives the resized bounds back.
    await evaluate(`${STORE}.undo()`);
    await need(`${STORE}.getState().doc.groups[0].w !== undefined`, 3000);
    await Bun.sleep(400);
    check(
      `${tag}: undo restores the size the handle gave it`,
      same(await frameBox(), resized),
      JSON.stringify(await frameBox())
    );
    check(
      `${tag}: no console errors`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }

  // The element list's menu and the four ways of arranging: a right click
  // on a row opens the canvas's menu for that row's element, selecting it
  // first, or for the whole selection when the row is part of it; a row
  // of the menu acts on it; Escape gives focus back to the list; Shift+F10
  // opens it for the row the keys are on. And the inspector's Arrange
  // section offers all the way to the front, one step forward, one step
  // backward and all the way to the back, each off only when it would
  // change nothing.
  console.log('\n-- the element list menu and arrange');
  {
    const tag = 'list menu';
    check(`${tag}: the editor is drawn`, await load(''));
    const row = (id: string) => `${TREE} [role=treeitem][data-id="${id}"]`;
    const MENU = '[data-slot=context-menu-content]';
    const selection = () =>
      evaluate<string[]>(`[...${STORE}.getState().selection]`);
    const menuRows = () =>
      evaluate<string[]>(
        `[...document.querySelectorAll('${MENU} [role=menuitem]')].map(el => el.dataset.command ?? el.dataset.action ?? '')`
      );
    const rightClick = async (at: Point): Promise<boolean> => {
      await browser.mouse('move', at);
      await browser.mouse('down', at, { button: 'right', clickCount: 1 });
      await browser.mouse('up', at, { button: 'right', clickCount: 1 });
      return until(`!!document.querySelector('${MENU}')`, 2000);
    };
    const shut = () => until(`!document.querySelector('${MENU}')`, 2000);
    await select('cart');
    const opened = await rightClick(await centreOf(row('ship')));
    const rows = await menuRows();
    const picked = await selection();
    await picture('list-menu-1-on-a-row');
    check(
      `${tag}: a right click on a row selects its element and opens the canvas's menu for it`,
      opened &&
        picked.join() === 'ship' &&
        ['duplicate', 'bringForward', 'sendBackward', 'deleteElements'].every(
          r => rows.includes(r)
        ),
      `${picked} / ${rows.join(' | ')}`
    );
    const before = await evaluate<number>(
      `${STORE}.getState().doc.nodes.length`
    );
    await click(await centreOf(`${MENU} [data-command=duplicate]`));
    await shut();
    await Bun.sleep(200);
    check(
      `${tag}: a row of that menu acts on the element`,
      (await evaluate<number>(`${STORE}.getState().doc.nodes.length`)) ===
        before + 1
    );
    await evaluate(`${STORE}.undo()`);
    await Bun.sleep(200);

    // Part of a selection: the selection stays, and Escape gives focus
    // back to the list.
    await select('cart', 'ship');
    await focus(TREE);
    const again = await rightClick(await centreOf(row('ship')));
    const both = await selection();
    await press(KEYS.Escape);
    const closed = await shut();
    await Bun.sleep(120);
    const backToTree = await evaluate<boolean>(
      "document.activeElement?.getAttribute('role') === 'tree'"
    );
    check(
      `${tag}: on a row that is part of the selection the menu is the selection's, and Escape gives focus back to the list`,
      again &&
        ['cart', 'ship'].every(id => both.includes(id)) &&
        both.length === 2 &&
        closed &&
        backToTree,
      `${both} / closed ${closed} / tree ${backToTree}`
    );

    // By key, for the row the keys are on.
    await click(await centreOf(row('email')));
    await focus(TREE);
    await press(KEYS.F10, SHIFT);
    const byKey = await until(`!!document.querySelector('${MENU}')`, 2000);
    const keyed = await selection();
    await press(KEYS.Escape);
    await shut();
    check(
      `${tag}: Shift+F10 in the list opens the menu for the row the keys are on`,
      byKey && keyed.join() === 'email',
      `${byKey} / ${keyed}`
    );

    // Arrange: two nodes one over the other, clear of everything else.
    const bounds = await evaluate<{ x: number; y: number; h: number }>(
      `(() => { const b = ${SESSION}.getGeometry().bounds; return { x: b.x, y: b.y, h: b.h }; })()`
    );
    const under = {
      id: 'under',
      label: 'Under',
      x: Math.round(bounds.x),
      y: Math.round(bounds.y + bounds.h + 80),
    };
    const over = { ...under, id: 'over', label: 'Over', x: under.x + 40 };
    await evaluate(
      `${STORE}.apply([{ op: 'add', node: ${js(under)} }, { op: 'add', node: ${js(over)} }], { source: 'user' })`
    );
    await need(
      `(${SESSION}?.getGeometry()?.nodes ?? []).some(n => n.id === 'over')`
    );
    await select('over');
    const ORDER = [
      'bringToFront',
      'bringForward',
      'sendBackward',
      'sendToBack',
    ] as const;
    const button = (name: string) =>
      `[data-section=arrange] [data-command=${name}]`;
    /** Each arrange button as `name:on` or `name:off`, with its name. */
    const buttons = () =>
      evaluate<{ state: string; label: string }[]>(
        `${js(ORDER.map(button))}.map(sel => { const b = document.querySelector(sel); return { state: !b ? 'missing' : b.getAttribute('aria-disabled') === 'true' ? 'off' : 'on', label: b?.getAttribute('aria-label') ?? '' }; })`
      );
    const atFront = await buttons();
    await picture('arrange-1-four-buttons');
    check(
      `${tag}: Arrange offers the four, named by how far each goes, and at the front only the two that send back are on`,
      atFront.map(b => b.state).join() === 'off,off,on,on' &&
        atFront.map(b => b.label).join('|') ===
          ORDER.map(name => DEFAULT_LABELS.commands[name]).join('|'),
      JSON.stringify(atFront)
    );
    await click(await centreOf(button('sendBackward')));
    await Bun.sleep(200);
    const order = await evaluate<string[]>(
      `${STORE}.getState().doc.nodes.map(n => n.id).filter(id => id === 'under' || id === 'over')`
    );
    const behind = await buttons();
    check(
      `${tag}: one step backward passes the node it overlaps, and then the two that bring forward are on`,
      order.join() === 'over,under' &&
        behind[0]?.state === 'on' &&
        behind[1]?.state === 'on',
      `${order} / ${JSON.stringify(behind)}`
    );
    await click(await centreOf(button('bringToFront')));
    await Bun.sleep(200);
    const front = await buttons();
    check(
      `${tag}: all the way to the front puts it back, and that button is off again`,
      front.map(b => b.state).join() === 'off,off,on,on',
      JSON.stringify(front)
    );
    const violations = (await axeViolations(browser)).map(describeViolation);
    check(
      `${tag}: axe finds no violations with the four buttons shown`,
      violations.length === 0,
      violations.join('; ')
    );
    check(
      `${tag}: no console errors`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }

  // A line's label place: the inspector's row says Automatic, or Set with
  // a Reset button that gives it back; the line's menu offers Reset label
  // place while it is set; axe with the row shown; pictures in light, dark
  // and Arabic.
  for (const state of [
    { name: 'light', query: '', lang: 'en' },
    { name: 'dark', query: '?theme=dark', lang: 'en' },
    { name: 'ar', query: '?lang=ar', lang: 'ar' },
  ] as const) {
    const tag = `label place (${state.name})`;
    console.log(`\n-- ${tag}`);
    const dictionary = state.lang === 'ar' ? EDITOR_LABELS_AR : EDITOR_LABELS;
    const words = {
      automatic: dictionary.labelPlaceAutomatic,
      set: dictionary.labelPlaceSet,
      reset: dictionary.resetLabelPlace,
    };
    check(`${tag}: the editor is drawn`, await load(state.query));
    const id = await docValue<string>(
      "doc.edges.find(e => e.from === 'paid' && e.to === 'pick').id"
    );
    const placeOf = () =>
      docValue<number | null>(
        `doc.edges.find(e => e.id === ${js(id)}).labelAt ?? null`
      );
    const rowText = () =>
      evaluate<string>(
        `document.querySelector(${js(field('label-place'))})?.textContent ?? ''`
      );
    const RESET = `${field('label-place')} [data-action=reset-label-place]`;
    await select(id);
    check(
      `${tag}: a selected line's row says its label is placed automatically, with nothing to give back`,
      (await rowText()).includes(words.automatic) && !(await exists(RESET)),
      await rowText()
    );
    await evaluate(
      `${SESSION}.perform({ type: 'command', name: 'setLabelAt', args: { id: ${js(id)}, at: 0.35, offset: 18 } })`
    );
    await Bun.sleep(300);
    check(
      `${tag}: once placed by hand it says Set, with Reset`,
      (await rowText()).includes(words.set) &&
        (await evaluate<string>(
          `document.querySelector(${js(RESET)})?.getAttribute('aria-label') ?? ''`
        )) === words.reset,
      await rowText()
    );
    const violations = (await axeViolations(browser)).map(describeViolation);
    check(
      `${tag}: axe finds no violations with the row shown`,
      violations.length === 0,
      violations.join('; ')
    );
    await picture(`label-place-${state.name}`);
    await click(await centreOf(RESET));
    await Bun.sleep(300);
    check(
      `${tag}: Reset gives the label back, and the row says so`,
      (await placeOf()) === null && (await rowText()).includes(words.automatic)
    );
    // The menu's row, offered only while the label is set.
    await focus('.drawsmith-canvas svg');
    await press(KEYS.F10, SHIFT);
    await need("!!document.querySelector('[data-slot=context-menu-content]')");
    const ROW = '[data-slot=context-menu-content] [data-command=setLabelAt]';
    const offeredUnset = await exists(ROW);
    await press(KEYS.Escape);
    await Bun.sleep(150);
    await evaluate(
      `${SESSION}.perform({ type: 'command', name: 'setLabelAt', args: { id: ${js(id)}, at: 0.6 } })`
    );
    await Bun.sleep(300);
    await select(id);
    await focus('.drawsmith-canvas svg');
    await press(KEYS.F10, SHIFT);
    await need("!!document.querySelector('[data-slot=context-menu-content]')");
    const named = await evaluate<string>(
      `document.querySelector(${js(ROW)})?.textContent.replace(/\\s+/g, ' ').trim() ?? ''`
    );
    if (named) await click(await centreOf(ROW));
    await Bun.sleep(300);
    check(
      `${tag}: the line's menu offers "${words.reset}" only while it is set, and it gives the label back`,
      !offeredUnset && named === words.reset && (await placeOf()) === null,
      `${offeredUnset} ${named}`
    );
    check(
      `${tag}: no console errors`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }

  // A lifeline's place and size: its header's size and its tail's length,
  // each Automatic until set, typed, and given back by Reset; a tail typed
  // shorter than its last message stops there; axe with the rows shown;
  // pictures in light and Arabic.
  for (const state of [
    { name: 'light', query: '', lang: 'en' },
    { name: 'ar', query: '?lang=ar', lang: 'ar' },
  ] as const) {
    const tag = `lifeline sizes (${state.name})`;
    console.log(`\n-- ${tag}`);
    const dictionary = state.lang === 'ar' ? EDITOR_LABELS_AR : EDITOR_LABELS;
    check(`${tag}: the editor is drawn`, await load(state.query));
    const SEQ: DiagramDoc = {
      version: 1,
      kind: 'sequence',
      nodes: [
        { id: 'web', label: 'Web app', shape: 'lifeline' },
        { id: 'api', label: 'API', shape: 'lifeline' },
      ],
      edges: [
        { id: 'ask', from: 'web', to: 'api', variant: 'message', label: 'ask' },
        {
          id: 'tell',
          from: 'api',
          to: 'web',
          variant: 'message',
          label: 'tell',
        },
      ],
    };
    await evaluate(`${STORE}.load(${js(SEQ)})`);
    await need(`(${SESSION}?.getGeometry()?.edges.length ?? 0) === 2`);
    await select('api');
    const rowText = (name: string) =>
      evaluate<string>(
        `document.querySelector(${js(field(name))})?.textContent ?? ''`
      );
    const RESET_TAIL = `${field('tail')} [data-action=reset-tail]`;
    const TAIL = `${field('tail')} input`;
    check(
      `${tag}: a selected lifeline shows its header size and its tail, both Automatic`,
      (await exists(TAIL)) &&
        (await exists(field('w'))) &&
        (await rowText('tail')).includes(dictionary.labelPlaceAutomatic) &&
        (await rowText('header-size')).includes(
          dictionary.labelPlaceAutomatic
        ) &&
        !(await exists(RESET_TAIL)),
      `${await rowText('tail')} | ${await rowText('header-size')}`
    );
    await typeInto(TAIL, '240');
    await press(KEYS.Enter);
    await Bun.sleep(300);
    check(
      `${tag}: a length typed is the tail's, and the row says Set with Reset`,
      (await nodeOf('api', 'stem')) === 240 &&
        (await rowText('tail')).includes(dictionary.labelPlaceSet) &&
        (await exists(RESET_TAIL)),
      String(await nodeOf('api', 'stem'))
    );
    await typeInto(field('w'), '180');
    await press(KEYS.Enter);
    await Bun.sleep(300);
    check(
      `${tag}: a width typed is the header's, with no place written`,
      (await nodeOf('api', 'w')) === 180 &&
        (await nodeOf('api', 'x')) === undefined &&
        (await rowText('header-size')).includes(dictionary.labelPlaceSet)
    );
    const violations = (await axeViolations(browser)).map(describeViolation);
    check(
      `${tag}: axe finds no violations with the rows shown`,
      violations.length === 0,
      violations.join('; ')
    );
    await picture(`lifeline-sizes-${state.name}`);
    await click(await centreOf(RESET_TAIL));
    await click(
      await centreOf(`${field('header-size')} [data-action=reset-header-size]`)
    );
    await Bun.sleep(300);
    check(
      `${tag}: Reset gives the tail and the header back to the layout`,
      (await nodeOf('api', 'stem')) === undefined &&
        (await nodeOf('api', 'w')) === undefined
    );
    await typeInto(TAIL, '1');
    await press(KEYS.Enter);
    await Bun.sleep(300);
    const least = await nodeOf('api', 'stem');
    const lastLine = await evaluate<number>(
      `${SESSION}.getGeometry().edges.find(e => e.id === 'tell').points[0].y`
    );
    const head = await evaluate<{ y: number; h: number }>(
      `${SESSION}.getGeometry().nodes.find(n => n.id === 'api')`
    );
    check(
      `${tag}: a tail typed too short stops at the last message on it`,
      typeof least === 'number' &&
        Math.abs(head.y + head.h + least - lastLine) < 2,
      `${least} ${lastLine}`
    );
    check(
      `${tag}: no console errors`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }

  // The rows of a table in the inspector, by keys only: a cell typed and
  // kept by Enter, which moves to the same column of the next row and on
  // the last row adds one; Escape putting the old words back; Tab walking
  // the fields and the line's buttons, which move and delete rows by key;
  // a key chosen by key; the stereotype; each change one undo step; a
  // class's parts named and its visibility chosen; axe with the grid
  // shown; then on a coarse pointer the buttons a finger's size and Add
  // row tapped. In English and Arabic, with pictures.
  for (const state of [
    { name: 'light', query: '', lang: 'en' },
    { name: 'ar', query: '?lang=ar', lang: 'ar' },
  ] as const) {
    const tag = `rows (${state.name})`;
    console.log(`\n-- ${tag}`);
    const dictionary = state.lang === 'ar' ? EDITOR_LABELS_AR : EDITOR_LABELS;
    check(`${tag}: the editor is drawn`, await load(state.query));
    const ROWS = ['PK\tid\tbigint', '\tuser_id\tbigint', '\tnote\ttext'];
    const ER: DiagramDoc = {
      version: 1,
      kind: 'er',
      nodes: [
        {
          id: 'orders',
          label: 'Orders',
          compartments: [ROWS],
        },
      ],
      edges: [],
    };
    await evaluate(`${STORE}.load(${js(ER)})`);
    await need(`(${SESSION}?.getGeometry()?.nodes.length ?? 0) === 1`);
    await select('orders');
    const SECTION = `${INSPECTOR} [data-section=rows]`;
    const cell = (row: number, column: number) =>
      `${SECTION} [data-cell="0:${row}:${column}"]`;
    const line = (row: number, action: string) =>
      `${SECTION} li[data-row="${row}"] [data-action=${action}]`;
    const rowsNow = () =>
      evaluate<string[]>(`${STORE}.getState().doc.nodes[0].compartments[0]`);
    const active = () =>
      evaluate<string>(
        "document.activeElement?.getAttribute('data-cell') ?? document.activeElement?.getAttribute('data-action') ?? ''"
      );
    const lines = await evaluate<number>(
      `document.querySelectorAll(${js(`${SECTION} li[data-row]`)}).length`
    );
    const typeName = await evaluate<string>(
      `document.querySelector(${js(cell(1, 2))})?.getAttribute('aria-label') ?? ''`
    );
    check(
      `${tag}: a selected table shows its rows as a grid, each field named by its column and row`,
      lines === 3 &&
        typeName === dictionary.rowCell(dictionary.rowColumn('type', 3), 2, 3),
      `${lines} lines, ${typeName}`
    );

    await typeInto(cell(1, 2), 'int');
    await press(KEYS.Enter);
    await Bun.sleep(200);
    const afterEnter = await rowsNow();
    const current = await evaluate<string | null>(
      `document.querySelector(${js(`${SECTION} li[data-current]`)})?.getAttribute('data-row') ?? null`
    );
    check(
      `${tag}: Enter keeps a typed cell and moves to the same column of the next row, which is current`,
      afterEnter[1] === '\tuser_id\tint' &&
        (await active()) === '0:2:2' &&
        current === '2',
      `${JSON.stringify(afterEnter)} ${await active()} ${current}`
    );
    await typeInto(cell(2, 2), 'zzz');
    await press(KEYS.Escape);
    await Bun.sleep(100);
    check(
      `${tag}: Escape puts a cell's words back`,
      (await evaluate<string>(
        `document.querySelector(${js(cell(2, 2))}).value`
      )) === 'text' && (await rowsNow())[2] === '\tnote\ttext'
    );
    await typeInto(cell(2, 2), 'varchar');
    await press(KEYS.Enter);
    await Bun.sleep(300);
    const added = await rowsNow();
    check(
      `${tag}: Enter on the last row keeps it, adds a row and opens the same column there`,
      added.length === 4 &&
        added[2] === '\tnote\tvarchar' &&
        (await active()) === '0:3:2',
      `${JSON.stringify(added)} ${await active()}`
    );

    // A line's buttons, from its last field; the last line's Move row
    // down is off, so the walk starts on the line above.
    await focus(cell(2, 3));
    const walked: string[] = [];
    for (let i = 0; i < 3; i++) {
      await press(KEYS.Tab, TAB_WALK[ENGINE]);
      walked.push(await active());
    }
    check(
      `${tag}: Tab walks from the last field of a line to its three buttons`,
      walked.join() === 'move-row-up,move-row-down,delete-row',
      walked.join()
    );
    await focus(line(3, 'delete-row'));
    await press(KEYS.Enter);
    await Bun.sleep(300);
    check(
      `${tag}: Delete row by key takes the row away`,
      (await rowsNow()).length === 3,
      JSON.stringify(await rowsNow())
    );
    await focus(line(1, 'move-row-up'));
    await press(KEYS.Enter);
    await Bun.sleep(300);
    const moved = await rowsNow();
    check(
      `${tag}: Move row up by key moves it one place`,
      moved[0] === '\tuser_id\tint' && moved[1] === 'PK\tid\tbigint',
      JSON.stringify(moved)
    );

    await focus(`${SECTION} li[data-row="2"] [data-field=key]`);
    await press(KEYS.Enter);
    await need("!!document.querySelector('[data-slot=select-content]')");
    await press(KEYS.ArrowDown);
    await press(KEYS.ArrowDown);
    await press(KEYS.Enter);
    await Bun.sleep(300);
    check(
      `${tag}: a key chosen by key is written in the key cell`,
      (await rowsNow())[2] === 'FK\tnote\tvarchar',
      JSON.stringify(await rowsNow())
    );
    await typeInto(field('stereotype'), 'table');
    await press(KEYS.Enter);
    await Bun.sleep(200);
    check(
      `${tag}: the stereotype typed is the node's`,
      (await nodeOf('orders', 'stereotype')) === 'table'
    );
    const violations = (await axeViolations(browser)).map(describeViolation);
    check(
      `${tag}: axe finds no violations with the rows shown`,
      violations.length === 0,
      violations.join('; ')
    );
    await picture(`rows-${state.name}`);
    // The history list names each change as the built-in command it ran,
    // newest first.
    const engine = state.lang === 'ar' ? EDITOR_AR : DEFAULT_LABELS;
    const step = (command: string, value?: string): string =>
      stepLabel(
        {
          command,
          ids: ['orders'],
          names: ['Orders'],
          ...(value !== undefined ? { value } : {}),
        },
        engine
      );
    const steps = [
      step('patch'),
      step('setRow'),
      step('moveRow', 'before'),
      step('removeRow'),
      step('addRow'),
      step('setRow'),
      step('setRow'),
    ];
    const named = await evaluate<string[]>(
      "[...document.querySelectorAll('[data-slot=history-list] [role=option]')].sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top)).map(r => r.querySelector('[data-slot=history-title]').textContent).slice(0, 7)"
    );
    check(
      `${tag}: the history list names each row change by its command, in ${state.lang === 'ar' ? 'Arabic' : 'English'}`,
      JSON.stringify(named) === JSON.stringify(steps),
      JSON.stringify(named)
    );
    // Seven changes: a cell, a cell and a row by Enter, a row deleted, a
    // row moved, a key and the stereotype.
    const first = `JSON.stringify(doc.nodes[0].compartments[0]) === ${js(JSON.stringify(ROWS))} && doc.nodes[0].stereotype === undefined`;
    let back = -1;
    for (let n = 0; n <= 9; n++) {
      if (await docValue<boolean>(first)) {
        back = n;
        break;
      }
      await evaluate(`${STORE}.undo()`);
      await Bun.sleep(30);
    }
    check(
      `${tag}: each change is one undo step (seven in all)`,
      back === 7,
      String(back)
    );

    const CLASS: DiagramDoc = {
      version: 1,
      kind: 'class',
      nodes: [
        {
          id: 'User',
          label: 'User',
          compartments: [['-name: String', '+age: int'], ['+login(): void']],
        },
      ],
      edges: [],
    };
    await evaluate(`${STORE}.load(${js(CLASS)})`);
    await need(`(${SESSION}?.getGeometry()?.nodes.length ?? 0) === 1`);
    await select('User');
    const legends = await evaluate<string[]>(
      `[...document.querySelectorAll(${js(`${SECTION} legend`)})].map(l => l.textContent)`
    );
    await focus(
      `${SECTION} [data-part="0"] li[data-row="1"] [data-field=visibility]`
    );
    await press(KEYS.Enter);
    await need("!!document.querySelector('[data-slot=select-content]')");
    await press(KEYS.ArrowDown);
    await press(KEYS.Enter);
    await Bun.sleep(300);
    check(
      `${tag}: a class names its two parts and a member's visibility is chosen by key`,
      legends.join() === `${dictionary.attributes},${dictionary.methods}` &&
        (await nodeOf('User', 'compartments[0][1]')) === '-age: int',
      `${legends.join()} ${await nodeOf('User', 'compartments[0][1]')}`
    );
    await picture(`rows-class-${state.name}`);

    if (browser.touch) {
      const heading = await centreOf(`${SECTION} legend`);
      await browser.touch('start', [{ ...heading, id: 1 }]);
      await browser.touch('end', []);
      await Bun.sleep(200);
      const size = await evaluate<{ coarse: boolean; w: number; h: number }>(
        `(() => { const b = document.querySelector(${js(`${SECTION} li[data-row="0"] [data-action=delete-row]`)}).getBoundingClientRect(); return { coarse: matchMedia('(pointer: coarse)').matches, w: b.width, h: b.height }; })()`
      );
      const at = await centreOf(
        `${SECTION} [data-part="1"] [data-action=add-row]`
      );
      await browser.touch('start', [{ ...at, id: 1 }]);
      await browser.touch('end', []);
      await Bun.sleep(300);
      check(
        `${tag}: on a coarse pointer a line's buttons are 44 px and Add row takes a finger`,
        size.coarse &&
          size.w >= 44 &&
          size.h >= 44 &&
          ((await nodeOf('User', 'compartments[1].length')) as number) === 2,
        JSON.stringify(size)
      );
      await browser.stopTouch?.();
    } else console.log(`     ${tag}: a finger is not driven in this engine`);
    check(
      `${tag}: no console errors`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }

  // Read-only, with a backdrop: the arrange rows are off, and a row
  // dragged into or out of the section changes nothing.
  {
    check('read-only backdrops: the editor is drawn', await load('?readonly'));
    // A program's own edits are not the person's, so they are made here.
    await evaluate(
      `${STORE}.apply([{ op: 'add', node: { id: 'sheet', x: -400, y: -400, w: 100, h: 100 } }, { op: 'update', id: 'paid', set: { backdrop: true } }], { source: 'user' })`
    );
    await need("!!document.querySelector('[data-slot=element-section]')");
    const before = await evaluate<string>(
      `JSON.stringify(${STORE}.getState().doc)`
    );
    await drag(
      await centreOf(`${TREE} [role=treeitem][data-id="sheet"]`),
      await centreOf('[data-slot=element-section]')
    );
    await drag(
      await centreOf(`${TREE} [role=treeitem][data-id="paid"]`),
      await centreOf(`${TREE} [role=treeitem][data-id="sheet"]`)
    );
    await select('paid');
    await focus('.drawsmith-canvas svg');
    await press(KEYS.F10, SHIFT);
    const opened = await until(
      "!!document.querySelector('[data-slot=context-menu-content]')",
      5000
    );
    // A read-only menu leaves the arrange rows out; any that are there
    // must be off.
    const ARRANGE =
      '[data-slot=context-menu-content] [data-command=sendBackward], [data-slot=context-menu-content] [data-command=bringForward]';
    const off =
      opened &&
      (await evaluate<boolean>(
        `[...document.querySelectorAll(${js(ARRANGE)})].every(el => el.getAttribute('aria-disabled') === 'true')`
      ));
    await evaluate(
      `[...document.querySelectorAll(${js(ARRANGE)})].forEach(el => el.click())`
    );
    await press(KEYS.Escape);
    await Bun.sleep(200);
    check(
      'read-only backdrops: the menu opens with no arrange row on, and the list drag changes nothing',
      off &&
        (await evaluate<string>(`JSON.stringify(${STORE}.getState().doc)`)) ===
          before
    );
  }

  // Read-only: every control that would change the diagram is off or not
  // there, and nothing the check tries changes it.
  console.log('\n-- read-only');
  {
    check('the read-only editor is drawn', await load('?readonly'));
    const before = await evaluate<string>(
      `JSON.stringify(${STORE}.getState().doc)`
    );
    const unchanged = async () =>
      (await evaluate<string>(`JSON.stringify(${STORE}.getState().doc)`)) ===
      before;
    // Controls that cannot change the diagram: choosing what is selected,
    // the view, the panels, export and the host's own.
    const VIEWING = [
      '[data-tool=select]',
      // The pan tool moves the view and nothing else.
      '[data-tool=pan]',
      '[data-toggle]',
      '[data-action=commands]',
      '[data-action=export]',
      '[data-action=fit]',
      '[data-action=zoom-in]',
      '[data-action=zoom-out]',
      '[data-action=show-minimap]',
      '[data-action=hide-minimap]',
      '[data-action=selectAll]',
      '[data-action=copy]',
      '[data-slot=zoom-control] *',
      '[data-slot=minimap] *',
      '[data-slot=document-action] *',
      '[role=treeitem]',
      '[data-slot=element-disclosure]',
      // Finding selects and moves the view, nothing more.
      '[data-slot=element-search]',
      '[data-id^="action:select"]',
      '[data-id^="action:extend"]',
      '[data-id="action:followEdge"]',
      '[data-id="action:escape"]',
      '[data-id="action:copyStyle"]',
      '[data-id="tool:select"]',
      '[data-id="tool:pan"]',
      '[data-id^="view:"]',
      '[data-slot=command-input] input',
      '[cmdk-input]',
    ].join(', ');
    /** The controls in the editor's bar, rail, columns and anything
     *  floating that are on and could change the diagram. */
    const live = () =>
      evaluate<string[]>(`(() => {
        const roots = document.querySelectorAll('[data-editor-region=toolbar], [data-editor-region=rail], [data-editor-region=panels], [data-editor-region=lists], ${FLOATING_ALL}');
        const CONTROL = 'button, input, textarea, select, [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=option], [role=radio], [role=switch], [role=checkbox], [role=slider], [contenteditable=true]';
        const off = el => el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true' || el.hasAttribute('data-disabled');
        const out = [];
        for (const root of roots)
          for (const el of root.querySelectorAll(CONTROL)) {
            if (off(el) || el.matches(${js(VIEWING)}) || !el.getClientRects().length) continue;
            const data = [...el.attributes].filter(a => a.name.startsWith('data-') || a.name === 'aria-label').map(a => a.name + '=' + a.value).join(' ');
            out.push(el.tagName.toLowerCase() + '[' + data + '] ' + (el.textContent ?? '').trim().slice(0, 30));
          }
        return out;
      })()`);

    // The bar, the rail and the columns, with nothing selected and with a
    // node and an edge selected, so the inspector is full.
    const seen: string[] = [];
    for (const ids of [[], ['cart'], ['cart', 'paid']]) {
      await select(...ids);
      seen.push(...(await live()));
    }
    const edge = await docValue<string>('doc.edges[0].id');
    await select(edge);
    seen.push(...(await live()));
    check(
      'read-only: every control in the bar, rail, inspector and lists that would change the diagram is off or absent',
      seen.length === 0,
      [...new Set(seen)].slice(0, 8).join(' | ')
    );
    await picture('read-only');

    // Pressing every control in the bar, the rail and the columns, and
    // typing into every field, changes nothing.
    await select('cart');
    await evaluate(`(() => {
      const roots = document.querySelectorAll('[data-editor-region=toolbar], [data-editor-region=rail], [data-editor-region=panels], [data-editor-region=lists]');
      for (const root of roots)
        for (const el of root.querySelectorAll('button, [role=option], [role=radio]'))
          if (!el.matches('[data-action=export], [data-action=commands]')) el.click();
    })()`);
    await Bun.sleep(300);
    for (let i = 0; i < 3; i++) {
      await press(KEYS.Escape);
      await Bun.sleep(80);
    }
    await select('cart');
    for (const name of ['label', 'x', 'w']) {
      const sel = field(name);
      if (await exists(`${sel} input, ${sel} textarea`)) {
        await evaluate(
          `document.querySelector(${js(`${sel} input, ${sel} textarea`)}).focus()`
        );
        await browser.insertText('99');
        await press(KEYS.Enter);
      }
    }
    // Keys in the element list: rename, move a row, hide and lock.
    await focus(TREE);
    await press(KEYS.ArrowDown);
    await press(MORE_KEYS.F2);
    await browser.insertText('Renamed');
    await press(KEYS.Enter);
    await press(KEYS.ArrowDown, ALT);
    await press({ key: 'H', code: 'KeyH', keyCode: 72 }, MOD | SHIFT);
    await press({ key: 'L', code: 'KeyL', keyCode: 76 }, MOD | SHIFT);
    const renameOpen = await exists('[data-slot=rename]');
    // A drag of a row among its neighbours.
    const rows = await evaluate<Point[]>(
      `[...document.querySelectorAll('${TREE} [role=treeitem]')].slice(0, 3).map(r => { const b = r.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })`
    );
    if (rows[0] && rows[2]) await drag(rows[0], rows[2]);
    // Going to a step in the history list.
    await evaluate(
      "document.querySelector('[data-slot=history-row]:not([data-current])')?.click()"
    );
    await Bun.sleep(200);
    check(
      'read-only: pressing every control, typing into the fields and the list keys change nothing',
      (await unchanged()) && !renameOpen,
      renameOpen ? 'a rename field opened' : ''
    );

    // The context menu, by a right click on empty canvas, a node, an edge
    // and a frame. Pressing every control above closed the columns and
    // opened the text view over the canvas, so the page is opened again.
    check(
      'read-only: the editor is drawn again for its menu',
      await load('?readonly')
    );
    const MENU = '[data-slot=context-menu-content]';
    const menuOpen = () => exists(MENU);
    const rowsOf = () =>
      evaluate<{ name: string; on: boolean }[]>(
        `[...document.querySelectorAll('${MENU} [role=menuitem]')].map(el => ({ name: el.dataset.action ?? el.dataset.command ?? el.textContent.trim(), on: el.getAttribute('aria-disabled') !== 'true' }))`
      );
    /** A canvas point on screen. */
    const onScreen = (x: number, y: number) =>
      evaluate<Point>(
        `(() => { const p = ${SESSION}.viewport.toClient(${x}, ${y}); return { x: p.x, y: p.y }; })()`
      );
    const emptyAt = (): Promise<Point> =>
      evaluate<Point>(`(() => {
        const r = document.querySelector('[data-editor-region=canvas]').getBoundingClientRect();
        for (let fy = 0.12; fy < 0.9; fy += 0.07)
          for (let fx = 0.1; fx < 0.9; fx += 0.07) {
            const x = r.left + r.width * fx, y = r.top + r.height * fy;
            let clear = true;
            for (let dx = -40; dx <= 40 && clear; dx += 20)
              for (let dy = -40; dy <= 40 && clear; dy += 20) {
                const near = document.elementFromPoint(x + dx, y + dy);
                if (!near || !near.closest('.drawsmith-canvas') || near.closest('[data-drawsmith-kind]')) clear = false;
              }
            if (clear) return { x, y };
          }
        throw new Error('no empty point on the canvas');
      })()`);
    const edgeAt = (): Promise<Point> =>
      evaluate<Point>(`(() => {
        const e = document.querySelector('.drawsmith-diagram [data-drawsmith-kind=edge][data-drawsmith-id=${js(edge)}] path');
        const p = e.getPointAtLength(e.getTotalLength() / 2);
        const m = e.getScreenCTM();
        return { x: p.x * m.a + p.y * m.c + m.e, y: p.x * m.b + p.y * m.d + m.f };
      })()`);
    const frameAt = async (): Promise<Point> => {
      const g = await evaluate<{ x: number; y: number }>(
        `(() => { const b = ${SESSION}.getGeometry().groups.find(g => g.id === 'storefront'); return { x: b.x, y: b.y }; })()`
      );
      return onScreen(g.x + 6, g.y + 6);
    };
    /** Opens the menu by a right click at what `at` finds; true when it
     *  opened. */
    const openMenu = async (at: () => Promise<Point>): Promise<boolean> => {
      await settle();
      const point = await at();
      await browser.mouse('move', point);
      await browser.mouse('down', point, { button: 'right', clickCount: 1 });
      await browser.mouse('up', point, { button: 'right', clickCount: 1 });
      return until(`!!document.querySelector('${MENU}')`, 5000);
    };
    const selection = () =>
      evaluate<string[]>(`[...${STORE}.getState().selection]`);
    const ON_ELEMENTS = [
      'copy',
      'selectConnected',
      'selectReachable',
      'fit-selection',
    ];
    const TARGETS: [string, () => Promise<Point>, string[], string[]][] = [
      ['empty canvas', emptyAt, ['selectAll', 'fit'], []],
      ['a node', () => nodeCentre('cart'), ON_ELEMENTS, ['cart']],
      ['an edge', edgeAt, ON_ELEMENTS, [edge]],
      [
        'a frame',
        frameAt,
        [
          'copy',
          'selectConnected',
          'selectReachable',
          'selectContents',
          'fit-selection',
        ],
        ['storefront'],
      ],
    ];
    if (ENGINE === 'chrome') await browser.grantClipboard?.();
    for (const [name, at, expected, selects] of TARGETS) {
      const opened = await openMenu(at);
      const rows = opened ? await rowsOf() : [];
      const picked = await selection();
      check(
        `read-only menu on ${name}: a right click opens it with exactly its rows`,
        opened &&
          rows.map(r => r.name).join() === expected.join() &&
          picked.join() === selects.join(),
        opened
          ? `${rows.map(r => `${r.name}${r.on ? '' : ' (off)'}`).join(', ')}; selected ${picked.join()}`
          : 'no menu opened'
      );
      // Escape closes it and gives focus back to the canvas.
      await press(KEYS.Escape);
      await Bun.sleep(150);
      const closed = !(await menuOpen());
      const back = await evaluate<boolean>(
        "document.activeElement === document.querySelector('.drawsmith-canvas svg')"
      );
      check(
        `read-only menu on ${name}: Escape closes it and focus goes back to the canvas`,
        closed && back
      );
      // Each row that is on, chosen, does what it says and changes nothing.
      const said: string[] = [];
      for (const row of rows.filter(r => r.on).map(r => r.name)) {
        // Copying in WebKit would write the system pasteboard.
        if (row === 'copy' && ENGINE !== 'chrome') continue;
        if (!(await openMenu(at))) {
          said.push(`${row}: no menu`);
          continue;
        }
        await evaluate(
          `document.querySelector(${js(`${MENU} [data-action="${row}"], ${MENU} [data-command="${row}"]`)}).click()`
        );
        await Bun.sleep(300);
        const now = await selection();
        const copied =
          row === 'copy'
            ? await evaluate<string>('navigator.clipboard.readText()')
            : '';
        const did =
          row === 'selectAll' || row === 'selectReachable'
            ? now.length > Math.max(1, selects.length)
            : row === 'selectConnected'
              ? now.length > selects.length
              : row === 'selectContents'
                ? now.length > 0 && !now.includes(selects[0] as string)
                : row === 'copy'
                  ? copied.includes(`"${selects[0]}"`)
                  : row === 'fit' || row === 'fit-selection'
                    ? !(await menuOpen())
                    : false;
        if (!did) said.push(`${row}: ${now.join()}`);
        if (await menuOpen()) said.push(`${row}: the menu stayed open`);
      }
      check(
        `read-only menu on ${name}: each row does what it says and the diagram is unchanged`,
        said.length === 0 && (await unchanged()),
        said.join(' | ')
      );
    }

    // The command palette.
    await focus('.drawsmith-canvas svg');
    await press({ key: 'k', code: 'KeyK', keyCode: 75 }, MOD);
    await need("!!document.querySelector('[cmdk-item]')");
    const paletteSeen = await live();
    await settle();
    check(
      'read-only: the command palette offers only what changes nothing',
      paletteSeen.length === 0,
      paletteSeen.slice(0, 6).join(' | ')
    );

    // Keys, a drag, a double click and a paste on the canvas.
    // Pressing every button above closed the columns and opened the text
    // view over the canvas: open the page again as it was.
    await load('?readonly');
    await click(await nodeCentre('ship'));
    await focus('.drawsmith-canvas svg');
    for (const key of [
      { key: 'Delete', code: 'Delete', keyCode: 46 },
      KEYS.ArrowRight,
      KEYS.Enter,
    ])
      await press(key);
    await press({ key: 'd', code: 'KeyD', keyCode: 68 }, MOD);
    await press({ key: 'z', code: 'KeyZ', keyCode: 90 }, MOD);
    await drag(await nodeCentre('ship'), await nodeCentre('cart'));
    const dragged = await evaluate<string>(
      `${STORE}.getState().selection.join()`
    );
    await click(await nodeCentre('email'), 0, 2);
    const doubled = await evaluate<string>(
      `${STORE}.getState().selection.join()`
    );
    await evaluate(`(() => {
      const data = new DataTransfer();
      data.setData('text/plain', 'flowchart LR\\n  R1 --> R2');
      document.querySelector('.drawsmith-canvas svg').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    })()`);
    await Bun.sleep(500);
    const after = {
      unchanged: await unchanged(),
      field: await exists('.drawsmith-text-field'),
      selection: await evaluate<string>(`${STORE}.getState().selection.join()`),
      dragged,
      doubled,
    };
    check(
      'read-only: keys, a drag, a double click and a paste on the canvas change nothing, and a press still selects',
      after.unchanged &&
        !after.field &&
        after.dragged === 'ship' &&
        after.selection === 'email',
      JSON.stringify(after)
    );
    check(
      'read-only: no console errors',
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
  // The processors' times when each timed span below started.
  let since = cpuTimes();
  /** Why the page was starved since `since`, asked only of a check that
   *  missed on time alone, so a miss of anything else always fails. */
  const starvedIf = (missedOnTime: boolean): Promise<string | undefined> =>
    missedOnTime ? whyStarved(evaluate, { since }) : Promise.resolve(undefined);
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
    {
      timing: true,
      starved: await starvedIf(gapP95 > interval * 2 + 1 && rowsAfter < 80),
    }
  );

  // A selection made on the canvas, as the list and the inspector take it.
  since = cpuTimes();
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
    { timing: true, starved: await starvedIf(selectMedian >= 100) }
  );

  // Finding at 2,000 elements: each letter typed into the element list's
  // find field, until the list has drawn what it narrowed to, and each
  // taken away again.
  // Typed as a person types, so the list draws in the same task as the
  // key; timed in the page from the input event to the frame after it.
  since = cpuTimes();
  await evaluate(`(() => {
    const field = document.querySelector('[data-slot=element-search]');
    window.__findCost = { ms: [], rows: [] };
    field.addEventListener('input', () => {
      const t0 = performance.now();
      requestAnimationFrame(() => setTimeout(() => {
        window.__findCost.ms.push(performance.now() - t0);
        window.__findCost.rows.push(document.querySelectorAll('${TREE} [role=treeitem]').length);
      }, 0));
    });
    field.focus();
    return true;
  })()`);
  for (const letter of 'gateway') {
    await browser.insertText(letter);
    await Bun.sleep(120);
  }
  for (let i = 0; i < 'gateway'.length; i++) {
    await press(BACKSPACE);
    await Bun.sleep(120);
  }
  const findCost = await evaluate<{ ms: number[]; rows: number[] }>(
    'window.__findCost'
  );
  await press(KEYS.Escape);
  const findMedian = percentile(findCost.ms, 50);
  const findWorst = Math.max(...findCost.ms);
  console.log(
    `     a letter typed into the find field at 2,000 elements, until the list has drawn it: median ${findMedian.toFixed(1)} ms, slowest ${findWorst.toFixed(1)} ms; rows ${findCost.rows.join(' ')}`
  );
  check(
    'a letter typed into the find field at 2,000 elements is drawn in the list within 100 ms',
    findCost.ms.length === 14 &&
      findMedian < 100 &&
      findWorst < 200 &&
      findCost.rows.every(n => n > 0 && n < 80),
    `median ${findMedian.toFixed(1)} ms, slowest ${findWorst.toFixed(1)} ms`,
    {
      timing: true,
      starved: await starvedIf(
        findCost.ms.length === 14 &&
          findCost.rows.every(n => n > 0 && n < 80) &&
          !(findMedian < 100 && findWorst < 200)
      ),
    }
  );

  // Going to a step at 2,000 nodes: twenty moves of one node each and one
  // of two hundred, then the history list's jump back to the start and
  // forward to the newest, each one change drawn as one picture without
  // laying the diagram out again.
  since = cpuTimes();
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
    {
      timing: true,
      starved: await starvedIf(
        jumps.length === 2 &&
          jumps.every(j => j.same && j.pictures === 1) &&
          !jumps.every(j => j.picture < 250)
      ),
    }
  );

  // The minimap at 2,000 nodes: each redraw, and panning with it shown.
  since = cpuTimes();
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
    {
      timing: true,
      starved: await starvedIf(draws.length >= 3 && drawMedian >= 8),
    }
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

/** The core package's flowchart fixture with its page compressed as
 *  draw.io saves it: URI-encoded, deflated with no header, base64. */
/** A draw.io file whose shapes ask for a font and say where it comes
 *  from, as draw.io writes it. */
function fontFile(): string {
  return (
    '<mxfile><diagram id="p" name="Page 1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>' +
    '<mxCell id="a" value="Plan" style="rounded=1;fontFamily=Recursive;fontSource=https%3A%2F%2Ffonts.googleapis.com%2Fcss%3Ffamily%3DRecursive;" vertex="1" parent="1"><mxGeometry x="0" y="0" width="120" height="60" as="geometry"/></mxCell>' +
    '<mxCell id="b" value="Do" style="rounded=1;fontFamily=Recursive;" vertex="1" parent="1"><mxGeometry x="200" y="0" width="120" height="60" as="geometry"/></mxCell>' +
    '</root></mxGraphModel></diagram></mxfile>'
  );
}

/** One of the draw.io reader's fixtures, by its file name. */
function drawioFixture(name: string): string {
  return readFileSync(
    join(import.meta.dir, '../../packages/core/src/drawio/fixtures', name),
    'utf8'
  );
}

function compressedDrawio(): string {
  // Glass is added to one shape, so the file holds something the reader
  // still names in a warning.
  const file = drawioFixture('flowchart.drawio').replace(
    'html=1;dashed=1;"',
    'html=1;dashed=1;glass=1;"'
  );
  return file.replace(
    /(<diagram\b[^>]*>)\s*(<mxGraphModel[\s\S]*?<\/mxGraphModel>)\s*<\/diagram>/,
    (_, open: string, model: string) =>
      `${open}${deflateRawSync(Buffer.from(encodeURIComponent(model))).toString('base64')}</diagram>`
  );
}
