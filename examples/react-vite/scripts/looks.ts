// Shared by the looks page's two scripts, looks-shots.ts and
// check-looks.ts: builds the example into a folder of its own, serves it,
// opens the browser, and loads looks.html with what it should show,
// waiting until every diagram on it is drawn in its look.

import { rmSync } from 'node:fs';
import { join } from 'node:path';
import {
  type Driver,
  type Engine,
  openBrowser,
  type Screen,
  serveFolder,
} from './browser.ts';
import { buildExample, waitInPage } from './chrome.ts';

export const VIEWS = ['editor', 'types', 'page'] as const;
export type View = (typeof VIEWS)[number];
export type Mode = 'light' | 'dark';
export type Language = 'en' | 'ar';

/** The window every picture and check is taken at. */
export const WINDOW = { width: 1440, height: 900 };

/** What one load of the page shows. */
export interface Showing {
  look: string;
  view: View;
  mode: Mode;
  lang: Language;
  bare?: boolean;
  sample?: string;
}

export interface LooksPage {
  driver: Driver;
  evaluate<T>(expression: string): Promise<T>;
  /** Two frames and the length of the kit's fades, so nothing is
   *  mid-fade. */
  settle(): Promise<void>;
  /** Loads the page showing `s` and waits until it is drawn; false when
   *  it was not within the limit. */
  load(s: Showing): Promise<boolean>;
  /** The looks the page found, in the order of its keys. */
  looks(): Promise<string[]>;
  /** Sets the window, keeping the width and scale. */
  resize(height: number): Promise<void>;
  close(): Promise<void>;
}

export function addressOf(s: Showing): string {
  const q = new URLSearchParams({
    look: s.look,
    view: s.view,
    mode: s.mode,
    lang: s.lang,
  });
  if (s.sample) q.set('sample', s.sample);
  if (s.bare) q.set('bare', '1');
  return `/looks.html?${q}`;
}

export async function openLooks(
  here: string,
  engine: Engine,
  scale: number
): Promise<LooksPage> {
  const dist = buildExample(here);
  const server = serveFolder(dist);
  let driver: Driver | undefined;
  const close = async () => {
    await driver?.close().catch(() => {});
    server.stop();
    rmSync(dist, { recursive: true, force: true });
  };
  try {
    driver = await openBrowser(engine, { ...WINDOW });
    const d = driver;
    const screen = (height: number): Screen => ({
      width: WINDOW.width,
      height,
      scale,
      mobile: false,
    });
    await d.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await d.setScreen(screen(WINDOW.height));
    const evaluate = <T>(expression: string): Promise<T> =>
      d.evaluate<T>(expression);
    const until = waitInPage(evaluate);
    const settle = async () => {
      await evaluate(
        'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))'
      );
      await Bun.sleep(250);
    };
    return {
      driver: d,
      evaluate,
      settle,
      async load(s) {
        await d.goto(`${server.origin}${addressOf(s)}`);
        const ok = await until(
          `!!window.looksPage && window.looksPage.ready()`,
          60_000
        );
        await settle();
        return ok;
      },
      async looks() {
        await d.goto(`${server.origin}/looks.html?bare=1&view=page`);
        // Drawn before leaving, so nothing it started loading is cut off
        // (WebKit logs a worker cut off by leaving as an error).
        await until('!!window.looksPage && window.looksPage.ready()', 60_000);
        return evaluate<string[]>('window.looksPage.looks');
      },
      resize: height => d.setScreen(screen(height)),
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}

/** The file a picture of `s` is saved as. */
export function shotName(folder: string, s: Showing): string {
  return join(
    folder,
    `${s.look}-${s.view}-${s.mode}${s.lang === 'ar' ? '-ar' : ''}.png`
  );
}
