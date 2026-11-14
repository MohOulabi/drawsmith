// Checks every look on the looks page (looks.html), so the looks are judged
// on equal terms: for each look, each view (diagram types, in a page), each
// mode and each direction, the page loads with nothing logged as an error
// and axe finds no violations, contrast included; no other look's
// stylesheet matches anything on the page, every rule in a look's
// stylesheet names its look, and none loads a font file; and every diagram
// is drawn in the look's theme, its sizes and its colours. Part of the
// example's `check`, so `classic`, the earlier default kept as a ready
// theme, stays drawable.
//
//   bun scripts/check-looks.ts                 (from examples/react-vite)
//   bun scripts/check-looks.ts --look today    (one look)
//   bun scripts/check-looks.ts --engine webkit
//
// It stops itself after fifteen minutes.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { ENGINE_NAME, engineArgument, missing } from './browser.ts';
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
          if (view === 'types' && mode === 'light' && lang === 'en') {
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
          if (view === 'types') await drawnInLook(p, when, mode);
        }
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

/** Every diagram in the gallery drawn with the look's theme: its colours
 *  scoped to every view, and its node label size in the drawing (class,
 *  entity and sequence boxes have sizes of their own, so most diagrams,
 *  not all, draw a label at it). */
async function drawnInLook(
  p: LooksPage,
  when: string,
  mode: 'light' | 'dark'
): Promise<void> {
  const drawn = await p.evaluate<{
    views: number;
    sized: number;
    ground: number;
    want: { size: number; ground: string };
  }>(`(() => {
    const theme = window.looksPage.theme;
    const probe = document.createElement('span');
    document.body.append(probe);
    const colour = c => { probe.style.color = c; return getComputedStyle(probe).color; };
    const want = colour(theme[${JSON.stringify(mode)}].background);
    const views = [...document.querySelectorAll('.looks-card .drawsmith-view')];
    let sized = 0, ground = 0;
    for (const v of views) {
      const sizes = [...v.querySelectorAll('[data-drawsmith-kind="node"] text')].map(t => Number(t.getAttribute('font-size')));
      if (sizes.includes(theme.node.fontSize)) sized++;
      if (colour(getComputedStyle(v).getPropertyValue('--drawsmith-bg').trim()) === want) ground++;
    }
    probe.remove();
    return { views: views.length, sized, ground, want: { size: theme.node.fontSize, ground: want } };
  })()`);
  check(
    `every diagram is drawn in the look's theme, its ground and its label size: ${when}`,
    drawn.views > 5 &&
      drawn.sized * 2 > drawn.views &&
      drawn.ground === drawn.views,
    JSON.stringify(drawn)
  );
}
