// Builds the site twice from clean and compares every built HTML page, so
// that a build is the same every time: the same commit must give the same
// pages, byte for byte, whichever worker made which page and however busy
// the machine was. Prints each page that differs with the first place it
// does, and exits with 1 when any does.
//
// Not part of the everyday check, since it takes two whole builds. Run it
// after a change to how pages are made (the MDX plugins, the highlighter,
// anything a page reads while it is built):
//
//   bun scripts/check-same-build.ts           (from site/, two builds)
//   bun scripts/check-same-build.ts --keep    (keeps both copies, and says where)
//   bun scripts/check-same-build.ts a b       (compares two copies of out/ already made)
//
// Each build is the site's own `bun run build` after `.next` and `out` are
// taken away, run at background priority. The one thing that differs by
// design, Next's build id in the addresses of its files, is read out of
// each copy and written as BUILD_ID before the pages are compared.

import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

const HERE = join(import.meta.dir, '..');
const OUT = join(HERE, 'out');

/** Every file under `dir` whose name ends in `ending`, relative to it. */
function filesIn(dir: string, ending: string, root = dir): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesIn(path, ending, root);
    return entry.name.endsWith(ending) ? [relative(root, path)] : [];
  });
}

/** Next's build id in a copy of `out/`: the folder under `_next/static`
 *  that is neither `chunks` nor `media` nor `css`. */
function buildIdOf(copy: string): string | undefined {
  const statics = join(copy, '_next/static');
  if (!existsSync(statics)) return undefined;
  return readdirSync(statics).find(
    name => !['chunks', 'media', 'css'].includes(name)
  );
}

/** A page with the copy's build id written as BUILD_ID. */
function normalised(html: string, id: string | undefined): string {
  return id ? html.split(id).join('BUILD_ID') : html;
}

/** Where two texts first differ, with a little of each around it. */
function firstDifference(a: string, b: string): string {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const from = Math.max(0, i - 80);
  const cut = (s: string) =>
    JSON.stringify(s.slice(from, i + 160)).slice(1, -1);
  return `at ${i}:\n       first:  ${cut(a)}\n       second: ${cut(b)}`;
}

/** The pages that differ between two copies of `out/`. */
export function differingPages(
  first: string,
  second: string
): { compared: number; differ: string[]; only: string[] } {
  const a = new Set(filesIn(first, '.html'));
  const b = new Set(filesIn(second, '.html'));
  const idA = buildIdOf(first);
  const idB = buildIdOf(second);
  const only = [
    ...[...a].filter(f => !b.has(f)).map(f => `${f} (first build only)`),
    ...[...b].filter(f => !a.has(f)).map(f => `${f} (second build only)`),
  ];
  const differ: string[] = [];
  let compared = 0;
  for (const file of [...a].filter(f => b.has(f)).sort()) {
    compared++;
    const x = normalised(readFileSync(join(first, file), 'utf8'), idA);
    const y = normalised(readFileSync(join(second, file), 'utf8'), idB);
    if (x === y) continue;
    // Next writes the page's React payload into inline scripts: say when
    // that is all that differs, the markup a reader gets being the same.
    const markupX = x.replace(/<script\b[\s\S]*?<\/script>/g, '');
    const markupY = y.replace(/<script\b[\s\S]*?<\/script>/g, '');
    const where =
      markupX === markupY
        ? ' (the markup is the same: only the inline React payload differs)'
        : '';
    differ.push(`${file}${where} ${firstDifference(x, y)}`);
  }
  return { compared, differ, only };
}

/** Builds the site from clean and copies `out/` into `into`. */
function buildInto(into: string, n: number): void {
  rmSync(join(HERE, '.next'), { recursive: true, force: true });
  rmSync(OUT, { recursive: true, force: true });
  console.log(`build ${n} of 2 ...`);
  const started = Date.now();
  const made = Bun.spawnSync(['taskpolicy', '-b', 'bun', 'run', 'build'], {
    cwd: HERE,
    stdout: 'ignore',
    stderr: 'inherit',
  });
  if (made.exitCode !== 0) throw new Error(`build ${n} failed`);
  cpSync(OUT, into, { recursive: true });
  console.log(`  done in ${Math.round((Date.now() - started) / 1000)} s`);
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const keep = args.includes('--keep');
  const given = args.filter(a => !a.startsWith('--'));
  let first: string;
  let second: string;
  let made: string | undefined;
  if (given.length === 2) {
    [first, second] = given as [string, string];
  } else {
    made = mkdtempSync(join(tmpdir(), 'drawsmith-same-build-'));
    first = join(made, 'first');
    second = join(made, 'second');
    buildInto(first, 1);
    buildInto(second, 2);
  }
  const { compared, differ, only } = differingPages(first, second);
  if (made && !keep) rmSync(made, { recursive: true, force: true });
  else if (made) console.log(`both copies are in ${made}`);
  const problems = [...only, ...differ];
  if (problems.length === 0) {
    console.log(`✓ the two builds give the same ${compared} pages`);
  } else {
    console.log(
      `✗ ${problems.length} of ${compared} pages differ between the two builds:`
    );
    for (const p of problems) console.log(`   ${p}`);
    process.exitCode = 1;
  }
}
