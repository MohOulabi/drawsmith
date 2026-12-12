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
// - no line of a code block in a language the site colours is left in one
//   plain span, on any page (`check-plain-code.ts`);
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
//   bun scripts/check.ts --static       (what needs no browser, and stops)
//   bun scripts/check.ts --pages /docs/guides/files,/docs/learn/edit
//                                       (in the browser, only those pages:
//                                       for a look while fixing, never in
//                                       place of the whole check)
//   bun scripts/check.ts --minutes 25   (a longer limit, on a busy machine)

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
import { readNotation } from '../lib/code-notation.ts';
import { COMING_SOON } from '../lib/coming-soon.ts';
import { LLMS_PART_MAX_BYTES } from '../lib/markdown/llms-limit.ts';
import { MOVED } from '../lib/moved.ts';
import { PACKAGE_LINES } from '../lib/packages.ts';
import {
  aliasImportProblems,
  CODE_RULE_PAGES,
  cloneOnlyWords,
  codeRuleProblems,
  hostProblems,
  isForwarder,
  linesProblems,
  machinePaths,
  movedProblems,
  referenceGaps,
  structureProblems,
} from './check-docs.ts';
import { exportLimitsProblems } from './check-export-limits.ts';
import { checkGalleryBuild, checkGalleryLive } from './check-gallery.ts';
import { checkHomeBuild, checkHomeData, checkHomeLive } from './check-home.ts';
import {
  llmsFullProblems,
  llmsPartSizes,
  llmsProblems,
  markdownLinkProblems,
  markdownPagesOf,
  markdownProblems,
} from './check-markdown.ts';
import { plainCodeProblems } from './check-plain-code.ts';
import { standardResults } from './check-standard.ts';
import { placeApps } from './place-apps.ts';
import { placeMarkdown } from './place-markdown.ts';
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

/** The code on the pages: the notation in every example's files reads,
 *  and its notes are plain prose; the new areas show code only as the
 *  rule allows; every `<Lines>` names a mark its file has. */
