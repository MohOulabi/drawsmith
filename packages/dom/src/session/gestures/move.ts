// A press on an element: it is selected as it goes down (or on release,
// when it was selected already), and once the pointer has gone a few
// pixels the selection moves with it, by whole units, as one undo step.
// While it moves, the moving set snaps into line and into even spacing
// with the boxes that stay still, and the guides that hold are drawn.
// What moves is drawn above everything else until it is let go.
//
// The modifiers, each read again as the pointer moves and as it is
// pressed or let go: Shift keeps the drag to one axis, the one the
// pointer has gone further along since the press, with the guides along
// it; Cmd (Ctrl elsewhere) puts things exactly where the pointer takes
// them, with no snapping, no grid and no change of frame; Alt drags
// copies and leaves the originals where they are. The copies are made on
// the first frame Alt is seen, as `duplicate` with no offset would make
// them, inside the drag's one undo step, and the picture is drawn again
// with them before they move, so what is shown is always what the
// document holds; letting go of Alt takes them back and moves the
// originals instead, and Escape takes back the whole drag. Only what a
// drag moves is copied: a locked node, and a frame holding one, are not.
// A backdrop's copy is a backdrop, a member's copy is in its frame or
// undrawn group, and a frame's copy holds copies of its members.
//
// Frames take what is dropped on them. The frame under the pointer (the
// innermost drawn frame that is not moving) is outlined while the drag is
// over it, and on release everything moved belongs to it, or to no frame
// over open canvas, in the same undo step. A moving element's own frame
// grows to follow it as layout fits it, until the element's centre is
// more than `feel.move.leave` outside where the frame was when the drag
// began; from then on the frame fits what else it holds. Cmd (Ctrl
// elsewhere) held moves without changing what belongs where. A backdrop
// is not a container and never changes frame by a drop: it stays in its
// own frame, which grows after it wherever it goes, and is drawn above
// other backdrops only, never above the lines. Nor is a member of a group
// that is not drawn, moved alone inside the entered group: it stays in
// that group.
//
// A press on a locked node is not a move: it is left to the selection
// rectangle, which selects the node on a click. A press on a line only
// selects it: a drag from a line's body moves nothing.
//
// A selected frame is also pressed by its body, where no member is: a
// drag from there moves it with everything it holds, as a drag from its
// border or its title does. The body of a frame that is not selected is
// left to the selection rectangle, so its members can still be boxed, and
// a click there selects the frame.
//
// Alt and a click on a selected element under the pointer selects the
// element under it in paint order, going round to the top after the
// lowest (a frame's body counting below what it holds).
//
// A double click enters the group a click selects, and expands a
// collapsed frame.

import type {
  DiagramDoc,
  DiagramGroup,
  Id,
  Point,
  Rect,
} from '@drawsmith/core';
import { backdropIds, lockedBy } from '@drawsmith/core/document';
import {
  ancestors,
  askOnMove,
  carriedBy,
  duplicate,
  lookup,
  type MoveQuestion,
  moveBy,
  setCollapsed,
  setGroup,
} from '@drawsmith/core/edit';
import { frameMinWidth } from '@drawsmith/core/routing/edit';
import { visibility } from '@drawsmith/core/svg';
import { createSnap, type SnapGuide, type Snapper } from '../../snap';
import { bentLineEnds } from '../boxes';
import type { Outline } from '../overlay';
import type { Picture } from '../picture';
import { holdsNear } from '../rects';
import {
  type Press,
  pressClick,
  pressDown,
  selectedBoardRound,
} from '../selection';
import { frameUnder } from './drop';
import {
  guideList,
  movingBoxes,
  movingUnits,
  shownGuides,
  snapOptions,
  stillBoxes,
} from './snapping';
import { type Gap, gapAt, overStack } from './stack';
import type { GestureFactory, LiveEdit, Target } from './types';

const NO_GUIDES: readonly SnapGuide[] = [];

/** The outline of the frame a drop would go into. */
interface DropOutline extends Extract<Outline, { box: Rect }> {
  type: 'group';
}

