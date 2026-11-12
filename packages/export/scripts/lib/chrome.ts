// Headless Chrome for the export scripts, through the smallest DevTools
// protocol client that does the job (the same one the examples' checks
// use). When CHROME_PATH is set only that path is tried; otherwise the
// standard macOS and Linux paths are. Without Chrome the scripts skip and
// say so.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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

/** The smallest DevTools protocol client that does the job. */
export class Cdp {
  private id = 0;
  private pending = new Map<number, Pending>();
  private socket: WebSocket;
  private constructor(socket: WebSocket) {
    this.socket = socket;
    socket.addEventListener('message', event => {
      const msg = JSON.parse(String(event.data));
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

  /** Runs an expression in the page and gives back its value. */
  async evaluate<T>(expression: string): Promise<T> {
    const r = (await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })) as { result: { value: T }; exceptionDetails?: unknown };
    if (r.exceptionDetails)
      throw new Error(`page error: ${JSON.stringify(r.exceptionDetails)}`);
    return r.result.value;
  }

  close(): void {
    this.socket.close();
  }
}

export interface ChromeSession {
  cdp: Cdp;
  version: string;
  close(): Promise<void>;
}

/** Starts headless Chrome with colours in sRGB and opens its page. */
export async function openChrome(path: string): Promise<ChromeSession> {
  const profile = mkdtempSync(join(tmpdir(), 'drawsmith-export-chrome-'));
  const chrome = Bun.spawn(
    [
      path,
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-scrollbars',
      '--force-color-profile=srgb',
      'about:blank',
    ],
    { stdout: 'ignore', stderr: 'ignore' }
  );
  const close = async (): Promise<void> => {
    chrome.kill();
    await chrome.exited;
    rmSync(profile, { recursive: true, force: true });
  };
  try {
    const file = join(profile, 'DevToolsActivePort');
    let port = 0;
    for (let i = 0; i < 100 && !port; i++) {
      if (existsSync(file))
        port = Number(readFileSync(file, 'utf8').split('\n')[0]) || 0;
      if (!port) await Bun.sleep(100);
    }
    if (!port) throw new Error('Chrome did not open its DevTools port');
    const targets = (await (
      await fetch(`http://127.0.0.1:${port}/json/list`)
    ).json()) as { type: string; webSocketDebuggerUrl: string }[];
    const target = targets.find(t => t.type === 'page');
    if (!target) throw new Error('no page target');
    const cdp = await Cdp.open(target.webSocketDebuggerUrl);
    const version = (
      (await cdp.send('Browser.getVersion')) as { product: string }
    ).product;
    return {
      cdp,
      version,
      close: async () => {
        cdp.close();
        await close();
      },
    };
  } catch (error) {
    await close();
    throw error;
  }
}
