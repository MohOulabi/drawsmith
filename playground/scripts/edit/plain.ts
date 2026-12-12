// An editor with no framework: plain.html draws its overlay with
// drawOverlays and, with `?points=arrow`, each connection point as an
// arrow of its own. The session still places it, finds the press on it
// and draws the line.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/plain.ts                    (from playground)

import type { DiagramDoc } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** The page with no framework, its connection points replaced. */
export async function run(page: EditPage): Promise<void> {
  const { browser, evaluate, settle, ready, ED, doc, mouse, drag } = page;
  const { toScreen, centerOf, ORIGIN, check, shotBoth, until } = page;

  console.log('\nan editor with no framework');

  await browser.goto(`${ORIGIN}/plain.html?points=arrow`);
  check('the editor with no framework is drawn', await ready());
  await settle();

  check(
    'its overlay is drawn by drawOverlays, as the canvas draws one',
    await evaluate<boolean>(
      `!!document.querySelector('#editor g.drawsmith-overlay[pointer-events="none"]')`
    )
  );

  const g = await evaluate<{ id: string; x: number; y: number }[]>(
    `${ED()}.getGeometry().nodes.map(n => ({ id: n.id, x: n.x, y: n.y }))`
  );
  const a = g.find(n => n.id === 'W') ?? g[0];
  const b = g
    .filter(n => n !== a && n.x > (a?.x ?? 0))
    .sort(
      (p, q) => Math.abs(p.y - (a?.y ?? 0)) - Math.abs(q.y - (a?.y ?? 0))
    )[0];
  if (!a || !b) throw new Error('the sample has no two nodes side by side');

  await mouse('mouseMoved', await centerOf(a.id));
  await settle();
  type Port = { id: string; port: string; x: number; y: number };
  const ports = await evaluate<Port[]>(
    `JSON.parse(JSON.stringify(${ED()}.getOverlay().connect?.ports ?? []))`
  );
  check(
    'each connection point is the page’s arrow, in a group the library placed',
    ports.length > 0 &&
      (await evaluate<number>(
        `document.querySelectorAll('.drawsmith-connect-point').length`
      )) === 0 &&
      (await evaluate<number>(
        `document.querySelectorAll('g[data-drawsmith-overlay="connectPoints"] > path.arrow-point').length`
      )) === ports.length,
    `${ports.length} points`
  );

  const right = ports.find(p => p.id === a.id && p.port === 'right');
  if (!right) throw new Error('no point on the right side');
  const at = await toScreen({ x: right.x, y: right.y });
  const middle = await evaluate<{ x: number; y: number } | null>(
    `(() => { const p = [...document.querySelectorAll('.arrow-point')].map(p => p.getBoundingClientRect()).map(r => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 })).sort((p, q) => Math.hypot(p.x - ${at.x}, p.y - ${at.y}) - Math.hypot(q.x - ${at.x}, q.y - ${at.y}))[0]; return p ?? null; })()`
  );
  const off = middle ? Math.hypot(middle.x - at.x, middle.y - at.y) : -1;
  check(
    'the arrow stands where the session has its point',
    off >= 0 && off < 2,
    `${off.toFixed(2)} px off`
  );

  await mouse('mouseMoved', at);
  await settle();
  check(
    'the arrow under the pointer is in a group marked hovered',
    await until(
      `!!document.querySelector('g[data-drawsmith-overlay="connectPoints"][data-drawsmith-state~="hovered"] > .arrow-point')`
    )
  );
  await shotBoth('plain-arrow-hovered');

  const before = (JSON.parse(await doc()) as DiagramDoc).edges;
  await drag(at, await centerOf(b.id), 12);
  await settle();
  const added = (JSON.parse(await doc()) as DiagramDoc).edges.filter(
    e => !before.some(f => f.id === e.id)
  );
  check(
    'a drag from the page’s arrow draws a line from that point',
    added.length === 1 &&
      added[0]?.from === a.id &&
      added[0]?.to === b.id &&
      added[0]?.fromPort === 'right',
    JSON.stringify(added)
  );

  // Given no size by its page, the editor is as a canvas given none is: as
  // wide as its box and 480 pixels tall, and any size the page gives wins.
  await browser.goto(`${ORIGIN}/plain.html?bare`);
  check('the editor given no size is drawn', await ready());
  await settle();
  const sizes = await evaluate<{ bare: number[]; floor: number; set: number }>(
    `(() => {
      const svg = document.querySelector('#editor');
      const box = () => { const r = svg.getBoundingClientRect(); return [r.width, r.height]; };
      const bare = box();
      const sheet = document.head.appendChild(document.createElement('style'));
      sheet.textContent = '#editor { min-height: 600px }';
      const floor = box()[1];
      sheet.textContent = '#editor { height: 200px }';
      const set = box()[1];
      sheet.remove();
      return { bare, floor, set };
    })()`
  );
  const width = await evaluate<number>('document.body.clientWidth');
  check(
    'the editor given no size is as wide as its box and 480 pixels tall, a canvas’s size',
    sizes.bare[0] === width && sizes.bare[1] === 480,
    `${sizes.bare.join(' by ')} in ${width}`
  );
  check(
    'a larger min-height and a smaller height from the page’s style sheet win over it',
    sizes.floor === 600 && sizes.set === 200,
    `${sizes.floor}, ${sizes.set}`
  );

  // The parts after this one start on the editing page.
  await browser.goto(`${ORIGIN}/edit.html`);
  check('the editing page is drawn again', await ready());
  await settle();
}

if (import.meta.main) await runAlone(run);
