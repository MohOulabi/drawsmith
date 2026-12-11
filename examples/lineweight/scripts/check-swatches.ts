// Builds the gallery, serves it, and reads the colours the editor's colour
// swatches are painted with, in light and dark, against what the canvas
// draws: with Lineweight's theme they are the stylesheet's pigments, and
// with a host's theme of another palette (`?palette`) they are that
// theme's colours and names in the mode shown, the chip on the colour
// field's button too, and a theme changed while the editor runs changes
// them at once. Pictures go to --pictures.
//
//   bun scripts/check-swatches.ts                      (from examples/lineweight)
//   bun scripts/check-swatches.ts --pictures /some/folder
//   bun scripts/check-swatches.ts --engine webkit

import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type Driver,
  ENGINE_NAME,
  engineArgument,
  missing,
  openBrowser,
  serveFolder,
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import { buildExample } from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';
import {
  COLOUR_TOOLS,
  js,
  KNOWN_IN_WEBKIT,
} from '@drawsmith/checks/page-checks';
import { editorPage, STORE } from './editor-page.ts';

const HERE = join(import.meta.dir, '..');
const WIDTH = 1440;
const HEIGHT = 900;
const KEYS = [
  'slate',
  'rose',
  'amber',
  'emerald',
  'teal',
  'sky',
  'indigo',
  'violet',
] as const;
const TOKEN: Record<(typeof KEYS)[number], string> = {
  slate: 'graphite',
  rose: 'madder',
  amber: 'ochre',
  emerald: 'terre-verte',
  teal: 'verdigris',
  sky: 'woad',
  indigo: 'iron-gall',
  violet: 'folium',
};

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: swatches check SKIPPED`);
  process.exit(0);
}

const pictures =
  argument('pictures') ?? mkdtempSync(join(tmpdir(), 'lineweight-swatches-'));
mkdirSync(pictures, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: WIDTH,
  height: HEIGHT,
});
const stopWatchdog = startWatchdog('lineweight swatches check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

const page = editorPage(browser, server.origin);
const { evaluate, need } = page;

const POPOVER = '[data-slot=popover-content][data-colour-field]';
const TRIGGER =
  '[data-slot=inspector] [data-field="color"] [data-slot=colour-trigger]';

interface Read {
  /** Each swatch's painted colour, name, and the canvas's colour of its
   *  key, as `r,g,b`; and the stylesheet's pigment token. */
  swatches: Record<
    string,
    { painted: string; name: string; drawn: string; token: string }
  >;
  /** The chip on the colour field's button. */
  chip: string;
}

/** Reads the swatches of the open popover and the chip. */
const read = (): Promise<Read> =>
  evaluate<Read>(`(() => {
    ${COLOUR_TOOLS}
    const hex = c => rgba(c).slice(0, 3).join(',');
    const drawn = getComputedStyle(document.querySelector('[data-editor-region=canvas] .drawsmith-diagram') ?? document.querySelector('[data-drawsmith-theme]'));
    const page = getComputedStyle(document.documentElement);
    const tokens = ${js(TOKEN)};
    const swatches = {};
    for (const key of ${js(KEYS)}) {
      const el = document.querySelector(${js(POPOVER)} + ' [data-slot=colour-swatch][data-colour=' + key + ']');
      swatches[key] = {
        painted: el ? hex(getComputedStyle(el).backgroundColor) : '',
        name: el?.getAttribute('aria-label') ?? '',
        drawn: hex(drawn.getPropertyValue('--drawsmith-' + key)),
        token: hex(page.getPropertyValue('--lw-pigment-' + tokens[key])),
      };
    }
    const chip = document.querySelector(${js(`${TRIGGER} [data-slot=colour-chip]`)});
    return { swatches, chip: chip ? hex(getComputedStyle(chip).backgroundColor) : '' };
  })()`);

const openPopover = async () => {
  await page.click(await page.centreOf(TRIGGER));
  await need(`!!document.querySelector(${js(POPOVER)})`, 3000);
  await Bun.sleep(150);
};

const picture = async (name: string) => {
  const png = await browser.screenshot();
  await Bun.write(join(pictures, `swatches-${name}-${ENGINE}.png`), png);
};

/** Every swatch painted as the canvas draws its key. */
const agree = (r: Read): string[] =>
  KEYS.filter(k => r.swatches[k]?.painted !== r.swatches[k]?.drawn).map(
    k => `${k} ${r.swatches[k]?.painted} / ${r.swatches[k]?.drawn}`
  );

try {
  for (const mode of ['light', 'dark'] as const) {
    const dark = mode === 'dark' ? '&theme=dark' : '';

    // Lineweight's theme: the swatches are the stylesheet's pigments, the
    // dark graphite the drawing's lifted one, as the canvas draws them.
    await page.load(`?lang=en${dark}`);
    await evaluate(`${STORE}.select(['cart'])`);
    await need(`!!document.querySelector(${js(TRIGGER)})`, 3000);
    await openPopover();
    const plain = await read();
    await picture(`lineweight-${mode}`);
    const offToken = KEYS.filter(
      k =>
        !(mode === 'dark' && k === 'slate') &&
        plain.swatches[k]?.painted !== plain.swatches[k]?.token
    );
    check(
      `${mode}: with Lineweight's theme every swatch is the stylesheet's pigment and what the canvas draws, named as the pigment`,
      agree(plain).length === 0 &&
        offToken.length === 0 &&
        plain.swatches.rose?.name === 'Madder',
      JSON.stringify({
        agree: agree(plain),
        offToken,
        rose: plain.swatches.rose,
      })
    );

    // A host's theme: every swatch is the theme's own colour in this
    // mode, named by the theme, and no longer the stylesheet's.
    await page.load(`?palette${dark}`);
    await evaluate(`${STORE}.select(['cart'])`);
    await need(`!!document.querySelector(${js(TRIGGER)})`, 3000);
    await openPopover();
    const own = await read();
    const want =
      mode === 'light'
        ? { rose: '192,38,94', sky: '31,95,191' }
        : { rose: '255,122,168', sky: '127,176,255' };
    check(
      `${mode}: with a host's theme every swatch is that theme's colour as the canvas draws it, named by the theme`,
      agree(own).length === 0 &&
        own.swatches.rose?.painted === want.rose &&
        own.swatches.sky?.painted === want.sky &&
        own.swatches.rose?.name === 'Brand red' &&
        own.swatches.sky?.name === 'Brand blue' &&
        own.swatches.amber?.name === 'Ochre' &&
        own.swatches.rose?.painted !== own.swatches.rose?.token,
      JSON.stringify({
        agree: agree(own),
        rose: own.swatches.rose,
        sky: own.swatches.sky,
      })
    );

    // A pigment chosen: the field's chip shows it as the theme draws it.
    await page.click(
      await page.centreOf(
        `${POPOVER} [data-slot=colour-swatch][data-colour=rose]`
      )
    );
    await need(
      `${STORE}.getState().doc.nodes.find(n => n.id === 'cart').style?.color === 'rose'`,
      3000
    );
    await Bun.sleep(150);
    const chosen = await read();
    await picture(`host-${mode}`);
    check(
      `${mode}: the colour field's chip shows the chosen pigment in the host's colour`,
      chosen.chip === want.rose,
      `${chosen.chip} / ${want.rose}`
    );

    // The theme changed while the editor runs: the open swatches and the
    // chip follow at once.
    await evaluate('window.lineweightPalette(1)');
    const next = mode === 'light' ? '122,16,48' : '255,179,200';
    const followed = await page.until(
      `(() => { ${COLOUR_TOOLS} const el = document.querySelector(${js(`${POPOVER} [data-slot=colour-swatch][data-colour=rose]`)}); return !!el && rgba(getComputedStyle(el).backgroundColor).slice(0, 3).join(',') === ${js(next)}; })()`,
      3000
    );
    const swapped = await read();
    await picture(`swapped-${mode}`);
    check(
      `${mode}: a theme changed on the running editor repaints and renames the swatches and the chip`,
      followed &&
        agree(swapped).length === 0 &&
        swapped.swatches.rose?.name === 'Wine' &&
        swapped.chip === next,
      JSON.stringify({
        agree: agree(swapped),
        rose: swapped.swatches.rose,
        chip: swapped.chip,
      })
    );
  }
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

console.log(`pictures in ${pictures}`);
console.log(`\n${checks.summary()}`);
process.exit(checks.failures() > 0 ? 1 : 0);