function checkCode(): void {
  const examples = join(HERE, 'examples');
  const unread: string[] = [];
  const notes: string[] = [];
  let count = 0;
  for (const file of filesIn(examples, '')) {
    if (!/\.(tsx?|jsx?|css)$/.test(file)) continue;
    const where = relative(examples, file);
    try {
      const read = readNotation(
        readFileSync(file, 'utf8').replace(/\n$/, ''),
        where
      );
      for (const note of read.notes) {
        count++;
        const problem = proseProblem(note.text);
        if (problem) notes.push(`${where}:${note.line}: ${problem}`);
      }
    } catch (error) {
      unread.push(error instanceof Error ? error.message : String(error));
    }
  }
  check(
    `the notation in every file of the examples reads, and their ${count} notes are plain prose`,
    unread.length === 0 && notes.length === 0,
    [...unread, ...notes].slice(0, 8).join('\n     ')
  );
  const rule = codeRuleProblems(CONTENT);
  check(
    `the ${CODE_RULE_PAGES.length} pages written to the rule for code show bare fences only for a shell command, a single config key or a short type shape, and no <Source> with a line range`,
    rule.length === 0,
    rule.slice(0, 8).join('\n     ')
  );
  const limits = exportLimitsProblems();
  check(
    "the export limits page agrees with what each output keeps, the writers' codes, the PNG and PDF warning codes and the size limits",
    limits.length === 0,
    limits.slice(0, 8).join('\n     ')
  );
  const lines = linesProblems(CONTENT, examples, readNotation);
  check(
    `each of the ${lines.count} <Lines> on the pages names a mark its file has`,
    lines.problems.length === 0,
    lines.problems.slice(0, 8).join('\n     ')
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
  placeMarkdown(OUT);
  placeApps(OUT);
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
      existsSync(join(OUT, 'api/search.json')) &&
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
  // An old address shows the share image of the page it leads to.
  const imageOf = (p: string) => {
    const html = pages.get(p) ?? '';
    const to = /data-moved-to="([^"#]+)/.exec(html)?.[1];
    return shareFile(to ?? p);
  };
  const missingImages = docs.filter(
    p => !existsSync(join(OUT, 'og', imageOf(p)))
  );
  check(
    'every docs page has a canonical address and its own share image, and every old address the image of its page',
    shares.length === docs.length && missingImages.length === 0,
    `${shares.length} of ${docs.length}; ${missingImages.slice(0, 4).join(', ')}`
  );
  // A line Shiki could not read in time is left in one plain span, which
  // made a block coloured in one build and plain in the next.
  const plain = plainCodeProblems(OUT);
  check(
    `no line of the ${plain.blocks} code blocks of a coloured language is left in one plain span`,
    plain.blocks > 0 && plain.problems.length === 0,
    plain.problems.slice(0, 8).join('\n     ')
  );
}

function shareFile(path: string): string {
  return `${path.slice(1).replace(/\//g, '-')}.png`;
}

/** Every `href` inside the site on every page resolves to a built file,
 *  every `#id` to an element of the page it points at, and none goes
 *  through an old address: only an old address leads to one. */
function checkLinks(pages: Map<string, string>): void {
  const broken: string[] = [];
  const through: string[] = [];
  let count = 0;
  const idsOf = (html: string) =>
    new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
  for (const [path, html] of pages) {
    const forwarder = isForwarder(html);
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
      const html2 = target === '' ? html : pages.get(page.replace(/\/$/, ''));
      if (html2 && !forwarder && isForwarder(html2))
        through.push(`${path} -> ${href}`);
      if (hash) {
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
  check(
    'no link inside the site goes through an old address: each names the page where it is now',
    through.length === 0,
    [...new Set(through)].slice(0, 10).join(', ')
  );
}

/** Each docs page's Markdown says what the page says, and the llms files
 *  list every page once. */
function checkMarkdown(pages: Map<string, string>): void {
  const paths = markdownPagesOf(pages);
  const found = paths.flatMap(path =>
    markdownProblems(path, pages.get(path) ?? '')
  );
  check(
    `each of the ${paths.length} docs pages has its Markdown beside it, with its title, every heading in order, every file of its code blocks as it is, every reference row and nothing of the site's own left in it`,
    found.length === 0,
    found.slice(0, 10).join('\n     ')
  );
  const aliased = aliasImportProblems(OUT);
  check(
    `the ${aliased.count} imports in the code the docs pages show resolve in a reader's app, with no alias but @/components/lineweight and the page's own files`,
    aliased.count > 0 && aliased.problems.length === 0,
    aliased.problems.slice(0, 8).join('\n     ')
  );
  const links = markdownLinkProblems();
  check(
    `every link of the Markdown layer to the site's own address leads to a built file and none to an old address (${links.count} links in the .md and llms files)`,
    links.count > 0 && links.problems.length === 0,
    links.problems.slice(0, 10).join('\n     ')
  );
  const llms = llmsProblems(paths);
  const sizes = llmsPartSizes();
  const largest = sizes[0];
  check(
    `llms.txt lists each of the ${paths.length} pages' Markdown once, its ${sizes.length} files of whole pages hold each once between them, each within ${LLMS_PART_MAX_BYTES} bytes (the largest ${largest?.at} at ${largest?.bytes}), and each package's llms.txt is there`,
    llms.length === 0,
    llms.slice(0, 10).join('\n     ')
  );
  const full = llmsFullProblems(paths);
  check(
    `llms-full.txt holds each of the ${paths.length} pages once, each after a page break, at the size it states (${full.bytes} bytes), and llms.txt names it`,
    full.problems.length === 0,
    full.problems.slice(0, 10).join('\n     ')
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

/** The docs keep their structure: four areas, every page in one place
 *  of one area's list, previous and next inside an area, and every old
 *  address leading on to its page and anchor. */
function checkStructure(pages: Map<string, string>): void {
  const local = machinePaths(pages);
  check(
    'no built page names a machine path',
    local.length === 0,
    local.slice(0, 6).join(', ')
  );
  const hosts = hostProblems(CONTENT, pages);
  check(
    `the ${hosts.count} pages that say which app their code is for lead with a Vite app unless their feature needs a server, and show Next.js files only under In Next.js on the pages listed for it`,
    hosts.problems.length === 0,
    hosts.problems.slice(0, 8).join('\n     ')
  );
  const found = structureProblems(pages);
  check(
    `each of the ${found.pages} docs pages is in exactly one place of one of the ${found.areas} areas' lists, shows that list whole under tabs that never change, and its previous and next stay in its area, the last page leading to the next area`,
    found.areas === 4 && found.problems.length === 0,
    found.problems.slice(0, 8).join('\n     ')
  );
  const moved = movedProblems(pages, MOVED);
  check(
    `each of the ${MOVED.length} old addresses in lib/moved.ts is built as a page that leads on to its new address, which is a page, and every old anchor it names lands on an element of its page`,
    moved.length === 0,
    moved.slice(0, 8).join('\n     ')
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

/* The pages held first and pictured in both modes: home, the docs home, a
   page of each area, the compatibility page and the roadmap, then every
   other docs page. */
const PAGES = [
  { path: '/', name: 'home' },
  { path: '/docs', name: 'docs-home' },
  { path: '/docs/learn/show-a-diagram', name: 'learn' },
  { path: '/docs/guides/diagram', name: 'start-react' },
  { path: '/docs/guides/workflow-run', name: 'guide' },
  { path: '/docs/reference/react/diagram', name: 'reference' },
  { path: '/docs/learn/stability', name: 'compatibility' },
  { path: '/docs/learn/nextjs', name: 'learn-nextjs' },
  { path: '/docs/learn/export', name: 'learn-export' },
  { path: '/docs/guides/editor-in-your-app', name: 'start-editing' },
  { path: '/docs/reference', name: 'packages' },
  { path: '/docs/roadmap', name: 'roadmap' },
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
  checkCode();
  checkHomeData(check);
  const pages = builtPages();
  checkBuild(pages);
  checkLinks(pages);
  checkMarkdown(pages);
  checkMermaid(pages);
  checkHomeBuild(check, pages);
  checkPublishedVoice();
  checkReferences(pages);
  checkStructure(pages);
  checkStandard(pages);
  checkGalleryBuild(check, pages, proseProblem);
  if (process.argv.includes('--static')) return;
  // Only these pages in the browser, when asked: a quick look while a
  // page is being fixed. The whole check is the run with no such list.
  const only = argument('pages')?.split(',').filter(Boolean);
  for (const path of only ?? [])
    if (!pages.has(path)) throw new Error(`--pages: no built page ${path}`);
  const minutes = Number(argument('minutes'));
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
  const stopWatchdog = startWatchdog(
    'site check',
    async () => {
      await Promise.all([browser, ...beside].map(b => b.close()));
      server.stop();
    },
    ...(minutes > 0 ? [minutes * 60_000] : [])
  );
  const site = sitePage(browser, server.origin, pictures);
  const { until, need } = site;
  console.log(`${ENGINE_NAME[engine]}: ${browser.version}`);
  const { open, picture, mode } = site;

  try {
    if (!only) {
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
            blocks.push(
              ...(await browser.evaluate<typeof blocks>(CODE_COLOURS))
            );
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
        await open('/docs/guides/diagram');
        await mode(m);
        await browser.evaluate(
          "(document.querySelector('.example')?.scrollIntoView({ block: 'start' }), scrollBy(0, -70), true)"
        );
        await picture(`live-example-${m}`);

        // The ready-made editor, live on its page.
        await open('/docs/guides/editor-in-your-app');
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
        await browser.key('down', {
          key: 'Escape',
          code: 'Escape',
          keyCode: 27,
        });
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
          '/docs/learn/nextjs',
          '/docs/learn/export',
          '/docs/guides/diagram',
          '/docs/guides/editor-in-your-app',
          '/docs/guides/workflow-run',
          '/docs/reference',
          '/docs/learn/stability',
          '/docs/roadmap',
          '/docs/learn/show-a-diagram',
          '/docs/reference/react/diagram',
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
          if (width === 390 && path === '/docs/guides/diagram')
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
      await open('/docs/learn/nextjs');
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
      // Every old address leads on, in the browser, with an anchor: one it
      // names elsewhere, else a heading of its page kept as it was.
      const strayed: string[] = [];
      for (const line of MOVED) {
        const html = pages.get(line.from) ?? '';
        const anchors = JSON.parse(
          (/data-moved-anchors="([^"]*)"/.exec(html)?.[1] ?? '{}')
            .replace(/&quot;/g, '"')
            .replace(/&amp;/g, '&')
        ) as Record<string, string>;
        const [named, landing] = Object.entries(anchors)[0] ?? [];
        const heading = line.to.includes('#')
          ? undefined
          : /<article class="page"[\s\S]*?<h2[^>]*\sid="([^"]+)"/.exec(
              pages.get(line.to) ?? ''
            )?.[1];
        const hash = named ?? heading;
        const want = named
          ? landing
          : heading
            ? `${line.to}#${heading}`
            : line.to;
        await browser.goto(
          `${server.origin}${line.from}${hash ? `#${encodeURIComponent(hash)}` : ''}`
        );
        const there = await until(
          `decodeURIComponent(location.pathname.replace(/\\/$/, '') + location.hash) === ${JSON.stringify(want)}`,
          5000
        );
        if (!there)
          strayed.push(
            `${line.from}${hash ? `#${hash}` : ''} -> ${await browser.evaluate<string>('decodeURIComponent(location.pathname + location.hash)')}, not ${want}`
          );
      }
      check(
        `each of the ${MOVED.length} old addresses, opened with an anchor, lands on its new page at the anchor that holds it now`,
        strayed.length === 0,
        strayed.slice(0, 6).join('\n     ')
      );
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
    }

    // Every other docs page, as the pages above are held: no console
    // errors, axe and code colours in light and dark, and nothing wider
    // than the window at three widths.
    const named = new Set(PAGES.map(p => p.path));
    // Pages of the docs' areas whose pictures are kept, light and dark,
    // and at a phone's width.
    const pictured = new Set([
      '/docs/learn/glossary',
      '/docs/guides/diagram',
      '/docs/guides/workflow-builder',
      '/docs/learn/how-it-works',
      '/docs/reference/shape-list',
      '/docs/reference/keys',
    ]);
    const narrow = new Set([
      '/docs/guides/diagram',
      '/docs/reference/shape-list',
    ]);
    // An old address only leads on: where each lands is held above.
    const others =
      only ??
      [...pages.entries()]
        .filter(
          ([p, html]) =>
            p.startsWith('/docs') && !named.has(p) && !isForwarder(html)
        )
        .map(([p]) => p)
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
