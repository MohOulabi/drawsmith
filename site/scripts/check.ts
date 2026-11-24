// Builds the site statically and checks it, in headless Chrome through the
// Vite example's driver:
//
// - the build writes every page as HTML, with search, the sitemap and
//   robots.txt beside them;
// - home, a Start page, the guide with a live example, the compatibility
//   page and every other page load with no console errors, and axe finds
//   nothing on them in light or dark;
// - every link inside the site resolves to a built file, and every
//   `#anchor` to an element on its page;
// - every code block on those pages has more than one token colour, and
//   every token reads at 4.5 to 1 on the code's ground, in light and dark;
// - a Mermaid fence is drawn by the Markdown plugin as an inline SVG;
// - the prose of every MDX page, outside code, has no semicolon and no
//   dash used as punctuation, and none of the words the docs leave out;
// - no page is wider than the window at 390, 768 and 1440 pixels.
//
// Pictures go to the folder given with --pictures, or a temporary one.
//
//   bun run check                       (from site/)
//   bun scripts/check.ts --pictures /some/folder
//   bun scripts/check.ts --no-build     (checks the build already in out/)

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import {
  type Driver,
  ENGINE_NAME,
  engineArgument,
  missing,
  openBrowser,
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import {
  type Need,
  needOf,
  type Wait,
  waitInPage,
} from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';
import { COMING_SOON } from '../lib/coming-soon.ts';
import { PACKAGE_LINES } from '../lib/packages.ts';
import {
  cloneOnlyWords,
  machinePaths,
  referenceGaps,
  structureProblems,
} from './check-docs.ts';
import { checkGalleryBuild, checkGalleryLive } from './check-gallery.ts';
import { checkHomeBuild, checkHomeData, checkHomeLive } from './check-home.ts';
import { standardResults } from './check-standard.ts';
import { fileFor, serveSite } from './serve.ts';

const HERE = join(import.meta.dir, '..');
const OUT = join(HERE, 'out');
const CONTENT = join(HERE, 'content/docs');
const WIDTH = 1440;
const HEIGHT = 900;

const checks = createChecks('chrome', {});
const { check } = checks;

/* ------------------------------------------------ the words, first */

/** Every file under `dir` whose name ends in `ending`. */
function filesIn(dir: string, ending: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesIn(path, ending);
    return entry.name.endsWith(ending) ? [path] : [];
  });
}

/** An MDX page's prose: its title and description, and its body without
 *  code, JSX elements, link addresses or Markdown's own marks. */
export function proseOf(source: string): string[] {
  const lines: string[] = [];
  const front = /^---\n([\s\S]*?)\n---\n/.exec(source);
  for (const line of front?.[1]?.split('\n') ?? []) {
    const m = /^(title|description):\s*(.*)$/.exec(line);
    if (m?.[2]) lines.push(m[2]);
  }
  const body = source
    .slice(front ? front[0].length : 0)
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`\n]*`/g, 'code')
    .replace(/<[A-Za-z][^>]*\/>/g, '')
    .replace(/<\/?[A-Za-z][^>]*>/g, '')
    .replace(/\]\([^)]*\)/g, ']');
  for (const raw of body.split('\n')) {
    const line = raw
      .replace(/^\s*(?:[-*]|\d+\.)\s+/, '')
      .replace(/^#+\s+/, '')
      .trim();
    if (!line || /^\|?[\s|:-]+\|?$/.test(line)) continue;
    lines.push(line.replace(/\|/g, ' '));
  }
  return lines;
}

/** What is wrong with a line of prose, or null. */
export function proseProblem(line: string): string | null {
  if (line.includes(';')) return 'a semicolon';
  if (/[—–]/.test(line)) return 'a dash';
  if (/\s-{1,2}\s/.test(line)) return 'a hyphen used as a dash';
  const word = /\b(simply|just|powerful|seamless(?:ly)?)\b/i.exec(line);
  if (word) return `the word "${word[1]}"`;
  return null;
}

