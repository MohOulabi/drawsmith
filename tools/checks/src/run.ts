#!/usr/bin/env bun
// Runs an example's check scripts on one build: builds the example in the
// folder it is run from once and hands that build to each script with
// `--build` (which copies it into a folder of its own, so no script serves
// files another could change). Each script starts its own server on a free
// port and its own browser, so several run side by side: three at a time
// unless `--jobs` says otherwise. What a script run beside others prints
// is kept and printed whole when it ends.
//
// A script that holds frame times has the line `// run-checks: alone` in
// it, and runs after the others with nothing beside it, printing as it
// goes: a busy neighbour would stretch what it measures. One with the line
// `// run-checks: shares` runs in parts: `--share 1/3` to `--share 3/3`
// side by side, and then `--share timed` alone. `--jobs 1` runs every
// script whole, one after another in the order given.
//
// A bar on time that missed while the machine was too busy to judge it
// prints as `busy` and fails nothing (see timing.ts); the run ends by
// listing every such check under its script, so a person knows what to run
// again alone.
//
// Once a script fails no other is started, as `&&` between them would do,
// and the run ends with that script's exit status. `--match` keeps only
// the scripts whose names hold one of the words given. Other arguments,
// such as `--engine webkit`, go to every script. Each script still runs
// alone, building for itself.
//
//   run-checks check.ts check-edit.ts --engine webkit   (an example's script)
//   bun run check --match panels,find                   (only those scripts)
//   bun run check --jobs 1                              (one at a time)

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NOT_JUDGED } from './checks.ts';

/** How many scripts run side by side unless `--jobs` says otherwise. */
const JOBS = 3;

/** The lines that mark a script as one to run with nothing beside it, and
 *  as one that runs in shares. */
const ALONE = /^\/\/ run-checks: alone\b/m;
const SHARES = /^\/\/ run-checks: shares\b/m;

const here = process.cwd();
const args = process.argv.slice(2);

/** Takes `--<name> <value>` out of the arguments and gives the value. */
function take(name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? undefined : args.splice(i, 2)[1];
}

const jobs = Math.max(1, Math.floor(Number(take('jobs') ?? JOBS)) || 1);
const words = take('match')?.split(',');
const scripts = args
  .filter(a => a.endsWith('.ts'))
  .filter(s => !words || words.some(word => s.includes(word)));
const passed = args.filter(a => !a.endsWith('.ts'));
if (scripts.length === 0) {
  console.log(`no script matches ${words?.join(', ') ?? 'anything'}`);
  process.exit(2);
}

/** One run of a script, with the arguments that are its own. */
type Job = [script: string, ...own: string[]];

const beside: Job[] = [];
const alone: Job[] = [];
for (const script of scripts) {
  const source = readFileSync(join(here, 'scripts', script), 'utf8');
  const shared = SHARES.test(source);
  // Asked for some of its parts by name, a script in shares runs whole.
  if (jobs === 1 || ALONE.test(source) || (shared && passed.includes('--only')))
    alone.push([script]);
  else if (shared) {
    for (let i = 1; i <= jobs; i++)
      beside.push([script, '--share', `${i}/${jobs}`]);
    alone.push([script, '--share', 'timed']);
  } else beside.push([script]);
}

const build = mkdtempSync(join(tmpdir(), 'drawsmith-example-build-'));
let code = 0;

/** The checks not judged for a busy machine, by the job that printed
 *  them. */
const unjudged: [job: string, check: string][] = [];

/** Keeps the name of each check `text` says was not judged. */
function noteUnjudged(job: string, text: string): void {
  for (const line of text.split('\n'))
    if (line.startsWith(`${NOT_JUDGED} `))
      unjudged.push([
        job,
        line.slice(NOT_JUDGED.length + 1).split('  (')[0] ?? '',
      ]);
}

/** Runs one job and gives its exit status. `quiet` keeps what it prints
 *  until it ends, so scripts side by side do not print into each other;
 *  otherwise it is printed as it comes. Either way it is read for checks
 *  that were not judged. */
async function run([script, ...own]: Job, quiet: boolean): Promise<number> {
  const at = Date.now();
  const name = [script, ...own].join(' ');
  const child = Bun.spawn(
    ['bun', join('scripts', script), ...own, ...passed, '--build', build],
    { cwd: here, stdout: 'pipe', stderr: quiet ? 'pipe' : 'inherit' }
  );
  if (quiet) {
    const [out, errors] = await Promise.all([
      new Response(child.stdout as ReadableStream).text(),
      new Response(child.stderr as ReadableStream).text(),
    ]);
    process.stdout.write(`\n== ${name}\n${out}${errors}`);
    noteUnjudged(name, out);
  } else {
    console.log(`\n== ${name}`);
    const decoder = new TextDecoder();
    let text = '';
    const reader = (child.stdout as ReadableStream<Uint8Array>).getReader();
    for (let r = await reader.read(); !r.done; r = await reader.read()) {
      process.stdout.write(r.value);
      text += decoder.decode(r.value, { stream: true });
    }
    noteUnjudged(name, text);
  }
  const status = await child.exited;
  console.log(
    `${name}: ${status ? 'failed' : 'passed'} in ${((Date.now() - at) / 1000).toFixed(1)} s`
  );
  return status;
}

try {
  const started = Date.now();
  const made = Bun.spawnSync(
    ['bunx', 'vite', 'build', '--logLevel', 'error', '--outDir', build],
    { cwd: here, stdout: 'inherit', stderr: 'inherit' }
  );
  if (made.exitCode !== 0) {
    console.log('FAIL vite build failed');
    code = 1;
  } else
    console.log(
      `built once in ${((Date.now() - started) / 1000).toFixed(1)} s`
    );
  // Each of these takes the next script until none is left or one failed.
  const waiting = [...beside];
  const taker = async () => {
    for (let job = waiting.shift(); job && !code; job = waiting.shift()) {
      const status = await run(job, true);
      // The first failure is the one kept.
      if (!code) code = status;
    }
  };
  if (!code) await Promise.all(Array.from({ length: jobs }, taker));
  for (const job of alone) {
    if (code) break;
    code = await run(job, false);
  }
  if (!code)
    console.log(
      `${scripts.length} scripts passed in ${((Date.now() - started) / 1000).toFixed(1)} s`
    );
  if (unjudged.length) {
    console.log(
      `\n--busy ${unjudged.length} not judged, the machine too busy to hold their bars; run each script again alone on a quiet machine:`
    );
    for (const [job, check] of unjudged)
      console.log(`--busy   ${job}: ${check}`);
  }
} finally {
  rmSync(build, { recursive: true, force: true });
}
process.exit(code);
