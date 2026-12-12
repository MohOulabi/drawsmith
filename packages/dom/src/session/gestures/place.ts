// Adding a node with the pointer, or without one. A host describes the
// node as a plain spec (what `addNode` takes) and either arms the session
// with it, so a click on the canvas places it, or starts a drag from its
// own palette item outside the canvas, so letting go over the canvas
// places it. Until then a ghost of the node at its true size follows the
// pointer over the canvas, snapping as a moved node does and outlining
// the frame it would join, by the rule a moved node joins one; Cmd (Ctrl
// elsewhere) held places it exactly where the pointer is, with no
// snapping, no grid and no frame joined. Placing is one `addNode`, one undo step, and selects the new
// node; the node has no size of its own, so it is sized by its text as
// any other.
//
// A click places the node centred on the pointer and gives the pointer
// back to the select tool; Shift held keeps the tool for another. Escape
// lets go. The drag uses pointer events, captured by the palette item, so
// a finger will drive it as a mouse does. `add` places a node at the free
// spot nearest the middle of what is in view, for a key or a host button.

import type {
  DiagramDoc,
  DiagramNode,
  Id,
  Landing,
  Point,
  Rect,
} from '@drawsmith/core';
import { lockedBy, stackOf } from '@drawsmith/core/document';
import { addNode, freeSpot, lookup } from '@drawsmith/core/edit';
import { normalAngle, rotatedBounds, visibility } from '@drawsmith/core/svg';
import { createSnap, type SnapGuide, type Snapper } from '../../snap';
import { landingMarks } from '../kind-landing';
import { type NodeSpec, specSize } from '../node-spec';
import type { Ghost, Outline } from '../overlay';
import type { Picture } from '../picture';
import { pastThreshold } from '../selection';
import { frameUnder } from './drop';
import { addInRegion, addLandingAt } from './region-place';
import { guideList, shownGuides, snapOptions, stillBoxes } from './snapping';
import { type Gap, gapAt, membersOf } from './stack';
import type { GestureContext, SessionGesture } from './types';

/** The tool a press is read with while a node is armed. */
/** The drawn frames a new node may join: a locked frame takes nothing
 *  in, so a node let go over one lands beside it, as a moved node does. */
function takers(doc: DiagramDoc, frames: Iterable<Id>): Id[] {
  return [...frames].filter(id => lockedBy(doc, id) === undefined);
}

/** The tool that adds a node where the pointer is pressed. */
export const PLACE_TOOL = 'place';

/** Where and how `PlaceControls.add` adds a node. */
export interface PlaceOptions {
  /** The canvas point the node's middle goes on, in the innermost drawn
   *  frame there, by the rule a moved node joins one. Absent: the free
   *  spot nearest the middle of what is in view, clear of what is drawn. */
  at?: Point;
  /** Opens the node's text field at once, as a double click would once
   *  it is drawn; the add and what is typed are one undo step, and a text
   *  element left with no words goes again with no step. Absent: false. */
  field?: boolean;
}

/** Adding nodes, as the session offers it to a host. */
export interface PlaceControls {
  /** The node armed or being dragged in, or null. */
  get(): NodeSpec | null;
  /** Arms the canvas: the next click on it places `spec`. */
  arm(spec: NodeSpec): void;
  /** Starts dragging `spec` in from outside the canvas, from the
   *  `pointerdown` on the host's own palette item; with `options.field`,
   *  its text field opens once it is let go, as `add` opens it. */
  begin(
    spec: NodeSpec,
    event: PointerEvent,
    options?: Pick<PlaceOptions, 'field'>
  ): void;
  /** Adds `spec` at the free spot nearest the middle of what is in view,
   *  clear of every node and frame drawn, or centred on `options.at`, selects it and
   *  gives the canvas focus, so typing then replaces its label; with
   *  `options.field`, its text field opens at once. The new node's id, or
   *  null. */
  add(spec: NodeSpec, options?: PlaceOptions): Id | null;
  /** Lets go of an armed node or a drag in. */
  cancel(): void;
}

/** The place gesture, with what the session hands a host. */
export interface PlaceGesture extends SessionGesture {
  readonly controls: PlaceControls;
}

const NO_GUIDES: readonly SnapGuide[] = [];
/** The room a node added without a pointer keeps from what is drawn: the
 *  layout keeper's gap between boxes. */
const ADD_ROOM = 40;

interface Aim {
  ghost: Ghost;
  /** Where the pointer is, which the ghost is centred on before it
   *  snaps. */
  point: Point;
  frame: Id | undefined;
  /** The node's turn in `frame` when it stacks. */
  gap: Gap | null;
  /** What the kind of the unit under the pointer says adding there
   *  does, when it says. */
  landing: Landing | null;
}

interface DragIn {
  spec: NodeSpec;
  /** Open its text field once it is placed. */
  field: boolean;
  pointerId: number;
  stop: AbortController;
}

