// How busy the machine running the checks is, read from the operating
// system, for the checks' waits, their time limit and their frame bars.
//
// Two readings, for two questions. `busyShare` says how much of every
// processor was in use over a span just measured: a frame bar asks it,
// since a page measured while the machine was all but full was starved of
// processor time whatever its own work. `slowness` says how many runnable
// tasks there are for each processor now, from the load average: a wait or
// a time limit asks it, since a page on a machine with twice as many tasks
// as processors gets about half the time it would alone. Neither ever
// makes a quiet machine's bar or wait looser.

import { availableParallelism, cpus, loadavg } from 'node:os';

/** The most a wait or a script's time limit is stretched for a busy
 *  machine, however busy. */
export const MOST_STRETCHED = 3;

/** The time each processor has spent working and idle so far, in ms. */
export interface CpuTimes {
  busy: number;
  idle: number;
}

/** The time every processor has spent working and idle so far. */
export function cpuTimes(): CpuTimes {
  let busy = 0;
  let idle = 0;
  for (const { times } of cpus()) {
    busy += times.user + times.nice + times.sys + times.irq;
    idle += times.idle;
  }
  return { busy, idle };
}

/** The share of every processor's time spent working since `from`, 0 to
 *  1, or 0 when too little time has passed to say. */
export function busyShare(from: CpuTimes, to: CpuTimes = cpuTimes()): number {
  const busy = to.busy - from.busy;
  const all = busy + to.idle - from.idle;
  return all > 0 ? busy / all : 0;
}

/** How much slower than on a quiet machine a task runs now: the runnable
 *  tasks over the last minute for each processor, 1 or more, at most
 *  `MOST_STRETCHED`. */
export function slowness(): number {
  const [minute = 0] = loadavg();
  const share = minute / Math.max(1, availableParallelism());
  return Math.min(MOST_STRETCHED, Math.max(1, share));
}

/** Keeps the machine's slowness over a stretch of time, read whenever
 *  asked, so a wait or a time limit is stretched by how busy the machine
 *  was while it ran and not only at its end. */
export interface SlownessLog {
  /** Reads the slowness now and keeps it. */
  read(): number;
  /** The mean of what was read, 1 when nothing was. */
  mean(): number;
}

/** Starts a log of the machine's slowness. */
export function slownessLog(): SlownessLog {
  let sum = 0;
  let count = 0;
  return {
    read() {
      const now = slowness();
      sum += now;
      count++;
      return now;
    },
    mean: () => (count ? sum / count : 1),
  };
}

/** How a stretched time reads in a message: `30 s (the machine quiet)`
 *  on a quiet machine, `48 s (30 s stretched 1.60 times for a busy
 *  machine)` on a busy one. */
export function stretchedWords(
  ms: number,
  stretch: number,
  unit: 'seconds' | 'minutes' = 'seconds'
): string {
  const say = (t: number) =>
    unit === 'minutes'
      ? `${+(t / 60_000).toFixed(1)} minutes`
      : `${+(t / 1000).toFixed(1)} s`;
  if (stretch <= 1) return `${say(ms)} (the machine quiet)`;
  const most = stretch >= MOST_STRETCHED ? ', the most it is stretched' : '';
  return `${say(ms * stretch)} (${say(ms)} stretched ${stretch.toFixed(2)} times for a busy machine${most})`;
}
