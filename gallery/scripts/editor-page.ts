// What the checks of the editor page that came after the first two share:
// opening the page, reaching its store and session, and pressing, dragging
// and reading where things are.

import type { Driver, Point } from '@drawsmith/checks/browser';
import {
  type Need,
  needOf,
  WAIT_MS,
  waitInPage,
} from '@drawsmith/checks/chrome';
import { js } from '@drawsmith/checks/page-checks';

export const NODES = '.drawsmith-diagram [data-drawsmith-kind=node]';
export const STORE = 'window.lineweightEditor.store';
export const SESSION = 'window.lineweightEditor.session()';
export const FLOATING =
  '[data-slot=dialog-content], [data-slot=popover-content], [data-slot=context-menu-content], [data-slot=dropdown-menu-content], [data-slot=select-content]';

export interface EditorPage {
  until(expression: string, ms?: number): Promise<boolean>;
  /** The same wait, which ends the check by name when it gives up. */
  need: Need;
  evaluate<T>(expression: string): Promise<T>;
  /** Opens editor.html with `query` and waits for the sample (or `nodes`
   *  nodes) to be drawn and its fonts to be ready. */
  load(query: string, nodes?: number): Promise<boolean>;
  exists(selector: string): Promise<boolean>;
  /** The middle of what `selector` finds, scrolled into view. */
  centreOf(selector: string): Promise<Point>;
  /** The middle of a node's outline. */
  nodeCentre(id: string): Promise<Point>;
  /** A point on the canvas with nothing drawn near it. */
  emptyPoint(): Promise<Point>;
  click(at: Point, modifiers?: number): Promise<void>;
  rightClick(at: Point): Promise<void>;
  select(...ids: string[]): Promise<void>;
}

export function editorPage(browser: Driver, origin: string): EditorPage {
  const evaluate = <T>(e: string): Promise<T> => browser.evaluate<T>(e);
  const until = waitInPage(evaluate);
  const need = needOf(until);
  const centreOf = (selector: string): Promise<Point> =>
    evaluate<Point>(`(() => {
      const e = document.querySelector(${js(selector)});
      e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = e.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
  return {
    until,
    need,
    evaluate,
    async load(query, nodes = 7) {
      browser.errors.length = 0;
      await browser.goto(`${origin}/editor.html${query}`);
      const ready = await until(
        `document.readyState === 'complete' && !!window.lineweightEditor && document.querySelectorAll(${js(NODES)}).length >= ${Math.min(nodes, 7)} && (${SESSION}?.getGeometry()?.nodes.length ?? 0) >= ${nodes}`,
        nodes > 100 ? 120_000 : WAIT_MS
      );
      await evaluate('document.fonts.ready.then(() => true)');
      await Bun.sleep(500);
      return ready;
    },
    exists: selector =>
      evaluate<boolean>(`!!document.querySelector(${js(selector)})`),
    centreOf,
    nodeCentre: id =>
      centreOf(`${NODES}[data-drawsmith-id="${id}"] .drawsmith-shape`),
    emptyPoint: () =>
      evaluate<Point>(`(() => {
        const r = document.querySelector('[data-editor-region=canvas]').getBoundingClientRect();
        for (let fy = 0.12; fy < 0.9; fy += 0.07)
          for (let fx = 0.1; fx < 0.9; fx += 0.07) {
            const x = r.left + r.width * fx, y = r.top + r.height * fy;
            let clear = true;
            for (let dx = -40; dx <= 40 && clear; dx += 20)
              for (let dy = -40; dy <= 40 && clear; dy += 20) {
                const near = document.elementFromPoint(x + dx, y + dy);
                if (!near || !near.closest('.drawsmith-canvas') || near.closest('[data-drawsmith-kind]')) clear = false;
              }
            if (clear) return { x, y };
          }
        throw new Error('no empty point on the canvas');
      })()`),
    async click(at, modifiers = 0) {
      await browser.mouse('move', at, { modifiers });
      await browser.mouse('down', at, { clickCount: 1, modifiers });
      await browser.mouse('up', at, { clickCount: 1, modifiers });
      await Bun.sleep(80);
    },
    async rightClick(at) {
      await browser.mouse('move', at);
      await browser.mouse('down', at, { button: 'right', clickCount: 1 });
      await browser.mouse('up', at, { button: 'right', clickCount: 1 });
      await Bun.sleep(120);
    },
    async select(...ids) {
      await evaluate(`${STORE}.select(${js(ids)})`);
      await Bun.sleep(120);
    },
  };
}
