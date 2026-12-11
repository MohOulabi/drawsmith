// Resizing by handles, the machine every kind shares: where the eight
// handles are round a box, hitting one, the modifiers (Shift keeps the
// proportions, Alt sizes from the centre, Cmd or Ctrl turns snapping
// off), snapping the moving edges, the live edit, Escape and the cursor.
// Each kind (`resize` for one node or frame, `resize-selection` for
// several together) says what the handles go round, how small it may be
// made and the command a drag runs.

import type { DiagramDoc, Id, Point, Rect } from '@drawsmith/core';
import {
  type AskedResizeArgs,
  askOnResize,
  contextFor,
  lookup,
  resizeQuestion,
} from '@drawsmith/core/edit';
import {
  cosSin,
  isTurned,
  type Rotated,
  resizedAbout,
  toOwn,
  toPage,
} from '@drawsmith/core/svg';
import {
  createSnap,
  type SnapGuide,
  type SnapHandle,
  type SnapOptions,
  type Snapper,
} from '../../snap';
import type { GestureOverlay, ResizeHandle } from '../overlay';
import type { Picture } from '../picture';
import { guideList, shownGuides, snapOptions, stillBoxes } from './snapping';
import type { GestureContext, LiveEdit, SessionGesture } from './types';

/** The eight handles, corners first, so a press where a corner and a side
 *  handle meet takes the corner. */
export const HANDLES: readonly SnapHandle[] = [
  'nw',
  'ne',
  'se',
  'sw',
  'n',
  'e',
  's',
  'w',
];

/** The cursor over each handle. */
export const CURSORS: Record<SnapHandle, string> = {
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  nw: 'nwse-resize',
  se: 'nwse-resize',
};

/* The handles clockwise from the top, a 45 degree step apart, for
   choosing a turned handle's cursor by the way it faces on the page. */
const AROUND: readonly SnapHandle[] = [
  'n',
  'ne',
  'e',
  'se',
  's',
  'sw',
  'w',
  'nw',
];

/** The cursor over `handle` of a box turned by `angle` degrees: the
 *  resize cursor for the way the handle faces on the page, its own way
 *  turned by the angle, to the nearest 45 degrees. */
export function cursorOf(handle: SnapHandle, angle = 0): string {
  if (angle === 0) return CURSORS[handle];
  const steps = Math.round(angle / 45);
  const i = (AROUND.indexOf(handle) + steps) % 8;
  return CURSORS[AROUND[(i + 8) % 8] as SnapHandle];
}

const NO_GUIDES: readonly SnapGuide[] = [];

/** What a handle on each axis moves: -1 the start edge, 1 the end edge,
 *  0 neither. */
export function sides(h: SnapHandle): [number, number] {
  return [
    h.includes('w') ? -1 : h.includes('e') ? 1 : 0,
    h.includes('n') ? -1 : h.includes('s') ? 1 : 0,
  ];
}

/** The one node or group among `selection`, lines aside; null when there
 *  are none or several. */
export function alone(doc: DiagramDoc, selection: readonly Id[]): Id | null {
  let one: Id | null = null;
  for (const id of selection) {
    const kind = lookup(doc, id)?.kind;
    if (!kind || kind === 'edge') continue;
    if (one !== null) return null;
    one = id;
  }
  return one;
}

/** Where each handle of `box` is, `offset` canvas units outside it. On a
 *  turned box they stand round its own box, turned with it, and each
 *  carries the angle. */
export function handlesOf(box: Rotated, offset: number): ResizeHandle[] {
  const turned = isTurned(box);
  return HANDLES.map(handle => {
    const [sx, sy] = sides(handle);
    const at = {
      x: box.x + (box.w * (sx + 1)) / 2 + sx * offset,
      y: box.y + (box.h * (sy + 1)) / 2 + sy * offset,
    };
    if (!turned) return { handle, ...at };
    return { handle, ...toPage(box, at), angle: box.angle as number };
  });
}

/** What handles go round: the id a handle target names and the box. */
export interface HandleTarget {
  id: Id;
  /** The box before turning. */
  box: Rect;
  /** How far the box is turned, in degrees clockwise about its centre:
   *  its handles turn with it and a drag resizes it along its own sides.
   *  Absent: not turned. */
  angle?: number;
}

/** The modifiers that change what a handle drag asks for. */
export interface HandleMods {
  /** Alt: from the centre. */
  alt: boolean;
  /** Shift: keep the proportions. */
  shift: boolean;
  /** True while a turned box is worked out in its own frame, where an
   *  edge kept in the middle is placed exactly and not on a whole unit. */
  exact?: boolean;
}

/** The edges a drag of `handle` by `dx`, `dy` asks of `b`, before snapping
 *  and least sizes; with Alt the opposite edges move as far the other way. */
