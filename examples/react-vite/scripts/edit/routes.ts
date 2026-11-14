// Routes stay where they are: an edit changes only the routes it has to, and undo gives the picture back.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/routes.ts                  (from examples/react-vite)
//   bun scripts/edit/routes.ts --engine webkit

import { ALT, CTRL, SHIFT } from '@drawsmith/checks/browser';
import type { DiagramDoc, Geometry, Point, Rect } from '@drawsmith/core';
import { edgesThroughNodes } from '../../../../packages/core/src/routing/test-checks.ts';
import { type EditPage, runAlone } from './page.ts';

/** Routes stay where they are: an edit changes only the routes it has to, and undo gives the picture back. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    evaluate,
    settle,
    shot,
    ED,
    STORE,
    doc,
    geometry,
    ready,
    toScreen,
    centerOf,
    mouse,
    drag,
    key,
    lineEnd,
    EXACT,
    ORIGIN,
    check,
  } = page;

  // Routes stay where they are. An edit changes only the routes it has
  // to: those of edges attached to what moved, was resized or was
  // reconnected, new edges, and edges whose old route would now run
  // through or too close to a box that moved, grew or appeared. Every
  // other edge keeps its points and its label's place, and undo gives back
  // the picture from before point for point.
  console.log('\nroutes stay where they are');
  {
    await browser.goto(`${ORIGIN}/edit.html`);
    check('the architecture sample is drawn to keep routes', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    await settle();
    await Bun.sleep(300);
    type EdgeAt = Geometry['edges'][number];
    type Pic = { geometry: Geometry; doc: DiagramDoc };
    /** The router's clearance round a box. */
    const CLEAR = 12;
    const MODK = (await evaluate<boolean>(
      '/Mac|iPhone|iPad/.test(navigator.platform)'
    ))
      ? 4
      : CTRL;
    const now = async (): Promise<Pic> => {
      await settle();
      return {
        geometry: await geometry(),
        doc: JSON.parse(await doc()) as DiagramDoc,
      };
    };
    const drawnAs = (p: EdgeAt | undefined): string =>
      p ? JSON.stringify([p.points, p.label ?? null]) : '';
    const sameRect = (a?: Rect, b?: Rect) =>
      !!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
    /** Edges drawn in `b` whose points or label differ from `a`'s. */
    const changedIn = (a: Pic, b: Pic): string[] =>
      b.geometry.edges
        .filter(
          p => drawnAs(p) !== drawnAs(a.geometry.edges.find(q => q.id === p.id))
        )
        .map(p => p.id);
    /** Whether a polyline comes closer than `by` to a box. */
    const near = (pts: Point[], r: Rect, by: number) =>
      pts.some((p, i) => {
        const q = pts[i + 1];
        if (!q) return false;
        return (
          Math.max(p.x, q.x) > r.x - by &&
          Math.min(p.x, q.x) < r.x + r.w + by &&
          Math.max(p.y, q.y) > r.y - by &&
          Math.min(p.y, q.y) < r.y + r.h + by
        );
      });
    /** The edges the rule lets change between `a` and `b`. */
    const allowedIn = (a: Pic, b: Pic, bent: string[] = []): Set<string> => {
      const out = new Set(bent);
      const boxA = (id: string) =>
        a.geometry.nodes.find(n => n.id === id) ??
        a.geometry.groups.find(g => g.id === id);
      const boxB = (id: string) =>
        b.geometry.nodes.find(n => n.id === id) ??
        b.geometry.groups.find(g => g.id === id);
      const grown = b.geometry.nodes.filter(n => !sameRect(n, boxA(n.id)));
      for (const p of b.geometry.edges) {
        const was = a.geometry.edges.find(q => q.id === p.id);
        const e = b.doc.edges.find(x => x.id === p.id);
        const o = a.doc.edges.find(x => x.id === p.id);
        if (!was || !e || !o) {
          out.add(p.id);
          continue;
        }
        const ends = [e.from, e.to];
        if (
          e.from !== o.from ||
          e.to !== o.to ||
          e.fromPort !== o.fromPort ||
          e.toPort !== o.toPort ||
          JSON.stringify(e.waypoints) !== JSON.stringify(o.waypoints) ||
          ends.some(id => !sameRect(boxA(id), boxB(id))) ||
          grown.some(
            n => !ends.includes(n.id) && near(was.points, n, CLEAR - 0.5)
          )
        )
          out.add(p.id);
      }
      return out;
    };
    /** How far the middle of an edge's label is from its line. */
    const offLine = (p: EdgeAt): number => {
      const l = p.label;
      if (!l) return 0;
      const c = { x: l.x + l.w / 2, y: l.y + l.h / 2 };
      let best = Number.POSITIVE_INFINITY;
      p.points.forEach((s, i) => {
        const t = p.points[i + 1];
        if (!t) return;
        const dx = t.x - s.x;
        const dy = t.y - s.y;
        const len = dx * dx + dy * dy;
        const k =
          len === 0
            ? 0
            : Math.max(
                0,
                Math.min(1, ((c.x - s.x) * dx + (c.y - s.y) * dy) / len)
              );
        best = Math.min(
          best,
          Math.hypot(c.x - (s.x + k * dx), c.y - (s.y + k * dy))
        );
      });
      return best;
    };
    const offLabels = (g: Geometry) =>
      g.edges
        .filter(p => offLine(p) > 1)
        .map(p => `${p.id} ${offLine(p).toFixed(1)} off`);
    /** Pairs of edges that run along the same stretch. */
    const shared = (g: Geometry): string[] => {
      const out: string[] = [];
      const segs = g.edges.flatMap(p =>
        p.points.slice(1).map((q, i) => ({
          id: p.id,
          a: p.points[i] as Point,
          b: q,
        }))
      );
      for (const s of segs)
        for (const t of segs) {
          if (s.id >= t.id) continue;
          // On one line, as rounding leaves it, the rule the router's
          // own checks hold.
          const h =
            s.a.y === s.b.y &&
            t.a.y === t.b.y &&
            Math.abs(s.a.y - t.a.y) <= 0.02;
          const v =
            s.a.x === s.b.x &&
            t.a.x === t.b.x &&
            Math.abs(s.a.x - t.a.x) <= 0.02;
          if (!h && !v) continue;
          const lo = (u: typeof s) =>
            h ? Math.min(u.a.x, u.b.x) : Math.min(u.a.y, u.b.y);
          const hi = (u: typeof s) =>
            h ? Math.max(u.a.x, u.b.x) : Math.max(u.a.y, u.b.y);
          if (Math.min(hi(s), hi(t)) - Math.max(lo(s), lo(t)) > 1)
            out.push(`${s.id}/${t.id}`);
        }
      return [...new Set(out)];
    };
    const sharedAtStart = shared((await now()).geometry);
    const offAtStart = new Set(
      offLabels((await now()).geometry).map(x => x.split(' ')[0])
    );
    /** Holds the rule for one step and prints its counts. */
    const holdRule = (step: string, a: Pic, b: Pic, bent: string[] = []) => {
      const changed = changedIn(a, b);
      const allowed = allowedIn(a, b, bent);
      const wrong = changed.filter(id => !allowed.has(id));
      console.log(
        `     ${step}: ${changed.length} routes changed, ${allowed.size} allowed to (${changed.join(', ') || 'none'})`
      );
      check(
        `${step}: only the routes it has to change`,
        wrong.length === 0,
        wrong.join(', ')
      );
      // A label the first layout set beside its line, for want of room on
      // it, may stay there; no edit moves another off its line.
      const off = offLabels(b.geometry).filter(
        x => !offAtStart.has(x.split(' ')[0] as string)
      );
      check(
        `${step}: every label is on its line`,
        off.length === 0,
        off.join('; ')
      );
      const sharing = shared(b.geometry).filter(
        s => !sharedAtStart.includes(s)
      );
      check(
        `${step}: no two edges run along one stretch`,
        sharing.length === 0,
        sharing.join(', ')
      );
    };
    const samePicture = (a: Pic, b: Pic): string[] => {
      const out: string[] = [];
      for (const p of a.geometry.edges)
        if (drawnAs(p) !== drawnAs(b.geometry.edges.find(q => q.id === p.id)))
          out.push(p.id);
      for (const p of b.geometry.edges)
        if (!a.geometry.edges.some(q => q.id === p.id)) out.push(p.id);
      return out;
    };
    const focusCanvas = () =>
      evaluate("document.querySelector('.edit-canvas svg').focus()");
    /** A node and a move for it, in canvas units, to a spot 40 units
     *  clear of every other node, where the moved box comes near no edge
     *  (`cross` false) or near edges not its own (`cross` true). */
    const findMove = (
      g: Geometry,
      d: DiagramDoc,
      cross: boolean
    ): { id: string; dx: number; dy: number; crossed: string[] } | null => {
      let best: {
        id: string;
        dx: number;
        dy: number;
        crossed: string[];
      } | null = null;
      for (const n of g.nodes)
        for (const r of [60, 90, 120, 160, 200, 260])
          for (let k = 0; k < 16; k++) {
            const dx = Math.round(r * Math.cos((k * Math.PI) / 8));
            const dy = Math.round(r * Math.sin((k * Math.PI) / 8));
            const box = { x: n.x + dx, y: n.y + dy, w: n.w, h: n.h };
            if (
              g.nodes.some(
                m =>
                  m.id !== n.id &&
                  box.x < m.x + m.w + 40 &&
                  m.x < box.x + box.w + 40 &&
                  box.y < m.y + m.h + 40 &&
                  m.y < box.y + box.h + 40
              )
            )
              continue;
            const own = d.edges
              .filter(e => e.from === n.id || e.to === n.id)
              .map(e => e.id);
            const crossed = g.edges
              .filter(p => !own.includes(p.id) && near(p.points, box, 30))
              .map(p => p.id);
            if (cross ? crossed.length === 0 : crossed.length > 0) continue;
            if (
              !best ||
              (cross
                ? crossed.length > best.crossed.length
                : r < Math.hypot(best.dx, best.dy))
            )
              best = { id: n.id, dx, dy, crossed };
          }
      return best;
    };
    const dragBy = async (id: string, dx: number, dy: number) => {
      const from = await centerOf(id);
      const zoom = await evaluate<number>(`${ED()}.viewport.get().zoom`);
      return { from, to: { x: from.x + dx * zoom, y: from.y + dy * zoom } };
    };
    const pics: { step: string; pic: Pic }[] = [];
    const start = await now();
    pics.push({ step: 'the first picture', pic: start });
    console.log(
      `     ${start.geometry.edges.length} edges; labels off their line at first: ${offLabels(start.geometry).join('; ') || 'none'}`
    );
    await shot('routes-1-before');

    // A nudge of one unit.
    const nudged = start.geometry.nodes.find(n => n.id === 'RD')
      ? 'RD'
      : (start.geometry.nodes[0]?.id ?? '');
    await evaluate(`${STORE()}.select([${JSON.stringify(nudged)}])`);
    await focusCanvas();
    await key('ArrowRight', 'ArrowRight', 39);
    await Bun.sleep(900);
    const afterNudge = await now();
    holdRule('a nudge of one unit', start, afterNudge);
    pics.push({ step: 'the nudge', pic: afterNudge });

    // A drag to a free spot.
    const free = findMove(afterNudge.geometry, afterNudge.doc, false);
    check('a free spot to drag a node to', !!free);
    if (free) {
      const { from, to } = await dragBy(free.id, free.dx, free.dy);
      await drag(from, to, 12, { modifiers: MODK });
      await Bun.sleep(300);
      const afterFree = await now();
      holdRule(`a drag of ${free.id} to a free spot`, afterNudge, afterFree);
      pics.push({ step: 'the drag to a free spot', pic: afterFree });
    }

    // A drag across edges, resting a second before the drop.
    const before = pics.at(-1)?.pic as Pic;
    const across = findMove(before.geometry, before.doc, true);
    check('a spot across some edges to drag a node to', !!across);
    if (across) {
      const { from, to } = await dragBy(across.id, across.dx, across.dy);
      await drag(from, to, 12, { modifiers: MODK, hold: true });
      await Bun.sleep(1000);
      const resting = await now();
      await mouse('mouseReleased', to, MODK);
      await Bun.sleep(300);
      const afterAcross = await now();
      const jumped = samePicture(resting, afterAcross);
      console.log(
        `     resting a second over ${across.crossed.join(', ')} and letting go: ${jumped.length} routes changed on release`
      );
      check(
        'the routes shown while the drag rests are the routes kept on release',
        jumped.length === 0,
        jumped.join(', ')
      );
      holdRule(`a drag of ${across.id} across edges`, before, afterAcross);
      const through = edgesThroughNodes(afterAcross.doc, afterAcross.geometry);
      check(
        'and no edge runs through a node after it',
        through.length === 0,
        through.slice(0, 3).join('; ')
      );
      pics.push({ step: 'the drag across edges', pic: afterAcross });
      await shot('routes-2-after-drag');
    }

    // Resizing a node with a handle.
    {
      const was = pics.at(-1)?.pic as Pic;
      const id = was.geometry.nodes.find(n => n.id === 'AUTH')
        ? 'AUTH'
        : (was.geometry.nodes[1]?.id ?? '');
      await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
      await settle();
      const se = await evaluate<{ x: number; y: number } | undefined>(
        `(() => { const h = ${ED()}.getOverlay().handles.find(h => h.handle === 'se'); return h && { x: h.x, y: h.y }; })()`
      );
      check('a handle to resize with', !!se);
      if (se) {
        const at = await toScreen(se);
        const zoom = await evaluate<number>(`${ED()}.viewport.get().zoom`);
        await drag(at, { x: at.x + 30 * zoom, y: at.y + 16 * zoom }, 8, {
          modifiers: EXACT,
        });
        await Bun.sleep(300);
        const resized = await now();
        holdRule(`a resize of ${id}`, was, resized);
        pics.push({ step: 'the resize', pic: resized });
      }
    }

    // Typing into a node's label until it grows.
    {
      const was = pics.at(-1)?.pic as Pic;
      const id = was.geometry.nodes.find(n => n.id === 'PG')
        ? 'PG'
        : (was.geometry.nodes[2]?.id ?? '');
      await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
      await focusCanvas();
      await key('Enter', 'Enter', 13);
      await lineEnd();
      await browser.insertText(' and its replicas');
      await settle();
      await key('Enter', 'Enter', 13);
      await Bun.sleep(300);
      const grown = await now();
      const a = was.geometry.nodes.find(n => n.id === id);
      const b = grown.geometry.nodes.find(n => n.id === id);
      check(
        'typing into a label grows its node',
        !!a && !!b && (b.w > a.w || b.h > a.h)
      );
      holdRule(`typing into ${id}`, was, grown);
      pics.push({ step: 'the typing', pic: grown });
    }

    // Connecting two nodes with the keys.
    {
      const was = pics.at(-1)?.pic as Pic;
      await evaluate(`${STORE()}.select(['W', 'AUTH'])`);
      await focusCanvas();
      await key('c', 'KeyC', 67, ALT);
      await Bun.sleep(300);
      const joined = await now();
      check(
        'Alt+C connects the two selected nodes',
        joined.geometry.edges.length === was.geometry.edges.length + 1
      );
      holdRule('a new edge', was, joined);
      pics.push({ step: 'the new edge', pic: joined });
    }

    // Deleting an edge.
    {
      const was = pics.at(-1)?.pic as Pic;
      const gone = was.doc.edges.find(
        e => e.from === 'AUTH' && e.to === 'RD'
      )?.id;
      check('an edge to delete', !!gone);
      await evaluate(`${STORE()}.select([${JSON.stringify(gone ?? '')}])`);
      await focusCanvas();
      await key('Delete', 'Delete', 46);
      await Bun.sleep(300);
      const deleted = await now();
      check(
        'Delete takes the edge away',
        !deleted.geometry.edges.some(p => p.id === gone)
      );
      holdRule('a deleted edge', was, deleted);
      pics.push({ step: 'the deletion', pic: deleted });
      await shot('routes-3-after-edits');
    }

    // Undo, step by step, and redo once.
    await focusCanvas();
    for (let i = pics.length - 1; i > 0; i--) {
      const step = pics[i] as { step: string; pic: Pic };
      const back = pics[i - 1] as { step: string; pic: Pic };
      await key('z', 'KeyZ', 90, MODK);
      await Bun.sleep(300);
      const undone = await now();
      const differ = samePicture(back.pic, undone);
      console.log(
        `     undoing ${step.step}: ${differ.length} routes differ from before it`
      );
      check(
        `undoing ${step.step} gives back the picture from before it`,
        differ.length === 0,
        differ.join(', ')
      );
    }
    await key('z', 'KeyZ', 90, MODK | SHIFT);
    await Bun.sleep(300);
    const redone = samePicture((pics[1] as { pic: Pic }).pic, await now());
    console.log(`     redoing the nudge: ${redone.length} routes differ`);
    check(
      'and redo gives back the picture after it',
      redone.length === 0,
      redone.join(', ')
    );
    await shot('routes-4-undone');

    // Restyling a line's label keeps it centred where it was while it
    // fits there: weight and size change its box, colour changes nothing.
    {
      const p0 = await now();
      const id = p0.doc.edges.find(e => e.label === 'order.created')?.id ?? '';
      const was = p0.geometry.edges.find(e => e.id === id)?.label;
      check('the sample has a labelled line to restyle', !!was);
      const centre = (r?: Rect) => r && { x: r.x + r.w / 2, y: r.y + r.h / 2 };
      for (const set of [
        { fontWeight: 700 },
        { fontSize: 16 },
        { color: 'rose' },
      ]) {
        await evaluate(
          `${STORE()}.apply([{ op: 'update', id: ${JSON.stringify(id)}, set: { style: ${JSON.stringify(set)} } }])`
        );
        await Bun.sleep(300);
        const p1 = await now();
        const box = p1.geometry.edges.find(e => e.id === id)?.label;
        const a = centre(was);
        const b = centre(box);
        const name = Object.keys(set)[0];
        check(
          name === 'color'
            ? 'a colour changed on a line leaves its label exactly where it was'
            : `a ${name} changed on a line keeps its label centred where it was`,
          !!a &&
            !!b &&
            (name === 'color'
              ? sameRect(was, box)
              : Math.abs(a.x - b.x) <= 0.5 && Math.abs(a.y - b.y) <= 0.5) &&
            changedIn(p0, p1).every(e => e === id),
          `${JSON.stringify(was)} -> ${JSON.stringify(box)}; changed ${changedIn(p0, p1).join(', ')}`
        );
        if (name === 'fontWeight') await shot('routes-5-label-restyled');
        await evaluate(`${STORE()}.undo()`);
        await settle();
      }
    }
  }
}

if (import.meta.main) await runAlone(run);
