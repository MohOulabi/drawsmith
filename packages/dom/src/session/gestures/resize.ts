// Resizing with the eight handles round one selected node or drawn
// frame. A frame fitted round its members has them too: the first frame
// of a drag gives it the bounds it is drawn at, changed as the handle
// asks, and from then on it is a frame with bounds of its own, as typing
// a size for it makes it. A drag on a handle runs the
// `resize` command once a frame inside one live edit, so the label is
// measured again at the new width, the edges re-route and the frames
// round it refit as it goes, and the whole drag is one undo step that
// Escape takes back. The moving edges snap as a move does (Cmd, Ctrl
// elsewhere, turns it off, the grid too); Shift keeps the proportions,
// and Alt sizes from the centre, the opposite edges moving as far the
// other way, as in Figma, with no snapping. A node never becomes smaller than
// its label needs at its width, nor than its shape's minimum; a frame
// never smaller than its title or the members it holds. A stack and its
// members have none: the stack sizes and places them itself. A turned
// node's handles stand round its own box, turned with it, and a drag
// resizes it along its own sides, holding the opposite corner or edge
// where it is drawn, with no snapping.
//
// A lifeline of a sequence diagram has its place from the layout, which
// centres its header on its tail: its header has handles on its sides and
// bottom only, and grows downwards from its top and across from the side
// dragged, the other side staying where it is drawn. A drag writes its
// width and height, and the room before it and the lifeline after it
// (`moveLifeline`) that keep that side and every other lifeline still,
// as a drag of the header does. The tail hangs from the new bottom.

import type {
  DiagramDoc,
  HostLayouts,
  Id,
  KindStart,
  Rect,
} from '@drawsmith/core';
import { editingOf, isSeated, lockedBy } from '@drawsmith/core/document';
import {
  lookup,
  moveLifeline,
  type ResizeArgs,
  resize,
  sequenceOf,
} from '@drawsmith/core/edit';
import { placeLifeline, spacedStart } from '@drawsmith/core/kinds';
import { stepLabel } from '../../labels';
import type { SnapHandle } from '../../snap';
import { bentLineEnds } from '../boxes';
import { type KindPlace, kindContext, kindPlaceOf } from '../kind-landing';
import { frameLimits, type Limits, nodeLimits } from '../limits';
import type { Picture } from '../picture';
import {
  alone,
  askedFrame,
  type Edges,
  type HandleMods,
  type HandleTarget,
  handleGesture,
  handlesOf,
  sides,
} from './handles';
import type { GestureContext, GestureFactory } from './types';

/** What the handles go round: with `header`, a lifeline's header, whose
 *  place is the layout's. */
interface Sized extends HandleTarget {
  header?: boolean;
}

/** The handles a lifeline's header has: none on its top, which stays on
 *  the top row. */
const HEADER_HANDLES: ReadonlySet<string> = new Set([
  'e',
  'se',
  's',
  'sw',
  'w',
]);

/** The element whose handles are shown: the one selected element, lines
 *  selected with it aside, when it is a node or a drawn frame, not
 *  locked, whose box is the document's and no rule's (`bySize`), or a lifeline's
 *  header. */
