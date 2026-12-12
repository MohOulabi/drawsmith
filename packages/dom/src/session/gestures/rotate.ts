// Turning the one selected node by its rotate handle: a round handle off
// the node's own top right corner, turned with it. A drag turns the node
// about the centre of its box by as much as the pointer's direction from
// that centre turns, in whole degrees, pulled to a quarter turn when it
// comes within a few degrees of one; Shift steps by 15 degrees, and Cmd
// (Ctrl elsewhere) frees it, as it turns snapping off in every gesture.
// The drag runs `rotate` once a frame inside one live edit, so its lines
// are routed again as it turns, the whole drag is one undo step, and
// Escape takes it back. The angle is shown by the pointer while dragging
// and said when the drag ends.

import type { DiagramDoc, Id, Point, Rect } from '@drawsmith/core';
import { turnRefusal } from '@drawsmith/core/document';
import { lookup, rotate } from '@drawsmith/core/edit';
import { normalAngle, toOwn, toPage } from '@drawsmith/core/svg';
import { bentLineEnds } from '../boxes';
import { DEFAULT_FEEL } from '../feel';
import type { GestureOverlay, RotateHandle } from '../overlay';
import type { Picture } from '../picture';
import { alone, handlesOf } from './handles';
import type { GestureContext, GestureFactory, LiveEdit } from './types';

/** The node the handle turns: the one selected element, lines aside,
 *  when it is a node that may turn and is not locked, nor inside a
 *  locked frame (`turnRefusal`). */
interface Turning {
  id: Id;
  /** Its box before turning. */
  box: Rect;
  /** How far it is turned now. */
  angle: number;
}

function turnable(
  ctx: GestureContext,
  picture: Picture | null,
  doc: DiagramDoc,
  selection: readonly Id[]
): Turning | null {
  if (!picture || !ctx.allows('rotate')) return null;
  const id = alone(doc, selection);
  if (id === null) return null;
  const found = lookup(doc, id);
  if (found?.kind !== 'node') return null;
  // Locked, or in a locked frame, or a node that may not turn at all.
  if (turnRefusal(doc, found.el, ctx.store.getState()) !== null) return null;
  const b = picture.node(id);
  if (!b) return null;
  return {
    id,
    box: { x: b.x, y: b.y, w: b.w, h: b.h },
    angle: b.angle ?? 0,
  };
}

/** Where the rotate handle of `t` is at `zoom`, `offset` screen pixels
 *  beyond the top right corner of its own box. */
export function rotateHandleOf(
  t: Turning,
  zoom: number,
  offset: number
): RotateHandle {
  const { box } = t;
  const d = offset / zoom / Math.SQRT2;
  const turned = { ...box, angle: t.angle };
  const corner = toPage(turned, { x: box.x + box.w, y: box.y });
  const at = toPage(turned, { x: box.x + box.w + d, y: box.y - d });
  return {
    id: t.id,
    x: at.x,
    y: at.y,
    corner,
    angle: t.angle,
    cx: box.x + box.w / 2,
    cy: box.y + box.h / 2,
  };
}

