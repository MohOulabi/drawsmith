// What the wall's scripts share: opening the poster and the editor of a
// built example, and waiting until every card or every frame is drawn.

import type { Driver } from '@drawsmith/checks/browser';
import { waitInPage } from '@drawsmith/checks/chrome';
import { js } from '@drawsmith/checks/page-checks';

export const CARD_COUNT = 15;
export const CARDS = '.card';
export const DRAWN = '.card .drawsmith-view svg [data-drawsmith-kind=node]';
export const STORE = 'window.wallEditor.store';
export const SESSION = 'window.wallEditor.session()';

export interface WallPage {
  evaluate<T>(expression: string): Promise<T>;
  until(expression: string, ms?: number): Promise<boolean>;
  /** Opens the poster with `query` and waits for every card's diagram
   *  and the fonts. */
  poster(query?: string): Promise<boolean>;
  /** Opens the editor with `query` and waits for the wall to be drawn. */
  editor(query?: string): Promise<boolean>;
  /** Waits for two frames to be painted. */
  settle(): Promise<void>;
}

/** How many cards show a drawn diagram, in the page. */
export const DRAWN_CARDS = `[...document.querySelectorAll(${js(CARDS)})].filter(c => c.querySelector('.drawsmith-view svg [data-drawsmith-kind=node]')).length`;

export function wallPage(browser: Driver, origin: string): WallPage {
  const evaluate = <T>(e: string): Promise<T> => browser.evaluate<T>(e);
  const until = waitInPage(evaluate);
  const settle = async () => {
    await evaluate(
      'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))'
    );
  };
  return {
    evaluate,
    until,
    settle,
    async poster(query = '') {
      await browser.goto(`${origin}/index.html${query}`);
      const ready = await until(
        `document.readyState === 'complete' && ${DRAWN_CARDS} === ${CARD_COUNT}`
      );
      await evaluate('document.fonts.ready.then(() => true)');
      await Bun.sleep(400);
      await settle();
      return ready;
    },
    async editor(query = '') {
      await browser.goto(`${origin}/editor/index.html${query}`);
      const ready = await until(
        `document.readyState === 'complete' && !!window.wallEditor && (${SESSION}?.getGeometry()?.groups?.length ?? 0) >= ${CARD_COUNT}`,
        60_000
      );
      await evaluate('document.fonts.ready.then(() => true)');
      await Bun.sleep(900);
      await settle();
      return ready;
    },
  };
}