function resizable(
  picture: Picture | null,
  doc: DiagramDoc,
  selection: readonly Id[],
  host: HostLayouts
): Sized | null {
  if (!picture) return null;
  const one = alone(doc, selection);
  if (one === null) return null;
  const id = one;
  const found = lookup(doc, id);
  if (!found || found.kind === 'edge' || lockedBy(doc, id) !== undefined)
    return null;
  const editing = editingOf(doc, id, host);
  if (
    found.kind === 'node' &&
    found.el.shape === 'lifeline' &&
    editing.drawnAs === 'sequence'
  ) {
    const b = picture.node(id);
    return b
      ? { id, box: { x: b.x, y: b.y, w: b.w, h: b.h }, header: true }
      : null;
  }
  // A stack sizes itself round its members, and seats them; a region whose
  // rule places its members sizes them too, as does a layout that gives
  // every node its size.
  if (
    isSeated(doc, id) ||
    !editing.bySize ||
    (found.kind === 'group' && found.el.layout?.name === 'stack')
  )
    return null;
  if (found.kind === 'node') {
    const b = picture.node(id);
    if (!b) return null;
    return {
      id,
      box: { x: b.x, y: b.y, w: b.w, h: b.h },
      ...(b.angle ? { angle: b.angle } : {}),
    };
  }
  // A group that is not drawn stands for what it holds. A collapsed
  // frame is drawn as a box of its own, which is no size to give a frame
  // that had none.
  const g = found.el;
  if (g.frame === false) return null;
  if (g.collapsed && (g.x === undefined || g.w === undefined)) return null;
  const b = picture.group(id);
  return b ? { id, box: { x: b.x, y: b.y, w: b.w, h: b.h } } : null;
}

export const createResize: GestureFactory = ctx => {
  /** The lifelines as drawn when a header's drag began, and the unit
   *  they are placed in. */
  let spaced: ReturnType<typeof spacedStart> = null;
  let held: { place: KindPlace; start: KindStart } | null = null;
  return handleGesture<Sized, Limits>(ctx, {
    target() {
      const st = ctx.store.getState();
      return resizable(ctx.picture(), st.doc, st.selection, st);
    },
    handles: (t, zoom) => {
      const all = handlesOf(
        t.angle ? { ...t.box, angle: t.angle } : t.box,
        ctx.feel().resize.offset / zoom
      );
      return t.header ? all.filter(m => HEADER_HANDLES.has(m.handle)) : all;
    },
    moving: t => [t.id],
    start(t, picture) {
      const doc = ctx.store.getState().doc;
      const found = lookup(doc, t.id);
      if (!found || found.kind === 'edge') return null;
      const region = t.header
        ? sequenceOf(doc, t.id, ctx.store.getState().kinds)?.region
        : null;
      const place = region ? kindPlaceOf(ctx, doc, t.id) : undefined;
      const unit = place && kindContext(ctx, place, doc);
      held = place && unit ? { place, start: unit.start } : null;
      spaced = unit ? spacedStart(unit.start, unit.direction === 'RL') : null;
      return found.kind === 'node'
        ? nodeLimits(ctx, found.el)
        : frameLimits(picture, t.id);
    },
    fit: (t, lim, asked, handle, mods) =>
      fitBox(
        t.box,
        lim,
        t.header && !spaced ? centred(t.box, asked) : asked,
        handle,
        mods
      ),
    apply(edit, t, _lim, box) {
      // Asked of the host with the box at the press; a lifeline's header
      // is the layout's to place, and is not asked.
      const args = askedFrame<ResizeArgs>(ctx, 'resize', {
        id: t.id,
        box,
        boxes: endBoxes(ctx, t.id),
        from: t.box,
      });
      if (!args) return false;
      edit.run(resize, args);
      if (!t.header || !spaced || !held) return undefined;
      // The header is now its new size where the layout centres it: put
      // its tail under the new middle, the others where they were.
      const unit = kindContext(
        ctx,
        held.place,
        ctx.store.getState().doc,
        held.start
      );
      const placed =
        unit && placeLifeline(unit, spaced, { id: t.id, x: box.x + box.w / 2 });
      if (placed) edit.run(moveLifeline, placed.args);
      return undefined;
    },
    ended(t) {
      // A header's step is said as a node's resize is named, since the
      // header stays selected and nothing else would say it.
      if (!t.header) return;
      const step = ctx.store.getState().history.undo[0]?.name;
      if (step?.command === 'resize' && step.ids?.includes(t.id))
        ctx.announce(stepLabel(step, ctx.labels()));
    },
  });
};

