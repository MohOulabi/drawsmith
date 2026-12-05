// What the two kinds' checks share: building and serving the example,
// opening one of its pages, reaching its store and session, and finding
// where things are on screen.

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type Driver,
  ENGINE_NAME,
  type Engine,
  engineArgument,
  missing,
  openBrowser,
  type Point,
  serveFolder,
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import {
  buildExample,
  type Need,
  needOf,
  waitInPage,
} from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';
import { KNOWN_IN_WEBKIT } from '@drawsmith/checks/page-checks';

export const STORE = 'window.editPage.stores[0]';
export const SESSION = 'window.editPage.canvases[0].getSession()';

export interface KindPage {
  readonly browser: Driver;
  readonly engine: Engine;
  readonly check: (name: string, ok: boolean, detail?: string) => void;
  readonly need: Need;
  evaluate<T>(expression: string): Promise<T>;
  /** Opens the page and waits until `nodes` nodes are drawn. */
  open(page: string, nodes: number): Promise<void>;
  /** A point of the diagram on screen. */
  toScreen(at: Point): Promise<Point>;
  /** The middle of a node as drawn, on screen. */
  nodeCentre(id: string): Promise<Point>;
  /** The points a line is drawn through, on screen. */
  linePoints(id: string): Promise<Point[]>;
  /** The middle of what `selector` finds, on screen. */
  centreOf(selector: string): Promise<Point>;
  /** A press and a let go at one place. */
  click(at: Point, modifiers?: number): Promise<void>;
  /** A drag in steps, the pointer held at the end until `held` is done. */
  drag(from: Point, to: Point, held?: () => Promise<void>): Promise<void>;
  /** The ids selected. */
  selection(): Promise<string[]>;
  undoSteps(): Promise<number>;
  picture(name: string): Promise<void>;
  /** Ends the run: closes everything and exits with the result. */
  finish(error?: unknown): Promise<never>;
}

/** Builds and serves the example, opens a browser and gives what a check
 *  of one page needs. Exits at once when the engine is not installed. */
export async function kindPage(name: string): Promise<KindPage> {
  const engine = engineArgument();
  const absent = await missing(engine);
  if (absent) {
    console.log(`${absent}: ${name} check SKIPPED`);
    process.exit(0);
  }
  const pictures =
    argument('pictures') ?? mkdtempSync(join(tmpdir(), `kinds-${name}-`));
  mkdirSync(pictures, { recursive: true });
  const dist = buildExample(join(import.meta.dir, '..'));
  const server = serveFolder(dist);
  const browser = await openBrowser(engine, { width: 1280, height: 800 });
  const stopWatchdog = startWatchdog(`kinds ${name} check`, async () => {
    await browser.close();
    server.stop();
  });
  const checks = createChecks(engine, KNOWN_IN_WEBKIT);
  console.log(`${ENGINE_NAME[engine]}: ${browser.version}`);

  const evaluate = <T>(e: string): Promise<T> => browser.evaluate<T>(e);
  const need = needOf(waitInPage(evaluate));
  const toScreen = (at: Point) =>
    evaluate<Point>(
      `(() => { const p = ${SESSION}.viewport.toClient(${at.x}, ${at.y}); return { x: p.x, y: p.y }; })()`
    );
  const page: KindPage = {
    browser,
    engine,
    check: checks.check,
    need,
    evaluate,
    async open(file, nodes) {
      browser.errors.length = 0;
      await browser.goto(`${server.origin}/${file}`);
      await need(
        `document.readyState === 'complete' && !!window.editPage && (${SESSION}.getGeometry()?.nodes.length ?? 0) >= ${nodes} && document.querySelectorAll('#editor [data-drawsmith-kind=node]').length >= ${nodes}`
      );
      await evaluate('document.fonts.ready.then(() => true)');
    },
    toScreen,
    async nodeCentre(id) {
      const box = await evaluate<{
        x: number;
        y: number;
        w: number;
        h: number;
      } | null>(
        `${SESSION}.getGeometry()?.nodes.find(n => n.id === ${JSON.stringify(id)}) ?? null`
      );
      if (!box) throw new Error(`${id} is not drawn`);
      return toScreen({ x: box.x + box.w / 2, y: box.y + box.h / 2 });
    },
    async linePoints(id) {
      const points = await evaluate<Point[] | null>(
        `${SESSION}.getGeometry()?.edges.find(e => e.id === ${JSON.stringify(id)})?.points ?? null`
      );
      if (!points) throw new Error(`${id} is not drawn`);
      return Promise.all(points.map(toScreen));
    },
    centreOf: selector =>
      evaluate<Point>(`(() => {
        const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`),
    async click(at, modifiers = 0) {
      await browser.mouse('move', at);
      await browser.mouse('down', at, { clickCount: 1, modifiers });
      await browser.mouse('up', at, { clickCount: 1, modifiers });
      await Bun.sleep(60);
    },
    async drag(from, to, held) {
      await browser.mouse('move', from);
      await browser.mouse('down', from, { clickCount: 1 });
      for (let i = 1; i <= 8; i++)
        await browser.mouse('move', {
          x: from.x + ((to.x - from.x) * i) / 8,
          y: from.y + ((to.y - from.y) * i) / 8,
        });
      await Bun.sleep(80);
      await held?.();
      await browser.mouse('up', to, { clickCount: 1 });
      await Bun.sleep(80);
    },
    selection: () => evaluate<string[]>(`[...${STORE}.getState().selection]`),
    undoSteps: () =>
      evaluate<number>(`${STORE}.getState().history.undo.length`),
    async picture(file) {
      await Bun.sleep(200);
      writeFileSync(join(pictures, `${file}.png`), await browser.screenshot());
    },
    async finish(error) {
      if (error !== undefined) {
        checks.fail();
        console.log(`FAIL the check stopped: ${String(error)}`);
      }
      stopWatchdog();
      await browser.close();
      server.stop();
      console.log(`pictures in ${pictures}`);
      console.log(`\n${checks.summary()}`);
      process.exit(checks.failures() > 0 ? 1 : 0);
    },
  };
  return page;
}
