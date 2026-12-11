// The examples gallery's part of the site's check (called from check.ts):
//
// - every card has its pictures in light and dark, a title, a sentence,
//   and docs links that each lead to a built page;
// - every word of the gallery keeps the docs' prose rule and their
//   published reader's voice;
// - the server and the no-script examples are in the built HTML, drawn,
//   so they show with scripts off;
// - each example page's GitHub link opens the example's own folder or file;
// - in the browser, the gallery and every example page load with no
//   console errors and pass axe in light and dark, each Show code panel
//   opens and holds code in more than one colour, and nothing is wider
//   than the window at 390, 768 and 1440;
// - a whole app of the gallery is built into the site at its address, and
//   its frame shows it live;
// - every card's pictures are taken again as `gallery-pictures.ts` takes
//   them and match the files, so a card always shows its example as it is.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { Driver } from '@drawsmith/checks/browser';
import { GALLERY, GROUPS } from '../gallery/entries.ts';
import { SITE } from '../lib/site.ts';
import { CLONE_ONLY } from './check-docs.ts';
import {
  PICTURES,
  pictureDifference,
  pictureFile,
  takePicture,
} from './gallery-pictures.ts';

/** How far a picture taken again may be from its file: the share of its
 *  pixels, in percent, that differ by more than `PICTURE_CHANNEL` in a
 *  channel. WebP and a browser's text edges move a few pixels by a shade
 *  between runs, while an example that draws something else moves many. */
const PICTURE_SHARE = 1.5;
const PICTURE_CHANNEL = 40;

const HERE = join(import.meta.dir, '..');
const OUT = join(HERE, 'out');

type Check = (name: string, ok: boolean, detail?: string) => void;

/** Where an example's code is read on GitHub, as the page writes it. */
function githubOf(path: string): string {
  const kind = /\.[a-z]+$/.test(path) ? 'blob' : 'tree';
  return `${SITE.repository}/${kind}/${SITE.branch}/${path}`;
}

/** Every word of the gallery a reader reads, with where it is. */
function galleryWords(): [string, string][] {
  return [
    ...GROUPS.flatMap(g => [
      [`group ${g.id}`, g.title],
      [`group ${g.id}`, g.intro],
    ]),
    ...GALLERY.flatMap(e => [
      [e.name, e.title],
      [e.name, e.proves],
      [e.name, e.tryThis],
    ]),
  ] as [string, string][];
}

/** The checks on the built files: no browser. */
export function checkGalleryBuild(
  check: Check,
  pages: Map<string, string>,
  proseProblem: (line: string) => string | null
): void {
  const gaps: string[] = [];
  for (const entry of GALLERY) {
    for (const mode of ['light', 'dark'])
      if (!existsSync(join(OUT, 'gallery', `${entry.name}-${mode}.webp`)))
        gaps.push(`${entry.name}: no ${mode} picture`);
    if (!entry.title.trim()) gaps.push(`${entry.name}: no title`);
    if (!/^[A-Z].*\.$/.test(entry.proves))
      gaps.push(`${entry.name}: no sentence`);
    if (entry.docs.length === 0) gaps.push(`${entry.name}: no docs link`);
    for (const href of entry.docs)
      if (!pages.has(href)) gaps.push(`${entry.name}: ${href} is not built`);
    if (!pages.has(`/examples/${entry.name}`))
      gaps.push(`${entry.name}: its page is not built`);
  }
  check(
    `every card of the gallery has its pictures, a title, a sentence and docs links that resolve (${GALLERY.length} examples)`,
    gaps.length === 0,
    gaps.slice(0, 6).join('; ')
  );

  const words: string[] = [];
  for (const [where, line] of galleryWords()) {
    const problem = proseProblem(line);
    if (problem) words.push(`${where}: ${problem} in "${line}"`);
    for (const rule of CLONE_ONLY)
      if (rule.pattern.test(line)) words.push(`${where}: ${rule.what}`);
  }
  check(
    'the gallery’s words keep the prose rule and a published reader’s voice',
    words.length === 0,
    words.slice(0, 5).join('; ')
  );

  const gallery = pages.get('/examples') ?? '';
  const cards = GALLERY.filter(
    e =>
      !gallery.includes(`href="/examples/${e.name}"`) ||
      !gallery.includes(`/gallery/${e.name}-light.webp`)
  );
  check(
    'the gallery page links every example, with its picture, in its HTML',
    gallery.length > 0 && cards.length === 0,
    cards.map(e => e.name).join(', ')
  );

  // Drawn into the HTML: an svg inside the stage, before any script.
  const drawn = ['on-a-server', 'no-script'].filter(name => {
    const html = pages.get(`/examples/${name}`) ?? '';
    const at = html.indexOf('class="gallery-stage"');
    return (
      at < 0 ||
      !/<svg[^>]*viewBox="[^"]+"[\s\S]*?<text/.test(html.slice(at, at + 60000))
    );
  });
  check(
    'the server and the no-script examples are drawn in their pages’ HTML, so they show with scripts off',
    drawn.length === 0,
    drawn.join(', ')
  );

  const apps = GALLERY.filter(
    e => e.app && !existsSync(join(OUT, e.app.path, 'index.html'))
  );
  check(
    'every whole app of the gallery is built into the site at its address',
    apps.length === 0,
    apps.map(e => `${e.name} at ${e.app?.path}`).join(', ')
  );

  const links = GALLERY.filter(e => {
    const html = pages.get(`/examples/${e.name}`) ?? '';
    return !html.includes(`href="${githubOf(e.github)}"`);
  });
  check(
    'each example page’s GitHub link opens the example’s own folder or file',
    links.length === 0,
    links.map(e => e.name).join(', ')
  );
}

