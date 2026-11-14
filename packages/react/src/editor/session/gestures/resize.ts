// Resizing with the eight handles round one selected node, or round a
// drawn frame whose author gave it bounds. A drag on a handle runs the
// `resize` command once a frame inside one live edit, so the label is
// measured again at the new width, the edges re-route and the frames
// round it refit as it goes, and the whole drag is one undo step that
// Escape takes back. The moving edges snap as a move does (Cmd, Ctrl
// elsewhere, turns it off, the grid too); Shift keeps the proportions,
// and Alt sizes from the centre, the opposite edges moving as far the
// other way, as in Figma, with no snapping. A node never becomes smaller than
// its label needs at its width, nor than its shape's minimum; a frame
// never smaller than its title or the members it holds.

import {
  type DiagramDoc,
  type DiagramNode,
  type Id,
  minSizeOf,
  type Point,
  type Rect,
} from '@drawsmith/core';
import { lookup, resize } from '@drawsmith/core/edit';
import { frameInsets, frameMinWidth } from '@drawsmith/core/routing/edit';
import type { NodeText } from '@drawsmith/core/svg';
import {
  createSnap,
  type SnapGuide,
  type SnapHandle,
  type Snapper,
} from '../../../snap';
import type { ResizeHandle } from '../overlay';
import type { Picture } from '../picture';
import { shownGuides, snapOptions, stillBoxes } from './snapping';
import type { GestureContext, GestureFactory, LiveEdit } from './types';

/** Side of a handle as drawn, in screen pixels. */
export const HANDLE_SIZE = 8;
/** Side of the square round a handle that a press finds it in, in screen
 *  pixels. */
export const HANDLE_HIT = 16;
/** How far outside the box the handles sit, in screen pixels: on the
 *  selection outline. */
export const HANDLE_OFFSET = 4;

const HANDLES: readonly SnapHandle[] = [
  'nw',
  'ne',
  'se',
  'sw',
  'n',
  'e',
  's',
  'w',
];

const CURSORS: Record<SnapHandle, string> = {
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  nw: 'nwse-resize',
  se: 'nwse-resize',
};

const NO_GUIDES: readonly SnapGuide[] = [];
const ELLIPSIS = '…';

/** What a handle on each axis moves: -1 the start edge, 1 the end edge,
 *  0 neither. */
function sides(h: SnapHandle): [number, number] {
  return [
    h.includes('w') ? -1 : h.includes('e') ? 1 : 0,
    h.includes('n') ? -1 : h.includes('s') ? 1 : 0,
  ];
}

/** The element whose handles are shown: the one selected element, when
 *  it is a node or a bounded frame, not locked, in a picture whose
 *  positions are the document's. */
function resizable(
  picture: Picture | null,
  doc: DiagramDoc,
  selection: readonly Id[]
): { id: Id; box: Rect } | null {
  if (!picture?.editable || selection.length !== 1) return null;
  const id = selection[0] as Id;
  const found = lookup(doc, id);
  if (!found || found.kind === 'edge' || found.el.locked) return null;
  if (found.kind === 'node') {
    const b = picture.node(id);
    return b ? { id, box: { x: b.x, y: b.y, w: b.w, h: b.h } } : null;
  }
  const g = found.el;
  if (
    g.frame === false ||
    g.x === undefined ||
    g.y === undefined ||
    g.w === undefined ||
    g.h === undefined
  )
    return null;
  const b = picture.group(id);
  return b ? { id, box: { x: b.x, y: b.y, w: b.w, h: b.h } } : null;
}

/** Where each handle of `box` is, `offset` canvas units outside it. */
function handlesOf(box: Rect, offset: number): ResizeHandle[] {
  return HANDLES.map(handle => {
    const [sx, sy] = sides(handle);
    return {
      handle,
      x: box.x + (box.w * (sx + 1)) / 2 + sx * offset,
      y: box.y + (box.h * (sy + 1)) / 2 + sy * offset,
    };
  });
}

/** Whether a node's label is drawn whole: measuring cuts a label that
 *  does not fit with an ellipsis. */
function whole(text: NodeText, label: string): boolean {
  const count = (s: string) => s.split(ELLIPSIS).length - 1;
  return (
    text.label.lines.reduce((n, l) => n + count(l), 0) <=
    count(label.replace(/\s+/g, ''))
  );
}

/** The smallest whole number in [lo, hi] for which `ok` holds, given that
 *  it holds for every number above one for which it holds; hi when none
 *  in range does. */