export function askedEdges(
  b: Rect,
  handle: SnapHandle,
  dx: number,
  dy: number,
  alt: boolean
): Edges {
  const [sx, sy] = sides(handle);
  const asked: Edges = { l: b.x, t: b.y, r: b.x + b.w, b: b.y + b.h };
  if (sx < 0) asked.l += dx;
  if (sx > 0) asked.r += dx;
  if (sy < 0) asked.t += dy;
  if (sy > 0) asked.b += dy;
  // From the centre: the opposite edge moves as far the other way.
  if (alt) {
    if (sx < 0) asked.r -= dx;
    if (sx > 0) asked.l -= dx;
    if (sy < 0) asked.b -= dy;
    if (sy > 0) asked.t -= dy;
  }
  return asked;
}

/**
 * The box to store when `handle` of `box`, a turned box, is dragged by
 * `dx`, `dy` on the page: the drag is taken into the box's own frame,
 * `fitOwn` works out the new box there as for a box that is not turned, with
 * its corner at the origin (so a half unit is never rounded into a held
 * edge) and centring exact, and the result is placed so that what the
 * drag held stays where it is drawn (`resizedAbout`).
 */
export function resizeTurned(
  box: Rotated,
  handle: SnapHandle,
  dx: number,
  dy: number,
  mods: HandleMods,
  fitOwn: (own: Rect, asked: Edges, mods: HandleMods) => Rect
): Rect {
  const [c, s] = cosSin(box.angle ?? 0);
  const own = { x: 0, y: 0, w: box.w, h: box.h };
  const asked = askedEdges(
    own,
    handle,
    c * dx + s * dy,
    -s * dx + c * dy,
    mods.alt
  );
  const next = resizedAbout(box, fitOwn(own, asked, { ...mods, exact: true }));
  return { x: next.x, y: next.y, w: next.w, h: next.h };
}

/**
 * `args` of the resize command `name` for one frame of a drag, as the
 * store's `onResize` answers it: with the boxes it answered and
 * `source: 'pointer'`, so the store does not ask again; null when it
 * refuses. The command plans the question, so `args` gives the boxes as
 * they were at the press (`from` for `resize`, `boxes` and `from` for
 * `resizeSelection`), and the host is told where the drag began.
 */
export function askedFrame<A extends AskedResizeArgs>(
  ctx: GestureContext,
  name: 'resize' | 'resizeSelection',
  args: A
): A | null {
  const mine: A = { ...args, source: 'pointer' };
  const st = ctx.store.getState();
  const onResize = st.policy.onResize;
  if (!onResize) return mine;
  const q = resizeQuestion(
    contextFor(st.doc, {
      selection: st.selection,
      entered: st.entered,
      policy: st.policy,
      layouts: st.layouts,
      defaultLayout: st.defaultLayout,
      kinds: st.kinds,
    }),
    name,
    args
  );
  if (!q) return mine;
  const said = askOnResize(onResize, { ...q, via: 'pointer' });
  if (said === false) return null;
  return Object.keys(said).length > 0 ? { ...mine, answered: said } : mine;
}

/** A box by its edges, as a handle drag moves them. */
export interface Edges {
  l: number;
  t: number;
  r: number;
  b: number;
}

/**
 * One kind of resizing by handles: what the handles go round, how small it
 * may be made and the command a drag runs. `handleGesture` does the rest
 * the same way for every kind: hitting a handle, the modifiers, snapping
 * the moving edges, the live edit, Escape and the cursor.
 */
export interface HandleKind<T extends HandleTarget, S> {
  /** What the handles go round now, or null for none; asked when they are
   *  drawn and when one is pressed. */
  target(): T | null;
  /** The handles drawn and hit round `t` at `zoom`. */
  handles(t: T, zoom: number): ResizeHandle[];
  /** More to draw while the handles show. */
  overlay?(t: T): GestureOverlay;
  /** The nodes and groups that resize, which the moving edges do not snap
   *  to. */
  moving(t: T): readonly Id[];
  /** What this kind turns off about snapping, whatever the host chose. */
  snapping?: SnapOptions;
  /** What a drag needs, worked out once when it starts; null gives up. */
  start(t: T, picture: Picture): S | null;
  /** The box to apply for the edges the pointer asks for: never smaller
   *  than allowed, in whole units. */
  fit(t: T, state: S, asked: Edges, handle: SnapHandle, mods: HandleMods): Rect;
  /** Applies `box` as one frame of the live edit; false when the host's
   *  `onResize` refused it (see `askedFrame`), which leaves the frame
   *  before. */
  apply(edit: LiveEdit, t: T, state: S, box: Rect): boolean | undefined;
  /** Runs once a drag of `t` has ended and its step is stored. */
  ended?(t: T): void;
}