/** What the browser part needs from check.ts. */
export interface GalleryLiveContext {
  browser: Driver;
  origin: string;
  check: Check;
  need: (expression: string, ms?: number) => Promise<void>;
  mode: (m: 'light' | 'dark') => Promise<void>;
  pictures: string;
  /** Every code block's colours on the page, as check.ts reads them. */
  codeColours: string;
  /** What makes the page wider than its window, as check.ts reads it. */
  overflow: string;
}

/** The gallery and its pages in the browser. */
export async function checkGalleryLive(c: GalleryLiveContext): Promise<void> {
  const { browser, origin, check, need, mode } = c;
  const AXE = readFileSync(
    createRequire(join(HERE, 'package.json')).resolve('axe-core/axe.min.js'),
    'utf8'
  );
  const open = async (path: string) => {
    await browser.goto(`${origin}${path}`);
    await need("document.readyState === 'complete'");
    await need(
      "[...document.querySelectorAll('[data-drawsmith-status]')].every(d => d.dataset.drawsmithStatus !== 'loading')"
    );
    await Bun.sleep(300);
  };
  const picture = async (name: string) => {
    await Bun.sleep(200);
    writeFileSync(join(c.pictures, `${name}.png`), await browser.screenshot());
  };
  const paths = ['/examples', ...GALLERY.map(e => `/examples/${e.name}`)];
  /** Example pages pictured with their code open, one of each group. */
  const pictured = new Set(
    GROUPS.map(g => GALLERY.find(e => e.group === g.id)?.name)
  );

  for (const m of ['light', 'dark'] as const) {
    const broken: string[] = [];
    const violations: string[] = [];
    const code: string[] = [];
    for (const path of paths) {
      browser.errors.length = 0;
      await browser.emulateMedia({ colorScheme: m });
      await open(path);
      await mode(m);
      if (browser.errors.length)
        broken.push(`${path}: ${browser.errors.slice(0, 2).join(' | ')}`);
      await browser.evaluate(
        `window.axe ? 0 : (0, eval)(${JSON.stringify(AXE)})`
      );
      const found = await browser.evaluate<{ id: string; target: string }[]>(
        `axe.run(document, { resultTypes: ['violations'] }).then(r => r.violations.map(v => ({ id: v.id, target: String(v.nodes[0]?.target) })))`
      );
      for (const v of found) violations.push(`${path}: ${v.id} (${v.target})`);
      if (path === '/examples') {
        await picture(`gallery-${m}`);
        continue;
      }
      // Show code opens, and every tab holds code in more than one colour.
      await browser.evaluate(
        "(document.querySelector('.gallery-code').open = true, true)"
      );
      const tabs = await browser.evaluate<number>(
        "document.querySelectorAll('.gallery-code .code-tab').length"
      );
      let blocks = 0;
      for (let t = -1; t < tabs; t++) {
        if (t >= 0)
          await browser.evaluate(
            `(document.querySelectorAll('.gallery-code .code-tab')[${t}].dispatchEvent(new MouseEvent('mousedown', { bubbles: true })), true)`
          );
        await Bun.sleep(40);
        const read = await browser.evaluate<
          { label: string; colours: number; worst: number }[]
        >(c.codeColours);
        blocks += read.length;
        for (const b of read)
          if (b.colours < 2 || b.worst < 4.5)
            code.push(`${path} ${b.label}: ${b.colours} colours, ${b.worst}`);
      }
      if (blocks < 2) code.push(`${path}: Show code holds no code`);
      const name = path.slice('/examples/'.length);
      if (pictured.has(name)) {
        await browser.evaluate(
          "(document.querySelector('.gallery-stage').scrollIntoView({ block: 'start' }), scrollBy(0, -80), true)"
        );
        await picture(`example-${name}-${m}`);
        await browser.evaluate(
          "(document.querySelector('.gallery-code').scrollIntoView({ block: 'start' }), scrollBy(0, -80), true)"
        );
        await picture(`example-${name}-code-${m}`);
      }
    }
    check(
      `the gallery and its ${GALLERY.length} example pages load with no console errors, ${m}`,
      broken.length === 0,
      broken.slice(0, 4).join('; ')
    );
    check(
      `axe: no violations on the gallery and its example pages, ${m}`,
      violations.length === 0,
      violations.slice(0, 6).join('; ')
    );
    check(
      `each example's Show code opens and holds code in more than one colour, each at 4.5 to 1 or more, ${m}`,
      code.length === 0,
      [...new Set(code)].slice(0, 5).join('; ')
    );
  }

  const wide: string[] = [];
  for (const width of [390, 768, 1440]) {
    await browser.setScreen({
      width,
      height: 900,
      scale: 1,
      mobile: width < 768,
    });
    for (const path of paths) {
      await open(path);
      const o = await browser.evaluate<{
        scroll: number;
        width: number;
        wide: string[];
      }>(c.overflow);
      if (o.scroll > o.width || o.wide.length)
        wide.push(
          `${path} at ${width}: ${o.scroll} > ${o.width} ${o.wide.join(' ')}`
        );
      if (width === 390 && path === '/examples') await picture('gallery-390');
      if (width === 390 && path === '/examples/themes')
        await picture('example-themes-390');
    }
  }
  check(
    'nothing overflows on the gallery and its example pages at 390, 768 and 1440 wide',
    wide.length === 0,
    wide.slice(0, 6).join('; ')
  );

  // A whole app's frame loads it and shows it, on the gallery and on its
  // own page.
  const frames: string[] = [];
  await browser.setScreen({
    width: 1440,
    height: 900,
    scale: 1,
    mobile: false,
  });
  for (const entry of GALLERY.filter(e => e.app)) {
    for (const path of ['/examples', `/examples/${entry.name}`]) {
      await open(path);
      const live = await c
        .need(
          `document.querySelector('.app-frame[data-app="${entry.name}"]')?.dataset.appState === 'live'`,
          60_000
        )
        .then(() => true)
        .catch(() => false);
      const drawn = live
        ? await browser.evaluate<number>(
            `document.querySelector('.app-frame[data-app="${entry.name}"] iframe').contentDocument.querySelectorAll('svg').length`
          )
        : 0;
      if (!live || drawn === 0)
        frames.push(`${path}: ${live ? 'nothing drawn' : 'never shown'}`);
    }
  }
  check(
    'each whole app of the gallery loads in its frame and draws, on the gallery and on its own page',
    frames.length === 0,
    frames.join('; ')
  );

  // Every card's pictures, taken again, match the files.
  const stale: string[] = [];
  for (const entry of GALLERY)
    for (const m of ['light', 'dark'] as const) {
      const file = join(PICTURES, pictureFile(entry.name, m));
      if (!existsSync(file)) {
        stale.push(`${entry.name} ${m}: no file`);
        continue;
      }
      const taken = await takePicture(browser, origin, entry, m);
      const differ = await pictureDifference(
        browser,
        taken,
        readFileSync(file),
        PICTURE_CHANNEL
      );
      if (differ > PICTURE_SHARE)
        stale.push(
          `${entry.name} ${m}: ${differ.toFixed(2)}% of pixels differ`
        );
    }
  check(
    `every card's pictures match its example as it is now, ${GALLERY.length * 2} pictures (bun scripts/gallery-pictures.ts takes them again)`,
    stale.length === 0,
    stale.slice(0, 6).join('; ')
  );
  await browser.emulateMedia({ colorScheme: null, reducedMotion: null });
  await browser.setScreen(null);
}
