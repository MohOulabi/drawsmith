// Checks every look on the looks page (looks.html), so the looks are judged
// on equal terms: for each look, each view (editor, diagram types, in a
// page), each mode and each direction, the page loads with nothing logged
// as an error and axe finds no violations, contrast included; no other
// look's stylesheet matches anything on the page, every rule in a look's
// stylesheet names its look, and none loads a font file; and in the editor
// a node can be selected, dragged and renamed and the rename undone, with
// the session drawing in the look's theme.
//
// Not part of `check`: run it when a look is added or changed.
//
//   bun scripts/check-looks.ts                 (from examples/react-vite)
//   bun scripts/check-looks.ts --look today    (one look)
//   bun scripts/check-looks.ts --engine webkit
//
// It stops itself after fifteen minutes.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import {
  CTRL,
  ENGINE_NAME,
  engineArgument,
  type Key,
  META,
  missing,
} from './browser.ts';
import { createChecks, startWatchdog } from './checks.ts';
import { type LooksPage, openLooks, type Showing, VIEWS } from './looks.ts';

const HERE = join(import.meta.dir, '..');
const LIMIT_MS = 15 * 60_000;

function argument(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: looks check SKIPPED`);
  process.exit(0);
}
const only = argument('look');

const checks = createChecks(ENGINE);
const { check } = checks;
const started = Date.now();
let page: LooksPage | undefined;
const stopWatchdog = startWatchdog(
  'check-looks.ts',
  () => page?.close(),
  LIMIT_MS
);

const AXE = readFileSync(
  createRequire(join(HERE, 'package.json')).resolve('axe-core/axe.min.js'),
  'utf8'
);

/** In the page: for every look's stylesheet, the rules that match
 *  something while `chosen` is shown, the rules that do not name their
 *  look, and anything that would load a font. */
const SCOPE_PROBE = `(chosen => {
  const out = { leaks: [], unscoped: [], fonts: [] };
  for (const el of document.querySelectorAll('style[data-look-css]')) {
    const id = el.dataset.lookCss;
    const own = '[data-look="' + id + '"]';
    const walk = rules => {
      for (const rule of rules) {
        if (rule instanceof CSSFontFaceRule || rule instanceof CSSImportRule) {
          out.fonts.push(id + ': ' + rule.cssText.slice(0, 80));
          continue;
        }
        if (rule instanceof CSSStyleRule) {
          const text = rule.style.cssText;
          if (/url\\(/.test(text) && /\\.(woff2?|ttf|otf)/i.test(text))
            out.fonts.push(id + ': ' + rule.selectorText);
          for (const part of rule.selectorText.split(',')) {
            if (!part.includes(own)) out.unscoped.push(id + ': ' + part.trim());
            if (id === chosen) continue;
            let hit = null;
            try { hit = document.querySelector(part); } catch {}
            if (hit) out.leaks.push(id + ': ' + part.trim());
          }
          // Nested rules are scoped by the rule they sit in.
          continue;
        }
        if (rule.cssRules) walk(rule.cssRules);
      }
    };
    walk(el.sheet ? el.sheet.cssRules : []);
  }
  return out;
})`;

try {
  page = await openLooks(HERE, ENGINE, 1);
  const p = page;
  const browser = p.driver;
  console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);
  const looks = (await p.looks()).filter(id => !only || id === only);
  if (looks.length === 0) throw new Error(`no look named ${only}`);
  const evaluate = p.evaluate;

  async function axe(): Promise<string[]> {
    if (!(await evaluate<boolean>('typeof axe !== "undefined"')))
      await evaluate(`(0, eval)(${JSON.stringify(AXE)})`);
    return evaluate<string[]>(
      "axe.run(document, { resultTypes: ['violations'] }).then(r => r.violations.map(v => v.id + ' x' + v.nodes.length + ': ' + v.help + ' [' + v.nodes.slice(0, 3).map(n => n.target.join(' ') + ': ' + ((n.any[0] || n.all[0] || {}).message || '')).join(' | ') + ']'))"
    );
  }

  for (const look of looks) {
    console.log(`\n${look}`);
    for (const view of VIEWS)
      for (const mode of ['light', 'dark'] as const)
        for (const lang of ['en', 'ar'] as const) {
          const s: Showing = { look, view, mode, lang };
          const when = `${look}, ${view}, ${mode}, ${lang === 'ar' ? 'right to left' : 'left to right'}`;
          const before = browser.errors.length;
          const drawn = await p.load(s);
          check(`drawn in time: ${when}`, drawn);
          if (!drawn) continue;
          const logged = browser.errors.slice(before);
          check(
            `nothing logged as an error: ${when}`,
            logged.length === 0,
            logged.slice(0, 3).join(' | ')
          );
          const found = await axe();
          check(
            `axe: no violations: ${when}`,
            found.length === 0,
            found.join('; ')
          );
          const scope = await evaluate<{
            leaks: string[];
            unscoped: string[];
            fonts: string[];
          }>(`${SCOPE_PROBE}(${JSON.stringify(look)})`);
          check(
            `no other look's stylesheet matches anything: ${when}`,
            scope.leaks.length === 0,
            scope.leaks.slice(0, 5).join(' | ')
          );
          if (view === 'editor' && mode === 'light' && lang === 'en') {
            check(
              'every rule of every look names its look',
              scope.unscoped.length === 0,
              scope.unscoped.slice(0, 5).join(' | ')
            );
            check(
              'no look loads a font file',
              scope.fonts.length === 0,
              scope.fonts.slice(0, 5).join(' | ')
            );
          }
        }
    await editorWorks(p, look);
  }
} catch (error) {
  checks.fail();
  console.log(`FAIL ${error instanceof Error ? error.stack : String(error)}`);
} finally {
  stopWatchdog();
  await page?.close();
}
console.log(
  `\n${checks.summary()} in ${((Date.now() - started) / 1000).toFixed(0)} s`
);
process.exit(checks.failures() ? 1 : 0);

