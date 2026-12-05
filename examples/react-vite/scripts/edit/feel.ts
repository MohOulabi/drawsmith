// How the editor feels in the hand, set by the host: the page with
// `?feel=lucid` stands connection points 14 px out of a node, shown under
// the pointer only, and finds them within a 40 px area, where the default
// finds them within 16. A press 16 px past a point starts a line there
// and not under the default.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/feel.ts                     (from examples/react-vite)
//   bun scripts/edit/feel.ts --engine webkit

import type { DiagramDoc } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** A press past a connection point, on a page with and without a feel. */
export async function run(page: EditPage): Promise<void> {
  const { browser, evaluate, settle, ready, ED, doc, mouse, drag, key } = page;
  const { toScreen, centerOf, ORIGIN, check, shotBoth } = page;

  console.log('\nfeel');

  type Port = { id: string; port: string; x: number; y: number };
  const ports = () =>
    evaluate<Port[]>(
      `JSON.parse(JSON.stringify(${ED()}.getOverlay().connect?.ports ?? []))`
    );
  const edges = async () => (JSON.parse(await doc()) as DiagramDoc).edges;

  /** Hovers node `id`, then presses `past` screen pixels beyond its right
   *  point and drags to the middle of node `to`: the edges it added. */
  async function pressPast(id: string, to: string, past: number) {
    await mouse('mouseMoved', await centerOf(id));
    await settle();
    const right = (await ports()).find(p => p.id === id && p.port === 'right');
    if (!right) return { right: null, added: [] };
    const at = await toScreen({ x: right.x, y: right.y });
    const before = await edges();
    await drag({ x: at.x + past, y: at.y }, await centerOf(to), 12);
    await settle();
    const added = (await edges()).filter(e => !before.some(f => f.id === e.id));
    await key('Escape', 'Escape', 27);
    await settle();
    return { right, added };
  }

  /** Two nodes of the sample drawn side by side, the first on the left. */
  async function pair(): Promise<[string, string]> {
    const g = await evaluate<{ id: string; x: number; y: number }[]>(
      `${ED()}.getGeometry().nodes.map(n => ({ id: n.id, x: n.x, y: n.y }))`
    );
    const left = g.find(n => n.id === 'W') ?? g[0];
    const right = g
      .filter(n => n !== left && n.x > (left?.x ?? 0))
      .sort(
        (a, b) =>
          Math.abs(a.y - (left?.y ?? 0)) - Math.abs(b.y - (left?.y ?? 0))
      )[0];
    return [left?.id ?? '', right?.id ?? ''];
  }

  // The default: a point is found within 8 px of its middle.
  await browser.goto(`${ORIGIN}/edit.html`);
  check('the editor is drawn with the default feel', await ready());
  await settle();
  {
    const [a, b] = await pair();
    const { right, added } = await pressPast(a, b, 16);
    check(
      'with the default feel, a press 16 px past a connection point draws no line',
      right !== null && added.length === 0,
      JSON.stringify(added)
    );
  }

  // A host's feel: points 14 px out, found within 20 px of their middle.
  await browser.goto(`${ORIGIN}/edit.html?feel=lucid`);
  check('the editor is drawn with a feel of its own', await ready());
  await settle();
  {
    const [a, b] = await pair();
    const box = await evaluate<{ x: number; w: number }>(
      `(() => { const n = ${ED()}.getGeometry().nodes.find(n => n.id === ${JSON.stringify(a)}); return { x: n.x, w: n.w }; })()`
    );
    const zoom = await evaluate<number>(`${ED()}.viewport.get().zoom`);
    await mouse('mouseMoved', await centerOf(a));
    await settle();
    const right = (await ports()).find(p => p.id === a && p.port === 'right');
    check(
      'its connection points stand 14 px out of the node',
      right !== undefined &&
        Math.abs((right.x - (box.x + box.w)) * zoom - 14) < 0.5,
      right ? `${((right.x - (box.x + box.w)) * zoom).toFixed(2)} px` : 'none'
    );
    await shotBoth('feel-lucid-points');
    const { added } = await pressPast(a, b, 16);
    check(
      'and a press 16 px past one draws a line from that point',
      added.length === 1 &&
        added[0]?.from === a &&
        added[0]?.to === b &&
        added[0]?.fromPort === 'right',
      JSON.stringify(added)
    );
  }
}

if (import.meta.main) await runAlone(run);
