// A sequence diagram's lifelines sized and placed by hand: a tail dragged
// longer by the handle at its end and shorter until it stops at the last
// thing on its lifeline, a header made wider from one side and taller by
// its handles, a header dragged across and down with the others staying
// where they are, a header taken up above the top row with the region
// growing round it, each one undo step, a region with no handles of its
// own and its outline clear of a lifeline's, a locked lifeline that says
// so, no handles where the host turns resizing off and a click where it turns
// moving off, in a whole sequence document and in a sequence region
// beside a box.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/sequence-free.ts             (from playground)
//   bun scripts/edit/sequence-free.ts --engine webkit

import type { DiagramDoc, DiagramNode, Geometry, Point } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

const SEQ: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', label: 'Web app', shape: 'lifeline' },
    { id: 'b', label: 'API', shape: 'lifeline' },
    { id: 'c', label: 'Payments', shape: 'lifeline' },
    {
      id: 'bar',
      shape: 'rect',
      lifeline: 'b',
      messageRange: { from: 0, to: 1 },
    },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', variant: 'message', label: 'order' },
    { id: 'm1', from: 'b', to: 'c', variant: 'message', label: 'charge' },
    {
      id: 'm2',
      from: 'c',
      to: 'b',
      variant: 'message',
      label: 'Order placed',
    },
    { id: 'm3', from: 'c', to: 'a', variant: 'message', label: 'receipt' },
  ],
};

const CANVAS: DiagramDoc = {
  version: 1,
  groups: [{ id: 'seq', frame: false, layout: { name: 'sequence' } }],
  nodes: [
    { id: 'box', label: 'Box', x: -360, y: 0, w: 120, h: 60 },
    ...SEQ.nodes.map(n => ({ ...n, group: 'seq' })),
  ],
  edges: SEQ.edges,
};

