// Frame timing shared by the example's browser checks.
//
// A check that bounds how long a frame's work takes reads the wall clock in
// the page, and on a machine busy with other work that clock also counts
// the time the page waited for a processor or ran on a slower one. So each
// timed run is bracketed by a fixed piece of reference work run in the same
// page (the quicker of the two batches, since a batch run straight after
// the page sat idle meets a processor still slowing down to save power):
// when the reference runs slower than its best in this session, the
// bar is stretched by as much, never by more than `MOST_SLOWER`, so a busy
// machine passes and a real slowdown of more than that still fails. On a
// quiet machine the reference runs at its best and the bar is the bar. A
// run that misses is run again, up to three times, and the best kept, since
// noise only ever adds time. The p95 is always reported as measured, with
// the bar it was held to.
//
// The reference's best is only the best this session saw, so on a machine
// busy from the start it says too little. A run that still misses is
// therefore asked whether the page was starved (`whyStarved`): the
// machine's processors all but full while it ran, the reference more than
// `MOST_SLOWER` times slower than its best, or frames coming far slower
// than any display draws them, during the run or with the page idle just
// after. When every run that missed was starved, the bar is not judged:
// the check says so, counts it apart and does not fail, and `run-checks`
// lists it at the end to run again alone. A run that misses on a machine
// none of these finds busy fails as before, so a real slowdown still shows.
//
// A bar on the gap between frames is only meaningful at a known display
// rate, so `frameInterval` measures it first: a browser driven at 30 frames
// a second (a laptop on battery) has 33 ms between frames however little
// work each one does.

import { busyShare, type CpuTimes, cpuTimes } from './machine.ts';

/** A frame's work at 60 frames a second, in milliseconds. */
export const FRAME_BAR = 16.7;

/** The most the bar is stretched for a busy machine. */
export const MOST_SLOWER = 1.5;

/** How many times a timed run that misses is run, at most. */
export const ATTEMPTS = 3;

/** The median gap between frames, in ms, past which a page was starved:
 *  two and a half frames at 60 a second, so a display at 30 a second is
 *  not taken for one. */
export const STARVED_GAP = 2.5 * FRAME_BAR;

/** The share of every processor in use, over a timed run, past which the
 *  page was starved. The browser and the check use two or three of them. */
export const BUSY_SHARE = 0.85;

type Evaluate = <T>(expression: string) => Promise<T>;

/** The `p`th percentile of `xs`, as the checks have always read it. */
export function percentile(xs: number[], p: number): number {
  const s = xs.slice().sort((a, b) => a - b);
  if (s.length === 0) return Number.NaN;
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] as number;
}

/** Runs the reference work `count` times in the page, each in a task of
 *  its own so other tasks can run between, and gives each time in ms. The
 *  work is plain arithmetic over a small typed array, about five
 *  milliseconds on a quiet laptop: no allocation, so no collection lands
 *  in it, and long enough for the page's coarse clock. */
const REFERENCE = (count: number) => `new Promise(done => {
  const times = [];
  const cells = new Int32Array(4096);
  const once = () => {
    const start = performance.now();
    let h = 7;
    for (let i = 0; i < 1000000; i++) {
      h = (h * 31 + i) | 0;
      cells[i & 4095] ^= h;
    }
    window.__referenceSink = h ^ cells[h & 4095];
    times.push(performance.now() - start);
    if (times.length < ${count} + 2) setTimeout(once, 0);
    // The first two bring a processor that was idle up to speed.
    else done(times.slice(2));
  };
  setTimeout(once, 0);
})`;

/** How fast the page runs the reference work now, against its best. */
export interface Pace {
  /** Runs an expression in the page the pace is kept for. */
  readonly evaluate: Evaluate;
  /** The reference work's median time now, in ms. */
  sample(count?: number): Promise<number>;
  /** How much slower than its best the page ran it in the quicker of these
   *  samples (each the median of a batch): 1
   *  or more, at most `MOST_SLOWER`. */
  slower(samples: number[]): number;
  /** The lowest median seen, in ms. */
  best(): number;
}

