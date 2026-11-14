// How a browser check says what it found, the same in both engines.
//
// Every check holds in Chrome and in WebKit alike, with three listed
// departures for WebKit, each printed as such and counted on its own:
// frame timings, whose bars were set for Chrome on one laptop, are reported
// and not held; a check named in the list of differences a script gives
// that fails there prints as known, with its reason; and an input WebKit
// cannot be given is said to be not driven. Chrome's output is unchanged:
// `ok` or `FAIL` per check.

import type { Engine } from './browser.ts';

export interface CheckOptions {
  /** A bar on frame times: held in Chrome, reported in WebKit. */
  timing?: boolean;
}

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
      parts.push(`${failed} failed`);
      return `${passed + failed + reported + known + undriven} checks: ${parts.join(', ')}`;
    },
  };
}

/** How long one check script may run before its watchdog stops it. The
 *  longest takes about three minutes. */
export const CHECK_TIME_LIMIT_MS = 10 * 60_000;

/**
 * Stops a check script that has not finished in `ms`: prints a FAIL line
 * naming the script, runs `stop` (the browser, the server) for at most
 * five seconds, and exits with 1, so a wait that never ends shows as a
 * failure and not as a run that never returns. Returns what clears it,
 * for the script to call when it is done.
 */
export function startWatchdog(
  script: string,
  stop: () => unknown,
  ms: number = CHECK_TIME_LIMIT_MS
): () => void {
  const timer = setTimeout(async () => {
    console.log(
      `FAIL ${script} did not finish in ${ms / 60_000} minutes, so it was stopped`
    );
    await Promise.race([
      Promise.resolve()
        .then(stop)
        .catch(() => {}),
      new Promise(r => setTimeout(r, 5_000)),
    ]);
    process.exit(1);
  }, ms);
  return () => clearTimeout(timer);
}