function checkProse(): void {
  const found: string[] = [];
  const pages = filesIn(CONTENT, '.mdx');
  for (const file of pages)
    for (const line of proseOf(readFileSync(file, 'utf8'))) {
      const problem = proseProblem(line);
      if (problem)
        found.push(`${relative(HERE, file)}: ${problem} in "${line}"`);
    }
  const data = [
    ...COMING_SOON.flatMap(g => [g.title, g.today ?? '', ...g.plans]),
    ...Object.values(PACKAGE_LINES),
  ];
  for (const line of data) {
    const problem = proseProblem(line);
    if (problem) found.push(`lib data: ${problem} in "${line}"`);
  }
  check(
    `the prose of all ${pages.length} MDX pages has no semicolon, no dash used as punctuation and no word the docs leave out`,
    found.length === 0,
    found.join('\n     ')
  );
}

/* ------------------------------------------------------ the build */

function build(): void {
  const made = Bun.spawnSync(['bunx', 'next', 'build'], {
    cwd: HERE,
    stdout: 'ignore',
    stderr: 'inherit',
  });
  if (made.exitCode !== 0) throw new Error('next build failed');
}

/** Every built HTML page, by its address. */
function builtPages(): Map<string, string> {
  const pages = new Map<string, string>();
  for (const file of filesIn(OUT, '.html')) {
    const path = `/${relative(OUT, file)}`
      .replace(/\.html$/, '')
      .replace(/\/index$/, '')
      .replace(/^\/index$/, '/');
    pages.set(path === '' ? '/' : path, readFileSync(file, 'utf8'));
  }
  return pages;
}

function checkBuild(pages: Map<string, string>): void {
  const docs = [...pages.keys()].filter(p => p.startsWith('/docs'));
  check(
    'the site builds statically: home, the docs, 404, search, sitemap and robots.txt are files',
    pages.has('/') &&
      pages.has('/404') &&
      docs.length >= 8 &&
      existsSync(join(OUT, 'api/search')) &&
      existsSync(join(OUT, 'sitemap.xml')) &&
      existsSync(join(OUT, 'robots.txt')),
    `${docs.length} docs pages`
  );
  const shares = [...pages.entries()].filter(
    ([path, html]) =>
      path.startsWith('/docs') &&
      /<link rel="canonical"/.test(html) &&
      /property="og:image" content="[^"]+\/og\/docs[^"]*\.png"/.test(html)
  );
  check(
    'every docs page has a canonical address and its own share image',
    shares.length === docs.length &&
      docs.every(p => existsSync(join(OUT, 'og', shareFile(p)))),
    `${shares.length} of ${docs.length}`
  );
}

function shareFile(path: string): string {
  return `${path.slice(1).replace(/\//g, '-')}.png`;
}

/** Every `href` inside the site on every page resolves to a built file,
 *  and every `#id` to an element of the page it points at. */
