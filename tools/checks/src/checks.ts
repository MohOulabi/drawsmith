// How a browser check says what it found, the same in both engines.
//
// Every check holds in Chrome and in WebKit alike, with three listed
// departures for WebKit, each printed as such and counted on its own:
// frame timings, whose bars were set for Chrome on one laptop, are reported
// and not held; a check named in the list of differences a script gives
// that fails there prints as known, with its reason; and an input WebKit
// cannot be given is said to be not driven. Chrome's output is `ok` or
// `FAIL` per check, and `busy` for a bar on time that missed while the
// page was starved of processor time (see timing.ts): not judged, counted
// apart, not a failure, and listed by `run-checks` at the end.

import type { Engine } from './browser.ts';
import { MOST_STRETCHED, slownessLog, stretchedWords } from './machine.ts';

export interface CheckOptions {
  /** A bar on frame times: held in Chrome, reported in WebKit. */
  timing?: boolean;
  /** Why the page was starved while a bar on time was measured, from
   *  `holdFrames` or `whyStarved`. A timing check that missed with it is
   *  not judged; one that passed passes. */
  starved?: string | undefined;
}

/** How a check that was not judged starts its line, which `run-checks`
 *  reads to list them at the end. */
export const NOT_JUDGED = 'busy';

export interface Checks {
  check(name: string, ok: boolean, detail?: string, o?: CheckOptions): void;
  /** An input this engine cannot be given, so the check did not run. */
  notDriven(name: string, why: string): void;
  /** Counts a failure that is not a named check (a thrown error). */
  fail(): void;
  failures(): number;
  /** One line counting what ran, for the end of the log. */
  summary(): string;
}

/** Checks for `engine`. `accepted` is the list of differences accepted in
 *  WebKit, by check name: each page's own (the viewer's beside its checks,
 *  the registry's pages' in `page-checks.ts`). A check listed there that
 *  passes in WebKit prints a note, so the list stays true. */
export function createChecks(
  engine: Engine,
  accepted: Record<string, string>
): Checks {
  let failed = 0;
  let passed = 0;
  let reported = 0;
  let known = 0;
  let undriven = 0;
  let unjudged = 0;
  return {
    check(name, ok, detail = '', o = {}) {
      const tail = detail ? `  (${detail})` : '';
      if (engine === 'webkit' && o.timing) {
        reported++;
        console.log(
          `rep  ${name}${tail}  [reported only in WebKit: the bar is Chrome's${ok ? ', and was met' : ''}]`
        );
        return;
      }
      if (!ok && o.timing && o.starved) {
        unjudged++;
        console.log(
          `${NOT_JUDGED} ${name}${tail}  [not judged, machine busy: ${o.starved}; run it again alone]`
        );
        return;
      }
      const reason = engine === 'webkit' ? accepted[name] : undefined;
      if (!ok && reason !== undefined) {
        known++;
        console.log(`known in WebKit: ${name}${tail}  [${reason}]`);
        return;
      }
      if (ok) passed++;
      else failed++;
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${tail}`);
      if (ok && reason !== undefined)
        console.log(
          `     note: listed as known in WebKit but passed this run; take it off the list once it always does`
        );
    },
    notDriven(name, why) {
      undriven++;
      console.log(`--   ${name}  [not driven in WebKit: ${why}]`);
    },
    fail() {
      failed++;
    },
    failures: () => failed,
    summary() {
      const parts = [`${passed} passed`];
      if (reported) parts.push(`${reported} reported only`);
      if (known) parts.push(`${known} known in WebKit`);
      if (undriven) parts.push(`${undriven} not driven`);
      if (unjudged) parts.push(`${unjudged} not judged, machine busy`);
      parts.push(`${failed} failed`);
      return `${passed + failed + reported + known + undriven + unjudged} checks: ${parts.join(', ')}`;
    },
  };
}

/** How long one check script may run before its watchdog stops it, on a
 *  quiet machine. The longest takes about three minutes alone. On a busy
 *  machine it is stretched by the machine's slowness over the run, at
 *  most `MOST_STRETCHED` times. */
export const CHECK_TIME_LIMIT_MS = 10 * 60_000;

/**
 * Stops a check script that has not finished in `ms`, stretched by how
 * busy the machine was while it ran (the mean of `slowness` read every 15
 * seconds, at most `MOST_STRETCHED` times): prints a FAIL line naming the
 * script and the limit it was held to, runs `stop` (the browser, the
 * server) for at most five seconds, and exits with 1, so a wait that never
 * ends shows as a failure and not as a run that never returns. Returns
 * what clears it, for the script to call when it is done.
 */
export function startWatchdog(
  script: string,
  stop: () => unknown,
  ms: number = CHECK_TIME_LIMIT_MS
): () => void {
  const started = Date.now();
  const log = slownessLog();
  log.read();
  const reading = setInterval(() => log.read(), 15_000);
  reading.unref?.();
  let timer: ReturnType<typeof setTimeout>;
  const expire = async () => {
    log.read();
    const stretch = Math.min(MOST_STRETCHED, log.mean());
    const ran = Date.now() - started;
    // Busier than at the start: wait out the rest of the stretched limit.
    if (ran < ms * stretch - 1000) {
      timer = setTimeout(expire, ms * stretch - ran);
      return;
    }
    clearInterval(reading);
    console.log(
      `FAIL ${script} did not finish in ${stretchedWords(ms, stretch, 'minutes')}, so it was stopped`
    );
    await Promise.race([
      Promise.resolve()
        .then(stop)
        .catch(() => {}),
      new Promise(r => setTimeout(r, 5_000)),
    ]);
    process.exit(1);
  };
  timer = setTimeout(expire, ms);
  return () => {
    clearTimeout(timer);
    clearInterval(reading);
  };
}