/**
 * The box a drag of `handle` on `b` gives for the edges `asked`: never
 * smaller than `lim` allows, in whole sizes, Shift keeping the
 * proportions and Alt the centre. Places are whole units, but under
 * `exact` (a turned node, worked out in its own frame at the origin),
 * where the held or middle edge is placed exactly.
 */
export function fitBox(
  b: Rect,
  lim: Limits,
  asked: Edges,
  handle: SnapHandle,
  { alt, shift, exact = false }: HandleMods
): Rect {
  const [sx, sy] = sides(handle);
  let w = Math.max(1, asked.r - asked.l);
  let h = Math.max(1, asked.b - asked.t);
  if (shift) {
    const ratio = b.w / b.h;
    if (sx !== 0 && sy !== 0) {
      const k = Math.max(w / b.w, h / b.h);
      w = b.w * k;
      h = b.h * k;
    } else if (sx !== 0) h = w / ratio;
    else w = h * ratio;
  }
  // The least size, pushing the moving edges out; with Shift both
  // sides grow so the proportions hold.
  for (let i = 0; i < 3; i++) {
    let grew = false;
    if (w < lim.w) {
      if (shift) h = (h * lim.w) / w;
      w = lim.w;
      grew = true;
    }
    const minH = lim.h(w);
    if (h < minH) {
      if (shift) w = (w * minH) / h;
      h = minH;
      grew = true;
    }
    if (!grew) break;
  }
  w = Math.max(Math.ceil(lim.w - 1e-9), Math.round(w));
  h = Math.max(Math.ceil(lim.h(w) - 1e-9), Math.round(h));
  // The edges that hold stay; an axis no handle moves stays put unless
  // Shift grows it about its middle.
  const place = (side: number, start: number, end: number, size: number) => {
    // From the centre, a side the handle moves grows about the middle.
    const s = alt ? 0 : side;
    // Worked out exactly, in a turned node's own frame.
    if (exact)
      return s < 0 ? end - size : s > 0 ? start : (start + end) / 2 - size / 2;
    return s < 0
      ? Math.round(end) - size
      : s > 0
        ? Math.round(start)
        : Math.round((start + end) / 2 - size / 2);
  };
  let x = sx === 0 && !shift ? Math.round(b.x) : place(sx, b.x, b.x + b.w, w);
  let y = sy === 0 && !shift ? Math.round(b.y) : place(sy, b.y, b.y + b.h, h);
  if (sx === 0 && !shift) w = Math.max(w, Math.round(b.w));
  if (sy === 0 && !shift) h = Math.max(h, Math.round(b.h));
  // A frame keeps holding what it holds.
  const hold = lim.holds;
  if (hold) {
    if (sx < 0 && x > hold.x) {
      w += x - Math.floor(hold.x);
      x = Math.floor(hold.x);
    }
    if (sx > 0) w = Math.max(w, Math.ceil(hold.x + hold.w) - x);
    if (sy < 0 && y > hold.y) {
      h += y - Math.floor(hold.y);
      y = Math.floor(hold.y);
    }
    if (sy > 0) h = Math.max(h, Math.ceil(hold.y + hold.h) - y);
  }
  return { x, y, w, h };
}

/** The edges `asked` of a header that grows about its middle across: the
 *  side not dragged moves as far the other way. For a whole sequence
 *  document, which has no corner to hold the others still by. */
function centred(b: Rect, asked: Edges): Edges {
  const mid2 = 2 * b.x + b.w;
  if (asked.r !== b.x + b.w) return { ...asked, l: mid2 - asked.r };
  if (asked.l !== b.x) return { ...asked, r: mid2 - asked.l };
  return asked;
}

/** The drawn boxes of `id` and of the far ends of its bent lines, so
 *  `resize` can tell which bends still hold. */
function endBoxes(ctx: GestureContext, id: Id): Record<Id, Rect> {
  const ids = new Set([id]);
  const doc = ctx.store.getState().doc;
  return ctx.picture()?.boxesOf([id, ...bentLineEnds(doc, ids)]) ?? {};
}
