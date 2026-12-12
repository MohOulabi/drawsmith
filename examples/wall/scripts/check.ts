// Builds the wall, serves it, and holds both pages: the poster draws all
// fifteen diagrams in each look and each language with nothing logged as
// an error, no box's words cut short, every card drawn in the theme of the
// look chosen, the planned steps drawn with a dashed outline and nothing
// axe finds; switching the look on the page draws every card again in the
// new theme; the Arabic page runs right to left; at phone width nothing
// runs past the page's edge; and the editor opens the whole wall as
// fifteen frames, in both languages, and on one card when the address
// names it, with the colour swatches painted in the look's palette in
// every look. Pictures of each page go to --pictures.
//
//   bun scripts/check.ts [--pictures <folder>]   (from examples/wall)
//   bun scripts/check.ts --engine webkit

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { axeViolations, describeViolation } from '@drawsmith/checks/axe';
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
import { themeSwatches } from '@drawsmith/core/theme';
import { CARDS } from '../src/wall/cards.ts';
import { LOOKS } from '../src/wall/looks.ts';
import { CARD_COUNT, DRAWN_CARDS, SESSION, STORE, wallPage } from './page.ts';

const HERE = join(import.meta.dir, '..');

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: wall check SKIPPED`);
  process.exit(0);
}

const PICTURES =
  argument('pictures') ?? mkdtempSync(join(tmpdir(), 'wall-pictures-'));
mkdirSync(PICTURES, { recursive: true });
const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: 1440,
  height: 900,
});
const stopWatchdog = startWatchdog('wall check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);
const page = wallPage(browser, server.origin);
const { evaluate, settle } = page;

/** The words of every box drawn cut short, by card. */
const CUT = `[...document.querySelectorAll('.card')].flatMap(card =>
  [...card.querySelectorAll('[data-drawsmith-kind=node] text')]
    .filter(t => t.textContent.includes('…'))
    .map(t => card.dataset.card + ': ' + t.textContent))`;

/** The theme print each card's diagram is drawn with. */
const PRINTS = `[...document.querySelectorAll('.card .drawsmith-view')].map(v => v.dataset.drawsmithTheme)`;

/** The colour the page's root draws its ground in, for one card. */
const GROUND = `getComputedStyle(document.querySelector('.card .drawsmith-view')).getPropertyValue('--drawsmith-background').trim()`;

/** The boxes drawn with a dashed outline in every card, as
 *  `<card>-<box>`, read from how each path is painted. */
const DASHED = `[...document.querySelectorAll('.card')].flatMap(card =>
  [...card.querySelectorAll('g[data-drawsmith-kind=node]')]
    .filter(g => [...g.querySelectorAll('path')].some(p => { const d = getComputedStyle(p).strokeDasharray; return !!d && d !== 'none'; }))
    .map(g => card.dataset.card + '-' + g.getAttribute('data-drawsmith-id'))).sort().join()`;

/** The boxes the cards say are planned, named as DASHED names them. */
const PLANNED = CARDS.flatMap(card =>
  card.nodes.filter(n => n.planned).map(n => `${card.id}-${n.id}`)
)
  .sort()
  .join();

/** The button of the inspector's colour field, and the swatches it opens. */
const SWATCH_TRIGGER =
  '[data-slot=inspector] [data-field="color"] [data-slot=colour-trigger]';
const SWATCHES =
  '[data-slot=popover-content][data-colour-field] [data-slot=colour-swatches]';

/** What the page draws past its left or right edge. */
const OVERFLOW = `(() => {
  const w = document.documentElement.clientWidth;
  return [...document.querySelectorAll('body *')]
    .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > w + 1 || r.left < -1); })
    .slice(0, 5).map(e => e.tagName.toLowerCase() + '.' + (e.getAttribute('class') ?? '')).join(' | ');
})()`;

/** Saves a picture of the whole page, as tall as it is, `width` wide. */
async function picture(name: string, width = 1440): Promise<void> {
  const mobile = width < 700;
  await browser.setScreen({ width, height: 900, scale: 1, mobile });
  await Bun.sleep(300);
  await settle();
  const height = await evaluate<number>(
    'Math.ceil(document.documentElement.scrollHeight)'
  );
  await browser.setScreen({ width, height, scale: 1, mobile });
  await Bun.sleep(300);
  await settle();
  writeFileSync(
    join(PICTURES, `${name}.png`),
    await browser.screenshot({ x: 0, y: 0, width, height }, 1)
  );
}

/** Saves a picture of what is on screen now. */
async function screen(name: string): Promise<void> {
  await settle();
  writeFileSync(join(PICTURES, `${name}.png`), await browser.screenshot());
}

async function axe(where: string): Promise<void> {
  const found = await axeViolations({ evaluate });
  check(
    `axe finds nothing: ${where}`,
    found.length === 0,
    found.map(describeViolation).join(' | ')
  );
}

function errorsSince(before: number): string[] {
  return browser.errors.slice(before);
}

try {
  for (const lang of ['en', 'ar'] as const)
    for (const look of LOOKS) {
      const when = `${look.id}, ${lang === 'ar' ? 'Arabic' : 'English'}`;
      const before = browser.errors.length;
      const query = `?look=${look.id}${lang === 'ar' ? '&lang=ar' : ''}`;
      const drawn = await page.poster(query);
      check(`fifteen diagrams drawn: ${when}`, drawn);
      if (!drawn) continue;
      const titles = await evaluate<string>(
        `[...document.querySelectorAll('.card h3')].map(h => h.textContent).join('|')`
      );
      check(
        `each pattern is shown with its own title: ${when}`,
        CARDS.every(c => titles.includes(c.title[lang])),
        titles.slice(0, 120)
      );
      const logged = errorsSince(before);
      check(
        `nothing logged as an error: ${when}`,
        logged.length === 0,
        logged.slice(0, 3).join(' | ')
      );
      const cut = await evaluate<string[]>(CUT);
      check(
        `no box's words cut short: ${when}`,
        cut.length === 0,
        cut.slice(0, 6).join(' | ')
      );
      const prints = await evaluate<string[]>(PRINTS);
      check(
        `every card drawn in one theme: ${when}`,
        prints.length === CARD_COUNT && new Set(prints).size === 1,
        prints.join(' ')
      );
      const ground = await evaluate<string>(GROUND);
      check(
        `the cards are drawn in the look's ground: ${when}`,
        ground.toLowerCase() === look.theme.dark.background,
        ground
      );
      const dashed = await evaluate<string>(DASHED);
      check(
        `the planned steps, and only they, are drawn dashed: ${when}`,
        dashed === PLANNED,
        dashed
      );
      const dir = await evaluate<string>('document.documentElement.dir');
      check(
        `the page runs ${lang === 'ar' ? 'right to left' : 'left to right'}: ${when}`,
        dir === (lang === 'ar' ? 'rtl' : 'ltr'),
        dir
      );
      await axe(`the poster, ${when}`);
      await picture(`poster-${look.id}${lang === 'ar' ? '-arabic' : ''}`);
    }

  // At phone width, in a light look and a dark one: one column of cards,
  // nothing past the edge.
  for (const look of ['night', 'blueprint']) {
    await browser.setScreen({
      width: 390,
      height: 844,
      scale: 1,
      mobile: true,
    });
    const drawn = await page.poster(`?look=${look}`);
    const over = await evaluate<string>(OVERFLOW);
    check(
      `at 390 wide every card is drawn and nothing runs past the edge: ${look}`,
      drawn && over === '',
      over
    );
    await picture(`poster-${look}-390`, 390);
    // The compact header picks the look from a list, as the frame on the
    // site's Examples page does: picking one draws every card again.
    const beforePick = browser.errors.length;
    const printsThen = await evaluate<string[]>(PRINTS);
    await evaluate(
      `(() => { const s = document.querySelector('.look-pick select'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'paper'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`
    );
    const picked = await page.until(
      `(() => { const p = ${PRINTS}; return document.querySelector('[data-look]')?.getAttribute('data-look') === 'paper' && p.length === ${CARD_COUNT} && p.every(x => x !== ${JSON.stringify(printsThen[0])}) && ${DRAWN_CARDS} === ${CARD_COUNT}; })()`
    );
    check(
      `picking a look from the compact list draws every card again: ${look}`,
      picked && errorsSince(beforePick).length === 0,
      errorsSince(beforePick).slice(0, 2).join(' | ')
    );
    await browser.setScreen(null);
  }

  // Switching the look on the page draws every card again, in the new
  // theme, and only the theme changes.
  await page.poster('');
  const first = await evaluate<string[]>(PRINTS);
  const labels = `[...document.querySelectorAll('.card [data-drawsmith-kind=node] text')].map(t => t.textContent).join('|')`;
  const words = await evaluate<string>(labels);
  const before = browser.errors.length;
  await evaluate(
    `document.querySelector('.switch input[value=paper]').click()`
  );
  const redrawn = await page.until(
    `(() => { const p = ${PRINTS}; return p.length === ${CARD_COUNT} && p.every(x => x !== ${JSON.stringify(first[0])}) && ${DRAWN_CARDS} === ${CARD_COUNT}; })()`
  );
  check('switching the look draws every card again in the new theme', redrawn);
  check(
    'the address keeps the look chosen',
    (await evaluate<string>('location.search')) === '?look=paper'
  );
  check(
    'switching the look keeps every word',
    (await evaluate<string>(labels)) === words
  );
  check(
    'switching the look logs nothing as an error',
    errorsSince(before).length === 0,
    errorsSince(before).slice(0, 3).join(' | ')
  );
  await evaluate(`document.querySelector('.language').click()`);
  const arabic = await page.until(
    `document.documentElement.dir === 'rtl' && ${DRAWN_CARDS} === ${CARD_COUNT} && /[\\u0600-\\u06FF]/.test(document.querySelector('.card [data-drawsmith-kind=node] text')?.textContent ?? '')`
  );
  check('the language switch draws every card again in Arabic', arabic);

  // Every card's link opens the editor on its own card.
  const links = await evaluate<string[]>(
    `[...document.querySelectorAll('.card-open')].map(a => a.getAttribute('href'))`
  );
  check(
    'each card links to the editor on its card',
    links.length === CARD_COUNT &&
      links.every((href, i) => href.includes(`card=${i + 1}`)),
    links.slice(0, 3).join(' ')
  );

  // The editor: the whole wall as fifteen frames, each holding its card.
  await browser.setScreen({
    width: 1600,
    height: 1000,
    scale: 1,
    mobile: false,
  });
  for (const lang of ['en', 'ar'] as const) {
    const when = lang === 'ar' ? 'Arabic' : 'English';
    const start = browser.errors.length;
    const opened = await page.editor(lang === 'ar' ? '?lang=ar' : '');
    check(`the editor opens the wall: ${when}`, opened);
    if (!opened) continue;
    const frames = await evaluate<number>(
      `${STORE}.getState().doc.groups.filter(g => /^card-\\d\\d$/.test(g.id) && g.frame).length`
    );
    check(`fifteen frames: ${when}`, frames === CARD_COUNT, String(frames));
    const drawnFrames = await evaluate<number>(
      `document.querySelectorAll('.drawsmith-canvas [data-drawsmith-kind=group][data-drawsmith-id^="card-"]').length`
    );
    check(
      `fifteen frames drawn on the canvas: ${when}`,
      drawnFrames >= CARD_COUNT,
      String(drawnFrames)
    );
    const inFrames = await evaluate<boolean>(
      `${STORE}.getState().doc.nodes.every(n => n.group)`
    );
    check(`every box and caption is in a frame: ${when}`, inFrames);
    const logged = errorsSince(start);
    check(
      `nothing logged as an error in the editor: ${when}`,
      logged.length === 0,
      logged.slice(0, 3).join(' | ')
    );
    await screen(`editor-wall${lang === 'ar' ? '-arabic' : ''}`);
  }
  await axe('the editor');

  // The colour swatches of the inspector's colour field are the look's
  // palette, read from how each swatch is painted, in every look.
  for (const look of LOOKS) {
    await page.editor(look.id === LOOKS[0].id ? '' : `?look=${look.id}`);
    await evaluate(`${STORE}.select([${STORE}.getState().doc.nodes[0].id])`);
    const shown = await page.until(
      `!!document.querySelector(${js(SWATCH_TRIGGER)})`,
      5000
    );
    if (shown) {
      await evaluate(`document.querySelector(${js(SWATCH_TRIGGER)}).click()`);
      await page.until(`!!document.querySelector(${js(SWATCHES)})`, 3000);
      await settle();
    }
    const wanted = Object.fromEntries(
      themeSwatches(look.theme).map(s => [s.key, s.dark.color])
    );
    const off = await evaluate<string[]>(`(() => {
      ${COLOUR_TOOLS}
      const rgb = c => rgba(c).slice(0, 3).join(',');
      const wanted = ${js(wanted)};
      const out = [];
      for (const [key, colour] of Object.entries(wanted)) {
        const el = document.querySelector(${js(SWATCHES)} + ' [data-colour=' + key + ']');
        const painted = el ? rgb(getComputedStyle(el).backgroundColor) : 'none';
        if (painted !== rgb(colour)) out.push(key + ' ' + painted + ' / ' + rgb(colour));
      }
      return out;
    })()`);
    check(
      `the colour swatches are the look's palette: ${look.id}`,
      shown && off.length === 0,
      shown ? off.join(' | ') : 'no colour field shown'
    );
    await screen(`editor-swatches-${look.id}`);
  }

  // `?card=` opens the editor close up on that card's frame.
  await page.editor('?card=6');
  const fitted = await page.until(
    `(() => {
      const s = ${SESSION};
      const box = s.getGeometry().groups.find(g => g.id === 'card-06');
      const canvas = document.querySelector('[data-editor-region=canvas]').getBoundingClientRect();
      const v = s.viewport.get();
      const left = canvas.left + box.x * v.zoom + v.x;
      const top = canvas.top + box.y * v.zoom + v.y;
      return v.zoom >= 0.9 && left >= canvas.left - 1 && top >= canvas.top - 1 &&
        left + box.w * v.zoom <= canvas.right + 1 && top + box.h * v.zoom <= canvas.bottom + 1;
    })()`,
    10_000
  );
  check('?card=6 shows that card whole, close up', fitted);
  await Bun.sleep(600);
  await screen('editor-card-6');
  await page.editor('?look=blueprint&card=3');
  await Bun.sleep(1200);
  await screen('editor-card-3-blueprint');
  await browser.setScreen(null);
} catch (error) {
  checks.fail();
  console.log(`FAIL ${error instanceof Error ? error.stack : String(error)}`);
} finally {
  stopWatchdog();
  await browser.close();
  server.stop();
}
console.log(`pictures in ${PICTURES}`);
console.log(`\n${checks.summary()}`);
process.exit(checks.failures() > 0 ? 1 : 0);
