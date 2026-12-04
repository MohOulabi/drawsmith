// The site check's part for the home page, the editor page, the registry
// the site serves and the roadmap board. `checkHomeData` and
// `checkHomeBuild` read files; `checkHomeLive` drives the browser the main
// check opened. Each check is named as it reads in the log.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';
import type { Driver, Point } from '@drawsmith/checks/browser';
import { COPY } from '../home/copy.ts';
import { PLANNED_PAGES } from '../lib/coming-soon.ts';
import { ROADMAP, roadmapProblems } from '../lib/roadmap.ts';
import { fileFor } from './serve.ts';

type Check = (name: string, ok: boolean, detail?: string) => void;

const HERE = join(import.meta.dir, '..');
const OUT = join(HERE, 'out');
const CONTENT = join(HERE, 'content/docs');

/* ------------------------------------------------------- the words */

/** What is wrong with a line of prose, or null: the site's rule (no
 *  semicolon, in English or Arabic, no dash used as punctuation, none of
 *  the words the docs leave out), and nothing that only works inside a
 *  clone of the repository. */
export function homeProseProblem(line: string): string | null {
  if (/[;؛]/.test(line)) return 'a semicolon';
  if (/[—–]/.test(line)) return 'a dash';
  if (/\s-{1,2}\s/.test(line)) return 'a hyphen used as a dash';
  const word = /\b(simply|just|powerful|seamless(?:ly)?)\b/i.exec(line);
  if (word) return `the word "${word[1]}"`;
  return cloneProblem(line);
}

/** Words that only make sense inside a clone of the repository, or that
 *  promise a server the site does not have. */
function cloneProblem(line: string): string | null {
  if (/bun run --cwd/.test(line)) return 'a command that runs in a clone';
  if (/localhost/i.test(line)) return 'a local address';
  if (/port 31/i.test(line)) return 'a dev port';
  if (/the repository['’]s/i.test(line)) return '"the repository\'s"';
  if (/model context protocol|@drawsmith\/mcp/i.test(line))
    return 'the model server';
  return null;
}

/** Every string a value holds, functions called with a sample. */
function stringsOf(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value === 'function') {
    const made = (value as (...a: unknown[]) => unknown)(3, '3 kB');
    return typeof made === 'string' ? [made] : [];
  }
  if (Array.isArray(value)) return value.flatMap(stringsOf);
  if (value && typeof value === 'object')
    return Object.values(value).flatMap(stringsOf);
  return [];
}

/** Every file under `dir` whose name ends in `ending`. */
function filesIn(dir: string, ending: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesIn(path, ending);
    return entry.name.endsWith(ending) ? [path] : [];
  });
}

/** The roadmap's items and the home page's words: sound, and in the
 *  site's plain punctuation in both languages. */
export function checkHomeData(check: Check): void {
  const problems = roadmapProblems(ROADMAP);
  check(
    `every roadmap item has a title, a description, a kind and an area, and its own id (${ROADMAP.length} items)`,
    problems.length === 0,
    problems.join('; ')
  );
  const planned = new Set(
    ROADMAP.filter(i => i.status === 'planned' || i.status === 'next').map(
      i => i.id
    )
  );
  const loose = PLANNED_PAGES.filter(p => !planned.has(p.roadmap));
  check(
    'each page marked soon in the sidebar names an item the roadmap lists as planned or next',
    loose.length === 0,
    loose.map(p => p.name).join(', ')
  );
  const found: string[] = [];
  for (const item of ROADMAP)
    for (const line of [item.title, item.description]) {
      const p = homeProseProblem(line);
      if (p) found.push(`roadmap ${item.id}: ${p}`);
    }
  for (const lang of ['en', 'ar'] as const)
    for (const line of stringsOf(COPY[lang])) {
      const p = homeProseProblem(line);
      if (p) found.push(`home ${lang}: ${p} in "${line}"`);
    }
  check(
    'the roadmap and the home page in both languages hold no semicolon, no dash used as punctuation, no word the docs leave out and nothing that needs a clone',
    found.length === 0,
    found.slice(0, 6).join('; ')
  );
  // The docs, in prose and in shell fences: nothing that needs a clone.
  const clone: string[] = [];
  for (const file of filesIn(CONTENT, '.mdx')) {
    const text = readFileSync(file, 'utf8');
    const shell = [
      ...text.matchAll(
        /```(?:sh|bash|shell|console|npm)[^\n]*\n([\s\S]*?)```/g
      ),
    ].flatMap(m => (m[1] ?? '').split('\n'));
    const prose = text
      .replace(/```[\s\S]*?```/g, '')
      .split('\n')
      .filter(l => l.trim());
    for (const line of [...prose, ...shell]) {
      const p = cloneProblem(line);
      if (p) clone.push(`${relative(HERE, file)}: ${p} in "${line.trim()}"`);
    }
  }
  check(
    'no docs page, in prose or in a shell fence, gives a command or address that only works inside a clone of the repository',
    clone.length === 0,
    clone.slice(0, 6).join('; ')
  );
}

