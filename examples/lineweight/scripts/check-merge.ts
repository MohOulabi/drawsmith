// Builds the gallery, serves it, and holds what dropping a line's end on
// the end of another line does in the design system's editor, with real
// pointer input: the end lands on that point with a ring and words while
// it is dragged, the line dropped on moves to the middle of its side when
// its end was automatic and is previewed there, lines that differ share
// the point and are said not to merge, and a drop on a node's body, on
// a side's middle and on a connection point, and with Cmd or Ctrl held,
// does what it did before. Each drop is one undo step.
//
//   bun scripts/check-merge.ts               (from examples/lineweight)
//   bun scripts/check-merge.ts --engine webkit
//   bun scripts/check-merge.ts --pictures <dir>

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CTRL,
  type Driver,
  engineArgument,
  META,
  missing,
  openBrowser,
  type Point,
  SHIFT,
  serveFolder,
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import { buildExample } from '@drawsmith/checks/chrome';
import {
  js,
  KEYS,
  KNOWN_IN_WEBKIT,
  press,
} from '@drawsmith/checks/page-checks';
import { editorPage, SESSION, STORE } from './editor-page';

const HERE = join(import.meta.dir, '..');
const WIDTH = 1440;
const HEIGHT = 800;

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: merge on drop check SKIPPED`);
  process.exit(0);
}
const at = process.argv.indexOf('--pictures');
const PICTURES = at > 0 ? process.argv[at + 1] : undefined;
if (PICTURES) mkdirSync(PICTURES, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: WIDTH,
  height: HEIGHT,
});
const stopWatchdog = startWatchdog(
  'lineweight merge on drop check',
  async () => {
    await browser.close();
    server.stop();
  }
);
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
const page = editorPage(browser, server.origin);
const { evaluate } = page;

interface Edge {
  id: string;
  from: string;
  to: string;
  toPort?: string;
  toAt?: number;
  dash?: boolean;
  toHead?: string;
  fromHead?: string;
}

/** Two boxes on the left with a line each into the box on the right, and
 *  a box beyond it to drop on. */
function docWith(at: Partial<Edge>, bt: Partial<Edge> = {}) {
  return {
    version: 1,
    kind: 'flowchart',
    nodes: [
      { id: 'a', label: 'A', x: 0, y: 0, w: 140, h: 70 },
      { id: 'b', label: 'B', x: 0, y: 300, w: 140, h: 70 },
      { id: 't', label: 'T', x: 360, y: 140, w: 180, h: 80 },
      { id: 'c', label: 'C', x: 700, y: 140, w: 140, h: 70 },
    ],
    edges: [
      { id: 'at', from: 'a', to: 't', ...at },
      { id: 'bt', from: 'b', to: 't', ...bt },
    ],
  };
}

async function open(doc: unknown, query = ''): Promise<boolean> {
  const loaded = await page.load(query);
  await evaluate(`${STORE}.load(${js(doc)})`);
  const drawn = await page.until(
    `(${SESSION}.getGeometry()?.edges.length ?? 0) === 2 && ${SESSION}.getGeometry().nodes.length === 4`
  );
  await evaluate(`${SESSION}.viewport.fit({ animate: false })`);
  await Bun.sleep(400);
  return loaded && drawn;
}

/** Where a canvas point is on the page. */
const client = (p: Point): Promise<Point> =>
  evaluate<Point>(`${SESSION}.viewport.toClient(${p.x}, ${p.y})`);

/** The drawn end of a line, on the page. */
const endOf = async (id: string, end: 'from' | 'to'): Promise<Point> =>
  client(
    await evaluate<Point>(`(() => {
      const p = ${SESSION}.getGeometry().edges.find(e => e.id === ${js(id)}).points;
      return ${end === 'from' ? 'p[0]' : 'p[p.length - 1]'};
    })()`)
  );

/** A node's box on the page. */
const boxOf = (id: string) =>
  evaluate<{ x: number; y: number; w: number; h: number }>(`(() => {
    const b = ${SESSION}.getGeometry().nodes.find(n => n.id === ${js(id)});
    const a = ${SESSION}.viewport.toClient(b.x, b.y);
    const z = ${SESSION}.viewport.toClient(b.x + b.w, b.y + b.h);
    return { x: a.x, y: a.y, w: z.x - a.x, h: z.y - a.y };
  })()`);

const edge = (id: string): Promise<Edge> =>
  evaluate<Edge>(`${STORE}.getState().doc.edges.find(e => e.id === ${js(id)})`);
const steps = (): Promise<number> =>
  evaluate<number>(`${STORE}.getState().history.undo.length`);

interface Held {
  ring: string | null;
  hint: string | null;
  moved: number;
}

/** Presses the `to` end of `bt`, moves to `to` in steps and reads what is
 *  shown there, held; then lets go. */
async function dragEnd(
  to: Point,
  modifiers = 0,
  picture?: string
): Promise<Held> {
  await page.select('bt');
  await Bun.sleep(150);
  const from = await endOf('bt', 'to');
  await browser.mouse('move', from);
  await browser.mouse('down', from, { clickCount: 1 });
  for (let i = 1; i <= 10; i++)
    await browser.mouse(
      'move',
      {
        x: from.x + ((to.x - from.x) * i) / 10,
        y: from.y + ((to.y - from.y) * i) / 10,
      },
      { modifiers }
    );
  await Bun.sleep(250);
  const held = await evaluate<Held>(`({
    ring: document.querySelector('.drawsmith-merge')?.getAttribute('data-drawsmith-merge') ?? null,
    hint: document.querySelector('.drawsmith-hint')?.textContent ?? null,
    moved: document.querySelectorAll('.drawsmith-connect-moved').length,
  })`);
  if (picture && PICTURES)
    writeFileSync(join(PICTURES, `${picture}.png`), await browser.screenshot());
  await browser.mouse('up', to, { clickCount: 1, modifiers });
  await Bun.sleep(400);
  return held;
}

const mac = await evaluate<boolean>(
  "navigator.platform.startsWith('Mac') || /Mac OS X/.test(navigator.userAgent)"
).catch(() => process.platform === 'darwin');
const MOD = mac ? META : CTRL;

/** `p` moved `d` page pixels to the left. */
const leftOf = (p: Point, d: number): Point => ({ x: p.x - d, y: p.y });

try {
  for (const mode of [
    { name: 'light', query: '' },
    { name: 'dark', query: '?theme=dark' },
  ]) {
    // On another arrow's end, at a stated place.
    const placed = docWith({ toPort: 'left', toAt: 0.3 });
    check(`the page loads (${mode.name})`, await open(placed, mode.query));
    const target = await endOf('at', 'to');
    const held = await dragEnd(leftOf(target, 5), 0, `merge-${mode.name}`);
    const bt = await edge('bt');
    check(
      `an end dropped on another arrow's end shows the ring and its words, and takes its side and place (${mode.name})`,
      held.ring !== null &&
        (held.hint ?? '').startsWith('Merges with 1 line') ===
          (held.ring === 'merges') &&
        bt.toPort === 'left' &&
        bt.toAt === 0.3,
      JSON.stringify({ held, bt })
    );
    check(
      `that drop is one undo step, and undo and redo hold (${mode.name})`,
      (await steps()) === 1 &&
        (await evaluate<boolean>(
          `(${STORE}.undo(), ${STORE}.getState().doc.edges.find(e => e.id === 'bt').toPort === undefined)`
        )) &&
        (await evaluate<boolean>(
          `(${STORE}.redo(), ${STORE}.getState().doc.edges.find(e => e.id === 'bt').toAt === 0.3)`
        ))
    );
  }

  // On an automatic end: both go to the middle of the side, previewed.
  check('the page loads (automatic)', await open(docWith({})));
  {
    const target = await endOf('at', 'to');
    const t = await boxOf('t');
    const onLeft = Math.abs(target.x - t.x) < 2;
    const to = onLeft ? leftOf(target, 4) : { x: target.x, y: target.y - 4 };
    const held = await dragEnd(to, 0, 'automatic');
    const [at, bt] = [await edge('at'), await edge('bt')];
    check(
      'a drop on an automatic end previews the line it moves and puts both at the middle of the side',
      held.ring !== null &&
        held.moved > 0 &&
        at.toAt === 0.5 &&
        bt.toAt === 0.5 &&
        at.toPort === bt.toPort &&
        (await steps()) === 1,
      JSON.stringify({ held, at, bt })
    );
  }

  // Lines that differ share the point, and say why.
  check(
    'the page loads (unlike)',
    await open(docWith({ toPort: 'left', toAt: 0.3 }, { dash: true }))
  );
  {
    const held = await dragEnd(leftOf(await endOf('at', 'to'), 5));
    const bt = await edge('bt');
    check(
      'a dashed line dropped on a solid one shows an open ring, says the dash differs, and lands on the point',
      held.ring === 'apart' &&
        (held.hint ?? '').includes('the dash differs') &&
        bt.toAt === 0.3,
      JSON.stringify({ held, bt })
    );
  }

  // With Cmd or Ctrl held: no point is taken.
  check(
    'the page loads (modifier)',
    await open(docWith({ toPort: 'left', toAt: 0.3 }))
  );
  {
    // Near enough to take the point without it, a little below.
    const near = leftOf(await endOf('at', 'to'), 3);
    const held = await dragEnd({ x: near.x, y: near.y + 6 }, MOD);
    const bt = await edge('bt');
    check(
      'with Cmd or Ctrl held there is no ring, and the end slides as today',
      held.ring === null && bt.toPort === 'left' && bt.toAt !== 0.3,
      JSON.stringify({ held, bt })
    );
  }

  // A node's body, a side's middle and a connection point, as before.
  check(
    'the page loads (body)',
    await open(docWith({ toPort: 'left', toAt: 0.3 }))
  );
  {
    const c = await boxOf('c');
    const held = await dragEnd({ x: c.x + c.w / 2, y: c.y + c.h / 2 });
    const bt = await edge('bt');
    check(
      "a drop on a node's body moves the end there with no side",
      held.ring === null && bt.to === 'c' && bt.toPort === undefined,
      JSON.stringify({ held, bt })
    );
  }
  check(
    'the page loads (side middle)',
    await open(docWith({ toPort: 'left', toAt: 0.3 }, { toPort: 'bottom' }))
  );
  {
    const t = await boxOf('t');
    const held = await dragEnd({ x: t.x + t.w / 2, y: t.y + t.h });
    const bt = await edge('bt');
    check(
      "a drop on its side's middle mark keeps the side and gives the place back",
      held.ring === null && bt.toPort === 'bottom' && bt.toAt === undefined,
      JSON.stringify({ held, bt })
    );
  }
  check(
    'the page loads (connection point)',
    await open(docWith({ toPort: 'left', toAt: 0.3 }))
  );
  {
    const c = await boxOf('c');
    // C's top connection point, 20 screen pixels above its outline.
    const held = await dragEnd({ x: c.x + c.w / 2, y: c.y - 20 });
    const bt = await edge('bt');
    check(
      'a drop on a connection point records its side and no place',
      held.ring === null &&
        bt.to === 'c' &&
        bt.toPort === 'top' &&
        bt.toAt === undefined,
      JSON.stringify({ held, bt })
    );
  }

  // The ready-made editor's controls: Merge lines from the bar, the
  // context menu and the palette, the inspector's line under each end,
  // and Separate, in English and Arabic.
  const tail = { toHead: 'none', fromHead: 'solid' } as const;
  for (const lang of [
    {
      name: 'en',
      query: '',
      merged: 'Merged with 1 line',
      apart: 'On one point with 1 line. Not merged: the dash differs.',
    },
    {
      name: 'ar',
      query: '?lang=ar',
      merged: 'مدموج مع خط واحد',
      apart: 'على نقطة واحدة مع خط واحد. غير مدموج: نمط التقطيع مختلف.',
    },
  ]) {
    const apart = docWith(
      { ...tail, toPort: 'left', toAt: 0.3 },
      { ...tail, toPort: 'top' }
    );
    // From the selection bar.
    // The bar floats by the selection when the page asks for it.
    check(
      `the page loads (bar, ${lang.name})`,
      await open(apart, lang.query ? `${lang.query}&bar` : '?bar')
    );
    await page.select('at', 'bt');
    await page.need(
      "!!document.querySelector('[data-command=mergeEnds]')",
      3000
    );
    await page.click(await page.centreOf('[data-command=mergeEnds]'));
    await Bun.sleep(300);
    check(
      `Merge lines in the selection bar puts the second line on the first one's point (${lang.name})`,
      (await edge('bt')).toAt === 0.3 && (await steps()) === 1,
      JSON.stringify(await edge('bt'))
    );
    // The inspector says so under the end, and Separate takes it off.
    await page.select('bt');
    await Bun.sleep(200);
    const said = await evaluate<string>(
      "document.querySelector('[data-field=toMerge]')?.textContent ?? ''"
    );
    check(
      `the inspector says the end is merged (${lang.name})`,
      said.includes(lang.merged),
      said
    );
    await page.need(
      "!!document.querySelector('[data-field=toMerge] [data-command=separateEnds]')",
      3000
    );
    await page.click(
      await page.centreOf('[data-field=toMerge] [data-command=separateEnds]')
    );
    await Bun.sleep(300);
    const separated = await edge('bt');
    check(
      `Separate in the inspector gives the end its place back and keeps its side (${lang.name})`,
      separated.toPort === 'left' && separated.toAt === undefined,
      JSON.stringify(separated)
    );

    // From the context menu, by its key.
    check(`the page loads (menu, ${lang.name})`, await open(apart, lang.query));
    await page.select('at', 'bt');
    await evaluate(`${SESSION}.focus()`);
    await press(browser, KEYS.F10, SHIFT);
    const opened = await page.until(
      "!!document.querySelector('[data-slot=context-menu-content] [data-command=mergeEnds]')",
      3000
    );
    await page.click(
      await page.centreOf(
        '[data-slot=context-menu-content] [data-command=mergeEnds]'
      )
    );
    await Bun.sleep(300);
    check(
      `Merge lines in the context menu merges them (${lang.name})`,
      opened && (await edge('bt')).toAt === 0.3,
      JSON.stringify(await edge('bt'))
    );

    // From the palette, with the keyboard only.
    check(
      `the page loads (palette, ${lang.name})`,
      await open(apart, lang.query)
    );
    await page.select('at', 'bt');
    await evaluate(`${SESSION}.focus()`);
    await press(browser, KEYS.K, MOD);
    await page.need("!!document.querySelector('[data-slot=command-input]')");
    const label = await evaluate<string>(
      `(() => { const i = document.querySelector('[data-slot=command-item][data-id="command:mergeEnds"]'); return i ? i.textContent.replace(i.querySelector('[data-slot=command-shortcut]')?.textContent ?? '', '') : ''; })()`
    );
    await browser.insertText(label);
    await Bun.sleep(150);
    await press(browser, KEYS.Enter);
    await Bun.sleep(300);
    check(
      `Merge lines from the palette by its words and Enter merges them (${lang.name})`,
      label !== '' && (await edge('bt')).toAt === 0.3,
      JSON.stringify({ label, bt: await edge('bt') })
    );

    // Lines on one point that do not merge are said so, with the reason.
    check(
      `the page loads (unlike, ${lang.name})`,
      await open(
        docWith(
          { ...tail, toPort: 'left', toAt: 0.3 },
          { ...tail, toPort: 'left', toAt: 0.3, dash: true }
        ),
        lang.query
      )
    );
    await page.select('bt');
    await Bun.sleep(200);
    const unlike = await evaluate<string>(
      "document.querySelector('[data-field=toMerge]')?.textContent ?? ''"
    );
    check(
      `the inspector says an end on one point that does not merge, and why (${lang.name})`,
      unlike.includes(lang.apart),
      unlike
    );
  }

  check(
    'no console errors or warnings',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );
} catch (error) {
  checks.fail();
  console.log(`FAIL the check stopped: ${String(error)}`);
} finally {
  stopWatchdog();
  await browser.close();
  server.stop();
}

console.log(`\n${checks.summary()}`);
process.exit(checks.failures() > 0 ? 1 : 0);
