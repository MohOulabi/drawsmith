// Sweeps the site under Next's development server for console errors and
// warnings: React says things there that a built site never prints
// (duplicate keys, a hook called in the wrong place, markup that will not
// hydrate). Every example page and every docs page is opened in headless
// Chrome, and whatever the console says is listed by page. Not part of
// `check`: a first visit to each page compiles it, so a sweep takes a few
// minutes. The gallery's whole apps run on their own development servers
// behind Next's (`app-servers.ts`), so the wall's two pages show it live in
// its frame, and the sweep holds that it draws there.
//
//   bun run check:dev                 (from site/)
//   bun scripts/check-dev.ts --only /examples,/docs/guides/react-app
//   bun scripts/check-dev.ts --port 3150   (Next on that port, a free one otherwise)

import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { missing, openBrowser } from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import { needOf, waitInPage } from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';
import { GALLERY } from '../gallery/entries.ts';
import { startAppServers } from './app-servers.ts';

const HERE = join(import.meta.dir, '..');
const CONTENT = join(HERE, 'content/docs');

/** What the development server itself says, which is not the page's. */
const DEV_NOISE = [
  /\[HMR\]/,
  /\[Fast Refresh\]/,
  /Download the React DevTools/,
];

/** What the development server gets wrong that a built site does not,
 *  each with its reason. Seen lines are counted and printed, never
 *  failed on. */
const KNOWN_IN_DEV: readonly { pattern: RegExp; reason: string }[] = [
  {
    pattern:
      /Failed to load resource: .*404.*\/_next\/static\/chunks\/packages_core_dist_/,
    reason:
      'Turbopack lists a chunk of the engine for a next/dynamic example built on the registry editor that it never writes. The page asks for it and runs without it. The built site has no such chunk and asks for none.',
  },
];

/** Every docs page's address, from the files under content/docs. */
function docsPaths(dir = CONTENT): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return docsPaths(path);
    if (!entry.name.endsWith('.mdx')) return [];
    const slug = relative(CONTENT, path)
      .replace(/\.mdx$/, '')
      .replace(/(^|\/)index$/, '');
    return [`/docs${slug ? `/${slug}` : ''}`];
  });
}

/** A port no one is listening on. */
function freePort(): number {
  const probe = Bun.serve({ port: 0, fetch: () => new Response() });
  const port = probe.port ?? 0;
  probe.stop(true);
  return port;
}

const checks = createChecks('chrome', {});
const { check } = checks;
const absent = await missing('chrome');
if (absent) {
  console.log(`${absent}: the sweep SKIPPED`);
  process.exit(0);
}
const port = Number(argument('port') ?? freePort());
const apps = await startAppServers();
// Next's development server answers its own page's socket on this name.
const origin = `http://localhost:${port}`;
const server = Bun.spawn(
  [join(HERE, 'node_modules/.bin/next'), 'dev', '-p', String(port)],
  {
    cwd: HERE,
    stdout: 'ignore',
    stderr: 'ignore',
  }
);
const browser = await openBrowser('chrome', { width: 1280, height: 900 });
const stopWatchdog = startWatchdog(
  'dev sweep',
  async () => {
    await browser.close();
    server.kill();
    await apps.stop();
  },
  30 * 60_000
);
const need = needOf(waitInPage(e => browser.evaluate(e)));
const only = argument('only')?.split(',');
const paths = only ?? [
  '/',
  '/examples',
  ...GALLERY.map(e => `/examples/${e.name}`),
  '/editor',
  ...docsPaths().sort(),
];
const said: string[] = [];
/** The pages that show a whole app in a frame whose frame drew nothing. */
const emptyFrames: string[] = [];
let framed = 0;
const knownSeen = new Map<string, number>();
try {
  // The server is up once it answers.
  for (let i = 0; i < 120; i++) {
    const answer = await fetch(`${origin}/examples`).catch(() => null);
    if (answer?.ok) break;
    await Bun.sleep(1000);
  }
  for (const path of paths) {
    browser.errors.length = 0;
    await browser.goto(`${origin}${path}`);
    await need("document.readyState === 'complete'", 60_000);
    await need(
      "[...document.querySelectorAll('[data-drawsmith-status]')].every(d => d.dataset.drawsmithStatus !== 'loading')",
      30_000
    );
    // A whole app in a frame: its own page loads and draws inside it.
    if (
      await browser.evaluate<boolean>("!!document.querySelector('.app-frame')")
    ) {
      framed++;
      const drawn = await need(
        "document.querySelector('.app-frame')?.dataset.appState === 'live' && !!document.querySelector('.app-frame iframe')?.contentDocument?.querySelector('svg')",
        60_000
      ).then(
        () => true,
        () => false
      );
      if (!drawn) emptyFrames.push(path);
    }
    await Bun.sleep(800);
    const own = browser.errors.filter(e => {
      if (DEV_NOISE.some(n => n.test(e))) return false;
      const known = KNOWN_IN_DEV.find(k => k.pattern.test(e));
      if (known)
        knownSeen.set(known.reason, (knownSeen.get(known.reason) ?? 0) + 1);
      return !known;
    });
    for (const line of new Set(own))
      said.push(`${path}: ${line.split('\n')[0]?.slice(0, 240)}`);
    console.log(`${own.length ? 'SAID' : 'ok  '} ${path}`);
  }
  check(
    `${paths.length} pages say nothing on the console under the development server`,
    said.length === 0,
    said.slice(0, 12).join('\n  ')
  );
  check(
    `the ${framed} pages that frame a whole app show it drawn under the development server`,
    emptyFrames.length === 0,
    emptyFrames.join(', ')
  );
} finally {
  stopWatchdog();
  await browser.close();
  server.kill();
  await server.exited;
  await apps.stop();
}
for (const line of said) console.log(line);
for (const [reason, count] of knownSeen)
  console.log(`known in development, seen ${count} times: ${reason}`);
console.log(checks.summary());
process.exit(checks.failures() > 0 ? 1 : 0);