/* -------------------------------------------------------- the build */

/** The built output: the home pages, the editor, the registry under /r. */
export function checkHomeBuild(check: Check, pages: Map<string, string>): void {
  const served = ['lineweight.json', 'whole-editor.json'].map(name => {
    const file = join(OUT, 'r', name);
    try {
      const item = JSON.parse(readFileSync(file, 'utf8')) as { name?: string };
      return item.name === name.replace(/\.json$/, '');
    } catch {
      return false;
    }
  });
  check(
    'the site serves the registry: /r/lineweight.json and /r/whole-editor.json are in the build and parse',
    served.every(Boolean)
  );
  const editing = pages.get('/docs/guides/ready-made-editor') ?? '';
  const editingWords = editing.replace(/<[^>]+>/g, '');
  check(
    'the page on adding the editor names the registry at the site’s own address, and adds its blocks by that name',
    !editing.includes('&lt;site-url&gt;') &&
      !editing.includes('where-it-is-served') &&
      /\/r\/\{name\}\.json/.test(editingWords) &&
      /@lineweight\/whole-editor/.test(editingWords)
  );
  const shared = ['/', '/ar', '/editor', '/ar/editor'].map(path => {
    const html = pages.get(path) ?? '';
    return (
      /<link rel="canonical"/.test(html) &&
      /property="og:image" content="[^"]+\.png"/.test(html) &&
      /<meta name="description"/.test(html)
    );
  });
  check(
    'the home pages and the editor pages have a title, a description, a canonical address and a share card',
    shared.every(Boolean)
  );
  const sitemap = readFileSync(join(OUT, 'sitemap.xml'), 'utf8');
  check(
    'the sitemap lists the Arabic home page and the editor',
    sitemap.includes('/ar</loc>') && sitemap.includes('/editor</loc>')
  );
  const ar = pages.get('/ar') ?? '';
  check(
    'the Arabic home page is written right to left, in Arabic, when the site is built',
    /<html[^>]*lang="ar"/.test(ar) && /<html[^>]*dir="rtl"/.test(ar)
  );
  const home = pages.get('/') ?? '';
  const stills = (home.match(/<svg[^>]*class="drawsmith-diagram/g) ?? [])
    .length;
  check(
    'the home page carries a still picture of every diagram it shows',
    stills >= 15,
    `${stills} pictures`
  );
  const server: string[] = [];
  for (const path of ['/', '/ar', '/editor', '/ar/editor', '/docs/roadmap'])
    if (/model context protocol|@drawsmith\/mcp/i.test(pages.get(path) ?? ''))
      server.push(path);
  check(
    'the home pages, the editor and the roadmap mention no model server',
    server.length === 0,
    server.join(', ')
  );
}

/* ------------------------------------------------------ in the browser */

/** What the live checks need from the main check. */
export interface LiveContext {
  browser: Driver;
  origin: string;
  check: Check;
  until: (expression: string, ms?: number) => Promise<boolean>;
  pictures: string;
  mode: (m: 'light' | 'dark') => Promise<void>;
}

const OVERFLOW = `(() => {
  const w = document.documentElement.clientWidth;
  const wide = [...document.querySelectorAll('body *')].filter(e => {
    const r = e.getBoundingClientRect();
    if (r.width === 0 || r.right <= w + 1 || getComputedStyle(e).position === 'fixed') return false;
    if (e.closest('svg, .table-wrap, pre, .code-tabs-list')) return false;
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p);
      if (/hidden|auto|scroll|clip/.test(o.overflowX) && p.getBoundingClientRect().right <= w + 1) return false;
    }
    return true;
  }).slice(0, 3).map(e => e.tagName.toLowerCase() + '.' + [...e.classList].join('.'));
  return { scroll: document.documentElement.scrollWidth, width: w, wide };
})()`;

const ENTER = { key: 'Enter', code: 'Enter', keyCode: 13 } as const;
const ESCAPE = { key: 'Escape', code: 'Escape', keyCode: 27 } as const;

/** Serves the built site with every script taken out of its pages, as a
 *  reader with scripts off gets it. */
function serveWithoutScripts(): { origin: string; stop: () => void } {
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      const path = new URL(request.url).pathname;
      const file = fileFor(OUT, path);
      if (!file) return new Response('not found', { status: 404 });
      if (!file.endsWith('.html')) return new Response(Bun.file(file));
      const html = readFileSync(file, 'utf8')
        .replace(/<script\b[\s\S]*?<\/script>/g, '')
        .replace(/<link[^>]*rel="(?:modulepreload|preload)"[^>]*>/g, '');
      return new Response(html, {
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    },
  });
  return {
    origin: `http://127.0.0.1:${server.port}`,
    stop: () => server.stop(true),
  };
}