/** Degrees from the centre to `p`, clockwise as drawn from the right. */
function bearing(c: Point, p: Point): number {
  return (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI;
}

/** The angle a drag asks for, as the modifiers and the pull make it: in
 *  whole degrees, by steps of `step` with Shift, pulled onto a quarter
 *  turn within `pull` degrees unless `free`. From 0 up to but not 360. */
export function turnTo(
  asked: number,
  mods: { shift: boolean; free: boolean },
  pull: number,
  step: number = DEFAULT_FEEL.rotate.step
): number {
  const a = normalAngle(asked);
  if (mods.shift) return normalAngle(Math.round(a / step) * step);
  const whole = normalAngle(Math.round(a));
  if (mods.free || pull <= 0) return whole;
  const quarter = Math.round(a / 90) * 90;
  return Math.abs(a - quarter) <= pull ? normalAngle(quarter) : whole;
}

interface Run {
  target: Turning;
  /** The pointer's bearing from the centre when the press went down. */
  from: number;
  centre: Point;
  edit: LiveEdit | null;
  pending: Point | null;
  last: Point;
  /** The angle last applied. */
  applied: number;
  /** The drawn boxes of the node and the far ends of its bent lines, so
   *  `rotate` can tell which bends still hold. */
  boxes: Record<Id, Rect>;
}

export const createRotate: GestureFactory = ctx => {
  let run: Run | null = null;
  let dead = false;
  let shift = false;
  /** Cmd (Ctrl) held: no pull to quarter turns. */
  let mod = false;

  const finger = () => ctx.pointerType() === 'touch';

  function target(): Turning | null {
    if (!ctx.shows('rotateHandle')) return null;
    const st = ctx.store.getState();
    return turnable(ctx, ctx.picture(), st.doc, st.selection);
  }

  /** The handle drawn for `t` now; null where the small-box rule hides
   *  it, as it leaves out the resize handles. */
  function handle(t: Turning): RotateHandle | null {
    const zoom = ctx.view.zoom();
    const { resize, rotate: turning } = ctx.feel();
    if (Math.min(t.box.w, t.box.h) * zoom < resize.hit) return null;
    return rotateHandleOf(
      t,
      zoom,
      finger() ? turning.offsetTouch : turning.offset
    );
  }

  /** The angle shown now, or null when nothing is turning. */
  function shown(): number | null {
    return run?.edit ? run.applied : null;
  }

  function apply(r: Run): void {
    const p = r.pending as Point;
    r.pending = null;
    const turning = ctx.feel().rotate;
    const pull = ctx.snapping().off
      ? 0
      : finger()
        ? turning.pullTouch
        : turning.pull;
    const next = turnTo(
      r.target.angle + bearing(r.centre, p) - r.from,
      { shift, free: mod },
      pull,
      turning.step
    );
    if (next === r.applied) {
      ctx.changed();
      return;
    }
    r.applied = next;
    // The place is put on whole units only once the turn is let go, so a
    // drag through a quarter turn leaves no half unit behind.
    r.edit?.run(rotate, {
      ids: [r.target.id],
      angle: next,
      boxes: r.boxes,
      whole: false,
    });
  }

  return {
    hit(at) {
      const t = target();
      const h = t && handle(t);
      if (!t || !h) return null;
      const zoom = ctx.view.zoom();
      const d = Math.hypot(at.x - h.x, at.y - h.y);
      const { resize, rotate: turning } = ctx.feel();
      if (d > turning.hit / 2 / zoom) return null;
      // Nearest centre wins against the resize handles shown round the
      // same node, turned with it: read in its own frame, where they
      // stand upright.
      if (ctx.allows('resize')) {
        const reach = resize.hit / 2 / zoom;
        const own = toOwn({ ...t.box, angle: t.angle }, at);
        for (const m of handlesOf(t.box, resize.offset / zoom))
          if (
            Math.abs(own.x - m.x) <= reach &&
            Math.abs(own.y - m.y) <= reach &&
            Math.hypot(own.x - m.x, own.y - m.y) < d
          )
            return null;
      }
      return { kind: 'rotate', id: t.id };
    },
    press(input) {
      const t = input.target;
      if (input.tool !== 'select' || t.kind !== 'rotate') return false;
      const now = target();
      if (!now || now.id !== t.id) return false;
      const centre = {
        x: now.box.x + now.box.w / 2,
        y: now.box.y + now.box.h / 2,
      };
      const doc = ctx.store.getState().doc;
      run = {
        target: now,
        from: bearing(centre, input.at),
        centre,
        edit: null,
        pending: null,
        last: input.at,
        applied: now.angle,
        boxes:
          ctx
            .picture()
            ?.boxesOf([now.id, ...bentLineEnds(doc, new Set([now.id]))]) ?? {},
      };
      dead = false;
      shift = input.shift;
      mod = input.mod;
      return true;
    },
    move(input) {
      const r = run;
      if (!r || dead) return;
      if (!r.edit) {
        r.edit = ctx.edit();
        if (!r.edit) {
          dead = true;
          return;
        }
      }
      shift = input.shift;
      mod = input.mod;
      r.pending = input.at;
      r.last = input.at;
      ctx.schedule();
    },
    frame() {
      if (run?.pending) apply(run);
    },
    end() {
      const r = run;
      if (!r || dead || !r.edit) {
        run = null;
        return;
      }
      if (r.pending) apply(r);
      const angle = r.applied;
      run = null;
      r.edit.run(rotate, { ids: [r.target.id], angle, boxes: r.boxes });
      r.edit.commit();
      ctx.announce(ctx.labels().hints.angle(angle));
    },
    cancel() {
      const r = run;
      run = null;
      dead = true;
      r?.edit?.cancel();
    },
    key(e, down) {
      const r = run;
      const isMod = e.key === 'Meta' || e.key === 'Control';
      if (!r?.edit || (e.key !== 'Shift' && !isMod)) return false;
      e.preventDefault();
      if (isMod) mod = down;
      else shift = down;
      r.pending = r.last;
      ctx.schedule();
      return true;
    },
    overlay(): GestureOverlay | null {
      const t = target();
      const h = t && handle(t);
      const angle = shown();
      if (!h && angle === null) return null;
      const r = run;
      return {
        ...(h ? { rotate: h } : {}),
        ...(r && angle !== null
          ? {
              hint: {
                x: r.last.x,
                y: r.last.y,
                text: ctx.labels().hints.angle(angle),
                back: null,
                away: r.centre,
              },
              dragging: true,
            }
          : {}),
      };
    },
    cursor(t) {
      if (run) return ctx.feel().cursors.rotate;
      return t?.kind === 'rotate' ? ctx.feel().cursors.rotate : null;
    },
  };
};
