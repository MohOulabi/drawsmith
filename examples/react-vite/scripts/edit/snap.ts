// Snapping while moving.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/snap.ts                  (from examples/react-vite)
//   bun scripts/edit/snap.ts --engine webkit

import type { DiagramDoc } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** Snapping while moving. */
export async function run(page: EditPage): Promise<void> {
  const {
    evaluate,
    settle,
    ED,
    doc,
    geometry,
    centerOf,
    mouse,
    drag,
    shotBoth,
    key,
    EXACT,
    check,
  } = page;

  // Snapping while moving.
  console.log('\nsnapping');
  {
    const g = await geometry();
    const a = g.nodes.find(n => n.id === 'ORD');
    if (!a) throw new Error('no ORD');
    // A neighbour well above or below, so the drag is a real one.
    const b = g.nodes
      .filter(n => n.id !== a.id && Math.abs(n.y - a.y) > 40)
      .sort((p, q) => Math.abs(p.y - a.y) - Math.abs(q.y - a.y))[0];
    if (!b) throw new Error('no neighbour');
    const zoom = await evaluate<number>(`${ED()}.viewport.get().zoom`);
    // Three screen pixels short of lining up with its top.
    const dy = b.y - a.y + 3 / zoom;
    const from = await centerOf('ORD');
    const to = { x: from.x + 24, y: from.y + dy * zoom };
    const beforeSnap = await doc();
    const yOf = async () =>
      (JSON.parse(await doc()) as DiagramDoc).nodes.find(n => n.id === 'ORD')
        ?.y;
    await drag(from, to, 8, { hold: true });
    await settle();
    const snapped = await yOf();
    const guide = await evaluate<number>(
      "document.querySelectorAll('.drawsmith-guides path').length"
    );
    // The line it snapped to: the top of that neighbour, or another line
    // even nearer.
    const lines = await evaluate<{ at: number; boxes: string[] }[]>(
      `${ED()}.getOverlay().guides.filter(g => g.kind === 'align' && g.axis === 'y').map(g => ({ at: g.at, boxes: g.boxes.map(r => r.id) }))`
    );
    const ord = (await geometry()).nodes.find(n => n.id === 'ORD');
    const onLine =
      !!ord &&
      lines.some(l =>
        [ord.y, ord.y + ord.h / 2, ord.y + ord.h].some(
          v => Math.abs(v - l.at) <= 0.5
        )
      );
    check(
      'a dragged node snaps into line with a neighbour, and a guide is drawn',
      snapped !== a.y + Math.round(dy) && onLine && guide > 0,
      `y ${snapped} (asked ${a.y + Math.round(dy)}), on ${JSON.stringify(lines)}, ${guide} guides drawn`
    );
    await shotBoth('11-snap-guide');
    await key('Escape', 'Escape', 27);
    await mouse('mouseReleased', to);
    await settle();
    await drag(from, to, 8, { hold: true, modifiers: EXACT });
    await settle();
    const free = await yOf();
    const noGuide = await evaluate<number>(
      "document.querySelectorAll('.drawsmith-guides path').length"
    );
    check(
      'with Alt held it does not snap, and no guide is drawn',
      free === a.y + Math.round(dy) && noGuide === 0,
      `y ${free}, raw ${a.y + Math.round(dy)}, ${noGuide} guides`
    );
    await key('Escape', 'Escape', 27);
    await mouse('mouseReleased', to, EXACT);
    await settle();
    check(
      'and Escape leaves the document as it was',
      (await doc()) === beforeSnap
    );
  }
}

if (import.meta.main) await runAlone(run);