function least(lo: number, hi: number, ok: (v: number) => boolean): number {
  let a = lo;
  let b = hi;
  while (a < b) {
    const mid = Math.floor((a + b) / 2);
    if (ok(mid)) b = mid;
    else a = mid + 1;
  }
  return b;
}

/** How small a box may be: its least width, and its least height at a
 *  given width. */
interface Limits {
  w: number;
  h(w: number): number;
  /** A box the result must hold, for a frame with members. */
  holds?: Rect;
}

/** The least box a node may take at about width `w`: as narrow as its
 *  label and its shape allow, and as short as its label needs at the width
 *  it gets. For resizing by keys, where the command takes the least sizes
 *  from the session. */
export function leastSize(
  ctx: GestureContext,
  node: DiagramNode,
  w: number
): { w: number; h: number } {
  const lim = nodeLimits(ctx, node);
  return { w: lim.w, h: lim.h(Math.max(lim.w, w)) };
}

function nodeLimits(ctx: GestureContext, node: DiagramNode): Limits {
  const { w: _w, h: _h, ...free } = node;
  const label = node.label ?? '';
  const own = ctx.measureNode(free);
  const min = minSizeOf(ctx.shapes.get(own?.text.shape ?? node.shape));
  const natural = own?.size ?? { w: min.w, h: min.h };
  const fits = (n: DiagramNode): boolean => {
    const m = ctx.measureNode(n);
    return !m || whole(m.text, label);
  };
  const minW = least(
    Math.ceil(min.w),
    Math.max(Math.ceil(min.w), Math.ceil(natural.w)),
    w => fits({ ...free, w })
  );
  const heights = new Map<number, number>();
  return {
    w: minW,
    h(w) {
      const at = Math.max(minW, Math.ceil(w));
      let h = heights.get(at);
      if (h === undefined) {
        const tall = Math.ceil(
          ctx.measureNode({ ...free, w: at })?.size.h ?? min.h
        );
        // Rows of a class or entity box are never cut, so the height they
        // are fitted to is the least.
        h = node.compartments
          ? tall
          : least(Math.ceil(min.h), Math.max(Math.ceil(min.h), tall), v =>
              fits({ ...free, w: at, h: v })
            );
        heights.set(at, h);
      }
      return h;
    },
  };
}

function frameLimits(picture: Picture, id: Id): Limits {
  const title = picture.title(id);
  const [t, , b] = frameInsets(title);
  const holds = picture.fitted(id);
  const minW = Math.ceil(frameMinWidth(title));
  const minH = Math.ceil(t + b);
  return holds ? { w: minW, h: () => minH, holds } : { w: minW, h: () => minH };
}

interface Run {
  id: Id;
  handle: SnapHandle;
  /** The box when the press went down. */
  box: Rect;
  origin: Point;
  edit: LiveEdit | null;
  limits: Limits | null;
  snap: Snapper | null;
  pending: Point | null;
  last: Point;
  /** The box last applied. */
  applied: Rect;
}

