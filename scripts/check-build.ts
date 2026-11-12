/* Build check. Builds every package from an empty dist/ and records each
   file's bytes, then fills every dist/ with stale files and builds again,
   several times. Each later build must succeed and leave exactly the files
   of the first, byte for byte. A build that empties dist/ without waiting
   for it to be empty deletes files it has just written; thousands of stale
   files make that removal slow enough to happen every time, so this check
   fails on the first round when it does.

   Usage: bun scripts/check-build.ts [--rounds <n>] */
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, relative } from 'node:path';
import { argument } from './lib/workspace';

const ROOT = join(import.meta.dir, '..');
const PACKAGES = join(ROOT, 'packages');
const ROUNDS = Number(argument('rounds') ?? 3);
const STALE_FILES = 2000;

function packageDists(): string[] {
  return readdirSync(PACKAGES, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => join(PACKAGES, entry.name, 'dist'));
}

/** Every file under the packages' dist/ folders, with a hash of its bytes. */
function snapshot(): Map<string, string> {
  const files = new Map<string, string>();
  for (const dist of packageDists()) {
    let entries: string[];
    try {
      entries = readdirSync(dist, { recursive: true, encoding: 'utf8' });
    } catch {
      continue;
    }
    for (const entry of entries.sort()) {
      const path = join(dist, entry);
      let bytes: Buffer;
      try {
        bytes = readFileSync(path);
      } catch {
        continue; // a folder
      }
      files.set(
        relative(PACKAGES, path),
        createHash('sha256').update(bytes).digest('hex')
      );
    }
  }
  return files;
}

function build(): void {
  const run = Bun.spawnSync(['bun', 'run', 'build'], {
    cwd: ROOT,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  if (run.exitCode !== 0) {
    console.error(run.stdout.toString() + run.stderr.toString());
    throw new Error(`bun run build exited with ${run.exitCode}`);
  }
}

function fillWithStaleFiles(): void {
  for (const dist of packageDists()) {
    const stale = join(dist, 'stale');
    mkdirSync(stale, { recursive: true });
    for (let i = 0; i < STALE_FILES; i++)
      writeFileSync(join(stale, `${i}.js`), '');
  }
}

function differences(
  want: Map<string, string>,
  got: Map<string, string>
): string[] {
  const out: string[] = [];
  for (const [file, hash] of want) {
    if (!got.has(file)) out.push(`missing  ${file}`);
    else if (got.get(file) !== hash) out.push(`changed  ${file}`);
  }
  for (const file of got.keys())
    if (!want.has(file)) out.push(`left over  ${file}`);
  return out;
}

const started = performance.now();
for (const dist of packageDists())
  rmSync(dist, { recursive: true, force: true });
build();
const want = snapshot();
console.log(`Built from empty: ${want.size} files.`);
let failed = false;
for (let round = 1; round <= ROUNDS; round++) {
  fillWithStaleFiles();
  build();
  const found = differences(want, snapshot());
  console.log(
    `Round ${round}, over stale files: ${found.length ? `${found.length} differences` : 'the same files and bytes'}.`
  );
  for (const line of found.slice(0, 20)) console.log(`  ${line}`);
  if (found.length) failed = true;
}
console.log(`${((performance.now() - started) / 1000).toFixed(1)} s`);
if (failed) process.exit(1);