/** Starts keeping the reference pace for a page; the best time is kept
 *  across pages of the same browser. Call `sample` once before the first
 *  timed run, so the best has been seen. */
export function createPace(evaluate: Evaluate): Pace {
  let best = Number.POSITIVE_INFINITY;
  return {
    evaluate,
    async sample(count = 9) {
      // The median of a batch, against the lowest median seen: a single run
      // can be cut into by anything else the machine does.
      const now = percentile(await evaluate<number[]>(REFERENCE(count)), 50);
      best = Math.min(best, now);
      return now;
    },
    slower(samples) {
      // The quicker of them: a batch run straight after the page sat
      // idle meets a processor still slowing down to save power.
      const now = Math.min(...samples);
      if (!(best > 0) || !(now > 0)) return 1;
      return Math.min(MOST_SLOWER, Math.max(1, now / best));
    },
    best: () => best,
  };
}

/** One timed run: the work of each frame, in ms, and whether everything
 *  else the check holds besides time was true. */
export interface Timed {
  busy: number[];
  ok?: boolean;
  /** Whether what the check holds of time besides the work of each frame
   *  (the gaps between frames) was true: a starved page excuses a miss
   *  here as it does a miss of the bar, where a miss of `ok` always
   *  fails. */
  timely?: boolean;
  /** The gaps between frames while it ran, in ms, where the run kept
   *  them, read for whether the page was starved. */
  intervals?: number[];
}

/** The outcome of `holdFrames`. */
export interface Held {
  ok: boolean;
  /** Whether everything the check holds besides time was true, so an
   *  engine that only reports the time still fails the rest. */
  rest: boolean;
  p95: number;
  /** The bar the p95 was held to, stretched for a busy machine. */
  bar: number;
  busy: number[];
  /** A sentence for the check's detail. */
  detail: string;
  /** Why the time was not judged, when every run that missed was
   *  starved of processor time; absent when it was judged. Given to the
   *  check as its `starved` option. */
  starved?: string;
}

/** What `whyStarved` reads besides the page. */
export interface Evidence {
  /** The processors' times when the run started. */
  since?: CpuTimes;
  /** The page's pace, with the reference samples from before and after
   *  the run. */
  pace?: Pace;
  samples?: number[];
  /** The gaps between frames during the run, in ms, and the work of
   *  each frame: gaps far longer than the work explains are the page
   *  waiting for a processor, where gaps as long as the work are the work's
   *  own. */
  intervals?: number[];
  work?: number[];
}

/**
 * Why the page was starved of processor time over a run just measured, as
 * a phrase, or undefined when nothing says it was: the machine's
 * processors at least `BUSY_SHARE` in use over the run, the reference work
 * more than `MOST_SLOWER` times slower than its best, or a median gap
 * between frames past `STARVED_GAP` during the run (and two frames past
 * the median work, so a page slow by its own work is never excused) or
 * with the page idle just after. Asked only of a run that missed, so a quiet machine pays
 * nothing for it.
 */
export async function whyStarved(
  evaluate: Evaluate,
  evidence: Evidence = {}
): Promise<string | undefined> {
  const why: string[] = [];
  if (evidence.since) {
    const share = busyShare(evidence.since);
    if (share >= BUSY_SHARE)
      why.push(`the processors ${Math.round(share * 100)}% in use`);
  }
  if (evidence.pace && evidence.samples?.length) {
    const best = evidence.pace.best();
    const now = Math.min(...evidence.samples);
    if (best > 0 && now / best > MOST_SLOWER)
      why.push(
        `the reference work ${(now / best).toFixed(2)} times slower than its best`
      );
  }
  if (evidence.intervals?.length) {
    const gap = percentile(evidence.intervals, 50);
    const work = evidence.work?.length ? percentile(evidence.work, 50) : 0;
    if (gap > STARVED_GAP && gap > work + 2 * FRAME_BAR)
      why.push(`frames every ${gap.toFixed(1)} ms while it ran`);
  }
  const idle = await frameInterval(evaluate, 12).catch(() => 0);
  if (idle > STARVED_GAP)
    why.push(`frames every ${idle.toFixed(1)} ms with the page idle`);
  return why.length ? why.join(', ') : undefined;
}