interface Run<T, S> {
  target: T;
  handle: SnapHandle;
  origin: Point;
  edit: LiveEdit | null;
  state: S | null;
  snap: Snapper | null;
  pending: Point | null;
  last: Point;
  /** The box last applied. */
  applied: Rect;
  /** Whether the host's refusal has been said in this drag. */
  said: boolean;
}

/** The box of `t` with its angle, as the turning helpers take it. */
function rotatedOf(t: HandleTarget): Rotated {
  return t.angle ? { ...t.box, angle: t.angle } : t.box;
}

/** A gesture that resizes what `kind` says by its handles. */
export function handleGesture<T extends HandleTarget, S>(
  ctx: GestureContext,
  kind: HandleKind<T, S>
): SessionGesture {
  let run: Run<T, S> | null = null;
  let dead = false;
  let alt = false;
  let shift = false;
  /** Cmd (Ctrl) held: no snapping and no grid. */
  let mod = false;
  const guides = guideList();

  /** What the handles are drawn round: none while the policy keeps things
   *  from being resized; each kind leaves out what a rule places. */
  function target(): T | null {
    if (!ctx.allows('resize') || !ctx.picture()) return null;
    return ctx.shows('resizeHandles') ? kind.target() : null;
  }

  function start(r: Run<T, S>): boolean {
    const picture = ctx.picture();
    if (!picture) return false;
    const edit = ctx.edit();
    if (!edit) return false;
    const state = kind.start(r.target, picture);
    if (state === null) {
      edit.cancel();
      return false;
    }
    r.edit = edit;
    r.state = state;
    r.snap = snapping(r, picture);
    return true;
  }

  /** Snapping over the boxes of `picture` that stay still in run `r`. */
  function snapping(r: Run<T, S>, picture: Picture): Snapper {
    const st = ctx.store.getState();
    return createSnap(stillBoxes(picture, st.doc, kind.moving(r.target), st), {
      ...snapOptions(st.doc),
      zoom: ctx.view.zoom(),
      view: ctx.view.visible(),
    });
  }

  /** The box for the pointer at `p`, and the guides that hold for it. */
  function boxFor(r: Run<T, S>, p: Point): { box: Rect; guides: SnapGuide[] } {
    const b = r.target.box;
    const [sx, sy] = sides(r.handle);
    const dx = p.x - r.origin.x;
    const dy = p.y - r.origin.y;
    // A turned box is resized along its own sides, with no snapping.
    if (isTurned(rotatedOf(r.target))) {
      const box = resizeTurned(
        rotatedOf(r.target),
        r.handle,
        dx,
        dy,
        { alt, shift },
        (own, asked, mods) =>
          kind.fit(
            { ...r.target, box: own },
            r.state as S,
            asked,
            r.handle,
            mods
          )
      );
      return { box, guides: [] };
    }
    let asked: Edges = { l: b.x, t: b.y, r: b.x + b.w, b: b.y + b.h };
    let snapped: Rect | null = null;
    let found: SnapGuide[] = [];
    if (r.snap && !mod && !alt && !shift) {
      const s = r.snap.resize(b, r.handle, dx, dy, {
        ...ctx.snapping(),
        ...kind.snapping,
        zoom: ctx.view.zoom(),
      });
      snapped = s.box;
      found = s.guides.length > 0 ? shownGuides(s.guides, s) : [];
      asked.l = s.box.x;
      asked.t = s.box.y;
      asked.r = s.box.x + s.box.w;
      asked.b = s.box.y + s.box.h;
    } else asked = askedEdges(b, r.handle, dx, dy, alt);
    const box = kind.fit(r.target, r.state as S, asked, r.handle, {
      alt,
      shift,
    });
    // Guides only for an axis whose moving edge is still where the snap
    // put it.
    if (snapped && found.length > 0) {
      const sb = snapped;
      const near = (a: number, c: number) => Math.abs(a - c) <= 0.5;
      const held = {
        x: sx < 0 ? near(box.x, sb.x) : near(box.x + box.w, sb.x + sb.w),
        y: sy < 0 ? near(box.y, sb.y) : near(box.y + box.h, sb.y + sb.h),
      };
      found = sizedBy(
        found.filter(g => held[g.axis]),
        box
      );
    }
    return { box, guides: found };
  }

  function apply(r: Run<T, S>): void {
    const p = r.pending as Point;
    r.pending = null;
    const next = boxFor(r, p);
    const changed = guides.show(next.guides);
    const a = r.applied;
    const b = next.box;
    if (a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h) {
      if (changed) ctx.changed();
      return;
    }
    r.applied = b;
    if (!r.edit || kind.apply(r.edit, r.target, r.state as S, b) !== false)
      return;
    // Refused: the frame before stands, and the refusal is said once.
    if (!r.said) ctx.announce(ctx.labels().resizeRefused);
    r.said = true;
    if (changed) ctx.changed();
  }

  return {
    hit(at) {
      const t = target();
      if (!t) return null;
      const zoom = ctx.view.zoom();
      const { hit } = ctx.feel().resize;
      const reach = hit / 2 / zoom;
      // A box smaller on screen than a handle's reach (a node, or a row
      // of them, seen from far away) would be all handles: a press inside
      // it moves it.
      const b = t.box;
      // A turned box's handles are hit as squares turned with it: the
      // press is read in the box's own frame, where they stand upright.
      const turned = rotatedOf(t);
      const own = toOwn(turned, at);
      if (
        Math.min(b.w, b.h) * zoom < hit &&
        own.x > b.x &&
        own.x < b.x + b.w &&
        own.y > b.y &&
        own.y < b.y + b.h
      )
        return null;
      for (const m of kind.handles(t, zoom)) {
        const o = m.angle === undefined ? at : own;
        const c = m.angle === undefined ? m : toOwn(turned, m);
        if (Math.abs(o.x - c.x) <= reach && Math.abs(o.y - c.y) <= reach)
          return { kind: 'handle', id: t.id, handle: m.handle as SnapHandle };
      }
      return null;
    },
    press(input) {
      const t = input.target;
      if (input.tool !== 'select' || t.kind !== 'handle') return false;
      const now = target();
      if (!now || now.id !== t.id) return false;
      run = {
        target: now,
        handle: t.handle,
        origin: input.at,
        edit: null,
        state: null,
        snap: null,
        pending: null,
        last: input.at,
        applied: now.box,
        said: false,
      };
      dead = false;
      alt = input.alt;
      shift = input.shift;
      mod = input.mod;
      guides.show(NO_GUIDES);
      return true;
    },
    move(input) {
      const r = run;
      if (!r || dead) return;
      if (!r.edit && !start(r)) {
        dead = true;
        return;
      }
      alt = input.alt;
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
      run = null;
      if (!r || dead || !r.edit) return;
      if (r.pending) apply(r);
      guides.show(NO_GUIDES);
      r.edit.commit();
      kind.ended?.(r.target);
    },
    cancel() {
      const r = run;
      run = null;
      dead = true;
      guides.show(NO_GUIDES);
      r?.edit?.cancel();
    },
    shown() {
      // A new picture, drawn with text that arrived meanwhile: snap to the
      // boxes it holds.
      const picture = ctx.picture();
      if (run?.snap && picture) run.snap = snapping(run, picture);
    },
    key(e, down) {
      const r = run;
      const isMod = e.key === 'Meta' || e.key === 'Control';
      if (!r?.edit || (e.key !== 'Alt' && e.key !== 'Shift' && !isMod))
        return false;
      e.preventDefault();
      if (e.key === 'Alt') alt = down;
      else if (isMod) mod = down;
      else shift = down;
      r.pending = r.last;
      ctx.schedule();
      return true;
    },
    overlay() {
      const t = target();
      const shown = guides.shown;
      if (!t && shown.length === 0) return null;
      return {
        ...(t ? { handles: kind.handles(t, ctx.view.zoom()) } : {}),
        ...(t ? kind.overlay?.(t) : {}),
        ...(shown.length > 0 ? { guides: shown } : {}),
      };
    },
    cursor(t) {
      if (run) return cursorOf(run.handle, run.target.angle);
      if (t?.kind !== 'handle') return null;
      return cursorOf(t.handle, target()?.angle);
    },
  };
}

/**
 * The guides with each size guide told of the box that was applied. The
 * snap knows the box it asked for; the one applied may be taller (a node
 * made narrower wraps its text) or in whole units where a neighbour's
 * size is not, so the resized box's marker is placed from `box`, and a
 * guide for a size the box did not take is left out.
 */
function sizedBy(guides: SnapGuide[], box: Rect): SnapGuide[] {
  if (!guides.some(g => g.type === 'size')) return guides;
  const out: SnapGuide[] = [];
  for (const g of guides) {
    if (g.type !== 'size') {
      out.push(g);
      continue;
    }
    const wide = g.axis === 'x';
    const start = wide ? box.x : box.y;
    const length = wide ? box.w : box.h;
    if (Math.abs(length - g.size) > 0.5) continue;
    out.push({
      ...g,
      boxes: [
        {
          id: null,
          start,
          end: start + length,
          at: wide ? box.y + box.h : box.x + box.w,
        },
        ...g.boxes.slice(1),
      ],
    });
  }
  return out;
}
