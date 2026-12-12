// The second half of the site's check, run after `check.ts` by `site check`
// with a time limit of its own: every live example on the site is used, not
// only loaded (a node and a line clicked, every disclosure, tab and menu it
// shows opened, with no error), the code blocks are driven by key and by
// mouse (`check-code-blocks.ts`), and the rebuilt sections of the docs are
// pictured light and dark and at a phone's width. Run after a build:
//   bun scripts/check-examples.ts [--pictures <dir>]   (from site/)
//   bun scripts/check-examples.ts --code-only          (the code blocks)

import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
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
import { needOf, waitInPage } from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';
import { isRebuilt } from '../lib/reference/standard.ts';
import { checkCodeBlocks } from './check-code-blocks.ts';
import { checkKits } from './check-kits.ts';
import { driveExamples } from './check-live-examples.ts';
import { serveSite } from './serve.ts';

const HERE = join(import.meta.dir, '..');
const OUT = join(HERE, 'out');

const checks = createChecks('chrome', {});
const { check } = checks;

/** The address of every built page whose HTML holds a live example. */
function pagesWithExamples(): { all: string[]; rebuilt: string[] } {
  const all: string[] = [];
  const rebuilt: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith('.html')) {
        const address = `/${relative(OUT, path)}`
          .replace(/\.html$/, '')
          .replace(/\/index$/, '');
        const html = readFileSync(path, 'utf8');
        if (/class="example"|class="gallery-stage"/.test(html))
          all.push(address);
        if (isRebuilt(address) && !/data-moved-to="/.test(html))
          rebuilt.push(address);
      }
    }
  };
  walk(OUT);
  return { all: all.sort(), rebuilt: rebuilt.sort() };
}

async function main(): Promise<void> {
  const absent = await missing('chrome');
  if (absent) {
    console.log(`${absent}: the checks in the browser SKIPPED`);
    return;
  }
  const pictures =
    argument('pictures') ?? mkdtempSync(join(tmpdir(), 'drawsmith-examples-'));
  mkdirSync(pictures, { recursive: true });
  const engine = engineArgument();
  const server = serveSite(OUT);
  const browser: Driver = await openBrowser(engine, {
    width: 1440,
    height: 900,
  });
  const stopWatchdog = startWatchdog('site examples check', async () => {
    await browser.close();
    server.stop();
  });
  const until = waitInPage(e => browser.evaluate(e));
  const need = needOf(until);
  console.log(`${ENGINE_NAME[engine]}: ${browser.version}`);

  async function open(path: string): Promise<void> {
    await browser.goto(`${server.origin}${path}`);
    await need("document.readyState === 'complete'");
    await need(
      "[...document.querySelectorAll('[data-drawsmith-status]')].every(d => d.dataset.drawsmithStatus !== 'loading')"
    );
    await Bun.sleep(300);
  }

  async function picture(name: string): Promise<void> {
    await Bun.sleep(200);
    writeFileSync(join(pictures, `${name}.png`), await browser.screenshot());
  }

  try {
    const code = join(pictures, 'code');
    mkdirSync(code, { recursive: true });
    await checkCodeBlocks(browser, open, check, code);
    if (process.argv.includes('--code-only')) return;
    const kits = join(pictures, 'kits');
    mkdirSync(kits, { recursive: true });
    await checkKits(browser, open, check, kits);
    const { all, rebuilt } = pagesWithExamples();
    const driven: string[] = [];
    for (const path of all)
      driven.push(...(await driveExamples(browser, open, path)));
    check(
      `every live example on the ${all.length} pages that have one is used with no error: a node and a line clicked, every disclosure, tab and menu it shows opened`,
      driven.length === 0,
      driven.slice(0, 8).join('\n     ')
    );

    for (const m of ['light', 'dark'] as const)
      for (const path of rebuilt) {
        await browser.emulateMedia({ colorScheme: m });
        await open(path);
        await browser.evaluate(
          `(document.documentElement.classList.toggle('dark', ${m === 'dark'}), document.documentElement.classList.toggle('light', ${m === 'light'}), true)`
        );
        await picture(`rebuilt${path.replace(/\//g, '-')}-${m}`);
      }
    await browser.setScreen({
      width: 390,
      height: 900,
      scale: 1,
      mobile: true,
    });
    for (const path of rebuilt) {
      await open(path);
      await picture(`rebuilt${path.replace(/\//g, '-')}-390`);
    }
    await browser.setScreen(null);
  } finally {
    stopWatchdog();
    await browser.close();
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
