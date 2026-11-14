// Dragging a line's middle label along its line and off to its side.
//
// A press on the middle label of a line selects the line as a press on the
// line does; once the pointer passes the drag threshold the label follows
// it: its centre goes to the point of the line nearest the pointer (for
// `labelAt`) and as far to the side as the pointer is (for `labelOffset`),
// no further than `OFF_LINE_LIMIT` times its own height. It snaps onto the
// line, and onto its automatic spot (where the placer would put it now,
// marked while dragging), within the snap reach; Cmd or Ctrl held turns
// both off. Each frame the label is drawn where the drop will put it, by
// the one rule every drawer uses (`labelCentre`), and nothing else moves.
// The drop is one undo step (`setLabelAt`); a drop on the automatic spot
// gives the label back. Escape puts it back.
//
// Not for a locked line, with the move switch off or read-only, nor for
// sequence messages, mind maps or tree documents, whose label places are
// layout's, nor for end labels.

import type { DiagramDoc, EdgePath, Id, Point, Rect } from '@drawsmith/core';
import { layoutOf, lookup, setLabelAt } from '@drawsmith/core/edit';
import {
  type LabelPlace,
  labelCentre,
  labelPlaceAt,
  routingOf,
} from '@drawsmith/core/routing/edit';
import { round2 } from '@drawsmith/core/svg';
import type { LabelPlaceMark } from '../overlay';
import { type Press, pressClick, pressDown } from '../selection';
import type { GestureContext, GestureFactory, PointerInput } from './types';

/** How far from its line a dragged label's centre may go, in heights of
 *  the label: enough to stand clear beside a crowded line, never so far
 *  that the label is lost from it. */
export const OFF_LINE_LIMIT = 3;
/** How near, in screen pixels, a dragged label must come to its line or
 *  to its automatic spot to snap there. */
export const LABEL_SNAP = 8;

/** A line whose middle label a press may drag, with its label's box. */
interface Draggable {
  id: Id;
  path: EdgePath;
  label: Rect;
}

/** The line whose middle label is under `at`, when that label may be
 *  dragged there. */
function draggableAt(ctx: GestureContext, id: Id, at: Point): Draggable | null {
  const p = ctx.picture();
  if (!p?.editable || !ctx.allows('move')) return null;
  const doc = p.doc;
  const found = lookup(doc, id);
  if (found?.kind !== 'edge') return null;
  const e = found.el;
  if (e.locked || e.variant === 'message' || !placedByHand(doc)) return null;
  const path = p.edge(id);
  const label = path?.label;
  if (!path || !label || path.points.length < 2) return null;
  const pad = 2 / ctx.zoom();
  if (
    at.x < label.x - pad ||
    at.x > label.x + label.w + pad ||
    at.y < label.y - pad ||
    at.y > label.y + label.h + pad
  )
    return null;
  return { id, path, label };
}

/** Whether a person places labels in this document: not where layout
 *  places them (sequence diagrams, mind maps, trees). */
function placedByHand(doc: DiagramDoc): boolean {
  const layout = layoutOf(doc);
  return doc.kind !== 'sequence' && layout !== 'radial' && layout !== 'tree';
}

