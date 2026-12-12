// Builds the site as a hosted builder would, from nothing left over by an
// earlier build, and fails if any step held more memory than the stated
// ceiling, so the build's need cannot creep up unnoticed.
//
// Each step of `build` in this folder's package.json runs on its own. While
// it runs, every process it started is read about four times a second and
// their sizes are added up: Next and Vite start workers, and what a
// builder's limit counts is all of them together. The largest such sum is
// the step's peak. A size is the resident size on Linux and, on macOS, the
// memory footprint Activity Monitor shows, which also counts what the
// system has compressed or swapped out, so a busy machine does not make
// the number look smaller. Pages two processes share are counted twice,
// so the figure errs high. The largest single process is given too, from
// the system's own record of each process's highest footprint on macOS.
//
//   bun scripts/build-memory.ts                  (from site/, packages built)
//   bun scripts/build-memory.ts --packages       (builds the packages first)
//   bun scripts/build-memory.ts --limit 3500     (another ceiling, in MB)
//   bun scripts/build-memory.ts --trace t.txt    (every reading, by kind)
//
// It takes a few minutes, so it is not part of the everyday check.

import { dlopen, FFIType, ptr } from 'bun:ffi';
import {
  appendFileSync,
  existsSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

const SITE = join(import.meta.dir, '..');
const ROOT = join(SITE, '..');

/** The highest peak, in MB, any step may reach. The build held 4.1 to
 *  4.5 GB on a machine of 14 cores, where Turbopack runs 16 processes for
 *  the MDX and CSS, more than a builder of fewer cores runs (README.md). */
export const PEAK_LIMIT_MB = 5000;

/** What one step of the build took. */
export interface StepUse {
  command: string;
  seconds: number;
  /** The largest sum of resident sizes of the step's processes, in MB. */
  peakMb: number;
  /** The most processes the step had at one time. */
  processes: number;
  /** The largest single process, in MB. */
  largestMb: number;
  exitCode: number;
}

/** The steps of a package script: its commands joined by `&&`. */
export function stepsOf(script: string): string[] {
  return script
    .split('&&')
    .map(step => step.trim())
    .filter(step => step.length > 0);
}

/** One process as read: its parent, its size in KB, and on macOS the
 *  highest footprint it has had, in KB. */
interface ProcessRow {
  parent: number;
  kb: number;
  peakKb: number;
  command: string;
}

/** A process's footprint and highest footprint in KB, on macOS, from
 *  `proc_pid_rusage` (fields 9 and 30 of `rusage_info_v4`). */
const footprint = (() => {
  if (process.platform !== 'darwin') return undefined;
  const lib = dlopen('/usr/lib/libSystem.B.dylib', {
    proc_pid_rusage: {
      args: [FFIType.i32, FFIType.i32, FFIType.ptr],
      returns: FFIType.i32,
    },
  });
  const info = new BigUint64Array(40);
  return (pid: number): { kb: number; peakKb: number } | undefined => {
    if (lib.symbols.proc_pid_rusage(pid, 4, ptr(info)) !== 0) return undefined;
    return {
      kb: Number(info[9]) / 1024,
      peakKb: Number(info[30]) / 1024,
    };
  };
})();

/** Every process's parent and size, read from `ps`, and on macOS the
 *  footprint of those below `root`. */
function processTable(root: number): Map<number, ProcessRow> {
  const listed = Bun.spawnSync(['ps', '-A', '-o', 'pid=,ppid=,rss=,command=']);
  const table = new Map<number, ProcessRow>();
  for (const line of listed.stdout.toString().split('\n')) {
    const [pid, parent, kb, ...command] = line.trim().split(/\s+/);
    if (pid && parent && kb)
      table.set(Number(pid), {
        parent: Number(parent),
        kb: Number(kb),
        peakKb: Number(kb),
        command: command.join(' '),
      });
  }
  if (footprint)
    for (const pid of below(root, table)) {
      const row = table.get(pid) as ProcessRow;
      const read = footprint(pid);
      if (read) Object.assign(row, read);
    }
  return table;
}

/** A process and every process below it. */
function below(root: number, table: Map<number, ProcessRow>): number[] {
  const children = new Map<number, number[]>();
  for (const [pid, { parent }] of table) {
    const list = children.get(parent) ?? [];
    list.push(pid);
    children.set(parent, list);
  }
  const out: number[] = [];
  const open = [root];
  while (open.length > 0) {
    const pid = open.pop() as number;
    if (!table.has(pid)) continue;
    out.push(pid);
    open.push(...(children.get(pid) ?? []));
  }
  return out;
}

/** What a process of the build is, for the trace: Next's own process,
 *  its page workers, Turbopack's pool that runs loaders and PostCSS, or
 *  the name of the program. */
export function processKind(command: string): string {
  if (command.startsWith('next-build')) return 'next';
  if (/jest-worker|processChild|static-worker/.test(command)) return 'pages';
  if (/turbopack-node/.test(command)) return 'loaders';
  const program = command.split(' ')[0] ?? '';
  return program.slice(program.lastIndexOf('/') + 1) || 'other';
}

/** The size of a process and all below it, in KB, how many processes
 *  that is, the highest size one of them has had, and the size of each
 *  kind of process. */
export function treeUse(
  root: number,
  table: Map<number, ProcessRow>
): {
  kb: number;
  processes: number;
  largestKb: number;
  kinds: Map<string, { kb: number; count: number }>;
} {
  let kb = 0;
  let largestKb = 0;
  const kinds = new Map<string, { kb: number; count: number }>();
  const pids = below(root, table);
  for (const pid of pids) {
    const row = table.get(pid) as ProcessRow;
    kb += row.kb;
    largestKb = Math.max(largestKb, row.peakKb, row.kb);
    const kind = kinds.get(processKind(row.command)) ?? { kb: 0, count: 0 };
    kind.kb += row.kb;
    kind.count++;
    kinds.set(processKind(row.command), kind);
  }
  return { kb, processes: pids.length, largestKb, kinds };
}

/** Runs one step from `cwd` and reads its memory while it runs. */
async function measure(
  command: string,
  cwd: string,
  trace?: (line: string) => void
): Promise<StepUse> {
  const started = performance.now();
  // As `bun run` does, the installed commands come first on the path.
  const path = [join(cwd, 'node_modules/.bin'), join(ROOT, 'node_modules/.bin')]
    .concat(process.env.PATH ?? '')
    .join(':');
  const step = Bun.spawn(['sh', '-c', command], {
    cwd,
    env: { ...process.env, PATH: path },
    stdout: 'inherit',
    stderr: 'inherit',
  });
  let peakKb = 0;
  let processes = 0;
  let largestKb = 0;
  let done = false;
  const exited = step.exited.then(code => {
    done = true;
    return code;
  });
  while (!done) {
    const use = treeUse(step.pid, processTable(step.pid));
    peakKb = Math.max(peakKb, use.kb);
    processes = Math.max(processes, use.processes);
    largestKb = Math.max(largestKb, use.largestKb);
    trace?.(
      [
        ((performance.now() - started) / 1000).toFixed(1),
        Math.round(use.kb / 1024),
        ...[...use.kinds].map(
          ([kind, { kb, count }]) => `${kind}:${count}:${Math.round(kb / 1024)}`
        ),
      ].join(' ')
    );
    await Promise.race([exited, Bun.sleep(250)]);
  }
  return {
    command,
    seconds: (performance.now() - started) / 1000,
    peakMb: Math.round(peakKb / 1024),
    processes,
    largestMb: Math.round(largestKb / 1024),
    exitCode: await exited,
  };
}

/** The value after a flag, if given. */
function flag(args: string[], name: string): string | undefined {
  const at = args.indexOf(name);
  return at === -1 ? undefined : args[at + 1];
}

async function main(args: string[]): Promise<number> {
  const limit = Number(flag(args, '--limit') ?? PEAK_LIMIT_MB);
  // What an earlier build left: a hosted builder starts without it.
  for (const left of ['.next', 'out', '.source', '.reference'])
    rmSync(join(SITE, left), { recursive: true, force: true });

  const runs: { command: string; cwd: string }[] = [];
  if (args.includes('--packages'))
    runs.push({ command: 'bun run build', cwd: ROOT });
  else if (!existsSync(join(ROOT, 'packages/core/dist')))
    throw new Error('the packages are not built: pass --packages');
  const manifest = JSON.parse(
    readFileSync(join(SITE, 'package.json'), 'utf8')
  ) as { scripts: { build: string } };
  for (const command of stepsOf(manifest.scripts.build))
    runs.push({ command, cwd: SITE });

  // With `--trace <file>`, every reading goes to the file: the seconds
  // into the step, the MB of the whole step, then each kind of process
  // as kind:count:MB.
  const traceFile = flag(args, '--trace');
  if (traceFile) writeFileSync(traceFile, '');
  const used: StepUse[] = [];
  for (const run of runs) {
    if (traceFile) appendFileSync(traceFile, `# ${run.command}\n`);
    const use = await measure(
      run.command,
      run.cwd,
      traceFile ? line => appendFileSync(traceFile, `${line}\n`) : undefined
    );
    used.push(use);
    if (use.exitCode !== 0) break;
  }

  console.log(
    '\nstep                                             s  peak MB  procs  largest MB'
  );
  for (const use of used)
    console.log(
      [
        use.command.slice(0, 44).padEnd(44),
        use.seconds.toFixed(0).padStart(5),
        String(use.peakMb).padStart(8),
        String(use.processes).padStart(6),
        String(use.largestMb).padStart(11),
      ].join(' ')
    );
  const total = used.reduce((sum, use) => sum + use.seconds, 0);
  const peak = Math.max(...used.map(use => use.peakMb));
  console.log(
    `whole build: ${total.toFixed(0)} s, peak ${peak} MB (ceiling ${limit} MB)`
  );

  const failed = used.find(use => use.exitCode !== 0);
  if (failed) {
    console.error(`\n${failed.command} failed`);
    return 1;
  }
  if (peak > limit) {
    console.error(`\nthe build held ${peak} MB, above its ceiling of ${limit}`);
    return 1;
  }
  return 0;
}

if (import.meta.main) process.exit(await main(process.argv.slice(2)));