/** Waits, for at most `ms`, for the machine's processors to be under
 *  `BUSY_SHARE` in use over a second, before a run is tried again. */
async function calm(ms = 10_000): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const since = cpuTimes();
    await Bun.sleep(1000);
    if (busyShare(since) < BUSY_SHARE) return;
  }
}

/**
 * Runs `measure` (which must leave the page as it found it) and holds the
 * p95 of its frames' work to `bar`, stretched by how much slower than its
 * best the page ran the reference work just before and just after. A run
 * that misses is run again, up to `ATTEMPTS` times, and the best is kept;
 * one that missed while the page was starved is tried again once the
 * machine is calmer, and when every run that missed was starved the result
 * carries `starved` and the check does not judge it.
 */
export async function holdFrames(
  pace: Pace,
  measure: () => Promise<Timed>,
  options: { bar?: number; at?: number } = {}
): Promise<Held> {
  const base = options.bar ?? FRAME_BAR;
  const at = options.at ?? 95;
  let kept: Held | null = null;
  // Why each run that missed was starved; one that missed on a machine
  // nothing found busy leaves undefined here, and the bar is judged.
  const misses: (string | undefined)[] = [];
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const before = await pace.sample();
    const since = cpuTimes();
    const run = await measure();
    const after = await pace.sample();
    const slower = pace.slower([before, after]);
    const bar = base * slower;
    const p95 = percentile(run.busy, at);
    const rest = run.ok !== false;
    const ok = p95 <= bar && run.timely !== false && rest;
    const detail = `p${at} ${p95.toFixed(1)} ms over ${run.busy.length} frames, held to ${bar.toFixed(1)} ms (${base} ms, the page running ${slower.toFixed(2)} times slower than its best)${attempt > 1 ? `, run ${attempt} of ${ATTEMPTS}` : ''}`;
    const held: Held = { ok, rest, p95, bar, busy: run.busy, detail };
    if (!ok && rest) {
      const why = await whyStarved(pace.evaluate, {
        since,
        pace,
        samples: [before, after],
        ...(run.intervals ? { intervals: run.intervals, work: run.busy } : {}),
      });
      misses.push(why);
      if (why) held.detail += `; starved: ${why}`;
    }
    if (!kept || (ok && !kept.ok) || p95 / bar < kept.p95 / kept.bar)
      kept = held;
    if (ok) break;
    if (misses.at(-1) && attempt < ATTEMPTS) await calm();
  }
  const done = kept as Held;
  if (!done.ok && done.rest && misses.length && misses.every(Boolean))
    done.starved =
      misses.length > 1
        ? `all ${misses.length} runs, the last with ${misses.at(-1)}`
        : misses[0];
  return done;
}

/** Script for every page, run before the page's own: notes in
 *  `window.__frameStart` when the first animation frame callback of each
 *  frame starts, so a frame's work is timed from there whichever callback
 *  was asked for first. Without it a loop that times frames from its own
 *  callback misses the work of callbacks that run before it. */
export const FRAME_START = `(() => {
  const raf = window.requestAnimationFrame.bind(window);
  let frame = -1;
  window.__frameStart = 0;
  window.requestAnimationFrame = callback => raf(time => {
    if (time !== frame) {
      frame = time;
      window.__frameStart = performance.now();
    }
    callback(time);
  });
})()`;

/** Has `FRAME_START` run in every page the browser opens from now on. */
export function timeFramesFromTheirStart(cdp: {
  send(method: string, params?: Record<string, unknown>): Promise<unknown>;
}): Promise<unknown> {
  return cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source: FRAME_START,
  });
}

/** The display's frame interval: the median gap between animation frames
 *  while the page does nothing, in ms. */
export function frameInterval(
  evaluate: Evaluate,
  frames = 30
): Promise<number> {
  return evaluate<number>(`new Promise(done => {
    const gaps = [];
    let last = 0;
    const tick = now => {
      if (last) gaps.push(now - last);
      last = now;
      if (gaps.length < ${frames}) requestAnimationFrame(tick);
      else done(gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)]);
    };
    requestAnimationFrame(tick);
  })`);
}