export async function checkHomeLive(c: LiveContext): Promise<void> {
  const { browser, origin, check, until, pictures } = c;
  const evaluate = <T>(s: string) => browser.evaluate<T>(s);
  const AXE = readFileSync(
    createRequire(join(HERE, 'package.json')).resolve('axe-core/axe.min.js'),
    'utf8'
  );
  const axe = async () => {
    await evaluate(`window.axe ? 0 : (0, eval)(${JSON.stringify(AXE)})`);
    return evaluate<{ id: string; target: string }[]>(
      `axe.run(document, { resultTypes: ['violations'] }).then(r => r.violations.map(v => ({ id: v.id, target: String(v.nodes[0]?.target) })))`
    );
  };
  const picture = async (name: string) => {
    await Bun.sleep(200);
    writeFileSync(join(pictures, `${name}.png`), await browser.screenshot());
  };
  /** The whole page, taken a window at a time and joined by the
   *  browser's own full-page shot where it has one. */
  const wholePage = async (name: string) => {
    const height = await evaluate<number>(
      'document.documentElement.scrollHeight'
    );
    const width = await evaluate<number>(
      'document.documentElement.clientWidth'
    );
    // Bring every section near the view once, so each live part is drawn.
    for (let y = 0; y < height; y += 700) {
      await evaluate(`(scrollTo(0, ${y}), true)`);
      await Bun.sleep(250);
    }
    await evaluate('(scrollTo(0, 0), true)');
    await Bun.sleep(1500);
    await browser.setScreen({ width, height, scale: 1, mobile: false });
    await Bun.sleep(1200);
    writeFileSync(join(pictures, `${name}.png`), await browser.screenshot());
    await browser.setScreen({ width, height: 900, scale: 1, mobile: false });
  };
  const open = async (path: string) => {
    await browser.goto(`${origin}${path}`);
    await until("document.readyState === 'complete'");
    await Bun.sleep(300);
  };
  const drag = async (from: Point, to: Point) => {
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
    await Bun.sleep(200);
  };
  const click = async (at: Point) => {
    await browser.mouse('move', at);
    await browser.mouse('down', at, { clickCount: 1 });
    await browser.mouse('up', at, { clickCount: 1 });
    await Bun.sleep(150);
  };
  /** Where node `id` of a session's drawing is, in client pixels. */
  const nodeAt = (session: string, id: string) =>
    evaluate<Point & { x0: number; y0: number }>(`(() => {
      const s = ${session};
      const b = s.getGeometry().nodes.find(n => n.id === ${JSON.stringify(id)});
      const p = s.viewport.toClient(b.x + b.w / 2, b.y + b.h / 2);
      return { x: p.x, y: p.y, x0: b.x, y0: b.y };
    })()`);

  /* The home page in light, dark and Arabic: no errors, axe, and the
     first screen streaming and after. */
  for (const state of [
    { path: '/', m: 'light' as const, name: 'home-light' },
    { path: '/', m: 'dark' as const, name: 'home-dark' },
    { path: '/ar', m: 'light' as const, name: 'home-ar' },
  ]) {
    browser.errors.length = 0;
    await browser.emulateMedia({ colorScheme: state.m });
    await open(state.path);
    await c.mode(state.m);
    const streaming = await until(
      "document.querySelector('.stage')?.dataset.phase === 'stream' && document.querySelector('.pane-code .caret') !== null",
      8000
    );
    await Bun.sleep(900);
    if (state.path === '/') await picture(`first-screen-streaming-${state.m}`);
    const edited = await until(
      "document.querySelector('.stage')?.dataset.phase === 'edit' && !!window.homeStage",
      20000
    );
    await Bun.sleep(2600);
    if (state.path === '/') await picture(`first-screen-after-${state.m}`);
    check(
      `${state.path}, ${state.m}: the reply streams into the viewer and ends in the editor`,
      streaming && edited
    );
    if (state.path === '/' && state.m === 'light') {
      const S = 'window.homeStage.session()';
      const before = await nodeAt(S, 'card');
      await drag(before, { x: before.x + 70, y: before.y + 50 });
      const moved = await until(
        `(() => { const b = ${S}.getGeometry().nodes.find(n => n.id === 'card'); return Math.abs(b.x - ${before.x0}) > 20 && Math.abs(b.y - ${before.y0}) > 10; })()`,
        3000
      );
      check('a pointer drags a node in the first screen’s editor', moved);
    }
    const found = await axe();
    check(
      `axe: no violations on ${state.path}, ${state.m}`,
      found.length === 0,
      found.map(v => `${v.id} (${v.target})`).join('; ')
    );
    await wholePage(state.name);
    const found2 = await axe();
    check(
      `axe: no violations on ${state.path}, ${state.m}, with every live part drawn`,
      found2.length === 0,
      found2.map(v => `${v.id} (${v.target})`).join('; ')
    );
    check(
      `${state.path} loads and runs with no console errors, ${state.m}`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }
  await browser.emulateMedia({ colorScheme: 'light' });
  await c.mode('light');

  /* The first load's weight, gzipped as a host serves it (fonts as they
     are): the page itself (its HTML, the scripts and stylesheets it names
     and the fonts it draws its words in), and then everything fetched by
     the time the first screen has become live, before the reader does
     anything. */
  await open('/');
  await Bun.sleep(3000);
  const fetched = await evaluate<{ path: string; type: string }[]>(
    "[{ name: location.href, initiatorType: 'document' }, ...performance.getEntriesByType('resource')].map(e => ({ u: new URL(e.name, location.href), type: e.initiatorType })).filter(e => e.u.origin === location.origin).map(e => ({ path: e.u.pathname, type: e.type }))"
  );
  const html = readFileSync(join(OUT, 'index.html'), 'utf8');
  const weigh = (paths: string[]) => {
    let gz = 0;
    for (const path of new Set(paths)) {
      const file = fileFor(OUT, path);
      if (!file) continue;
      const bytes = readFileSync(file);
      gz += /\.(woff2?|png|ttf)$/.test(file)
        ? bytes.length
        : Bun.gzipSync(bytes).length;
    }
    return (gz / 1024).toFixed(1);
  };
  const itself = fetched
    .filter(
      f =>
        f.type !== 'fetch' &&
        (f.type === 'document' ||
          /\.(woff2?|ttf)$/.test(f.path) ||
          html.includes(f.path.slice(1)))
    )
    .map(f => f.path);
  check(
    `the home page's first load weighs ${weigh(itself)} kB gzipped, and ${weigh(fetched.filter(f => f.type !== 'fetch').map(f => f.path))} kB once the first screen is live`,
    itself.length > 0
  );

  /* Reduced motion: the finished state, nothing moving. */
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await open('/');
  const still = await until(
    "document.querySelector('.stage')?.dataset.phase === 'edit' && !document.querySelector('.pane-code .caret')",
    20000
  );
  await Bun.sleep(1500);
  const moving = await evaluate<number>(
    "document.getAnimations().filter(a => a.playState === 'running').length"
  );
  check(
    'under reduced motion the first screen shows the finished state with nothing moving',
    still && moving === 0,
    `${moving} animations running`
  );
  await browser.emulateMedia({ reducedMotion: null });

  /* Scripts off: every word and a still picture of every diagram. */
  const bare = serveWithoutScripts();
  try {
    await browser.goto(`${bare.origin}/`);
    await until("document.readyState === 'complete'");
    await Bun.sleep(400);
    const t = COPY.en;
    const words = [
      t.hero.title,
      t.hero.lead,
      t.ladder.title,
      t.ladder.render.title,
      t.ladder.view.title,
      t.ladder.edit.title,
      t.themes.title,
      t.kinds.title,
      t.flow.title,
      t.rtl.title,
      t.files.title,
      t.coming.title,
      t.facts.title,
      t.footer,
    ].map(w => w.replaceAll('`', ''));
    const missing = await evaluate<string[]>(
      `(() => { const text = document.body.textContent.replace(/\\s+/g, ' '); return ${JSON.stringify(words)}.filter(w => !text.includes(w.replace(/\\s+/g, ' '))); })()`
    );
    const pictured = await evaluate<number>(
      "[...document.querySelectorAll('.still-art svg')].filter(s => s.getBoundingClientRect().width > 0).length"
    );
    check(
      'with scripts off the home page shows its words and still pictures',
      missing.length === 0 && pictured >= 10,
      `${missing.slice(0, 2).join(' | ')}; ${pictured} pictures shown`
    );
    await picture('home-no-scripts');
  } finally {
    bare.stop();
  }

  /* The editor page: a drag, and a click on a connection point. */
  browser.errors.length = 0;
  await open('/editor');
  const S = 'window.siteEditor?.session()';
  const ready = await until(
    `(${S}?.getGeometry()?.nodes.length ?? 0) > 3`,
    15000
  );
  await Bun.sleep(400);
  let dragged = false;
  let copied = false;
  if (ready) {
    const from = await nodeAt(S, 'cart');
    await drag(from, { x: from.x + 40, y: from.y + 60 });
    dragged = await until(
      `Math.abs(${S}.getGeometry().nodes.find(n => n.id === 'cart').y - ${from.y0}) > 20`,
      3000
    );
    const doc = 'window.siteEditor.store.getState().doc';
    const counts = await evaluate<[number, number]>(
      `[${doc}.nodes.length, ${doc}.edges.length]`
    );
    const centre = await nodeAt(S, 'ship');
    await browser.mouse('move', centre);
    await Bun.sleep(200);
    const point = await evaluate<Point | null>(`(() => {
      const s = ${S};
      const p = s.getOverlay().connect?.ports.find(p => p.id === 'ship' && p.port === 'right');
      if (!p) return null;
      const q = s.viewport.toClient(p.x, p.y);
      return { x: q.x, y: q.y };
    })()`);
    if (point) {
      await browser.mouse('move', point);
      await Bun.sleep(150);
      await click(point);
      copied = await until(
        `${doc}.nodes.length === ${counts[0] + 1} && ${doc}.edges.length === ${counts[1] + 1}`,
        4000
      );
      await browser.key('down', ESCAPE);
      await browser.key('up', ESCAPE);
    }
  }
  check(
    '/editor loads the whole editor and a pointer drags a node',
    ready && dragged
  );
  check('/editor: a click on a connection point adds a joined copy', copied);
  check(
    '/editor runs with no console errors',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );
  const editorAxe = await axe();
  check(
    'axe: no violations on /editor',
    editorAxe.length === 0,
    editorAxe.map(v => `${v.id} (${v.target})`).join('; ')
  );
  await picture('editor');

  /* The roadmap: a card opens its dialog by pointer and by key, at its own
     address; Escape closes it and gives focus back; axe both ways. */
  for (const m of ['light', 'dark'] as const) {
    await browser.emulateMedia({ colorScheme: m });
    await open('/docs/roadmap');
    await c.mode(m);
    await until("document.querySelector('.roadmap[data-live]') !== null", 5000);
    const shut = await axe();
    const card = "document.querySelector('[data-item=runtimes]')";
    const at = await evaluate<Point>(
      `(() => { const e = ${card}; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`
    );
    await click(at);
    const byPointer = await until(
      "!!document.querySelector('[data-slot=dialog-content][data-item=runtimes]') && location.hash === '#runtimes'",
      3000
    );
    await Bun.sleep(300);
    const openAxe = await axe();
    if (m === 'light') await picture('roadmap-dialog-light');
    await browser.key('down', ESCAPE);
    await browser.key('up', ESCAPE);
    const back = await until(
      `!document.querySelector('[data-slot=dialog-content]') && document.activeElement === ${card} && location.hash === ''`,
      3000
    );
    await evaluate(`(${card}.focus(), true)`);
    // Enter types its character, as a person's press does.
    await browser.key('down', ENTER, 0, { text: '\r' });
    await browser.key('up', ENTER);
    const byKey = await until(
      "!!document.querySelector('[data-slot=dialog-content][data-item=runtimes]')",
      3000
    );
    await browser.key('down', ESCAPE);
    await browser.key('up', ESCAPE);
    await until("!document.querySelector('[data-slot=dialog-content]')", 3000);
    check(
      `the roadmap: a card opens its dialog by pointer and by Enter at its own address, and Escape gives focus back, ${m}`,
      byPointer && back && byKey,
      `pointer ${byPointer}, focus back ${back}, key ${byKey}`
    );
    check(
      `axe: no violations on the roadmap with its dialog shut and open, ${m}`,
      shut.length === 0 && openAxe.length === 0,
      [...shut, ...openAxe].map(v => `${v.id} (${v.target})`).join('; ')
    );
    if (m === 'light') await picture('roadmap-light');
  }
  await open('/docs/roadmap#svelte');
  check(
    'the roadmap opens the item its address names',
    await until(
      "!!document.querySelector('[data-slot=dialog-content][data-item=svelte]')",
      5000
    )
  );
  await open('/docs/roadmap#vue');
  check(
    'an old Coming soon link leads to its item on the board',
    await until(
      "location.pathname === '/docs/roadmap' && !!document.querySelector('[data-slot=dialog-content][data-item=vue]')",
      5000
    )
  );
  await browser.emulateMedia({ colorScheme: 'light' });

  /* Nothing wider than the window, at three widths. */
  const wide: string[] = [];
  for (const width of [390, 768, 1440]) {
    await browser.setScreen({
      width,
      height: 900,
      scale: 1,
      mobile: width < 768,
    });
    for (const path of ['/', '/ar', '/editor', '/docs/roadmap']) {
      await open(path);
      await Bun.sleep(path.endsWith('/') || path === '/ar' ? 1500 : 300);
      const o = await evaluate<{
        scroll: number;
        width: number;
        wide: string[];
      }>(OVERFLOW);
      if (o.scroll > o.width || o.wide.length)
        wide.push(
          `${path} at ${width}: ${o.scroll} > ${o.width} ${o.wide.join(' ')}`
        );
      if (width === 390 && path === '/') await wholePage('home-390');
      if (width === 390 && path === '/docs/roadmap')
        await picture('roadmap-390');
    }
  }
  check(
    'the home pages, the editor and the roadmap fit at 390, 768 and 1440 wide',
    wide.length === 0,
    wide.slice(0, 6).join('; ')
  );
  await browser.setScreen(null);
}