/**
 * How far, in canvas units, a moving element's centre must be outside its
 * frame (as the frame was when the drag began) before the frame lets it
 * go. A frame already leaves 16 units of padding round what it holds, so a
 * node nudged until its edge pokes out, or dragged along the frame's edge,
 * keeps its centre well inside this and the frame grows as before; only a
 * node carried clearly past the edge is let go.
 */
/** The size a frame emptied by a drag keeps when it had no bounds of its
 *  own, so it stays on the canvas to drop things into. */
export const EMPTY_FRAME = { w: 160, h: 100 } as const;

interface Unit {
  id: Id;
  /** The drawn frames round it, innermost first: the first is its own. */
  frames: Id[];
  /** The middle of its box when the drag began. */
  center: Point;
  /** A backdrop, or a member of a group that is not drawn: it keeps its
   *  place in the document whatever it is dropped on. */
  stays: boolean;
}

/** Whether `id` sits directly in a group that is not drawn. */
function inUndrawn(doc: DiagramDoc, id: Id): boolean {
  const parent = ancestors(doc, id)[0];
  const found = parent === undefined ? undefined : lookup(doc, parent);
  return found?.kind === 'group' && found.el.frame === false;
}

interface Drag {
  edit: LiveEdit;
  /** Whether the host's refusal has been said in this drag. */
  said?: boolean;
  /** Where the press went down, in canvas units. */
  origin: Point;
  /** The offset applied so far, in whole canvas units. */
  applied: Point;
  /** The latest pointer position not yet applied. */
  pending: Point | null;
  /** The latest pointer position, applied or not. */
  last: Point;
  /** Snapping for this drag, over the boxes that stay still. */
  snap: Snapper | null;
  /** What was asked to move, as `movingUnits` gave it. */
  ids: Id[];
  /** What is lifted above the rest while it moves. */
  moving: Set<Id>;
  /** The boxes of what moves, as they were when the drag started. */
  boxes: Rect[];
  /** What moves, as units that can change frame. */
  units: Unit[];
  /** Drawn frames that can take what moves. */
  targets: Id[];
  /** When what moves is stacks that no stack holds: the stacks, drawn or
   *  not, that can take them, those running the other way (a row of
   *  columns for a column). Null otherwise. */
  rows: Id[] | null;
  /** How deep each group is nested. */
  depth: ReadonlyMap<Id, number>;
  /** The boxes of the frames round what moves, when the drag began. */
  was: Map<Id, Rect>;
  /** Units seated elsewhere in the picture for now. */
  seated: Map<Id, Id | undefined>;
  /** The ends of bent lines at what moves, whose boxes `moveBy` is given
   *  so it can tell which bends still hold. */
  ends: Id[];
  /** What the store's `onMove` is asked about this drag, but `to`: what
   *  the drag carries, the box round it at the press and the document
   *  then. Null when nothing that moves has a box. */
  asked: Omit<MoveQuestion, 'to' | 'via'> | null;
  /** How far the place `onMove` answered is from the editor's own, which
   *  the frame a drop goes into is aimed by too. */
  offset: Point;
}

