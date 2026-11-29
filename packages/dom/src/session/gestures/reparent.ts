// A press on a topic of a mind map, where the layout owns every place:
// a drag carries the topic, with what is under it, to another topic. The
// topic under the pointer is outlined and a short line shows where among
// its children the dragged one will land (after the last); over the gap
// between two siblings the line is drawn there, and the dragged topic
// goes between them. On release it is `moveUnder`, one undo step; over
// nothing, or over the dragged topic's own branch, nothing changes.
// Escape takes it back. A click selects, as a click on any node does.
// Locked topics, and a policy that turns `connect` off (the move rewrites
// a line), leave the press to the next gesture.

import type { DiagramDoc, DiagramNode, Id, Point, Rect } from '@drawsmith/core';
import {
  contextFor,
  editingOf,
  lookup,
  moveUnder,
  policyRefusal,
} from '@drawsmith/core/edit';
import { lockedBy } from '@drawsmith/core/svg';
import type { Ghost, Outline } from '../overlay';
import {
  type Press,
  pressClick,
  pressDown,
  selectedBoardRound,
} from '../selection';
import type { GestureFactory } from './types';

/** The tree of what is drawn: each node's parent, and its children in
 *  the order of their lines, read as the layout reads it. */
function drawnTree(
  doc: DiagramDoc,
  drawn: ReadonlySet<Id>
): { parent: Map<Id, Id>; children: Map<Id, Id[]> } {
  const parent = new Map<Id, Id>();
  const children = new Map<Id, Id[]>();
  for (const e of doc.edges) {
    if (e.variant === 'message' || e.from === e.to) continue;
    if (!drawn.has(e.from) || !drawn.has(e.to) || parent.has(e.to)) continue;
    let up: Id | undefined = e.from;
    while (up !== undefined && up !== e.to) up = parent.get(up);
    if (up === e.to) continue;
    parent.set(e.to, e.from);
    children.set(e.from, [...(children.get(e.from) ?? []), e.to]);
  }
  return { parent, children };
}

/** Where a drop would put the dragged topic. */
interface Landing {
  under: Id;
  at: number;
  line: { from: Point; to: Point };
}

/** How far past a topic's far side the line for its first child goes. */
const REACH = 32;
/** The gap between the line under the last child and that child. */
const BELOW = 6;

