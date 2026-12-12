// A press on a swimlane, a frame `lanesOf` finds among lanes placed edge
// to edge: a drag moves it to another place among its lanes. The
// document does not change while it is dragged: a ghost of the lane
// follows the pointer along the lanes, and a line shows the edge it would
// take between two lanes or at either end. On release it is one
// `moveLane`, one undo step, the lanes set edge to edge again with their
// steps. Escape takes it back, and a click selects, as a click on any
// frame does. A press with other things selected beside the lane is the
// move gesture's, which moves them all; so is a locked lane, a lane that
// holds something locked, and Alt, which copies.

import type { DiagramDoc, Id, Point, Rect } from '@drawsmith/core';
import { lockedBy } from '@drawsmith/core/document';
import {
  ancestors,
  type LaneSet,
  lanesOf,
  moveLane,
} from '@drawsmith/core/edit';
import type { Ghost } from '../overlay';
import { type Press, pressClick, pressDown } from '../selection';
import type { GestureFactory, Target } from './types';

/** The frame a press is on as a lane: a frame hit by its border or title,
 *  or the body of the selected one. */
function laneOn(
  doc: DiagramDoc,
  t: Target,
  selection: readonly Id[]
): Id | undefined {
  const id =
    t.kind === 'element'
      ? t.hit.id
      : t.kind === 'empty' && t.frame !== undefined
        ? selection.includes(t.frame)
          ? t.frame
          : undefined
        : undefined;
  return id !== undefined && lanesOf(doc, id) ? id : undefined;
}

/** Where a lane let go at `at` goes: its place among the lanes in reading
 *  order, counted without it, and the edge the line is drawn on. */
export function laneGapAt(
  doc: DiagramDoc,
  set: LaneSet,
  id: Id,
  at: Point
): { index: number; line: { from: Point; to: Point } } {
  const down = set.axis === 'down';
  const rtl = !down && doc.direction === 'RL';
  // Read along the lanes, so "past" is always more.
  const sign = rtl ? -1 : 1;
  const reading = (rtl ? [...set.lanes].reverse() : set.lanes).filter(
    l => l.id !== id
  ) as (Rect & { id: Id })[];
  const lo = (r: Rect) => (down ? r.y : r.x);
  const size = (r: Rect) => (down ? r.h : r.w);
  const p = sign * (down ? at.y : at.x);
  let index = reading.length;
  for (let i = 0; i < reading.length; i++) {
    const r = reading[i] as Rect;
    if (sign * (lo(r) + size(r) / 2) > p) {
      index = i;
      break;
    }
  }
  // The edge: the near edge of the lane it goes before, or the far edge
  // of the last.
  const next = reading[index];
  const last = reading[reading.length - 1] as Rect;
  const edge = next
    ? rtl
      ? lo(next) + size(next)
      : lo(next)
    : rtl
      ? lo(last)
      : lo(last) + size(last);
  const first = set.lanes[0] as Rect;
  const line = down
    ? { from: { x: first.x, y: edge }, to: { x: first.x + first.w, y: edge } }
    : { from: { x: edge, y: first.y }, to: { x: edge, y: first.y + first.h } };
  return { index, line };
}

export const createLaneDrag: GestureFactory = ctx => {
  let drag: {
    id: Id;
    set: LaneSet;
    origin: Point;
    box: Rect;
    still: boolean;
    press: Press;
    click: ReturnType<typeof pressClick>;
  } | null = null;
  let gap: ReturnType<typeof laneGapAt> | null = null;
  let ghost: Ghost | null = null;

  function clear(): void {
    drag = null;
    gap = null;
    ghost = null;
    ctx.changed();
  }

  return {
    press(input) {
      if (input.tool !== 'select' || input.alt || input.shift) return false;
      const st = ctx.store.getState();
      const doc = st.doc;
      const on = laneOn(doc, input.target, st.selection);
      if (on === undefined) return false;
      const set = lanesOf(doc, on);
      if (!set) return false;
      const held = [...doc.nodes, ...(doc.groups ?? [])].filter(
        el => el.id === on || ancestors(doc, el.id).includes(on)
      );
      if (held.some(el => lockedBy(doc, el.id) !== undefined)) return false;
      // Others selected beside the lane: the press moves them all.
      if (st.selection.length > 1 && st.selection.includes(on)) return false;
      const box = ctx.picture()?.box(on);
      if (!box) return false;
      const down = pressDown(doc, st.selection, st.entered, on, false);
      ctx.select(down.change);
      drag = {
        id: on,
        set,
        origin: input.at,
        box,
        still: !ctx.allows('move'),
        press: down.press,
        click: pressClick(down.press, on),
      };
      return true;
    },
    move(input) {
      const d = drag;
      if (!d || d.still) return;
      // The ghost keeps to the lanes' line.
      const shift =
        d.set.axis === 'down'
          ? { x: 0, y: input.at.y - d.origin.y }
          : { x: input.at.x - d.origin.x, y: 0 };
      ghost = {
        box: { ...d.box, x: d.box.x + shift.x, y: d.box.y + shift.y },
        d: `M0 0H${d.box.w}V${d.box.h}H0Z`,
      };
      gap = laneGapAt(ctx.store.getState().doc, d.set, d.id, input.at);
      ctx.changed();
    },
    end(_input, moved) {
      const d = drag;
      const g = gap;
      if (!d) return;
      clear();
      if (!moved || d.still) {
        ctx.select(d.click);
        return;
      }
      if (g) ctx.store.run(moveLane, { id: d.id, index: g.index });
    },
    cancel() {
      if (drag) clear();
    },
    overlay() {
      if (!drag || !ghost) return null;
      return { ghost, drop: null, insert: gap?.line ?? null };
    },
    cursor: () => (drag && ghost ? ctx.feel().cursors.grabbing : null),
  };
};