function centreOf(r: Rect): Point {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

function boxAt(c: Point, r: Rect): Rect {
  return { x: round2(c.x - r.w / 2), y: round2(c.y - r.h / 2), w: r.w, h: r.h };
}

function sameMark(a: LabelPlaceMark | null, b: LabelPlaceMark | null): boolean {
  if (!a || !b) return a === b;
  return (
    a.id === b.id &&
    a.box.x === b.box.x &&
    a.box.y === b.box.y &&
    a.box.w === b.box.w &&
    a.box.h === b.box.h &&
    a.onAuto === b.onAuto &&
    a.auto?.x === b.auto?.x &&
    a.auto?.y === b.auto?.y &&
    a.auto?.w === b.auto?.w &&
    a.auto?.h === b.auto?.h
  );
}

/** Makes the label-dragging gesture for one session. */
export const createLabelDrag: GestureFactory = ctx => {
  /** The press in progress. */
  let pressed: {
    target: Draggable;
    press: Press;
    /** From the pointer to the label's centre, so it does not jump. */
    grab: Point;
  } | null = null;
  /** The drag in progress, once past the threshold. */
  let drag: {
    target: Draggable;
    doc: DiagramDoc;
    /** Where a drop now would put it: a place, or back to the placer. */
    place: LabelPlace | null;
    /** The box of the automatic spot, if the label has one. */
    auto: Rect | null;
    /** The label as drawn now. */
    shown: Rect;
  } | null = null;
  let mark: LabelPlaceMark | null = null;
  /** Where the pointer is with nothing pressed, for the cursor. */
  let hoverAt: Point | null = null;

  /** Draws the line with its label at `box`. */
  function show(target: Draggable, box: Rect): void {
    ctx.drawPaths([{ ...target.path, label: box }], true);
  }

  function update(input: PointerInput): void {
    if (!drag || !pressed) return;
    const { target, doc } = drag;
    const e = lookup(doc, target.id);
    if (e?.kind !== 'edge') return;
    const routing = routingOf(doc, e.el);
    const points = target.path.points;
    const zoom = ctx.zoom();
    const reach = LABEL_SNAP / zoom;
    const want = {
      x: input.at.x + pressed.grab.x,
      y: input.at.y + pressed.grab.y,
    };
    const size = { w: target.label.w, h: target.label.h };
    // Back to the placer, when it is dropped on its automatic spot.
    if (drag.auto && !input.mod) {
      const a = centreOf(drag.auto);
      if (Math.hypot(want.x - a.x, want.y - a.y) <= reach) {
        drag.place = null;
        drag.shown = drag.auto;
        show(target, drag.shown);
        return;
      }
    }
    const raw = labelPlaceAt(points, routing, want);
    const limit = OFF_LINE_LIMIT * size.h;
    let offset = Math.max(-limit, Math.min(limit, raw.offset ?? 0));
    if (!input.mod && Math.abs(offset) <= reach) offset = 0;
    const place: LabelPlace = {
      at: Math.round(raw.at * 10_000) / 10_000,
      offset: Math.round(offset),
    };
    drag.place = place;
    const nodes = ctx.picture()?.geometry.nodes ?? [];
    drag.shown = boxAt(
      labelCentre(points, routing, place, size, nodes),
      target.label
    );
    show(target, drag.shown);
  }

  function refreshMark(): boolean {
    const next = markNow();
    if (sameMark(next, mark)) return false;
    mark = next;
    return true;
  }

  /** The mark at the selected line's label: while dragging, with the
   *  automatic spot; else for one selected line whose label is set. */
  function markNow(): LabelPlaceMark | null {
    if (drag)
      return {
        id: drag.target.id,
        box: drag.shown,
        auto: drag.auto,
        onAuto: drag.place === null,
      };
    const p = ctx.picture();
    const sel = ctx.store.getState().selection;
    if (!p || sel.length !== 1) return null;
    const id = sel[0] as Id;
    const found = lookup(p.doc, id);
    if (found?.kind !== 'edge' || found.el.labelAt === undefined) return null;
    const l = p.edge(id)?.label;
    return l ? { id, box: l, auto: null, onAuto: false } : null;
  }

  function finish(): void {
    pressed = null;
    drag = null;
    refreshMark();
    ctx.changed();
  }

  return {
    press(input) {
      const t = input.target;
      if (input.tool !== 'select' || input.alt || t.kind !== 'element')
        return false;
      if (t.hit.kind !== 'edge' || t.hit.part !== 'edge-label') return false;
      const target = draggableAt(ctx, t.hit.id, input.at);
      if (!target) return false;
      const st = ctx.store.getState();
      const down = pressDown(
        st.doc,
        st.selection,
        st.entered,
        target.id,
        input.shift
      );
      const c = centreOf(target.label);
      pressed = {
        target,
        press: down.press,
        grab: { x: c.x - input.at.x, y: c.y - input.at.y },
      };
      ctx.select(down.change);
      return true;
    },
    move(input) {
      if (!pressed) return;
      if (!drag) {
        const p = ctx.picture();
        const doc = p?.doc;
        const found = doc && lookup(doc, pressed.target.id);
        if (!p || !doc || found?.kind !== 'edge') return;
        // Where the placer would put it now: what a drop there gives.
        const { labelAt: _a, labelOffset: _o, ...free } = found.el;
        const back: DiagramDoc = {
          ...doc,
          edges: doc.edges.map(e => (e.id === free.id ? free : e)),
        };
        drag = {
          target: pressed.target,
          doc,
          place: null,
          auto: ctx.labelAfter(back, pressed.target.id),
          shown: pressed.target.label,
        };
      }
      update(input);
      if (refreshMark()) ctx.changed();
    },
    end(_input, moved) {
      const p = pressed;
      const d = drag;
      if (!p) return;
      if (!moved || !d) {
        ctx.select(pressClick(p.press, p.target.id));
        finish();
        return;
      }
      const run = ctx.store.run(
        setLabelAt,
        d.place
          ? { id: d.target.id, ...d.place }
          : { id: d.target.id, at: null }
      );
      // Nothing changed (dropped where it was): the line as it was.
      if (!run.ok || !run.changed) show(d.target, d.target.label);
      finish();
    },
    cancel() {
      if (drag) show(drag.target, drag.target.label);
      finish();
    },
    overlay() {
      refreshMark();
      return { labelPlace: mark };
    },
    hover(at) {
      hoverAt = at;
    },
    cursor(t) {
      if (drag) return 'move';
      if (t?.kind !== 'element' || t.hit.part !== 'edge-label' || !hoverAt)
        return null;
      return draggableAt(ctx, t.hit.id, hoverAt) ? 'move' : null;
    },
  };
};