/** The box round `boxes`, or null when there are none. */
function around(boxes: readonly Rect[]): Rect | null {
  if (boxes.length === 0) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const b of boxes) {
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** A drag whose copies are made, waiting for the picture to be drawn
 *  with them. */
interface Copying {
  edit: LiveEdit;
}

/** `units` and every node and group nested in them. */
function withNested(doc: DiagramDoc, units: readonly Id[]): Set<Id> {
  const out = new Set(units);
  for (const el of [...doc.nodes, ...(doc.groups ?? [])])
    if (ancestors(doc, el.id).some(a => out.has(a))) out.add(el.id);
  return out;
}

/** The element a press is on, as moving reads it: the element under the
 *  pointer, or the selected frame whose body, where no member is, the
 *  pointer is in, or a column of a selected board by its body. A frame
 *  that is not selected otherwise is not pressed by its body: that press
 *  is the selection rectangle's. */
function pressedOn(
  doc: DiagramDoc,
  t: Target,
  selection: readonly Id[]
): Id | undefined {
  if (t.kind === 'element') return t.hit.id;
  if (t.kind !== 'empty' || t.frame === undefined) return undefined;
  return selection.includes(t.frame) ||
    selectedBoardRound(doc, selection, t.frame) !== undefined
    ? t.frame
    : undefined;
}

/** Plain records compared by their contents. */
function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export const createMove: GestureFactory = ctx => {
  let press: Press | null = null;
  let hit: string | undefined;
  let origin: Point = { x: 0, y: 0 };
  let drag: Drag | null = null;
  /** The press cannot move anything: its release does nothing. */
  let dead = false;
  /** The press only selects: the policy keeps things from moving. */
  let still = false;
  /** Alt held: the drag moves copies. */
  let alt = false;
  /** Cmd (Ctrl) held: exactly where the pointer goes, with no snapping,
   *  no grid and no change of frame. */
  let mod = false;
  /** Shift held: along one axis. */
  let shift = false;
  /** Copies made, waiting to be drawn. */
  let copying: Copying | null = null;
  /** With Alt, what a click selects instead: the element beneath the
   *  selected one under the pointer. */
  let beneath: Id | null = null;
  /** The pointer, for a drag started again when Alt changes. */
  let lastAt: Point = { x: 0, y: 0 };
  /** The selection the copies were made from, given back when they are
   *  taken back. */
  let copiedFrom: readonly Id[] | null = null;
  const guides = guideList();
  /** The frame a drop would go into, drawn while the drag is over it. */
  let drop: DropOutline | null = null;
  /** The turn a drop would take in that frame, when it stacks. */
  let gap: Gap | null = null;

  function start(edit: LiveEdit): Drag {
    const picture = ctx.picture();
    const doc = ctx.store.getState().doc;
    const ids = movingUnits(doc, ctx.store.getState().selection);
    // What moves snaps by the boxes it is drawn in: a turned node's
    // bounds, a group that is not drawn by what it holds.
    const boxes = picture
      ? movingBoxes(picture, doc, ids, ctx.store.getState())
      : [];
    const vis = visibility(doc, ctx.store.getState());
    const snap = picture && boxes.length > 0 ? snapping(picture, ids) : null;
    const moving = withNested(doc, ids);
    const backdrops = backdropIds(doc);
    const was = new Map<Id, Rect>();
    const units: Unit[] = [];
    for (const id of ids) {
      const b = picture?.box(id);
      if (!b) continue;
      const frames = ancestors(doc, id).filter(a => vis.frames.has(a));
      for (const f of frames) {
        const fb = picture?.box(f);
        if (fb) was.set(f, fb);
      }
      units.push({
        id,
        frames,
        center: { x: b.x + b.w / 2, y: b.y + b.h / 2 },
        // A member picked out of an entered group that is not drawn is
        // moved, never taken out of it: leaving a group is Ungroup's or
        // the element list's.
        stays: backdrops.has(id) || inUndrawn(doc, id),
      });
    }
    // A locked frame takes nothing in, so it is never a target.
    const targets = [...vis.frames].filter(
      id => !moving.has(id) && lockedBy(doc, id) === undefined
    );
    // A free stack goes into a stack running the other way, never into a
    // plain frame or a stack like itself.
    const own = (doc.groups ?? []).filter(
      g => ids.includes(g.id) && g.layout?.name === 'stack'
    );
    const axis = (g: DiagramGroup) => g.layout?.axis ?? 'down';
    const rows =
      own.length > 0 && own.length === ids.length
        ? (doc.groups ?? [])
            .filter(
              g =>
                g.layout?.name === 'stack' &&
                !moving.has(g.id) &&
                lockedBy(doc, g.id) === undefined &&
                axis(g) !== axis(own[0] as DiagramGroup)
            )
            .map(g => g.id)
        : null;
    const ends = bentLineEnds(doc, moving);
    picture?.lift(moving);
    const from = around(boxes);
    return {
      edit,
      origin,
      applied: { x: 0, y: 0 },
      pending: null,
      last: origin,
      snap,
      ids,
      moving,
      boxes,
      units,
      targets,
      rows,
      depth: vis.depth,
      was,
      seated: new Map(),
      ends: [...ends],
      asked: from ? { ids: carriedBy(doc, ids), from, doc } : null,
      offset: { x: 0, y: 0 },
    };
  }

  /** Where the store's `onMove` puts the drag `d` that the editor would
   *  move by `total` since the press: the offset from the press to the
   *  place it answers, in whole units, or null when it refuses. With no
   *  `onMove`, `total` itself. */
  function placed(d: Drag, total: Point): Point | null {
    const onMove = ctx.store.getState().policy.onMove;
    if (!onMove || !d.asked) return total;
    const { from } = d.asked;
    const said = askOnMove(onMove, {
      ...d.asked,
      to: { ...from, x: from.x + total.x, y: from.y + total.y },
      via: 'pointer',
    });
    if (said === false) {
      // Said once a drag, however many frames are refused.
      if (!d.said) ctx.announce(ctx.labels().moveRefused);
      d.said = true;
      return null;
    }
    return {
      x: Math.round(said.x - from.x),
      y: Math.round(said.y - from.y),
    };
  }

  /** Snapping over the boxes of `picture` that stay still while `ids`
   *  move. */
  function snapping(picture: Picture, ids: readonly Id[]): Snapper {
    const st = ctx.store.getState();
    return createSnap(stillBoxes(picture, st.doc, ids, st), {
      ...snapOptions(st.doc),
      zoom: ctx.view.zoom(),
      view: ctx.view.visible(),
    });
  }

  /** The boxes `moveBy` judges bends by, as drawn now, and those of the
   *  free stacks that move, whose first move writes their bounds. */
  function endBoxes(d: Drag): Record<Id, Rect> | undefined {
    const picture = ctx.picture();
    const stacks = d.rows ? d.units.map(u => u.id) : [];
    if (!picture || d.ends.length + stacks.length === 0) return undefined;
    return picture.boxesOf([...d.ends, ...stacks]);
  }

  /** Starts the drag in `edit`: with Alt, by making the copies first. */
  function begin(edit: LiveEdit): void {
    const st = ctx.store.getState();
    const ids = alt ? movingUnits(st.doc, st.selection) : [];
    if (ids.length === 0) {
      drag = start(edit);
      return;
    }
    copiedFrom = st.selection;
    edit.run(duplicate, { ids, offset: { x: 0, y: 0 } });
    if (ctx.store.getState().doc === st.doc) {
      copiedFrom = null;
      drag = start(edit);
      return;
    }
    copying = { edit };
    ctx.drawFromDocument();
    ctx.schedule();
  }

  /** Alt was pressed or let go during the drag: everything so far is
   *  taken back and the drag starts again, moving copies or originals. */
  function restart(): void {
    const edit = drag?.edit ?? copying?.edit;
    if (drag) ctx.picture()?.lift(null);
    drag = null;
    copying = null;
    guides.show(NO_GUIDES);
    drop = null;
    gap = null;
    edit?.cancel();
    giveBack();
    const next = ctx.edit();
    if (!next) {
      dead = true;
      return;
    }
    begin(next);
    if (drag) {
      (drag as Drag).pending = lastAt;
      (drag as Drag).last = lastAt;
      ctx.schedule();
    }
  }

  /** Once copies are taken back, the originals are selected again, as
   *  they were before the copies were made. */
  function giveBack(): void {
    const sel = copiedFrom;
    copiedFrom = null;
    if (sel && ctx.store.getState().selection.join('\n') !== sel.join('\n'))
      ctx.select({ type: 'set', ids: [...sel] });
  }

  /** With a selected element under `at`, the one a click with Alt selects:
   *  the next under it in paint order, going round. Null when nothing
   *  selected is under the pointer. */
  function beneathAt(at: Point): Id | null {
    const st = ctx.store.getState();
    const stack = ctx.hits.stackAt(at);
    if (stack.length < 2) return null;
    const sel = new Set(st.selection);
    const i = stack.findIndex(id => sel.has(id));
    if (i < 0) return null;
    return stack[(i + 1) % stack.length] as Id;
  }

  /** Where each unit sits for now: its innermost frame that its centre
   *  has not left, when that is not its own frame. */
  function seats(d: Drag): Map<Id, Id | undefined> {
    const out = new Map<Id, Id | undefined>();
    if (mod) return out;
    for (const u of d.units) {
      if (u.stays) continue;
      const c = { x: u.center.x + d.applied.x, y: u.center.y + d.applied.y };
      const keep = u.frames.find(f => {
        const b = d.was.get(f);
        return b !== undefined && holdsNear(b, c, ctx.feel().move.leave);
      });
      if (keep !== u.frames[0]) out.set(u.id, keep);
    }
    return out;
  }

  /** The innermost drawn frame under `p` that is not moving; for free
   *  stacks, the innermost stack that can take them. */
  function targetAt(d: Drag, picture: Picture, p: Point): Id | undefined {
    if (!d.rows) return frameUnder(picture, d.targets, d.depth, p);
    const doc = ctx.store.getState().doc;
    let best: { id: Id; depth: number; area: number } | undefined;
    for (const id of d.rows) {
      const b = picture.box(id);
      if (!b || !overStack(picture, doc, id, p)) continue;
      const depth = ancestors(doc, id).length;
      const area = b.w * b.h;
      if (
        !best ||
        depth > best.depth ||
        (depth === best.depth && area < best.area)
      )
        best = { id, depth, area };
    }
    return best?.id;
  }

  /** Recomputes the frame a drop would go into, and its turn there when
   *  it stacks; true when either changed. */
  function aim(d: Drag): boolean {
    const picture = ctx.picture();
    let next: DropOutline | null = null;
    let nextGap: Gap | null = null;
    if (picture && !mod && d.units.some(u => !u.stays)) {
      // Where the pointer would be had the host's place been the editor's.
      const at = { x: d.last.x + d.offset.x, y: d.last.y + d.offset.y };
      const id = targetAt(d, picture, at);
      const b = id === undefined ? undefined : picture.box(id);
      if (id !== undefined && b) {
        next = { type: 'group', id, box: b };
        const doc = ctx.store.getState().doc;
        const found = lookup(doc, id);
        if (found?.kind === 'group' && found.el.layout?.name === 'stack')
          nextGap = gapAt(picture, doc, id, at);
      }
    }
    if (same(next, drop) && same(nextGap, gap)) return false;
    drop = next;
    gap = nextGap;
    return true;
  }

  function apply(d: Drag): void {
    const p = d.pending as Point;
    d.pending = null;
    let dx = p.x - d.origin.x;
    let dy = p.y - d.origin.y;
    /** With Shift, the one axis the drag keeps to. */
    const axis = !shift ? null : Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
    if (axis === 'x') dy = 0;
    if (axis === 'y') dx = 0;
    let next = NO_GUIDES;
    if (d.snap && !mod) {
      const r = d.snap.move(d.boxes, dx, dy, {
        ...ctx.snapping(),
        zoom: ctx.view.zoom(),
      });
      dx = axis === 'y' ? 0 : r.dx;
      dy = axis === 'x' ? 0 : r.dy;
      const kept = axis ? r.guides.filter(g => g.axis === axis) : r.guides;
      const kinds = {
        x: axis === 'y' ? null : r.x,
        y: axis === 'x' ? null : r.y,
      };
      if (kept.length > 0) next = shownGuides(kept, kinds);
    }
    // Whole units, so positions that were whole stay whole; a line a
    // snap found half a unit away is drawn where it is.
    const own = { x: Math.round(dx), y: Math.round(dy) };
    // The host's say comes last: a refusal leaves the drag where it last
    // was allowed, and the guides hold only along an axis where the place
    // used is the editor's own.
    const total = placed(d, own) ?? d.applied;
    if (total.x !== own.x || total.y !== own.y)
      next = next.filter(g =>
        g.axis === 'x' ? total.x === own.x : total.y === own.y
      );
    d.offset = { x: total.x - own.x, y: total.y - own.y };
    const by = { x: total.x - d.applied.x, y: total.y - d.applied.y };
    const guidesChanged = guides.show(next);
    if (by.x === 0 && by.y === 0) {
      if (aim(d) || guidesChanged) ctx.changed();
      return;
    }
    d.applied = total;
    const seated = seats(d);
    if (!same([...seated], [...d.seated])) {
      d.seated = seated;
      ctx.picture()?.regroup(seated);
    }
    const boxes = endBoxes(d);
    // Asked about already: the store does not ask `onMove` again.
    d.edit.run(
      moveBy,
      boxes ? { by, boxes, source: 'pointer' } : { by, source: 'pointer' }
    );
    aim(d);
  }

  /** On release: what moved goes into the frame under the pointer, or out
   *  of every frame, and a frame it leaves empty keeps a box. */
  function settle(d: Drag): void {
    const picture = ctx.picture();
    if (mod || !picture) return;
    const target = drop?.id;
    const leaving = d.units.filter(u => !u.stays && u.frames[0] !== target);
    if (leaving.length === 0) return;
    // A frame left empty with no bounds of its own would not be drawn:
    // it keeps a least size where it was.
    const empty: Record<Id, Rect> = {};
    for (const [h, b] of d.was)
      empty[h] = {
        x: Math.round(b.x),
        y: Math.round(b.y),
        w: Math.max(EMPTY_FRAME.w, Math.ceil(frameMinWidth(picture.title(h)))),
        h: EMPTY_FRAME.h,
      };
    d.edit.run(setGroup, {
      ids: leaving.map(u => u.id),
      group: target ?? null,
      empty,
      ...(gap && gap.stack === target ? { index: gap.index } : {}),
    });
    const seated = new Map<Id, Id | undefined>();
    for (const u of leaving) seated.set(u.id, target);
    picture.regroup(seated);
  }

  return {
    press(input) {
      const t = input.target;
      if (input.tool !== 'select') return false;
      const st = ctx.store.getState();
      const on = pressedOn(st.doc, t, st.selection);
      if (on === undefined) return false;
      const found = lookup(st.doc, on);
      if (!found) return false;
      // A locked node does not move: the press draws a rectangle instead.
      const held = lockedBy(st.doc, on) !== undefined;
      if (found.kind === 'node' && held) return false;
      // Nor does a locked frame pressed by its body.
      if (t.kind === 'empty' && found.kind === 'group' && held) return false;
      origin = input.at;
      lastAt = input.at;
      drag = null;
      copying = null;
      copiedFrom = null;
      dead = false;
      alt = input.alt;
      mod = input.mod;
      shift = input.shift;
      guides.show(NO_GUIDES);
      drop = null;
      gap = null;
      beneath = alt && !input.shift ? beneathAt(input.at) : null;
      still = !ctx.allows('move') || found.kind === 'edge';
      if (beneath !== null) {
        // A selected element is under the pointer: a click selects what
        // is beneath it, and a drag copies the selection.
        press = {
          on: 'element',
          unit: beneath,
          wasSelected: true,
          shift: false,
        };
        hit = on;
        return true;
      }
      const down = pressDown(st.doc, st.selection, st.entered, on, input.shift);
      press = down.press;
      hit = on;
      ctx.select(down.change);
      return true;
    },
    move(input) {
      if (dead) return;
      lastAt = input.at;
      const changed = drag !== null || copying !== null;
      if (changed && input.alt !== alt) {
        alt = input.alt;
        mod = input.mod;
        shift = input.shift;
        restart();
        return;
      }
      alt = input.alt;
      mod = input.mod;
      shift = input.shift;
      if (!drag && !copying) {
        // The policy keeps things from moving: the press only selects.
        if (still) return;
        const edit = ctx.edit();
        if (!edit) {
          dead = true;
          return;
        }
        begin(edit);
      }
      if (!drag) return;
      drag.pending = input.at;
      drag.last = input.at;
      ctx.schedule();
    },
    frame() {
      if (copying) {
        // The copies move once the picture is drawn with them.
        const c = copying;
        if (!c.edit.open) {
          copying = null;
          return;
        }
        if (ctx.picture()?.doc !== ctx.store.getState().doc) {
          ctx.schedule();
          return;
        }
        copying = null;
        drag = start(c.edit);
        drag.pending = lastAt;
        drag.last = lastAt;
      }
      if (drag?.pending) apply(drag);
    },
    end(_input, moved) {
      const d = drag;
      drag = null;
      if (dead) return;
      if (copying) {
        // Let go before the copies were drawn: they stay where they were
        // made, on the originals, as the undo step's whole change.
        const c = copying;
        copying = null;
        c.edit.commit();
        return;
      }
      if (d) {
        if (d.pending) apply(d);
        guides.show(NO_GUIDES);
        ctx.picture()?.lift(null);
        settle(d);
        drop = null;
        gap = null;
        d.edit.commit();
        return;
      }
      if (!moved && beneath !== null) {
        ctx.select({ type: 'unit', id: beneath, toggle: false });
        beneath = null;
        return;
      }
      if (!moved && press) {
        // A click on a row of the one box already selected selects that
        // row; anywhere else on the box goes back to the box alone.
        const sel = ctx.store.getState().selection;
        const row =
          press.on === 'element' &&
          press.wasSelected &&
          !press.shift &&
          sel.length === 1 &&
          sel[0] === press.unit
            ? ctx.rowAt(press.unit, origin)
            : null;
        ctx.select(row ? { type: 'row', row } : pressClick(press, hit));
      }
    },
    doubleClick(input) {
      const t = input.target;
      if (input.tool !== 'select' || t.kind !== 'element') return false;
      const found = lookup(ctx.store.getState().doc, t.hit.id);
      if (!found) return false;
      // A collapsed frame opens again, everything in it where it was.
      if (found.kind === 'group' && found.el.collapsed) {
        ctx.store.run(setCollapsed, { ids: [t.hit.id], collapsed: false });
        return true;
      }
      // One level into the undrawn group a click selects; a member of a
      // frame is selected by a click already.
      ctx.store.enter(t.hit.id);
      return true;
    },
    cancel() {
      const d = drag;
      const c = copying;
      drag = null;
      copying = null;
      dead = true;
      guides.show(NO_GUIDES);
      drop = null;
      gap = null;
      beneath = null;
      d?.edit.cancel();
      c?.edit.cancel();
      giveBack();
    },
    shown() {
      // Text that arrived meanwhile was drawn into a new picture: what
      // moves is lifted in it again, keeps the frame it is seated in for
      // now, and snaps to the boxes it holds, those that arrived too.
      const d = drag;
      const picture = ctx.picture();
      if (!d || !picture) return;
      picture.lift(d.moving);
      if (d.seated.size > 0) picture.regroup(d.seated);
      if (d.snap) d.snap = snapping(picture, d.ids);
    },
    key(e, down) {
      if (!drag && !copying) return false;
      const isMod = e.key === 'Meta' || e.key === 'Control';
      if (e.key !== 'Alt' && e.key !== 'Shift' && !isMod) return false;
      // A modifier pressed or let go without the pointer moving: snap
      // again, and aim again, from where the pointer is; Alt starts the
      // drag again with copies or without them.
      e.preventDefault();
      if (e.key === 'Alt') {
        if (alt !== down) {
          alt = down;
          restart();
        }
        return true;
      }
      if (isMod) mod = down;
      else shift = down;
      if (drag) {
        drag.pending = drag.last;
        ctx.schedule();
      }
      return true;
    },
    overlay: () => {
      const shown = guides.shown;
      if (shown.length === 0 && !drop) return null;
      return {
        ...(shown.length > 0 ? { guides: shown } : {}),
        ...(drop ? { drop } : {}),
        ...(gap ? { insert: gap.line } : {}),
      };
    },
  };
};