export function createPlace(ctx: GestureContext): PlaceGesture {
  let armed: NodeSpec | null = null;
  let drag: DragIn | null = null;
  /** A press on the canvas with a node armed. */
  let pressing = false;
  let aim: Aim | null = null;
  const guides = guideList();
  let snap: { snapper: Snapper; picture: Picture; version: number } | null =
    null;
  let snapZoom = 0;
  /** Cmd (Ctrl) held over the canvas, and where the pointer was last
   *  seen. */
  let exact = false;
  let last: Point | null = null;

  function active(): NodeSpec | null {
    if (drag) return drag.spec;
    if (armed && ctx.tool() !== PLACE_TOOL) armed = null;
    return armed;
  }

  /** The size the node will have: its own, else what its text needs. */
  function sizeOf(spec: NodeSpec): { w: number; h: number } {
    return specSize(ctx.measureNode, ctx.shapes, spec);
  }

  /** Snapping over everything drawn, made again when the picture or the
   *  zoom changes. */
  function snapper(picture: Picture): Snapper {
    const zoom = ctx.view.zoom();
    if (
      snap?.picture === picture &&
      snap.version === picture.version &&
      snapZoom === zoom
    )
      return snap.snapper;
    const doc = picture.doc;
    const still = stillBoxes(picture, doc, [], ctx.store.getState());
    const made = createSnap(still, {
      ...snapOptions(doc),
      zoom,
      view: ctx.view.visible(),
    });
    snap = { snapper: made, picture, version: picture.version };
    snapZoom = zoom;
    return made;
  }

  /** Where `spec` would land with the pointer at `at`. */
  function aimAt(spec: NodeSpec, at: Point, exactly: boolean): Aim {
    const { w, h } = sizeOf(spec);
    const angle = normalAngle(spec.angle ?? 0);
    let x = at.x - w / 2;
    let y = at.y - h / 2;
    let next = NO_GUIDES;
    const picture = ctx.picture();
    if (picture && !exactly) {
      // A turned node snaps by the box it will be drawn in.
      const drawn = rotatedBounds({ x, y, w, h, angle });
      const r = snapper(picture).move([drawn], 0, 0, {
        ...ctx.snapping(),
        zoom: ctx.view.zoom(),
      });
      x += r.dx;
      y += r.dy;
      if (r.guides.length > 0) next = shownGuides(r.guides, r);
    }
    guides.show(next);
    // Whole units, as a moved node's.
    const box: Rect = { x: Math.round(x), y: Math.round(y), w, h };
    const vis = picture ? visibility(picture.doc, ctx.store.getState()) : null;
    const frame =
      picture && vis && !exactly
        ? frameUnder(picture, takers(picture.doc, vis.frames), vis.depth, at)
        : undefined;
    const gap =
      picture && frame !== undefined ? stackGap(picture, frame, at) : null;
    const d = ctx.shapes
      .get(spec.shape)
      .outline(w, h, { id: '', ...spec } as DiagramNode);
    const old = aim?.ghost;
    const ghost =
      old &&
      old.d === d &&
      old.box.x === box.x &&
      old.box.y === box.y &&
      old.box.w === w &&
      old.box.h === h &&
      (old.angle ?? 0) === angle
        ? old
        : { box, d, ...(angle !== 0 ? { angle } : {}) };
    // Over a unit of a kind that says where a new node lands: its marks.
    const { w: _w, h: _h, ...content } = spec;
    const landing = addLandingAt(ctx, content, at)?.landing ?? null;
    return { ghost, point: at, frame, gap, landing };
  }

  /** The turn a node let go of at `at` takes in `frame`, when it stacks. */
  function stackGap(picture: Picture, frame: Id, at: Point): Gap | null {
    const doc = picture.doc;
    const found = lookup(doc, frame);
    return found?.kind === 'group' && found.el.layout?.name === 'stack'
      ? gapAt(picture, doc, frame, at)
      : null;
  }

  function show(next: Aim | null): void {
    aim = next;
    if (!next) guides.show(NO_GUIDES);
    ctx.changed();
  }

  /** Adds `spec` let go at `point` as the region under it makes it
   *  (`addInRegion`); with `field`, its text field opens once it is
   *  drawn. Undefined where the node is taken where it is put. */
  function commitByModel(
    spec: NodeSpec,
    point: Point,
    field: boolean
  ): Id | null | undefined {
    const { w: _w, h: _h, ...content } = spec;
    const id = addInRegion(ctx, content, point);
    if (id && field) ctx.text.nameAdded(id);
    return id;
  }

  /** Adds `spec` with its top-left at `at`, in `frame` (at turn `index`
   *  when it stacks, with no place); with `field`, inside the live edit
   *  its text field then grows it in. In a mind map or a sequence diagram
   *  it is added as the diagram's own (`commitByModel`), by `point`, where
   *  it was let go. */
  function commit(
    spec: NodeSpec,
    at: Point,
    frame?: Id,
    field = false,
    index?: number,
    point: Point = at
  ): Id | null {
    const node = { ...spec, ...(frame === undefined ? {} : { group: frame }) };
    const turn = index === undefined ? {} : { index };
    let id = commitByModel(spec, point, field);
    if (id === undefined) {
      if (field) id = ctx.text.addWithField(node, at, index);
      else {
        const out = ctx.store.run(addNode, { node, at, ...turn });
        id =
          out.ok && out.changed
            ? (ctx.store.getState().selection[0] ?? null)
            : null;
      }
    }
    if (id === null) return null;
    const l = ctx.labels();
    ctx.announce(l.added(l.shape(spec.shape ?? 'rect')));
    return id;
  }

  function stopDrag(): void {
    drag?.stop.abort();
    drag = null;
    show(null);
  }

  function inCanvas(clientX: number, clientY: number): boolean {
    const r = ctx.element.getBoundingClientRect();
    return (
      clientX >= r.left &&
      clientX <= r.right &&
      clientY >= r.top &&
      clientY <= r.bottom
    );
  }

  /** The free spot nearest `at` (the top-left corner of `spec`) that
   *  keeps `ADD_ROOM` from every node and frame drawn, by the layout
   *  keeper's search, so nodes added one after another without a pointer
   *  stand side by side; `at` itself when nothing is near it. */
  function clearOf(picture: Picture, spec: NodeSpec, at: Point): Point {
    const { w, h } = sizeOf(spec);
    // A turned node keeps clear by the box it will be drawn in.
    const want = rotatedBounds({
      ...at,
      w,
      h,
      angle: normalAngle(spec.angle ?? 0),
    });
    const still = stillBoxes(picture, picture.doc, [], ctx.store.getState());
    const taker = (r: Rect): Rect | undefined =>
      still.find(
        o =>
          r.x < o.x + o.w + ADD_ROOM &&
          o.x < r.x + r.w + ADD_ROOM &&
          r.y < o.y + o.h + ADD_ROOM &&
          o.y < r.y + r.h + ADD_ROOM
      );
    const spot = freeSpot(want, taker, 1, 1, ADD_ROOM);
    return spot
      ? {
          x: Math.round(at.x + spot.x - want.x),
          y: Math.round(at.y + spot.y - want.y),
        }
      : at;
  }

  /** With one stack, or one node in a stack, selected: that stack, and
   *  the turn after the node, or after its last member. */
  function selectedTurn(): { frame: Id; index: number | undefined } | null {
    const st = ctx.store.getState();
    if (st.selection.length !== 1) return null;
    const id = st.selection[0] as Id;
    const found = lookup(st.doc, id);
    if (found?.kind === 'group' && found.el.layout?.name === 'stack')
      return { frame: id, index: undefined };
    const stack = found?.kind === 'node' ? stackOf(st.doc, id) : undefined;
    if (!stack) return null;
    return {
      frame: stack.id,
      index: membersOf(st.doc, stack.id).indexOf(id) + 1,
    };
  }

  const controls: PlaceControls = {
    get: active,
    arm(spec) {
      stopDrag();
      armed = spec;
      ctx.setTool(PLACE_TOOL);
      // Escape reaches the canvas only while it has focus.
      ctx.element.focus({ preventScroll: true });
      show(null);
    },
    begin(spec, event, options = {}) {
      controls.cancel();
      const stop = new AbortController();
      drag = {
        spec,
        field: options.field === true,
        pointerId: event.pointerId,
        stop,
      };
      const target = event.target as Element | null;
      try {
        target?.setPointerCapture?.(event.pointerId);
      } catch {
        // The pointer is already gone.
      }
      // No text selection or native drag image while the node is carried.
      event.preventDefault();
      const win = ctx.element.ownerDocument.defaultView ?? window;
      const signal = stop.signal;
      const mine = (e: PointerEvent) => drag?.pointerId === e.pointerId;
      const start = { x: event.clientX, y: event.clientY };
      const lift = event.pointerType === 'touch' ? ctx.feel().touch.lift : 0;
      const aimFor = (e: PointerEvent, spec: NodeSpec) =>
        aimAt(
          spec,
          ctx.view.toCanvas(e.clientX, e.clientY - lift),
          e.metaKey || e.ctrlKey
        );
      win.addEventListener(
        'pointermove',
        e => {
          if (!mine(e) || !drag) return;
          show(inCanvas(e.clientX, e.clientY) ? aimFor(e, drag.spec) : null);
        },
        { signal }
      );
      win.addEventListener(
        'pointerup',
        e => {
          if (!mine(e) || !drag) return;
          const d = drag;
          // A drag that went somewhere is not also a click on the item it
          // started from, which the browser sends next.
          if (pastThreshold(start, { x: e.clientX, y: e.clientY })) {
            const swallow = (c: MouseEvent) => {
              c.stopPropagation();
              c.preventDefault();
            };
            win.addEventListener('click', swallow, {
              capture: true,
              once: true,
            });
            win.setTimeout(
              () => win.removeEventListener('click', swallow, true),
              0
            );
          }
          const over = inCanvas(e.clientX, e.clientY);
          const a = over ? aimFor(e, d.spec) : null;
          stopDrag();
          if (a) {
            ctx.element.focus({ preventScroll: true });
            commit(
              d.spec,
              a.ghost.box,
              a.frame,
              d.field,
              a.gap?.index,
              a.point
            );
          }
        },
        { signal }
      );
      win.addEventListener(
        'pointercancel',
        e => {
          if (mine(e)) stopDrag();
        },
        { signal }
      );
      win.addEventListener(
        'keydown',
        e => {
          if (e.key !== 'Escape') return;
          e.preventDefault();
          e.stopPropagation();
          stopDrag();
        },
        { signal, capture: true }
      );
    },
    add(spec, options = {}) {
      const { w, h } = sizeOf(spec);
      const view = ctx.view.visible();
      const middle = options.at ?? {
        x: view.x + view.w / 2,
        y: view.y + view.h / 2,
      };
      let at = {
        x: Math.round(middle.x - w / 2),
        y: Math.round(middle.y - h / 2),
      };
      const picture = ctx.picture();
      const vis =
        picture && options.at
          ? visibility(picture.doc, ctx.store.getState())
          : null;
      let frame =
        picture && vis && options.at
          ? frameUnder(
              picture,
              takers(picture.doc, vis.frames),
              vis.depth,
              options.at
            )
          : undefined;
      let index =
        picture && frame !== undefined && options.at
          ? stackGap(picture, frame, options.at)?.index
          : undefined;
      if (!options.at) {
        // In the middle of the view, unless a stack or one of its members
        // is selected: then into that stack, after the member or last.
        const after = selectedTurn();
        if (after) ({ frame, index } = after);
        else if (picture) at = clearOf(picture, spec, at);
      }
      const id = commit(spec, at, frame, options.field === true, index, middle);
      if (id !== null) ctx.element.focus({ preventScroll: true });
      return id;
    },
    cancel() {
      stopDrag();
      pressing = false;
      if (armed) {
        armed = null;
        if (ctx.tool() === PLACE_TOOL) ctx.setTool('select');
      }
    },
  };

  return {
    controls,
    press(input) {
      const spec = input.tool === PLACE_TOOL ? active() : null;
      if (!spec) return false;
      pressing = true;
      show(aimAt(spec, input.at, input.mod));
      return true;
    },
    move(input) {
      const spec = active();
      if (pressing && spec) show(aimAt(spec, input.at, input.mod));
    },
    end(input) {
      const spec = active();
      if (!pressing || !spec) return;
      pressing = false;
      const a = aimAt(spec, input.at, input.mod);
      show(null);
      if (!input.shift) {
        armed = null;
        ctx.setTool('select');
      }
      commit(spec, a.ghost.box, a.frame, false, a.gap?.index, a.point);
    },
    cancel() {
      if (!pressing) return;
      pressing = false;
      show(null);
    },
    hover(at, _target) {
      last = at;
      const spec = drag ? null : active();
      if (!spec) {
        if (aim && !drag) show(null);
        return;
      }
      show(at ? aimAt(spec, at, exact) : null);
    },
    key(e, down) {
      if (drag || !active()) return false;
      if (e.key === 'Meta' || e.key === 'Control') {
        // Snapping off or on again where the ghost is.
        exact = down;
        const spec = active();
        if (spec && last && !pressing) show(aimAt(spec, last, exact));
        return false;
      }
      if (!down || e.key !== 'Escape') return false;
      e.preventDefault();
      controls.cancel();
      return true;
    },
    blur() {
      exact = false;
    },
    cursor(target) {
      return active() && (target !== null || pressing || drag)
        ? ctx.feel().cursors.place
        : null;
    },
    overlay() {
      if (!aim || !active()) return null;
      const drop: Outline | null =
        aim.frame === undefined
          ? null
          : (() => {
              const b = ctx.picture()?.box(aim.frame);
              return b ? { type: 'group', id: aim.frame, box: b } : null;
            })();
      return {
        ghost: aim.ghost,
        ...(guides.shown.length > 0 ? { guides: guides.shown } : {}),
        ...(drop ? { drop } : {}),
        ...(aim.gap ? { insert: aim.gap.line } : {}),
        ...landingMarks(ctx, aim.landing, aim.point, { x: 0, y: 0 }),
      };
    },
  };
}
