// Pictures of every look, for judging them side by side: for each look,
// the editor in light and dark, in English and in Arabic, and the diagram
// types and the article in light and dark, all in Chrome at a 1440 by 900
// window (the gallery and the article as tall as their page), without the
// page's bar. Files are `<look>-<view>-<mode>[-ar].png`, with views
// `editor`, `types` and `page`.
//
//   bun scripts/looks-shots.ts <folder>                (from examples/react-vite)
//   bun scripts/looks-shots.ts <folder> --look today   (one look)
//   bun scripts/looks-shots.ts <folder> --scale 1      (device pixels per CSS pixel; 2 by default)
//
// It stops itself after fifteen minutes.

import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { missing } from './browser.ts';
import { startWatchdog } from './checks.ts';
import {
  type LooksPage,
  openLooks,
  type Showing,
  shotName,
  WINDOW,
} from './looks.ts';

const HERE = join(import.meta.dir, '..');
const LIMIT_MS = 15 * 60_000;

function argument(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const folderArg = process.argv[2];
if (!folderArg || folderArg.startsWith('--')) {
  console.log(
    'usage: bun scripts/looks-shots.ts <folder> [--look <id>] [--scale <n>]'
  );
  process.exit(2);
}
const folder = resolve(folderArg);
mkdirSync(folder, { recursive: true });
const only = argument('look');
const scale = Number(argument('scale') ?? 2);

const absent = await missing('chrome');
if (absent) {
  console.log(`${absent}: no pictures taken`);
  process.exit(1);
}

const started = Date.now();
let page: LooksPage | undefined;
const stopWatchdog = startWatchdog(
  'looks-shots.ts',
  () => page?.close(),
  LIMIT_MS
);
let failed = 0;
try {
  page = await openLooks(HERE, 'chrome', scale);
  const p = page;
  const looks = (await p.looks()).filter(id => !only || id === only);
  if (looks.length === 0) throw new Error(`no look named ${only}`);

  const plan: Showing[] = [];
  for (const look of looks) {
    for (const lang of ['en', 'ar'] as const)
      for (const mode of ['light', 'dark'] as const)
        plan.push({ look, view: 'editor', mode, lang, bare: true });
    for (const view of ['types', 'page'] as const)
      for (const mode of ['light', 'dark'] as const)
        plan.push({ look, view, mode, lang: 'en', bare: true });
  }

  for (const s of plan) {
    const file = shotName(folder, s);
    await p.resize(WINDOW.height);
    if (!(await p.load(s))) {
      failed++;
      console.log(`FAIL ${file}: the page was not drawn in time`);
      continue;
    }
    if (s.view !== 'editor') {
      // The whole page, as tall as it is.
      const tall = await p.evaluate<number>(
        'Math.ceil(document.documentElement.scrollHeight)'
      );
      await p.resize(Math.min(Math.max(tall, WINDOW.height), 12_000));
      await p.settle();
    }
    await Bun.write(file, await p.driver.screenshot());
    console.log(`ok   ${file}`);
  }
  console.log(
    `${plan.length - failed} pictures in ${((Date.now() - started) / 1000).toFixed(0)} s`
  );
} catch (error) {
  failed++;
  console.log(`FAIL ${error instanceof Error ? error.message : String(error)}`);
} finally {
  stopWatchdog();
  await page?.close();
}
process.exit(failed ? 1 : 0);