function checkLinks(pages: Map<string, string>): void {
  const broken: string[] = [];
  let count = 0;
  const idsOf = (html: string) =>
    new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
  for (const [path, html] of pages) {
    for (const m of html.matchAll(/\shref="([^"]+)"/g)) {
      const href = (m[1] ?? '').replace(/&amp;/g, '&');
      if (/^(https?:|mailto:|data:)/.test(href)) continue;
      if (href.startsWith('/_next/')) continue;
      count++;
      const [target = '', hash] = href.replace(/\?[^#]*/, '').split('#');
      const page = target === '' ? path : target;
      const file = fileFor(OUT, page);
      if (!file) {
        broken.push(`${path} -> ${href}`);
        continue;
      }
      if (hash) {
        const html2 = target === '' ? html : pages.get(page.replace(/\/$/, ''));
        if (html2 && !idsOf(html2).has(decodeURIComponent(hash)))
          broken.push(`${path} -> ${href} (no such id)`);
      }
    }
  }
  check(
    `every link inside the site resolves in the built output (${count} links)`,
    broken.length === 0,
    broken.slice(0, 10).join(', ')
  );
}

function checkMermaid(pages: Map<string, string>): void {
  const html = pages.get('/docs') ?? '';
  const figure =
    /<figure class="drawsmith"[^>]*>\s*<svg[^>]*role="img"/.test(html) &&
    !/language-mermaid/.test(html);
  check(
    'a Mermaid fence is drawn by the Markdown plugin as an inline SVG',
    figure
  );
}

/* ------------------------------------------------- the docs' voice */

/** The docs speak to a reader who installed the packages from npm: no
 *  command, address or folder that only works inside a clone. */
function checkPublishedVoice(): void {
  const found = cloneOnlyWords(CONTENT, proseOf);
  check(
    'no page tells the reader to run a command in a clone, names a local address or a dev port, or calls the repository theirs, in prose or in a shell fence',
    found.length === 0,
    found.slice(0, 6).join('\n     ')
  );
}

/** The docs keep their structure: use cases with their six parts, each
 *  package with its four, and previous and next inside a package. */
function checkStructure(pages: Map<string, string>): void {
  const local = machinePaths(pages);
  check(
    'no built page names a machine path',
    local.length === 0,
    local.slice(0, 6).join(', ')
  );
  const found = structureProblems(CONTENT, pages);
  check(
    'every use case has its six parts in order, every package its Overview, Guides, Reference and Examples, no package page names another package, and previous and next stay in their package',
    found.length === 0,
    found.slice(0, 8).join('\n     ')
  );
}

/** Each reference page made from the code lists everything the code has. */
function checkReferences(pages: Map<string, string>): void {
  for (const gap of referenceGaps(pages))
    check(
      `${gap.page} lists all ${gap.expected} things its code has`,
      gap.expected > 0 && gap.missing.length === 0,
      gap.missing.slice(0, 8).join(', ')
    );
}

/** The rebuilt sections of the docs hold to the docs' standard. */
function checkStandard(pages: Map<string, string>): void {
  for (const result of standardResults(pages))
    check(
      result.title,
      result.problems.length === 0,
      result.problems.slice(0, 8).join('\n     ')
    );
}

/* --------------------------------------------------- in the browser */

/* The pages the brief names first (home, a Start page, the guide with a
   live example, the compatibility page), then every other docs page. */
const PAGES = [
  { path: '/', name: 'home' },
  { path: '/docs', name: 'docs-home' },
  { path: '/docs/start/react', name: 'start-react' },
  { path: '/docs/guides/run-what-you-drew', name: 'guide' },
  { path: '/docs/reference/compatibility', name: 'compatibility' },
  { path: '/docs/start/install', name: 'start-install' },
  { path: '/docs/start/first-diagram', name: 'start-first-diagram' },
  { path: '/docs/start/editing', name: 'start-editing' },
  { path: '/docs/reference/packages', name: 'packages' },
  { path: '/docs/coming-soon', name: 'coming-soon' },
  { path: '/docs/known-limits', name: 'known-limits' },
  { path: '/no-such-page', name: 'not-found' },
];

/** Every token colour of every code block on the page, against the
 *  ground it is drawn on. */
const CODE_COLOURS = `(() => {
  // Any CSS colour (oklab from color-mix among them) as sRGB, through a canvas.
  const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const parse = c => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lum = c => { const [r, g, b] = parse(c).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const groundOf = el => { for (let e = el; e; e = e.parentElement) { const bg = getComputedStyle(e).backgroundColor; if (bg && !/rgba\\(0, 0, 0, 0\\)|transparent/.test(bg)) return bg; } return 'rgb(255,255,255)'; };
  const blocks = [...document.querySelectorAll('.code-block pre')].filter(p => p.offsetParent !== null || p.closest('[role=tabpanel]'));
  return blocks.map((pre, i) => {
    const spans = [...pre.querySelectorAll('.line span')].filter(s => s.textContent.trim());
    const colours = new Set(spans.map(s => getComputedStyle(s).color));
    let worst = 99, worstAt = '';
    for (const s of spans) {
      const r = ratio(getComputedStyle(s).color, groundOf(s));
      if (r < worst) { worst = r; worstAt = s.textContent.trim().slice(0, 20); }
    }
    return { i, label: pre.closest('figure')?.querySelector('.code-head')?.textContent?.trim() ?? '', colours: colours.size, worst: Math.round(worst * 100) / 100, worstAt };
  });
})()`;

/** Whether anything makes the page wider than its window. */
const OVERFLOW = `(() => {
  const w = document.documentElement.clientWidth;
  const wide = [...document.querySelectorAll('body *')].filter(e => {
    const r = e.getBoundingClientRect();
    if (r.width === 0 || r.right <= w + 1 || getComputedStyle(e).position === 'fixed') return false;
    if (e.closest('svg, .table-wrap, pre, .code-tabs-list')) return false;
    // Inside something that clips or scrolls what it holds, it cannot widen the page.
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p);
      if (/hidden|auto|scroll|clip/.test(o.overflowX) && p.getBoundingClientRect().right <= w + 1) return false;
    }
    return true;
  }).slice(0, 3).map(e => e.tagName.toLowerCase() + '.' + [...e.classList].join('.'));
  return { scroll: document.documentElement.scrollWidth, width: w, wide };
})()`;

/** How many browsers share the other docs pages unless `--browsers` says
 *  otherwise. */
const BROWSERS = 3;

const AXE = readFileSync(
  createRequire(join(HERE, 'package.json')).resolve('axe-core/axe.min.js'),
  'utf8'
);

/** One browser on the served site, with what a check does to its page. */
interface SitePage {
  browser: Driver;
  until: Wait;
  need: Need;
  /** Opens a path and waits until its diagrams are drawn. */
  open(path: string): Promise<void>;
  /** Saves a picture of the page under `name`. */
  picture(name: string): Promise<void>;
  /** Shows the page in light or in dark. */
  mode(m: 'light' | 'dark'): Promise<void>;
}

function sitePage(browser: Driver, origin: string, pictures: string): SitePage {
  const until = waitInPage(e => browser.evaluate(e));
  const need = needOf(until);
  return {
    browser,
    until,
    need,
    async open(path) {
      await browser.goto(`${origin}${path}`);
      await need("document.readyState === 'complete'");
      // Diagrams drawn in the browser are drawn by the time the check reads.
      await need(
        "[...document.querySelectorAll('[data-drawsmith-status]')].every(d => d.dataset.drawsmithStatus !== 'loading')"
      );
      await Bun.sleep(300);
    },
    async picture(name) {
      await Bun.sleep(200);
      writeFileSync(join(pictures, `${name}.png`), await browser.screenshot());
    },
    async mode(m) {
      await browser.emulateMedia({ colorScheme: m });
      await browser.evaluate(
        `(document.documentElement.classList.toggle('dark', ${m === 'dark'}), document.documentElement.classList.toggle('light', ${m === 'light'}), true)`
      );
      await Bun.sleep(150);
    },
  };
}

/** What one browser found wrong on its share of the other docs pages. */
interface OthersFound {
  lightBroken: string[];
  lightViolations: string[];
  lightFaintCode: string[];
  darkBroken: string[];
  darkViolations: string[];
  darkFaintCode: string[];
  wide: string[];
}

/**
 * Holds `paths` as the named pages are held: no console errors, axe and
 * code colours in light and dark, and nothing wider than the window at
 * three widths. It checks nothing itself and gives what it found, so
 * several browsers can each take a share of the pages.
 */
async function checkOthers(
  { browser, open, picture, mode }: SitePage,
  paths: string[],
  pictured: Set<string>,
  narrow: Set<string>
): Promise<OthersFound> {
  const found: OthersFound = {
    lightBroken: [],
    lightViolations: [],
    lightFaintCode: [],
    darkBroken: [],
    darkViolations: [],
    darkFaintCode: [],
    wide: [],
  };
  for (const m of ['light', 'dark'] as const) {
    const broken = found[`${m}Broken`];
    const violations = found[`${m}Violations`];
    const faintCode = found[`${m}FaintCode`];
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
      const seen = await browser.evaluate<
        { id: string; nodes: number; target: string }[]
      >(
        `axe.run(document, { resultTypes: ['violations'] }).then(r => r.violations.map(v => ({ id: v.id, nodes: v.nodes.length, target: String(v.nodes[0]?.target) })))`
      );
      for (const v of seen)
        violations.push(`${path}: ${v.id} x${v.nodes} (${v.target})`);
      if (pictured.has(path)) {
        await browser.evaluate('(scrollTo(0, 0), true)');
        await picture(`${path.slice(1).replace(/\//g, '-')}-${m}`);
      }
      const tabs = await browser.evaluate<number>(
        "document.querySelectorAll('.code-tab').length"
      );
      for (let t = -1; t < tabs; t++) {
        if (t >= 0)
          await browser.evaluate(
            `(document.querySelectorAll('.code-tab')[${t}].dispatchEvent(new MouseEvent('mousedown', { bubbles: true })), true)`
          );
        await Bun.sleep(40);
        const blocks =
          await browser.evaluate<
            {
              label: string;
              colours: number;
              worst: number;
              worstAt: string;
            }[]
          >(CODE_COLOURS);
        for (const b of blocks)
          if (b.colours < 2 || b.worst < 4.5)
            faintCode.push(
              `${path} ${b.label}: ${b.colours} colours, ${b.worst} at "${b.worstAt}"`
            );
      }
    }
  }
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
      }>(OVERFLOW);
      if (width === 390 && narrow.has(path))
        await picture(`${path.slice(1).replace(/\//g, '-')}-390`);
      if (o.scroll > o.width || o.wide.length)
        found.wide.push(
          `${path} at ${width}: ${o.scroll} > ${o.width} ${o.wide.join(' ')}`
        );
    }
  }
  await browser.setScreen(null);
  return found;
}

