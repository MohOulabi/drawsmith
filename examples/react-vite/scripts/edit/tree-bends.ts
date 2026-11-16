// A bend set by hand in an org chart stays.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/tree-bends.ts                  (from examples/react-vite)
//   bun scripts/edit/tree-bends.ts --engine webkit

import type { DiagramDoc, Point } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/* An org chart with no places: the tree layout draws it, a head over
   three reports, each report's line dropping from one shared stem. */
const ORG: DiagramDoc = {
  version: 1,
  kind: 'org',
  nodes: [
    { id: 'head', label: 'Head of design' },
    { id: 'brand', label: 'Brand' },
    { id: 'product', label: 'Product design' },
    { id: 'research', label: 'Research' },
  ],
  edges: [
    { id: 'to-brand', from: 'head', to: 'brand' },
    { id: 'to-product', from: 'head', to: 'product' },
    { id: 'to-research', from: 'head', to: 'research' },
  ],
};

/** A bend set by hand in an org chart stays through moving the child and
 *  the parent. */
export async function run(page: EditPage): Promise<void> {
  const {
    errors,
    evaluate,
    settle,
    need,
    shot,
    ED,
    STORE,
    doc,
    geometry,
    toScreen,
    centerOf,
    drag,
    EXACT,
    check,
  } = page;

  console.log('\nbends in an org chart');
  {
    const errorsBefore = errors.length;
    await evaluate(`${STORE()}.load(${JSON.stringify(ORG)})`);
    await need(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.edges.length === 3`
    );
    await evaluate(`${ED()}.viewport.set({ x: 360, y: 220, zoom: 1 })`);
    await settle();
    const LINE = 'to-research';
    const waypoints = async (): Promise<Point[] | null> =>
      (JSON.parse(await doc()) as DiagramDoc).edges.find(e => e.id === LINE)
        ?.waypoints ?? null;
    const route = async (): Promise<Point[]> =>
      (await geometry()).edges.find(e => e.id === LINE)?.points ?? [];
    const through = (points: Point[], bends: Point[]) =>
      bends.every(b =>
        points.some(p => Math.abs(p.x - b.x) < 0.5 && Math.abs(p.y - b.y) < 0.5)
      );
    await shot('tree-bends-1-before');

    // Bend the line: the corner over the child slid along the stem, so
    // the line drops into the child further right.
    await evaluate(`${STORE()}.select([${JSON.stringify(LINE)}])`);
    await settle();
    type Bend = { index: number; middle: boolean; x: number; y: number };
    const handles = await evaluate<Bend[]>(
      `JSON.parse(JSON.stringify(${ED()}.getOverlay().bends))`
    );
    let pick: Bend | undefined;
    for (const h of handles) if (!h.middle && (!pick || h.x > pick.x)) pick = h;
    check(
      'a line of an org chart offers bend handles',
      handles.length > 0 && !!pick,
      `${handles.length} handles`
    );
    if (!pick) return;
    const to = { x: pick.x + 50, y: pick.y };
    await drag(await toScreen(pick), await toScreen(to), 10, {
      modifiers: EXACT,
    });
    await settle();
    const set = await waypoints();
    // The bend dragged is drawn where it was dropped. (The corner the
    // line leaves the parent by follows that end's place along the side,
    // spread from the other lines' ends there, as in any diagram.)
    const dropped = set?.reduce((a, b) =>
      Math.hypot(b.x - to.x, b.y - to.y) < Math.hypot(a.x - to.x, a.y - to.y)
        ? b
        : a
    );
    check(
      'the drag writes the bends, and the line is drawn through the one dragged',
      !!set &&
        !!dropped &&
        Math.hypot(dropped.x - to.x, dropped.y - to.y) < 1 &&
        through(await route(), [dropped]),
      JSON.stringify(set)
    );
    // The bent line no longer rides the shared stem: none of its stretches
    // lies along another line's.
    const g = await geometry();
    const own = g.edges.find(e => e.id === LINE)?.points ?? [];
    const stem = g.edges
      .filter(e => e.id !== LINE)
      .flatMap(e => e.points.slice(0, 2));
    check(
      'the bent line leaves the shared stem',
      !own.slice(0, 2).some(p => stem.some(q => q.x === p.x && q.y === p.y)),
      JSON.stringify(own.slice(0, 2))
    );
    await shot('tree-bends-2-bent');
    if (!set || !dropped) return;

    // Move the child, then the parent: the bend stays where it was put.
    await evaluate(`${STORE()}.select([])`);
    await settle();
    for (const [id, by, name] of [
      ['research', { x: 40, y: 30 }, 'child'],
      ['head', { x: -30, y: -20 }, 'parent'],
    ] as const) {
      const from = await centerOf(id);
      await drag(from, { x: from.x + by.x, y: from.y + by.y }, 10, {
        modifiers: EXACT,
      });
      await settle();
      const now = await waypoints();
      check(
        `moving the ${name} keeps the bend where it was put`,
        JSON.stringify(now) === JSON.stringify(set) &&
          through(await route(), [dropped]),
        JSON.stringify(now)
      );
      await shot(`tree-bends-${name === 'child' ? 3 : 4}-${name}-moved`);
    }
    // The other lines are still drawn as the tree draws them.
    const others = (await geometry()).edges.filter(e => e.id !== LINE);
    check(
      'the lines with no bends are still drawn',
      others.length === 2 && others.every(e => e.points.length >= 2)
    );
    check(
      'nothing was logged while bending in an org chart',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 3).join(' | ')
    );
  }
}

if (import.meta.main) await runAlone(run);