export const createReparent: GestureFactory = ctx => {
  let drag: {
    id: Id;
    origin: Point;
    box: Rect;
    shape: string;
    /** The dragged topic and everything under it. */
    branch: Set<Id>;
    tree: ReturnType<typeof drawnTree>;
    press: Press;
    click: ReturnType<typeof pressClick>[];
  } | null = null;
  let landing: Landing | null = null;
  let ghost: Ghost | null = null;

  function boxOf(id: Id): Rect | undefined {
    const b = ctx.picture()?.node(id);
    return b ? { x: b.x, y: b.y, w: b.w, h: b.h } : undefined;
  }

  /** Where a drop at `at` lands: between two siblings when it is in the
   *  gap between them, else after the last child of the topic under it. */
  function landingAt(at: Point): Landing | null {
    const d = drag;
    if (!d) return null;
    for (const [under, all] of d.tree.children) {
      if (d.branch.has(under)) continue;
      const kids = all.filter(c => c !== d.id);
      for (let i = 0; i + 1 < kids.length; i++) {
        const a = boxOf(kids[i] as Id);
        const b = boxOf(kids[i + 1] as Id);
        if (!a || !b) continue;
        const [top, bottom] = a.y <= b.y ? [a, b] : [b, a];
        const x0 = Math.min(a.x, b.x);
        const x1 = Math.max(a.x + a.w, b.x + b.w);
        const y0 = top.y + top.h;
        const y1 = bottom.y;
        if (x0 > x1 || y0 > y1) continue;
        if (at.x < x0 || at.x > x1 || at.y < y0 || at.y > y1) continue;
        const y = (y0 + y1) / 2;
        return {
          under,
          at: i + 1,
          line: { from: { x: x0, y }, to: { x: x1, y } },
        };
      }
    }
    const t = ctx.hits.targetAt(at);
    if (t.kind !== 'element' || t.hit.kind !== 'node') return null;
    const under = t.hit.id;
    if (d.branch.has(under)) return null;
    const box = boxOf(under);
    if (!box) return null;
    const kids = (d.tree.children.get(under) ?? []).filter(c => c !== d.id);
    const last = kids.length ? boxOf(kids[kids.length - 1] as Id) : undefined;
    if (last) {
      const y = last.y + last.h + BELOW;
      return {
        under,
        at: kids.length,
        line: { from: { x: last.x, y }, to: { x: last.x + last.w, y } },
      };
    }
    // No children yet: a line out of its far side, away from its parent.
    const up = d.tree.parent.get(under);
    const pb = up === undefined ? undefined : boxOf(up);
    const right = !pb || box.x + box.w / 2 >= pb.x + pb.w / 2;
    const x = right ? box.x + box.w : box.x;
    const y = box.y + box.h / 2;
    return {
      under,
      at: 0,
      line: { from: { x, y }, to: { x: right ? x + REACH : x - REACH, y } },
    };
  }

  function clear(): void {
    drag = null;
    landing = null;
    ghost = null;
    ctx.changed();
  }

  return {
    press(input) {
      if (input.tool !== 'select' || input.alt) return false;
      const t = input.target;
      if (t.kind !== 'element' || t.hit.kind !== 'node') return false;
      const st = ctx.store.getState();
      const p = ctx.picture();
      const id = t.hit.id;
      // A topic of a mind map, as the document or as a region of it.
      if (!p || editingOf(st.doc, id, st).model !== 'mindmap') return false;
      // A selected map is moved whole by a drag on any topic of it.
      if (selectedBoardRound(st.doc, st.selection, id) !== undefined)
        return false;
      const found = lookup(st.doc, id);
      if (found?.kind !== 'node' || lockedBy(st.doc, id) !== undefined)
        return false;
      if (!ctx.allows('connect')) return false;
      const box = boxOf(id);
      if (!box) return false;
      const drawn = new Set(p.geometry.nodes.map(n => n.id));
      const tree = drawnTree(st.doc, drawn);
      const branch = new Set<Id>([id]);
      const queue = [id];
      for (let i = 0; i < queue.length; i++)
        for (const c of tree.children.get(queue[i] as Id) ?? [])
          if (!branch.has(c)) {
            branch.add(c);
            queue.push(c);
          }
      const down = pressDown(st.doc, st.selection, st.entered, id, input.shift);
      ctx.select(down.change);
      drag = {
        id,
        origin: input.at,
        box,
        shape: found.el.shape ?? 'round',
        branch,
        tree,
        press: down.press,
        click: [pressClick(down.press, id)],
      };
      return true;
    },
    move(input) {
      const d = drag;
      if (!d) return;
      const dx = input.at.x - d.origin.x;
      const dy = input.at.y - d.origin.y;
      const node = lookup(ctx.store.getState().doc, d.id)?.el as DiagramNode;
      ghost = {
        box: { ...d.box, x: d.box.x + dx, y: d.box.y + dy },
        d: ctx.shapes.get(d.shape).outline(d.box.w, d.box.h, node),
      };
      landing = landingAt(input.at);
      ctx.changed();
    },
    end(_input, moved) {
      const d = drag;
      const l = landing;
      if (!d) return;
      if (!moved) {
        for (const change of d.click) ctx.select(change);
        clear();
        return;
      }
      clear();
      if (!l) return;
      const args = { id: d.id, under: l.under, at: l.at };
      // A host's connection rule may refuse the new line: say why.
      const st = ctx.store.getState();
      const no = policyRefusal(
        contextFor(st.doc, {
          selection: st.selection,
          entered: st.entered,
          policy: st.policy,
          layouts: st.layouts,
          defaultLayout: st.defaultLayout,
        }),
        moveUnder,
        args
      );
      if (no?.by === 'canConnect')
        ctx.connecting.refuse({ from: no.from, to: no.to, reason: no.reason });
      else if (!no) ctx.store.run(moveUnder, args);
    },
    cancel() {
      if (drag) clear();
    },
    overlay() {
      const d = drag;
      if (!d || !ghost) return null;
      const l = landing;
      const box = l ? boxOf(l.under) : undefined;
      const drop: Outline | null =
        l && box ? { kind: 'node', id: l.under, box } : null;
      return { ghost, drop, insert: l?.line ?? null };
    },
    cursor: () => (drag ? 'grabbing' : null),
  };
};