async function main(): Promise<void> {
  const absent = await missing('chrome');
  if (!process.argv.includes('--no-build')) build();
  checkProse();
  checkHomeData(check);
  const pages = builtPages();
  checkBuild(pages);
  checkLinks(pages);
  checkMermaid(pages);
  checkHomeBuild(check, pages);
  checkPublishedVoice();
  checkReferences(pages);
  checkStructure(pages);
  checkStandard(pages);
  checkGalleryBuild(check, pages, proseProblem);
  if (absent) {
    console.log(`${absent}: the checks in the browser SKIPPED`);
    return;
  }
  const pictures =
    argument('pictures') ?? mkdtempSync(join(tmpdir(), 'drawsmith-site-'));
  mkdirSync(pictures, { recursive: true });
  const engine = engineArgument();
  const server = serveSite(OUT);
  const browser: Driver = await openBrowser(engine, {
    width: WIDTH,
    height: HEIGHT,
  });
  // The other docs pages are shared out between this browser and these.
  const beside: Driver[] = [];
  const stopWatchdog = startWatchdog('site check', async () => {
    await Promise.all([browser, ...beside].map(b => b.close()));
    server.stop();
  });
  const site = sitePage(browser, server.origin, pictures);
  const { until, need } = site;
  console.log(`${ENGINE_NAME[engine]}: ${browser.version}`);
  const { open, picture, mode } = site;

  try {
    for (const m of ['light', 'dark'] as const) {
      for (const page of PAGES) {
        browser.errors.length = 0;
        await browser.emulateMedia({ colorScheme: m });
        await open(page.path);
        await mode(m);
        // The missing page's own 404 is what it is for.
        const errors = browser.errors.filter(
          e =>
            !(
              page.name === 'not-found' &&
              e.includes('status of 404') &&
              e.includes(page.path)
            )
        );
        check(
          `${page.path} loads with no console errors, ${m}`,
          errors.length === 0,
          errors.slice(0, 3).join(' | ')
        );
        await browser.evaluate(
          `window.axe ? 0 : (0, eval)(${JSON.stringify(AXE)})`
        );
        const found = await browser.evaluate<
          { id: string; nodes: number; help: string; target: string }[]
        >(
          `axe.run(document, { resultTypes: ['violations'] }).then(r => r.violations.map(v => ({ id: v.id, nodes: v.nodes.length, help: v.help, target: String(v.nodes[0]?.target) })))`
        );
        check(
          `axe: no violations on ${page.path}, ${m}`,
          found.length === 0,
          found
            .map(v => `${v.id} x${v.nodes} (${v.target}): ${v.help}`)
            .join('; ')
        );
        await browser.evaluate('(scrollTo(0, 0), true)');
        await picture(`${page.name}-${m}`);
        // Every block of code, in every tab: open each tab in turn.
        const tabs = await browser.evaluate<number>(
          "document.querySelectorAll('.code-tab').length"
        );
        const blocks: {
          label: string;
          colours: number;
          worst: number;
          worstAt: string;
        }[] = [];
        for (let t = -1; t < tabs; t++) {
          if (t >= 0)
            await browser.evaluate(
              `(document.querySelectorAll('.code-tab')[${t}].dispatchEvent(new MouseEvent('mousedown', { bubbles: true })), true)`
            );
          await Bun.sleep(40);
          blocks.push(...(await browser.evaluate<typeof blocks>(CODE_COLOURS)));
        }
        const flat = blocks.filter(b => b.colours < 2);
        const faint = blocks.filter(b => b.worst < 4.5);
        if (blocks.length)
          check(
            `${page.path}: every code block has more than one token colour, each at 4.5 to 1 or more, ${m}`,
            flat.length === 0 && faint.length === 0,
            [
              ...flat.map(b => `${b.label}: one colour`),
              ...faint.map(b => `${b.label}: ${b.worst} at "${b.worstAt}"`),
            ]
              .slice(0, 5)
              .join('; ')
          );
      }

      // A live example with its code tabs, scrolled into view.
      await open('/docs/start/react');
      await mode(m);
      await browser.evaluate(
        "(document.querySelector('.example')?.scrollIntoView({ block: 'start' }), scrollBy(0, -70), true)"
      );
      await picture(`live-example-${m}`);

      // The ready-made editor, live on its page.
      await open('/docs/start/editing');
      await mode(m);
      await browser.evaluate(
        "(document.querySelector('.example')?.scrollIntoView({ block: 'start' }), scrollBy(0, -70), true)"
      );
      await picture(`editor-${m}`);

      // The search, open, with a query typed.
      await open('/docs');
      await mode(m);
      await browser.evaluate(
        "(document.querySelector('.search-field').click(), true)"
      );
      const opened = await until(
        "!!document.querySelector('[data-slot=command-input]')",
        5000
      );
      await browser.evaluate(
        "(document.querySelector('[data-slot=command-input]').focus(), true)"
      );
      await browser.insertText('canConnect');
      const hits = await until(
        "document.querySelectorAll('[data-slot=command-item]').length > 0",
        8000
      );
      check(
        `the search opens and finds a word in the static index, ${m}`,
        opened && hits
      );
      await picture(`search-${m}`);
      await browser.key('down', { key: 'Escape', code: 'Escape', keyCode: 27 });
      await browser.key('up', { key: 'Escape', code: 'Escape', keyCode: 27 });
    }

    // Nothing wider than the window, at three widths.
    const wide: string[] = [];
    for (const width of [390, 768, 1440]) {
      await browser.setScreen({
        width,
        height: 900,
        scale: 1,
        mobile: width < 768,
      });
      for (const path of [
        '/',
        '/docs',
        '/docs/start/install',
        '/docs/start/first-diagram',
        '/docs/start/react',
        '/docs/start/editing',
        '/docs/guides/run-what-you-drew',
        '/docs/reference/packages',
        '/docs/reference/compatibility',
        '/docs/coming-soon',
        '/docs/known-limits',
      ]) {
        await open(path);
        const o = await browser.evaluate<{
          scroll: number;
          width: number;
          wide: string[];
        }>(OVERFLOW);
        if (o.scroll > o.width || o.wide.length)
          wide.push(
            `${path} at ${width}: ${o.scroll} > ${o.width} ${o.wide.join(' ')}`
          );
        if (width === 390 && path === '/docs/start/react')
          await picture('start-react-390');
      }
    }
    // On a phone the sidebar opens from the bar and closes with Escape.
    await browser.setScreen({
      width: 390,
      height: 844,
      scale: 1,
      mobile: true,
    });
    await open('/docs/start/install');
    const shut = await browser.evaluate<boolean>(
      "getComputedStyle(document.getElementById('docs-nav')).display === 'none'"
    );
    await browser.evaluate(
      "(document.querySelector('.menu-button').click(), true)"
    );
    const shown = await until(
      "getComputedStyle(document.getElementById('docs-nav')).display !== 'none'",
      3000
    );
    await picture('docs-nav-390');
    await browser.key('down', { key: 'Escape', code: 'Escape', keyCode: 27 });
    await browser.key('up', { key: 'Escape', code: 'Escape', keyCode: 27 });
    const closed = await until(
      "getComputedStyle(document.getElementById('docs-nav')).display === 'none'",
      3000
    );
    check(
      'on a phone the sidebar is shut, opens from the bar and closes with Escape',
      shut && shown && closed
    );
    check(
      'nothing overflows at 390, 768 and 1440 wide',
      wide.length === 0,
      wide.slice(0, 6).join('; ')
    );
    await browser.setScreen(null);
    // The home page, the editor page and the roadmap (check-home.ts).
    await checkHomeLive({
      browser,
      origin: server.origin,
      check,
      until,
      pictures,
      mode,
    });

    // The examples gallery and every example's page (check-gallery.ts).
    await checkGalleryLive({
      browser,
      origin: server.origin,
      check,
      need,
      mode,
      pictures,
      codeColours: CODE_COLOURS,
      overflow: OVERFLOW,
    });

    // Every other docs page, as the pages above are held: no console
    // errors, axe and code colours in light and dark, and nothing wider
    // than the window at three widths.
    const named = new Set(PAGES.map(p => p.path));
    // Pages of the docs' three areas whose pictures are kept, light and
    // dark, and at a phone's width.
    const pictured = new Set([
      '/docs/use-cases',
      '/docs/use-cases/react-app',
      '/docs/use-cases/workflows',
      '/docs/packages/core',
      '/docs/packages/core/shapes',
      '/docs/packages/react-edit/keys',
    ]);
    const narrow = new Set([
      '/docs/use-cases/react-app',
      '/docs/packages/core/shapes',
    ]);
    const others = [...pages.keys()]
      .filter(p => p.startsWith('/docs') && !named.has(p))
      .sort();
    // Each browser takes every `browsers`th page; what they find is read
    // together, in the pages' order.
    const browsers = Math.max(1, Number(argument('browsers') ?? BROWSERS) || 1);
    for (let i = 1; i < browsers; i++)
      beside.push(await openBrowser(engine, { width: WIDTH, height: HEIGHT }));
    const shares = await Promise.all(
      [site, ...beside.map(b => sitePage(b, server.origin, pictures))].map(
        (page, i) =>
          checkOthers(
            page,
            others.filter((_, at) => at % browsers === i),
            pictured,
            narrow
          )
      )
    );
    const all = (key: keyof OthersFound) =>
      shares.flatMap(share => share[key]).sort();
    for (const m of ['light', 'dark'] as const) {
      const broken = all(`${m}Broken`);
      const violations = all(`${m}Violations`);
      const faintCode = all(`${m}FaintCode`);
      check(
        `all ${others.length} other docs pages load with no console errors, ${m}`,
        broken.length === 0,
        broken.slice(0, 4).join('; ')
      );
      check(
        `axe: no violations on the ${others.length} other docs pages, ${m}`,
        violations.length === 0,
        violations.slice(0, 6).join('; ')
      );
      check(
        `the other docs pages: every code block has more than one token colour, each at 4.5 to 1 or more, ${m}`,
        faintCode.length === 0,
        [...new Set(faintCode)].slice(0, 5).join('; ')
      );
    }
    const otherWide = all('wide');
    check(
      `nothing overflows on the ${others.length} other docs pages at 390, 768 and 1440 wide`,
      otherWide.length === 0,
      otherWide.slice(0, 6).join('; ')
    );
    await browser.setScreen(null);
  } finally {
    stopWatchdog();
    await Promise.all([browser, ...beside].map(b => b.close()));
    server.stop();
    console.log(`pictures: ${pictures}`);
  }
}

try {
  await main();
} catch (error) {
  checks.fail();
  console.log(`FAIL ${error instanceof Error ? error.message : String(error)}`);
}
console.log(checks.summary());
process.exit(checks.failures() > 0 ? 1 : 0);
