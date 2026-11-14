#!/usr/bin/env bun
// Runs an example's check scripts one after another on one build: builds
// the example in the folder it is run from once, hands that build to each
// script with `--build` (which copies it into a folder of its own, so no
// script serves files another could change), and stops at the first
// script that fails, as `&&` between them would. Other arguments, such as
// `--engine webkit`, go to every script. Each script still runs alone,
// building for itself.
//
//   run-checks check.ts check-edit.ts --engine webkit   (an example's script)

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const here = process.cwd();
const args = process.argv.slice(2);
const scripts = args.filter(a => a.endsWith('.ts'));
const passed = args.filter(a => !a.endsWith('.ts'));

const build = mkdtempSync(join(tmpdir(), 'drawsmith-example-build-'));
let code = 0;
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
  for (const script of code ? [] : scripts) {
    const at = Date.now();
    const run = Bun.spawn(
      ['bun', join('scripts', script), ...passed, '--build', build],
      { cwd: here, stdout: 'inherit', stderr: 'inherit' }
    );
    code = await run.exited;
    console.log(
      `${script}: ${code ? 'failed' : 'passed'} in ${((Date.now() - at) / 1000).toFixed(1)} s`
    );
    if (code) break;
  }
} finally {
  rmSync(build, { recursive: true, force: true });
}
process.exit(code);