/** Sizes tails and headers with the pointer and reads the document. */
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
    state,
    geometry,
    toScreen,
    drag,
    EXACT,
    check,
  } = page;

  const read = async () => JSON.parse(await doc()) as DiagramDoc;
  const node = async (id: string): Promise<DiagramNode | undefined> =>
    (await read()).nodes.find(n => n.id === id);
  const box = (g: Geometry, id: string) => g.nodes.find(n => n.id === id);
  const lineY = (g: Geometry, id: string): number =>
    g.edges.find(e => e.id === id)?.points[0]?.y ?? Number.NaN;
  const said = () => evaluate<string>(`${ED()}.getAnnouncement()`);
  const handle = (name: string) =>
    evaluate<Point | null>(
      `(() => { const h = ${ED()}.getOverlay().handles.find(h => h.handle === '${name}'); return h ? { x: h.x, y: h.y } : null; })()`
    );
  const steps = () =>
    evaluate<number>(`${STORE()}.getState().history.undo.length`);
  const load = async (d: DiagramDoc) => {
    await evaluate(`${STORE()}.setPolicy({})`);
    await evaluate(`${STORE()}.load(${JSON.stringify(d)})`);
    await need(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.edges.length >= 4`
    );
    await evaluate(`${ED()}.viewport.set({ x: 420, y: 60, zoom: 1 })`);
    await settle();
  };
  const select = async (id: string) => {
    await evaluate(`${STORE()}.select(['${id}'])`);
    await settle();
  };

  for (const [name, d] of [
    ['a sequence document', SEQ],
    ['a sequence region beside a box', CANVAS],
  ] as const) {
    console.log(`\nsizing lifelines by hand in ${name}`);
    const errorsBefore = errors.length;
    const tag = d === SEQ ? 'doc' : 'region';
    await load(d);

    // The tail dragged longer by the handle at its end.
    await select('b');
    let g = await geometry();
    const b0 = box(g, 'b');
    const tail = await handle('tail');
    check(
      'a selected lifeline shows a handle at the end of its tail',
      !!b0 &&
        !!tail &&
        Math.abs(tail.y - (b0.y + b0.h + (b0.stem ?? 0))) < 0.5 &&
        Math.abs(tail.x - (b0.x + b0.w / 2)) < 0.5,
      JSON.stringify({ tail, b0 })
    );
    if (!tail || !b0) continue;
    const was = b0.stem ?? 0;
    const undo0 = await steps();
    const from = await toScreen(tail);
    await drag(from, { x: from.x, y: from.y + 120 }, 12, {
      each: async i => {
        if (i === 8) await shot(`sequence-free-${tag}-1-tail-longer`);
      },
    });
    await need(
      `${ED()}.getGeometry()?.nodes.find(n => n.id === 'b')?.stem === ${STORE()}.getState().doc.nodes.find(n => n.id === 'b')?.stem`
    );
    const longer = (await node('b'))?.stem ?? 0;
    g = await geometry();
    check(
      "a drag of the tail's handle down makes the tail longer by as much",
      Math.abs(longer - (was + 120)) <= 1 &&
        Math.abs((box(g, 'b')?.stem ?? 0) - longer) < 0.5,
      `was ${was}, now ${longer}`
    );
    const step = await evaluate<{ command?: string; value?: unknown }>(
      `${STORE()}.getState().history.undo[0]?.name ?? {}`
    );
    check(
      "the drag is one undo step, a resize of the lifeline's tail, and is said",
      (await steps()) === undo0 + 1 &&
        step.command === 'resize' &&
        step.value === longer &&
        (await said()) === `The tail of API is ${longer} long.`,
      `${JSON.stringify(step)} ${await said()}`
    );
    check(
      'the lifeline keeps no place of its own and the others are untouched',
      (await node('b'))?.x === undefined &&
        (await node('a'))?.stem === undefined &&
        (await node('c'))?.stem === undefined
    );

    // Shorter, until it stops at the last thing on the lifeline.
    const at = await handle('tail');
    if (at) {
      const p = await toScreen(at);
      await drag(p, { x: p.x, y: p.y - 900 }, 14, { hold: true });
      const o = await evaluate<{
        hint: string | null;
        stop: boolean;
      }>(
        `(() => { const o = ${ED()}.getOverlay(); return { hint: o.hint?.text ?? null, stop: !!o.stop }; })()`
      );
      await shot(`sequence-free-${tag}-2-tail-stops`);
      await page.mouse('mouseReleased', { x: p.x, y: p.y - 900 });
      await settle();
      check(
        'shortened past its last message, the tail stops there with a bar and words',
        o.stop && o.hint === 'Stops at Order placed',
        JSON.stringify(o)
      );
      await need(
        `${ED()}.getGeometry()?.nodes.find(n => n.id === 'b')?.stem === ${STORE()}.getState().doc.nodes.find(n => n.id === 'b')?.stem`
      );
      g = await geometry();
      const bb = box(g, 'b');
      const end = bb ? bb.y + bb.h + (bb.stem ?? 0) : Number.NaN;
      check(
        'the tail ends at the last thing on its lifeline, not above it',
        end >= lineY(g, 'm2') && end < lineY(g, 'm2') + 2,
        `end ${end}, last message ${lineY(g, 'm2')}`
      );
    }
    await evaluate(`${STORE()}.undo()`);
    await evaluate(`${STORE()}.undo()`);
    await settle();
    check(
      'two undos give the tail back to the layout',
      (await node('b'))?.stem === undefined
    );

    // The header made wider and taller by its handles.
    await select('c');
    g = await geometry();
    const c0 = box(g, 'c');
    const e = await handle('e');
    const top = await handle('n');
    check(
      "a lifeline's header has side and bottom handles and none on its top",
      !!e && top === null
    );
    if (e && c0) {
      const p = await toScreen(e);
      await drag(p, { x: p.x + 30, y: p.y }, 10, { modifiers: EXACT });
      const s = await handle('s');
      if (s) {
        const q = await toScreen(s);
        await drag(q, { x: q.x, y: q.y + 24 }, 10, { modifiers: EXACT });
      }
      await need(
        `${ED()}.getGeometry()?.nodes.find(n => n.id === 'c')?.h === ${STORE()}.getState().doc.nodes.find(n => n.id === 'c')?.h`
      );
      await shot(`sequence-free-${tag}-3-header`);
      const c1 = await node('c');
      g = await geometry();
      const drawn = box(g, 'c');
      check(
        'the header grows from the side dragged and keeps no place of its own',
        Math.abs((c1?.w ?? 0) - (c0.w + 30)) <= 1 &&
          Math.abs((c1?.h ?? 0) - (c0.h + 24)) <= 1 &&
          !!drawn &&
          Math.abs(drawn.x - c0.x) <= 1 &&
          c1?.x === undefined &&
          c1?.y === undefined,
        JSON.stringify({ c1, drawn, c0 })
      );
      check(
        'its tail hangs from the new bottom',
        !!drawn && Math.abs(drawn.y + drawn.h - (c0.y + c0.h + 24)) <= 1,
        JSON.stringify(drawn)
      );
      check(
        'a header resized by its handles is said as resized, by its name',
        (await said()) === 'Resized Payments',
        await said()
      );
      await evaluate(`${STORE()}.undo()`);
      await evaluate(`${STORE()}.undo()`);
      await settle();
      check(
        'each handle drag is one undo step',
        (await node('c'))?.w === undefined
      );
    }

    // A header dragged across and down: it follows the pointer, and the
    // others stay where they are drawn.
    await select('c');
    g = await geometry();
    const h0 = box(g, 'c');
    const others0 = ['a', 'b'].map(id => box(g, id));
    const box0 = box(g, 'box');
    if (h0) {
      const undo1 = await steps();
      const from = await toScreen({ x: h0.x + h0.w / 2, y: h0.y + h0.h / 2 });
      let mid: Geometry | null = null;
      await drag(from, { x: from.x + 120, y: from.y + 80 }, 12, {
        modifiers: EXACT,
        each: async i => {
          if (i === 6) mid = await geometry();
        },
      });
      await need(
        `${STORE()}.getState().doc.nodes.find(n => n.id === 'c')?.room !== undefined`
      );
      await settle();
      await shot(`sequence-free-${tag}-4-header-dragged`);
      g = await geometry();
      const h1 = box(g, 'c');
      const midBox = mid ? box(mid, 'c') : undefined;
      check(
        'the lifeline is drawn under the pointer while it is dragged',
        !!midBox && Math.abs(midBox.x - (h0.x + 60)) <= 2,
        JSON.stringify(midBox)
      );
      const stopped = (await said()).startsWith('Stops at');
      check(
        'dragged by 120 across and 80 down, its header lands there, or above its first message',
        !!h1 &&
          Math.abs(h1.x - (h0.x + 120)) <= 1 &&
          (Math.abs(h1.y - (h0.y + 80)) <= 1 ||
            (stopped && h1.y > h0.y && h1.y < h0.y + 80)),
        `${JSON.stringify({ h0, h1 })} ${await said()}`
      );
      check(
        'its neighbours and the shapes beside the diagram did not move',
        ['a', 'b'].every((id, i) => {
          const now = box(g, id);
          const was = others0[i];
          return !!now && !!was && now.x === was.x && now.y === was.y;
        }) &&
          (box0 === undefined ||
            (box(g, 'box')?.x === box0.x && box(g, 'box')?.y === box0.y)),
        JSON.stringify({ others0, now: ['a', 'b'].map(id => box(g, id)) })
      );
      check(
        'the drag is one undo step, and one undo puts it back',
        (await steps()) === undo1 + 1,
        String(await steps())
      );
      await evaluate(`${STORE()}.undo()`);
      await need(
        `${STORE()}.getState().doc.nodes.find(n => n.id === 'c')?.room === undefined`
      );
      await settle();
      const back = box(await geometry(), 'c');
      check(
        'after the undo the header is where it was',
        !!back && back.x === h0.x && back.y === h0.y,
        JSON.stringify(back)
      );

      // With moving off, the press is a click.
      await evaluate(`${STORE()}.setPolicy({ abilities: { move: false } })`);
      await evaluate(`${STORE()}.select([])`);
      await settle();
      const undo2 = await steps();
      await drag(from, { x: from.x + 120, y: from.y + 80 }, 8);
      await settle();
      check(
        'with moving off, a drag on a header changes nothing and selects it',
        (await steps()) === undo2 &&
          (await node('c'))?.room === undefined &&
          JSON.stringify((await state()).selection) === '["c"]',
        JSON.stringify((await state()).selection)
      );
      await evaluate(`${STORE()}.setPolicy({})`);
    }

    // A header taken up above the top row: no wall at the region's top.
    // Read from what is drawn: the header's box on screen, the region's
    // dashed outline, and the other headers, which stay.
    {
      await load(d);
      await select('b');
      const drawn = (sel: string) =>
        evaluate<{ x: number; y: number; w: number; h: number } | null>(
          `(() => { const e = document.querySelector('.edit-canvas ${sel}'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`
        );
      const head = (id: string) =>
        drawn(`[data-drawsmith-part=node][data-drawsmith-id="${id}"]`);
      const outline = () => drawn('.drawsmith-region > rect');
      const top0 = await outline();
      const b0 = await head('b');
      const a0 = await head('a');
      const c0 = await head('c');
      const steps0 = await steps();
      if (b0 && top0) {
        const from = { x: b0.x + b0.w / 2, y: b0.y + b0.h / 2 };
        await drag(from, { x: from.x, y: from.y - 90 }, 12, {
          modifiers: EXACT,
          each: async i => {
            if (i === 10) await shot(`sequence-free-${tag}-5-header-up`);
          },
        });
        await need(
          `(${STORE()}.getState().doc.nodes.find(n => n.id === 'b')?.drop ?? 0) < 0`
        );
        await settle();
        await shot(`sequence-free-${tag}-6-header-above`);
        const b1 = await head('b');
        const top1 = await outline();
        check(
          "a header dragged up goes above the region's old top, where the pointer took it",
          !!b1 && b1.y < top0.y && Math.abs(b1.y - (b0.y - 90)) <= 2,
          JSON.stringify({ b0, b1, top0 })
        );
        check(
          "the region's drawn outline grew upward to hold it",
          !!top1 && !!b1 && top1.y < b1.y && top1.y < top0.y - 80,
          JSON.stringify({ top0, top1 })
        );
        const a1 = await head('a');
        const c1 = await head('c');
        check(
          'the other headers are drawn where they were',
          !!a0 &&
            !!a1 &&
            !!c0 &&
            !!c1 &&
            Math.abs(a1.x - a0.x) < 0.5 &&
            Math.abs(a1.y - a0.y) < 0.5 &&
            Math.abs(c1.x - c0.x) < 0.5 &&
            Math.abs(c1.y - c0.y) < 0.5,
          JSON.stringify({ a0, a1, c0, c1 })
        );
        check(
          'taking a header up is one undo step',
          (await steps()) === steps0 + 1,
          String(await steps())
        );
        await evaluate(`${STORE()}.undo()`);
        await need(
          `${STORE()}.getState().doc.nodes.find(n => n.id === 'b')?.drop === undefined`
        );
      } else check('the header and the region are drawn', false);
    }

    // The region's box is fitted round what it holds and has no handles:
    // a selected lifeline's handles stand inside its outline, never on it.
    if (d === CANVAS) {
      await load(d);
      await evaluate(`${STORE()}.select(['seq'])`);
      await settle();
      const own = await evaluate<number>(
        "document.querySelectorAll('.edit-canvas .drawsmith-handle').length"
      );
      check(
        'a selected region draws no resize handles',
        own === 0,
        String(own)
      );
      await select('a');
      await shot('sequence-free-region-7-handles-inside');
      const clear = await evaluate<{ ok: boolean; why: string }>(`(() => {
        const box = document.querySelector('.edit-canvas .drawsmith-region > rect')?.getBoundingClientRect();
        const hs = [...document.querySelectorAll('.edit-canvas .drawsmith-handle')].map(h => h.getBoundingClientRect());
        if (!box || hs.length === 0) return { ok: false, why: 'no outline or no handles' };
        const ok = hs.every(h => h.left > box.left + 1 && h.top > box.top + 1 && h.right < box.right - 1 && h.bottom < box.bottom - 1);
        return { ok, why: JSON.stringify({ box, hs }) };
      })()`);
      check(
        "a lifeline's handles are drawn inside the region's outline, clear of it",
        clear.ok,
        clear.why
      );
    }

    // A locked lifeline says so and changes nothing.
    await load({
      ...d,
      nodes: d.nodes.map(n => (n.id === 'a' ? { ...n, locked: true } : n)),
    });
    await select('a');
    const locked = await handle('tail');
    if (locked) {
      const p = await toScreen(locked);
      const before = await steps();
      await drag(p, { x: p.x, y: p.y + 80 }, 8);
      check(
        'a locked lifeline keeps its tail and says why',
        (await node('a'))?.stem === undefined &&
          (await steps()) === before &&
          (await said()) === 'Locked, so the sequence diagram did not change.',
        await said()
      );
    } else check('a locked lifeline still shows its tail handle', false);

    // No handles where the host turns resizing off.
    await evaluate(`${STORE()}.setPolicy({ abilities: { resize: false } })`);
    await select('b');
    check(
      'with resizing off a lifeline shows no handles',
      (await evaluate<number>(`${ED()}.getOverlay().handles.length`)) === 0
    );
    await evaluate(`${STORE()}.setPolicy({})`);
    check('no store gesture is left open', !(await state()).gesture);

    check(
      `nothing was logged while sizing lifelines in ${name}`,
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 3).join(' | ')
    );
  }
}

if (import.meta.main) await runAlone(run);
