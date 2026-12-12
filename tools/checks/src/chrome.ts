// Shared by the example's browser scripts: finding a local Chrome and the
// smallest DevTools protocol client that does the job.

import { cpSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { argument } from './command-line.ts';
import { MOST_STRETCHED, slownessLog, stretchedWords } from './machine.ts';

const CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];

export function findChrome(): string | undefined {
  const env = process.env.CHROME_PATH;
  if (env) return existsSync(env) ? env : undefined;
  return CANDIDATES.find(p => existsSync(p));
}

interface Pending {
  resolve: (value: Record<string, unknown>) => void;
  reject: (error: Error) => void;
}

type Listener = (params: Record<string, unknown>) => void;

/** The smallest DevTools protocol client that does the job, with events. */
export class Cdp {
  private id = 0;
  private pending = new Map<number, Pending>();
  private listeners = new Map<string, Listener[]>();
  private socket: WebSocket;
  private constructor(socket: WebSocket) {
    this.socket = socket;
    socket.addEventListener('message', event => {
      const msg = JSON.parse(String(event.data));
      if (msg.method) {
        for (const fn of this.listeners.get(msg.method) ?? []) fn(msg.params);
        return;
      }
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
      else p.resolve(msg.result ?? {});
    });
  }

  static open(url: string): Promise<Cdp> {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      socket.addEventListener('open', () => resolve(new Cdp(socket)));
      socket.addEventListener('error', () => reject(new Error('no socket')));
    });
  }

  on(method: string, fn: Listener): void {
    this.listeners.set(method, [...(this.listeners.get(method) ?? []), fn]);
  }

  send(
    method: string,
    params: Record<string, unknown> = {}
  ): Promise<Record<string, unknown>> {
    const id = ++this.id;
    this.socket.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
    });
  }

  close(): void {
    this.socket.close();
  }
}

/** How long a check waits for something in the page by default: long
 *  enough for a first load, the layout worker and the font tables on a
 *  quiet machine. Every wait is stretched on a busy one (`waitInPage`). */
export const WAIT_MS = 30_000;

/** A wait for an expression to be true in the page, for at most `ms`:
 *  true when it was, false when the wait gave up. */
export type Wait = (expression: string, ms?: number) => Promise<boolean>;

/** A wait the check cannot go on without: it gives up by throwing
 *  `WaitFailed`. */
export type Need = (expression: string, ms?: number) => Promise<void>;

/**
 * A wait for an expression to be true in the page, polled, for at most
 * `ms` on a quiet machine. On a busy one it waits longer, by the mean of
 * the machine's slowness read while it waits (once a second), at most
 * `MOST_STRETCHED` times. A page that is still loading (or navigating)
 * reads as not yet. On running out it says what it waited for and how
 * long, stretched or not, so a check that fails after it names the cause.
 * A check that goes on after it uses what it returned; one that cannot go
 * on without it uses `needOf`.
 */
export function waitInPage(
  evaluate: (expression: string) => Promise<unknown>
): Wait {
  return async (expression, ms = WAIT_MS) => {
    const start = Date.now();
    const log = slownessLog();
    let read = 0;
    let stretch = 1;
    for (;;) {
      if (await evaluate(expression).catch(() => false)) return true;
      const now = Date.now();
      if (now - read >= 1000) {
        log.read();
        read = now;
      }
      stretch = Math.min(MOST_STRETCHED, log.mean());
      if (now - start >= ms * stretch) break;
      await Bun.sleep(25);
    }
    console.log(
      `     gave up after ${stretchedWords(ms, stretch)} waiting for: ${expression.slice(0, 200)}`
    );
    return false;
  };
}

/** What a `need` throws: what it waited for and how long, so the check
 *  stops there under that name and not later under another one. */
export class WaitFailed extends Error {
  override name = 'WaitFailed';
}

/**
 * The wait `until` as one that must succeed: when it gives up, it throws
 * `WaitFailed` naming what it waited for and for how long, which the
 * script's runner records as a failure that ends the block. Use it for
 * every wait whose result a check does not read, so a part that never
 * opened stops the check and is never passed over.
 */
export function needOf(until: Wait): Need {
  return async (expression, ms) => {
    const start = Date.now();
    if (await until(expression, ms)) return;
    const waited = ((Date.now() - start) / 1000).toFixed(1);
    throw new WaitFailed(`waited ${waited} s for: ${expression.slice(0, 200)}`);
  };
}

/**
 * Builds the example into a folder of its own and gives its path. Each run
 * of a check serves its own build, so another build of the example beside
 * it (another check, or someone's `vite build`), which empties the shared
 * `dist` first, cannot take files from under the page. Given `--build
 * <folder>` (as `run.ts` gives every script of an example), it copies that
 * build into its own folder instead of building again.
 */
export function buildExample(here: string): string {
  const out = mkdtempSync(join(tmpdir(), 'drawsmith-example-'));
  const built = argument('build');
  if (built) {
    cpSync(built, out, { recursive: true });
    return out;
  }
  const build = Bun.spawnSync(
    ['bunx', 'vite', 'build', '--logLevel', 'error', '--outDir', out],
    { cwd: here, stdout: 'inherit', stderr: 'inherit' }
  );
  if (build.exitCode !== 0) throw new Error('vite build failed');
  return out;
}