/** Select, drag, rename and undo in the editor, in the look's theme. */
async function editorWorks(p: LooksPage, look: string): Promise<void> {
  const { driver: browser, evaluate, settle } = p;
  const when = `${look}, the editor`;
  if (!(await p.load({ look, view: 'editor', mode: 'light', lang: 'en' }))) {
    check(`drawn in time: ${when}, to edit`, false);
    return;
  }
  const ED = 'window.looksPage.canvas.current.getSession()';
  const STORE = 'window.looksPage.store';
  const themed = await evaluate<{ same: boolean; size: boolean }>(`(() => {
    const ed = ${ED};
    const theme = window.looksPage.theme;
    const scene = JSON.stringify(ed.getScene());
    return {
      same: ed.theme === theme,
      size: scene.includes('"fontSize":' + theme.node.fontSize + ','),
    };
  })()`);
  check(
    `the session measures and draws with the look's theme: ${when}`,
    themed.same && themed.size,
    JSON.stringify(themed)
  );

  // A node with a label, drawn in view, outside any frame's title.
  const target = await evaluate<{
    id: string;
    label: string;
    x: number;
    y: number;
    at: { x: number; y: number };
  } | null>(`(() => {
    const ed = ${ED};
    const doc = ${STORE}.getState().doc;
    const g = ed.getGeometry();
    const n = doc.nodes.find(n => typeof n.label === 'string' && n.label.length > 2);
    if (!n) return null;
    const b = g.nodes.find(b => b.id === n.id);
    const c = ed.viewport.toClient(b.x + b.w / 2, b.y + b.h / 2);
    return { id: n.id, label: n.label, x: b.x, y: b.y, at: { x: c.x, y: c.y } };
  })()`);
  if (!target) {
    check(`a node to edit: ${when}`, false);
    return;
  }
  const key = async (k: Key, modifiers = 0) => {
    await browser.key('down', k, modifiers);
    await browser.key('up', k, modifiers);
    await settle();
  };

  await browser.mouse('move', target.at);
  await browser.mouse('down', target.at);
  await browser.mouse('up', target.at);
  await settle();
  const selected = await evaluate<string[]>(
    `${STORE}.getState().selection.slice()`
  );
  check(
    `a click selects a node: ${when}`,
    selected.length === 1 && selected[0] === target.id,
    selected.join(',')
  );

  const to = { x: target.at.x + 80, y: target.at.y + 50 };
  await browser.mouse('down', target.at);
  for (let i = 1; i <= 10; i++)
    await browser.mouse(
      'move',
      {
        x: target.at.x + (80 * i) / 10,
        y: target.at.y + (50 * i) / 10,
      },
      { pressed: true }
    );
  await browser.mouse('up', to);
  await settle();
  const moved = await evaluate<{ x: number; y: number } | null>(
    `(() => { const n = ${STORE}.getState().doc.nodes.find(n => n.id === ${JSON.stringify(target.id)}); return n && n.x !== undefined ? { x: n.x, y: n.y } : null; })()`
  );
  const zoom = await evaluate<number>(`${ED}.viewport.get().zoom`);
  check(
    `a drag moves it: ${when}`,
    moved !== null &&
      Math.abs(moved.x - target.x - 80 / zoom) < 12 / zoom + 12 &&
      Math.abs(moved.y - target.y - 50 / zoom) < 12 / zoom + 12,
    JSON.stringify({ from: { x: target.x, y: target.y }, to: moved, zoom })
  );

  const apple = await evaluate<boolean>(
    '/Mac|iPhone|iPad/.test(navigator.platform)'
  );
  const MOD = apple ? META : CTRL;
  await key({ key: 'Enter', code: 'Enter', keyCode: 13 });
  const field = await evaluate<boolean>(
    "!!document.querySelector('.drawsmith-text-field')"
  );
  check(`Enter opens the label's field: ${when}`, field);
  if (field) {
    await evaluate(
      "(() => { const f = document.querySelector('.drawsmith-text-field'); f.focus(); f.select(); })()"
    );
    await browser.insertText('Renamed here');
    await key({ key: 'Enter', code: 'Enter', keyCode: 13 });
    const label = await evaluate<string>(
      `${STORE}.getState().doc.nodes.find(n => n.id === ${JSON.stringify(target.id)}).label`
    );
    check(`typing renames it: ${when}`, label === 'Renamed here', label);
    await evaluate(`${ED}.focus()`);
    await key({ key: 'z', code: 'KeyZ', keyCode: 90 }, MOD);
    const back = await evaluate<string>(
      `${STORE}.getState().doc.nodes.find(n => n.id === ${JSON.stringify(target.id)}).label`
    );
    check(
      `undo puts the label back: ${when}`,
      back === target.label,
      `${back} for ${target.label}`
    );
  }
}