export const createResize: GestureFactory = ctx => {
  let run: Run | null = null;
  let dead = false;
  /** Alt held: from the centre. */
  let alt = false;
  let shift = false;
  /** Cmd (Ctrl) held: no snapping and no grid. */
  let mod = false;
  let guides: readonly SnapGuide[] = NO_GUIDES;

  /** What the handles are drawn round: none while the policy keeps
   *  things from being resized. */
  function target(): { id: Id; box: Rect } | null {
    if (!ctx.allows('resize')) return null;
    const st = ctx.store.getState();
    return resizable(ctx.picture(), st.doc, st.selection);
  }

  function start(r: Run): boolean {
    const picture = ctx.picture();
    const doc = ctx.store.getState().doc;
    const found = lookup(doc, r.id);
    if (!picture || !found) return false;
    const edit = ctx.edit();
    if (!edit) return false;
    r.edit = edit;
    r.limits =
      found.kind === 'node'
        ? nodeLimits(ctx, found.el)
        : frameLimits(picture, r.id);
    r.snap = createSnap(stillBoxes(picture, doc, [r.id]), {
      ...snapOptions(doc),
      zoom: ctx.zoom(),
      view: ctx.view(),
    });
    return true;
  }

  /** The box for the pointer at `p`, and the guides that hold for it. */
  function boxFor(r: Run, p: Point): { box: Rect; guides: SnapGuide[] } {
    const b = r.box;
    const [sx, sy] = sides(r.handle);
    const dx = p.x - r.origin.x;
    const dy = p.y - r.origin.y;
    let l = b.x;
    let t = b.y;
    let rr = b.x + b.w;
    let bb = b.y + b.h;
    let snapped: { box: Rect; x: string | null; y: string | null } | null =
      null;
    let found: SnapGuide[] = [];
    if (r.snap && !mod && !alt && !shift) {
      const s = r.snap.resize(b, r.handle, dx, dy, { zoom: ctx.zoom() });
      snapped = s;
      found = s.guides.length > 0 ? shownGuides(s.guides, s, p) : [];
      l = s.box.x;
      t = s.box.y;
      rr = s.box.x + s.box.w;
      bb = s.box.y + s.box.h;
    } else {
      if (sx < 0) l += dx;
      if (sx > 0) rr += dx;
      if (sy < 0) t += dy;
      if (sy > 0) bb += dy;
      // From the centre: the opposite edge moves as far the other way.
      if (alt) {
        if (sx < 0) rr -= dx;
        if (sx > 0) l -= dx;
        if (sy < 0) bb -= dy;
        if (sy > 0) t -= dy;
      }
    }
    let w = Math.max(1, rr - l);
    let h = Math.max(1, bb - t);
    if (shift) {
      const ratio = b.w / b.h;
      if (sx !== 0 && sy !== 0) {
        const k = Math.max(w / b.w, h / b.h);
        w = b.w * k;
        h = b.h * k;
      } else if (sx !== 0) h = w / ratio;
      else w = h * ratio;
    }
    const lim = r.limits as Limits;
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
    const box = { x, y, w, h };
    // Guides only for an axis whose moving edge is still where the snap
    // put it.
    if (snapped && found.length > 0) {
      const sb = snapped.box;
      const near = (a: number, c: number) => Math.abs(a - c) <= 0.5;
      const held = {
        x: sx < 0 ? near(x, sb.x) : near(x + w, sb.x + sb.w),
        y: sy < 0 ? near(y, sb.y) : near(y + h, sb.y + sb.h),
      };
      found = found.filter(g => held[g.axis]);
    }
    return { box, guides: found };
  }

  function apply(r: Run): void {
    const p = r.pending as Point;
    r.pending = null;
    const next = boxFor(r, p);
    const changed = !sameGuides(next.guides, guides);
    guides = next.guides.length > 0 ? next.guides : NO_GUIDES;
    const a = r.applied;
    const b = next.box;
    if (a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h) {
      if (changed) ctx.changed();
      return;
    }
    r.applied = b;
    r.edit?.run(resize, { id: r.id, box: b });
  }

  return {
    hit(at) {
      const t = target();
      if (!t) return null;
      const zoom = ctx.zoom();
      const reach = HANDLE_HIT / 2 / zoom;
      // A box smaller on screen than a handle's reach (a node seen from
      // far away) would be all handles: a press inside it moves it.
      const b = t.box;
      if (
        Math.min(b.w, b.h) * zoom < HANDLE_HIT &&
        at.x > b.x &&
        at.x < b.x + b.w &&
        at.y > b.y &&
        at.y < b.y + b.h
      )
        return null;
      for (const m of handlesOf(t.box, HANDLE_OFFSET / zoom))
        if (Math.abs(at.x - m.x) <= reach && Math.abs(at.y - m.y) <= reach)
          return { kind: 'handle', id: t.id, handle: m.handle };
      return null;
    },
    press(input) {
      const t = input.target;
      if (input.tool !== 'select' || t.kind !== 'handle') return false;
      const box = target();
      if (!box || box.id !== t.id) return false;
      run = {
        id: t.id,
        handle: t.handle,
        box: box.box,
        origin: input.at,
        edit: null,
        limits: null,
        snap: null,
        pending: null,
        last: input.at,
        applied: box.box,
      };
      dead = false;
      alt = input.alt;
      shift = input.shift;
      mod = input.mod;
      guides = NO_GUIDES;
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
      guides = NO_GUIDES;
      r.edit.commit();
    },
    cancel() {
      const r = run;
      run = null;
      dead = true;
      guides = NO_GUIDES;
      r?.edit?.cancel();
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
      const handles = t ? handlesOf(t.box, HANDLE_OFFSET / ctx.zoom()) : null;
      if (!handles && guides.length === 0) return null;
      return {
        ...(handles ? { handles } : {}),
        ...(guides.length > 0 ? { guides } : {}),
      };
    },
    cursor(t) {
      if (run) return CURSORS[run.handle];
      return t?.kind === 'handle' ? CURSORS[t.handle] : null;
    },
  };
};

function sameGuides(a: readonly SnapGuide[], b: readonly SnapGuide[]): boolean {
  return (
    a.length === b.length &&
    a.every((g, i) => JSON.stringify(g) === JSON.stringify(b[i]))
  );
}
