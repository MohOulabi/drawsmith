/**
 * Timing for tests only; nothing in the package entry imports this.
 *
 * The suite shares the machine with other test files and often with other
 * work, so a timing test that reads the wall clock once mostly measures the
 * machine. These helpers measure what a test means to measure instead:
 *
 * - the CPU time this process spends, where the runtime reports it, so time
 *   spent waiting for a core does not count (the wall clock otherwise);
 * - the fastest of several runs, since a run can only be slowed down by
 *   what else is happening, never sped up, while a mean takes in every
 *   interruption;
 * - a cap on the wall-clock time all the runs together may take, so a
 *   loaded machine gives fewer runs rather than a timeout.
 *
 * Even CPU time grows when every core is busy (shared caches, slower
 * cores), so a bound on it still needs room: it is there to catch a change
 * in kind, not to measure.
 */

interface Usage {
  user: number;
  system: number;
}

// core compiles without DOM and Node types; both are there at run time.
const proc = (globalThis as unknown as { process?: { cpuUsage?: () => Usage } })
  .process;
const wall = (globalThis as unknown as { performance: { now(): number } })
  .performance;

/** Milliseconds of CPU time this process has used, or of wall-clock time
 *  where the runtime cannot say. Only differences mean anything. */
export function cpuNow(): number {
  if (!proc?.cpuUsage) return wall.now();
  const u = proc.cpuUsage();
  return (u.user + u.system) / 1000;
}

export interface FastestOptions {
  /** How many timed runs at most. Default 5. */
  runs?: number;
  /** Whether to call each function once, untimed, first, so that loading
   *  and compiling are not timed. Default true; pass false when the test
   *  has just called it anyway. */
  warmUp?: boolean;
  /** Wall-clock milliseconds after which no further run starts. At least
   *  one timed run always happens. Default 2,000. */
  cap?: number;
}

/** The CPU time of the fastest of several calls of each function, in
 *  milliseconds, in the order given. The functions take turns, so that
 *  when they are compared (an input and one four times its size) a busy
 *  spell on the machine slows both alike instead of one of them. */
export function fastestOf(
  fs: (() => unknown)[],
  { runs = 5, cap = 2_000, warmUp = true }: FastestOptions = {}
): number[] {
  if (warmUp) for (const f of fs) f();
  const best = fs.map(() => Number.POSITIVE_INFINITY);
  const start = wall.now();
  for (let r = 0; r < runs; r++) {
    if (r > 0 && wall.now() - start > cap) break;
    fs.forEach((f, i) => {
      const t = cpuNow();
      f();
      best[i] = Math.min(best[i] as number, cpuNow() - t);
    });
  }
  return best;
}

/** The CPU time of the fastest of several calls of `f`, in milliseconds. */
export function fastest(f: () => unknown, options?: FastestOptions): number {
  return fastestOf([f], options)[0] as number;
}

/** `fastest` for a function that returns a promise. Nothing else should run
 *  in this process meanwhile, or its CPU time counts too. */
export async function fastestAsync(
  f: () => Promise<unknown>,
  { runs = 5, cap = 2_000, warmUp = true }: FastestOptions = {}
): Promise<number> {
  if (warmUp) await f();
  let best = Number.POSITIVE_INFINITY;
  const start = wall.now();
  for (let r = 0; r < runs; r++) {
    if (r > 0 && wall.now() - start > cap) break;
    const t = cpuNow();
    await f();
    best = Math.min(best, cpuNow() - t);
  }
  return best;
}
