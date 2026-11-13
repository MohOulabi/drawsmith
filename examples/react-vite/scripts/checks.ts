// How a browser check says what it found, the same in both engines.
//
// Every check holds in Chrome and in WebKit alike, with three listed
// departures for WebKit, each printed as such and counted on its own:
// frame timings, whose bars were set for Chrome on one laptop, are reported
// and not held; a check named in `KNOWN_IN_WEBKIT` that fails there prints
// as known, with its reason; and an input WebKit cannot be given is said to
// be not driven. Chrome's output is unchanged: `ok` or `FAIL` per check.

import type { Engine } from './browser.ts';

/**
 * Checks that fail in WebKit for a reason found and stated, by name. A check
 * listed here that passes in WebKit prints a note, so the list stays true.
 */
export const KNOWN_IN_WEBKIT: Record<string, string> = {
  'Arabic and English: every line is drawn no wider than measured, inside its node':
    'WebKit shapes a line that mixes Arabic and Latin as separate runs and gives a colour emoji a whole-pixel advance, so such lines are up to 2 px wider at 100% than the font tables measure (Chrome matches them); every line stays inside its box',
  'cards ride along as a growing diagram glides to its new layout':
    'read between frames, the card of the node holding a button trails its drawing by up to 2 px in mid-glide; read at every animation frame it is on its node, so whether Safari ever paints the gap is not shown headless',
};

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

export function createChecks(engine: Engine): Checks {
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
      const reason = engine === 'webkit' ? KNOWN_IN_WEBKIT[name] : undefined;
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
