// Drawing an edge with the pointer, and moving an edge's end to another
// node.
//
// The hovered node, and the one selected node, show a connection point
// in the middle of each side and at each port its shape names, a little
// outside the outline so the resize handles stay free. A drag from one
// draws an edge from that point; with the `connect` tool a drag from
// anywhere on a node does, leaving from the side the drag heads for. The
// one selected edge shows a handle at each end, and a drag from one moves
// that end. While the pointer moves a preview line follows it, the nodes
// near it show their points, and the end snaps to the nearest point in
// reach, or to a node as a whole when the pointer is over its body. With
// something to drop on, the preview is the route the drop will give, from
// the editing router with every other route kept, worked out once each
// time the target changes, and the side the end will use is marked: a
// drop on a side's point records the side, and the router puts the end
// on it in line with the far end where it can.
//
// Nothing changes the document until the drop, which runs `connect` or
// `reconnect` once, as one undo step; a drop on nothing, on a locked node,
// or Escape changes nothing at all. The session draws the new picture from
// the document, and the preview stays until it is there.
//
// What is recorded: a press or a drop on a connection point records its
// side or port (`fromPort`, `toPort`); a press or a drop on a node's body
// records none, so routing chooses.
//
// A click on a connection point (a press let go within the drag
// threshold; a tap for a finger) changes nothing here: it is reported to
// whoever listens (`GestureContext.portClicked`), and while the pointer is
// on a point a ghost shows where a connected copy would go only when a
// listener asked for one (`GestureContext.portGhost`). When the answer
// made a node (the selection is then that one new node), a second press of
// a double click makes nothing more and opens the new node's field again.
// A new line dropped on empty canvas asks a host what to make there
// (`GestureContext.requestNode`), when one listens; until it answers the
// line stays drawn to the drop point.
//
// With `abilities.connect` off nothing here is shown or started. With the
// store's `canConnect`, each target in reach is asked about at most once a
// frame: only the points it allows are shown and snapped to; a body it
// refuses takes the nearest point on it that is allowed, or else is shown
// as refused (`ConnectOverlay.refused`), and a drop there changes nothing and
// says the host's reason.

import {
  type DiagramDoc,
  type DiagramEdge,
  type DiagramNode,
  type Id,
  nodeAnchors,
  type Point,
  type Rect,
  type ShapeRegistry,
  type Side,
} from '@drawsmith/core';
import {
  askCanConnect,
  type ConnectionEnd,
  connect,
  createDiagramStore,
  lookup,
  reconnect,
} from '@drawsmith/core/edit';
import { fixedEnd, fixedEndNear } from '@drawsmith/core/routing/edit';
import { backdropIds } from '@drawsmith/core/svg';
import { type SnapPort, snapPort } from '../../../snap';
import type { NewNodeRequest } from '../connected';
import { endFields, endSetting, isSideName } from '../ends';
import type {
  ConnectOverlay,
  EndHandle,
  EndSlide,
  Ghost,
  PortHandle,
  RefusedNode,
} from '../overlay';
import type { Picture } from '../picture';
import { HANDLE_HIT } from './resize';
import type { GestureFactory, Target } from './types';

/** The tool that draws one edge and then gives the pointer back to
 *  `select`. */
export const CONNECT_TOOL = 'connect';
/** The tool that keeps drawing edges until another tool is chosen. */
export const CONNECT_MANY_TOOL = 'connectMany';

/** Side of a connection point as drawn, in screen pixels. */
export const PORT_SIZE = 8;
/** Side of the square round a connection point that a press finds it in,
 *  in screen pixels. */
export const PORT_HIT = 16;
/** How far outside the node's box a connection point sits, in screen
 *  pixels: beyond the reach of the resize handles, which end 12 pixels
 *  out. */
export const PORT_OFFSET = 20;
/** How near a dragged end must come to a connection point to snap to it,
 *  in screen pixels. */
const SNAP_REACH = 12;
/** How near the side of its own node, in screen pixels, an end handle
 *  slides along it: outside the side, and inside it up to a quarter of
 *  the node. The connection points, 20 pixels out, are beyond it. */
const SLIDE_REACH = 12;
/** How far, in screen pixels, an end handle slid along its side must go
 *  from where it was pressed before its drop changes anything. */
const STILL = 4;
/** How far the preview runs straight out of a side, in canvas units. */
const STUB = 16;
/** Above this many drawn edges the preview is a plain line, as the
 *  session's routing stops there too. */
const PLAIN_ABOVE = 300;
/** A second press on the same point this soon after a click that made a
 *  node is the rest of a double click, in milliseconds. */
const AGAIN_MS = 500;
/** How far apart on screen two presses of a double click may be, in
 *  pixels. */
const AGAIN_SLOP = 6;

/** Whether a tool draws edges from a node's body. */
export function isConnectTool(tool: string): boolean {
  return tool === CONNECT_TOOL || tool === CONNECT_MANY_TOOL;
}

/** Whether node `id` can give or take an edge drawn with the pointer: a
 *  drawn node, not locked, in a picture whose positions are the
 *  document's (not a sequence diagram or a mind map). The policy's switch
 *  is the gesture's business. */
export function connectable(
  picture: Picture | null,
  doc: DiagramDoc,
  id: Id
): boolean {
  if (!picture?.editable) return false;
  const found = lookup(doc, id);
  return (
    found?.kind === 'node' &&
    !found.el.locked &&
    !found.el.hidden &&
    picture.node(id) !== undefined
  );
}

/** One connection point of a node: where it attaches on the outline,
 *  where it is drawn outside it, and the way an edge leaves through it. */
export interface PortPlace {
  id: Id;
  port: string;
  /** On the node. */
  at: Point;
  /** Where it is drawn, `offset` canvas units out. */
  x: number;
  y: number;
  /** The way out of the node, a unit vector. */
  out: Point;
}

const SIDE_OUT: Record<string, Point> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

/** The connection points of node `node` drawn in `box`: the middle of
 *  each side, then the ports its shape names. */
export function portPlaces(
  shapes: ShapeRegistry,
  node: DiagramNode,
  box: Rect,
  offset: number
): PortPlace[] {
  const placed = { ...node, x: box.x, y: box.y, w: box.w, h: box.h };
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  return nodeAnchors(shapes, placed).map(a => {
    let out = a.dir ? SIDE_OUT[a.dir] : undefined;
    if (!out) {
      const dx = (a.x - cx) / (box.w || 1);
      const dy = (a.y - cy) / (box.h || 1);
      const len = Math.hypot(dx, dy);
      out = len > 0 ? { x: dx / len, y: dy / len } : { x: 0, y: -1 };
    }
    return {
      id: node.id,
      port: a.name,
      at: { x: a.x, y: a.y },
      x: a.x + out.x * offset,
      y: a.y + out.y * offset,
      out,
    };
  });
}

/** The side of `box` that faces `p`, as the point in its middle and the
 *  way out. */
export function sideFacing(box: Rect, p: Point): { at: Point; out: Point } {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const dx = (p.x - cx) / (box.w || 1);
  const dy = (p.y - cy) / (box.h || 1);
  if (Math.abs(dx) >= Math.abs(dy))
    return dx >= 0
      ? { at: { x: box.x + box.w, y: cy }, out: { x: 1, y: 0 } }
      : { at: { x: box.x, y: cy }, out: { x: -1, y: 0 } };
  return dy >= 0
    ? { at: { x: cx, y: box.y + box.h }, out: { x: 0, y: 1 } }
    : { at: { x: cx, y: box.y }, out: { x: 0, y: -1 } };
}

/**
 * A preview of an edge from `start`, leaving along `out`, to `end`,
 * arriving along `into` when it ends at a node: an orthogonal line with a
 * short straight run at each attached end, or with `plain` a straight one.
 */
export function previewLine(
  start: Point,
  out: Point | null,
  end: Point,
  into: Point | null,
  plain = false
): Point[] {
  if (plain) return [start, end];
  const a = out
    ? { x: start.x + out.x * STUB, y: start.y + out.y * STUB }
    : start;
  const b = into ? { x: end.x - into.x * STUB, y: end.y - into.y * STUB } : end;
  const across = out
    ? Math.abs(out.x) >= Math.abs(out.y)
    : Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
  const intoAcross = into ? Math.abs(into.x) >= Math.abs(into.y) : !across;
  const pts: Point[] = [start, a];
  if (across) {
    if (intoAcross) {
      const mx = (a.x + b.x) / 2;
      pts.push({ x: mx, y: a.y }, { x: mx, y: b.y });
    } else pts.push({ x: b.x, y: a.y });
  } else if (!intoAcross) {
    const my = (a.y + b.y) / 2;
    pts.push({ x: a.x, y: my }, { x: b.x, y: my });
  } else pts.push({ x: a.x, y: b.y });
  pts.push(b, end);
  return pts.filter(
    (p, i) => i === 0 || p.x !== pts[i - 1]?.x || p.y !== pts[i - 1]?.y
  );
}

/** Where a drag would end: a node, and the port on it when it snapped to
 *  one, with the place along that side when the end was slid along it. */
export interface Drop {
  id: Id;
  port?: string;
  at?: number;
}

/** What a drop does: the command to run, or nothing. */
export type DropAction =
  | { type: 'connect'; from: Id; to: Id; fromPort?: string; toPort?: string }
  | {
      type: 'reconnect';
      id: Id;
      end: 'from' | 'to';
      target: Id;
      port?: string;
      at?: number;
    }
  | { type: 'none' };

/** What a drag that started a new edge at `from` (on `fromPort`, or on
 *  the body) does when it ends at `drop`: nothing without a drop, nothing
 *  on its own node unless the pointer left it first (then a loop). */
export function newEdgeDrop(
  from: Id,
  fromPort: string | undefined,
  drop: Drop | null,
  left: boolean
): DropAction {
  if (!drop || (drop.id === from && !left)) return { type: 'none' };
  return {
    type: 'connect',
    from,
    to: drop.id,
    ...(fromPort !== undefined ? { fromPort } : {}),
    ...(drop.port !== undefined ? { toPort: drop.port } : {}),
  };
}

/** What dragging the `end` of `edge` to `drop` does: nothing without a
 *  drop, else that end moves there, with the port it snapped to. */
export function moveEndDrop(
  edge: DiagramEdge,
  end: 'from' | 'to',
  drop: Drop | null
): DropAction {
  if (!drop) return { type: 'none' };
  return {
    type: 'reconnect',
    id: edge.id,
    end,
    target: drop.id,
    ...(drop.port !== undefined ? { port: drop.port } : {}),
    ...(drop.at !== undefined ? { at: drop.at } : {}),
  };
}

/** The edge whose end handles are shown: the one selected element, when
 *  it is a drawn edge that is not locked, in an editable picture. */
function endsEdge(
  picture: Picture | null,
  doc: DiagramDoc,
  selection: readonly Id[]
): { edge: DiagramEdge; points: readonly Point[] } | null {
  if (!picture?.editable || selection.length !== 1) return null;
  const found = lookup(doc, selection[0] as Id);
  if (found?.kind !== 'edge' || found.el.locked) return null;
  const path = picture.edge(found.el.id);
  if (!path || path.points.length < 2) return null;
  return { edge: found.el, points: path.points };
}

function unit(a: Point, b: Point): Point | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx === 0 && dy === 0) return null;
  return Math.abs(dx) >= Math.abs(dy)
    ? { x: Math.sign(dx), y: 0 }
    : { x: 0, y: Math.sign(dy) };
}

interface Run {
  /** A new edge, or an end of an existing one moving. */
  kind: 'new' | 'move';
  /** The node at the end that stays. */
  fixed: Id;
  /** New edges: the port pressed, if any. */
  fixedPort?: string;
  /** Moving an end: the edge, and which end moves. */
  edge?: DiagramEdge;
  end?: 'from' | 'to';
  /** Moving an end: where the end that stays is drawn, and the way out. */
  anchor?: { at: Point; out: Point | null };
  /** Where the pointer is. */
  at: Point;
  /** The pointer has gone past the drag threshold. */
  started: boolean;
  /** The pointer has been clear of the fixed node and its points. */
  left: boolean;
  drop: Drop | null;
  /** Nodes whose points are shown. */
  shown: Id[];
  /** With `canConnect`: the points of those nodes it allows. */
  allowed?: PortPlace[] | undefined;
  /** With `canConnect`: the node under the pointer it refuses, and why. */
  refused: RefusedNode | null;
  pending: boolean;
  /** Cmd (Ctrl elsewhere) held: no snapping to a point, so the end lands
   *  on the body under the pointer, or nowhere. */
  exact: boolean;
  /** Moving an end: the node it is on, when it may slide along that
   *  node's sides. */
  own?: Id | undefined;
  /** Moving an end: where it was pressed. */
  pressedAt?: Point | undefined;
  /** The end sliding along a side of `own` now. */
  slide: Slid | null;
}

/** An end slid along a side of its node: the side, the place (null on the
 *  middle mark, which gives the place back), where it will be drawn, and
 *  the marks it snaps to. */
interface Slid {
  side: Side;
  at: number | null;
  point: Point;
  /** The way the outline runs at the end. */
  along: Point;
  overlay: EndSlide;
}

/** How many places along a side its drawn line is made of. */
const SIDE_STEPS = 32;

function round4(v: number): number {
  return Math.round(v * 10_000) / 10_000;
}

/** Whether `doc` is laid out as a tree, whose stems keep their own rule:
 *  an org chart whose every visible node ends at most one visible edge,
 *  or one that says `tree`. */
function treeDoc(doc: DiagramDoc): boolean {
  if (doc.layout) return doc.layout === 'tree';
  if (doc.kind !== 'org') return false;
  const shown = new Set<Id>();
  for (const n of doc.nodes) if (!n.hidden) shown.add(n.id);
  const ended = new Set<Id>();
  for (const e of doc.edges) {
    if (e.hidden || !shown.has(e.from) || !shown.has(e.to)) continue;
    if (ended.has(e.to)) return false;
    ended.add(e.to);
  }
  return true;
}

/** The node the `end` of `edge` may slide along the sides of: a drawn
 *  node that is not locked, when the other end is on another element and
 *  the diagram is not laid out as a tree. Undefined otherwise: an end on a
 *  frame or a group has no side to slide along, and a loop's ends keep
 *  their own rule. */
export function slidesOn(
  picture: Picture | null,
  doc: DiagramDoc,
  edge: DiagramEdge,
  end: 'from' | 'to'
): Id | undefined {
  const id = end === 'from' ? edge.from : edge.to;
  if (edge.from === edge.to || treeDoc(doc)) return undefined;
  return connectable(picture, doc, id) ? id : undefined;
}

export const createConnect: GestureFactory = ctx => {
  /** Whether node `id` can give or take an edge now: the switch is on and
   *  the node is connectable. */
  const can = (picture: Picture | null, d: DiagramDoc, id: Id): boolean =>
    ctx.allows('connect') && connectable(picture, d, id);
  /** The edge whose end handles are shown, while the switch is on. */
  const endsNow: typeof endsEdge = (picture, d, selection) =>
    ctx.allows('connect') ? endsEdge(picture, d, selection) : null;

  let run: Run | null = null;
  /** The node under the pointer, kept while it is near enough to reach
   *  its points. */
  let hovered: Id | null = null;
  /** After a drop: the preview is kept until the picture with the new
   *  edge is drawn. */
  let settling: {
    picture: Picture;
    preview: readonly Point[];
    head: boolean;
  } | null = null;
  let handles: ConnectOverlay | null = null;
  let handlesKey = '';
  /** The point under the pointer while nothing is pressed. */
  let hoverPort: { id: Id; port: string } | null = null;
  /** The last click that made a node: where on screen, when, and the
   *  node. */
  let clicked: { client: Point; time: number; made: Id } | null = null;
  /** Whether a press at `client` is the rest of a double click on the
   *  point that just made a node: soon after it, and where it was (the new
   *  node's facing point may be drawn there now). */
  const again = (client: Point): boolean =>
    clicked !== null &&
    clock() - clicked.time < AGAIN_MS &&
    Math.abs(client.x - clicked.client.x) <= AGAIN_SLOP &&
    Math.abs(client.y - clicked.client.y) <= AGAIN_SLOP;
  /** A press that is the second of a double click: its release does
   *  nothing. */
  let swallowing = false;
  /** A drop on empty canvas a host is asked about: the line stays drawn
   *  until it answers. */
  let asking: {
    request: NewNodeRequest;
    preview: readonly Point[];
    head: boolean;
  } | null = null;
  const clock = (): number =>
    ctx.element.ownerDocument.defaultView?.performance.now() ?? 0;

  const doc = (): DiagramDoc => ctx.store.getState().doc;

  /** The node an answer to a click just made: the selection is one node
   *  that `before` did not have. */
  function madeNode(before: DiagramDoc): Id | null {
    const st = ctx.store.getState();
    const only = st.selection.length === 1 ? st.selection[0] : undefined;
    if (only === undefined || st.doc === before) return null;
    if (before.nodes.some(n => n.id === only)) return null;
    return st.doc.nodes.some(n => n.id === only) ? only : null;
  }

  /** Nodes whose points are shown while nothing is dragged. */
  function shownNodes(): Id[] {
    const picture = ctx.picture();
    const d = doc();
    const out: Id[] = [];
    const sel = ctx.store.getState().selection;
    if (sel.length === 1 && can(picture, d, sel[0] as Id))
      out.push(sel[0] as Id);
    if (hovered && !out.includes(hovered) && can(picture, d, hovered))
      out.push(hovered);
    return out;
  }

  function placesOf(ids: readonly Id[]): PortPlace[] {
    const picture = ctx.picture();
    if (!picture) return [];
    const d = doc();
    const offset = PORT_OFFSET / ctx.zoom();
    const out: PortPlace[] = [];
    for (const id of ids) {
      const found = lookup(d, id);
      const box = picture.node(id);
      if (found?.kind === 'node' && box)
        out.push(...portPlaces(ctx.shapes, found.el, box, offset));
    }
    return out;
  }

  /** Whether `at` is near enough to node `id` to reach its points. */
  function near(id: Id, at: Point): boolean {
    const b = ctx.picture()?.node(id);
    if (!b) return false;
    const r = (PORT_OFFSET + PORT_HIT) / ctx.zoom();
    return (
      at.x >= b.x - r &&
      at.x <= b.x + b.w + r &&
      at.y >= b.y - r &&
      at.y <= b.y + b.h + r
    );
  }

  /** The host's answer for the moving end of `r` at `end`: true, or the
   *  reason it refused (possibly empty). Asked once per target per frame:
   *  `answers` is emptied as each frame starts. */
  const answers = new Map<string, true | string>();
  function answer(r: Run, end: ConnectionEnd): true | string {
    const asked = ctx.canConnect();
    if (!asked) return true;
    const key = `${end.id}\n${end.port ?? ''}`;
    let a = answers.get(key);
    if (a === undefined) {
      const moving = r.kind === 'move' ? (r.end as 'from' | 'to') : 'to';
      const fixed: ConnectionEnd = {
        id: r.fixed,
        port:
          r.kind === 'new'
            ? r.fixedPort
            : moving === 'to'
              ? r.edge?.fromPort
              : r.edge?.toPort,
      };
      a = askCanConnect(asked, {
        from: moving === 'to' ? fixed : end,
        to: moving === 'to' ? end : fixed,
        dragging: moving,
        edge: r.edge,
        doc: doc(),
      });
      answers.set(key, a);
    }
    return a;
  }

  /** Where a drag would end with the pointer at `at`, the nodes whose
   *  points to show, and with `canConnect` the points it allows and the node it
   *  refuses. */
  function dropAt(
    r: Run,
    at: Point
  ): Pick<Run, 'drop' | 'shown' | 'allowed' | 'refused' | 'slide'> {
    const picture = ctx.picture();
    const index = ctx.index();
    if (!picture || !index)
      return {
        drop: null,
        shown: [],
        allowed: undefined,
        refused: null,
        slide: null,
      };
    const asking = ctx.canConnect() !== undefined;
    const d = doc();
    const zoom = ctx.zoom();
    const ok = (id: Id): boolean =>
      can(picture, d, id) && (r.kind === 'move' || id !== r.fixed || r.left);
    const reach = (PORT_OFFSET + PORT_HIT) / zoom;
    const shown: Id[] = [];
    for (const el of index.inRect({
      x: at.x - reach,
      y: at.y - reach,
      w: 2 * reach,
      h: 2 * reach,
    }))
      if (el.kind === 'node' && ok(el.id) && near(el.id, at)) shown.push(el.id);
    const allows = (p: PortPlace): boolean =>
      answer(r, { id: p.id, port: p.port }) === true;
    const allowed = asking ? placesOf(shown).filter(allows) : undefined;
    const ports: SnapPort[] = (allowed ?? placesOf(shown)).map(p => ({
      id: `${p.id}\n${p.port}`,
      x: p.x,
      y: p.y,
    }));
    const snap = r.exact
      ? { port: null }
      : snapPort(at, ports, { zoom, distance: SNAP_REACH });
    if (snap.port !== null) {
      const cut = snap.port.indexOf('\n');
      return {
        drop: { id: snap.port.slice(0, cut), port: snap.port.slice(cut + 1) },
        shown,
        allowed,
        refused: null,
        slide: null,
      };
    }
    // Along a side of the node the end is on: that side, at that place.
    const slide = slideAt(r, at);
    if (slide)
      return {
        drop: {
          id: r.own as Id,
          port: slide.side,
          ...(slide.at !== null ? { at: slide.at } : {}),
        },
        shown,
        allowed,
        refused: null,
        slide,
      };
    // A backdrop takes a line only at its connection points: a drop on
    // its body, which other nodes stand on, joins it to nothing.
    const backdrops = backdropIds(d);
    const body = index
      .hitTestAll(at, { zoom, tolerance: 0 })
      .find(
        h =>
          h.kind === 'node' &&
          h.part === 'node' &&
          !backdrops.has(h.id) &&
          ok(h.id)
      );
    if (!body) return { drop: null, shown, allowed, refused: null, slide };
    if (!shown.includes(body.id)) shown.push(body.id);
    const said = answer(r, { id: body.id });
    if (said === true)
      return { drop: { id: body.id }, shown, allowed, refused: null, slide };
    // The body is refused: the nearest point on the node that is allowed,
    // else the node is shown as refused, with the first reason given.
    const own = placesOf([body.id]);
    const open = own.filter(allows);
    let best: PortPlace | undefined;
    for (const p of open)
      if (
        !best ||
        Math.hypot(p.x - at.x, p.y - at.y) <
          Math.hypot(best.x - at.x, best.y - at.y)
      )
        best = p;
    if (best)
      return {
        drop: { id: body.id, port: best.port },
        shown,
        allowed: [...(allowed ?? []).filter(p => p.id !== body.id), ...open],
        refused: null,
        slide,
      };
    const box = picture.node(body.id);
    let reason = said;
    for (const p of own) {
      const a = answer(r, { id: p.id, port: p.port });
      if (a !== true) reason ||= a;
    }
    return {
      drop: null,
      shown,
      allowed,
      refused: box
        ? {
            id: body.id,
            box: { x: box.x, y: box.y, w: box.w, h: box.h },
            reason: reason || undefined,
          }
        : null,
      slide,
    };
  }

  /**
   * The side of the moving end's own node, and the place along it, that
   * the pointer at `p` slides the end to: the place `fixedEndNear` gives,
   * drawn on the outline within reach of the pointer (outside it, or
   * inside up to a quarter of the node), so the end follows the outline of
   * any shape, a diamond's slanted edges and a circle's curve included. The
   * place snaps to the side's middle (which gives the place back) and to
   * the place that makes the line straight to the next point of its route
   * beyond the side, both as drawn, unless Cmd or Ctrl is held.
   */
  function slideAt(r: Run, p: Point): Slid | null {
    const own = r.own;
    const picture = ctx.picture();
    const box = own !== undefined ? picture?.node(own) : undefined;
    const found = own !== undefined ? lookup(doc(), own) : undefined;
    if (!box || found?.kind !== 'node' || own === undefined) return null;
    const node = found.el;
    const zoom = ctx.zoom();
    const reach = SLIDE_REACH / zoom;
    const near = fixedEndNear(ctx.shapes, node, box, p, reach);
    if (!near) return null;
    // Deep inside a small node, the pointer means its body.
    const inBox =
      p.x > box.x && p.x < box.x + box.w && p.y > box.y && p.y < box.y + box.h;
    const inner = Math.min(reach, box.w / 4, box.h / 4);
    if (inBox && Math.hypot(near.x - p.x, near.y - p.y) > inner) return null;
    const side = near.side;
    if (
      ctx.canConnect() !== undefined &&
      answer(r, { id: own, port: side }) !== true
    )
      return null;
    const flat = side === 'top' || side === 'bottom';
    const lo = flat ? box.x : box.y;
    const len = (flat ? box.w : box.h) || 1;
    /** Where the place `v` is drawn, with the way the outline runs. */
    const placed = (v: number): { x: number; y: number; along: Point } => {
      const e = fixedEnd(ctx.shapes, node, box, side, v);
      const q = e ? { x: e.x, y: e.y } : { x: near.x, y: near.y };
      const way = fixedEndNear(ctx.shapes, node, box, q, Infinity, { side });
      return { ...q, along: way?.along ?? near.along };
    };
    // The marks: the middle, and where the line runs straight to the next
    // point of its route when that lies beyond this side.
    const marks: number[] = [0.5];
    const beyond = straightPoint(r);
    if (beyond) {
      const c = flat ? beyond.x : beyond.y;
      const outward =
        side === 'top'
          ? beyond.y < box.y
          : side === 'bottom'
            ? beyond.y > box.y + box.h
            : side === 'left'
              ? beyond.x < box.x
              : beyond.x > box.x + box.w;
      const v = round4((c - lo) / len);
      if (outward && v >= 0 && v <= 1 && Math.abs(v - 0.5) * len >= 1)
        marks.push(v);
    }
    const drawn = marks.map(placed);
    let snapped = -1;
    if (!r.exact) {
      let best = SNAP_REACH / zoom;
      drawn.forEach((m, i) => {
        const d = Math.hypot(m.x - near.x, m.y - near.y);
        if (d <= best) {
          best = d;
          snapped = i;
        }
      });
    }
    const at =
      snapped === 0 ? null : snapped > 0 ? (marks[snapped] as number) : near.at;
    const here = snapped >= 0 ? (drawn[snapped] as typeof near) : near;
    // The side as it is drawn: its places from one end to the other.
    const line: Point[] = [];
    for (let i = 0; i <= SIDE_STEPS; i++) {
      const e = fixedEnd(ctx.shapes, node, box, side, i / SIDE_STEPS);
      const last = line[line.length - 1];
      if (e && (!last || last.x !== e.x || last.y !== e.y))
        line.push({ x: e.x, y: e.y });
    }
    return {
      side,
      at,
      point: { x: here.x, y: here.y },
      along: here.along,
      overlay: {
        side,
        line,
        ticks: drawn.map((m, i) => ({
          x: m.x,
          y: m.y,
          along: m.along,
          active: i === snapped,
        })),
      },
    };
  }

  /** Whether an end handle let go along its side is where it was
   *  pressed, give or take a hand's tremor: then nothing changes, so a
   *  press on an automatic end does not set its side. */
  function still(r: Run): boolean {
    const p = r.pressedAt;
    if (!p) return false;
    return Math.hypot(r.at.x - p.x, r.at.y - p.y) * ctx.zoom() < STILL;
  }

  /** The next point of a moving end's route beyond it: its nearest bend
   *  a person set, else where the other end is drawn. */
  function straightPoint(r: Run): Point | null {
    const w = r.edge?.waypoints;
    if (w && w.length > 0)
      return (r.end === 'from' ? w[0] : w[w.length - 1]) ?? null;
    return r.anchor?.at ?? null;
  }

  /** The route a drop would give, by what it would drop on: worked out
   *  once each time the target changes, through the editing router as
   *  the picture drawn after the drop routes it. */
  let routed: { key: string; picture: Picture; points: Point[] | null } | null =
    null;

  /** What the document would be after a drop now, and the edge drawn. */
  function afterDrop(r: Run): { doc: DiagramDoc; id: Id } | null {
    const action =
      r.kind === 'new'
        ? newEdgeDrop(r.fixed, r.fixedPort, r.drop, r.left)
        : r.edge && r.end
          ? moveEndDrop(r.edge, r.end, r.drop)
          : ({ type: 'none' } as DropAction);
    if (action.type === 'none') return null;
    const before = doc();
    const scratch = createDiagramStore({ doc: before });
    if (action.type === 'reconnect') {
      scratch.run(reconnect, {
        id: action.id,
        end: action.end,
        target: action.target,
        ...(action.port !== undefined ? { port: action.port } : {}),
        ...(action.at !== undefined ? { at: action.at } : {}),
      });
      return { doc: scratch.getState().doc, id: action.id };
    }
    const edge = {
      ...(action.fromPort !== undefined ? { fromPort: action.fromPort } : {}),
      ...(action.toPort !== undefined ? { toPort: action.toPort } : {}),
    };
    scratch.run(connect, {
      from: action.from,
      to: action.to,
      ...(Object.keys(edge).length > 0 ? { edge } : {}),
    });
    const had = new Set(before.edges.map(e => e.id));
    const made = scratch.getState().doc.edges.find(e => !had.has(e.id));
    return made ? { doc: scratch.getState().doc, id: made.id } : null;
  }

  /** The route the drop will give, when there is a drop and the session
   *  routes while editing: the same sides, ends and corners. */
  function routedPreview(r: Run, picture: Picture): Point[] | null {
    if (!r.drop) return null;
    const key = [
      r.kind,
      r.fixed,
      r.fixedPort ?? '',
      r.edge?.id ?? '',
      r.end ?? '',
      r.left ? 1 : 0,
      r.drop.id,
      r.drop.port ?? '',
      r.drop.at ?? '',
    ].join('\n');
    if (routed?.key === key && routed.picture === picture) return routed.points;
    const next = afterDrop(r);
    let points: Point[] | null = null;
    if (next)
      points =
        next.doc === doc()
          ? (picture.edge(next.id)?.points.map(p => ({ ...p })) ?? null)
          : ctx.routeAfter(next.doc, next.id);
    routed = { key, picture, points };
    return points;
  }

  /** The preview line for a run, from the edge's `from` end to its `to`
   *  end: the route the drop will give when it drops on something, else a
   *  line to the pointer. */
  function previewOf(r: Run): Point[] {
    const picture = ctx.picture();
    if (!picture) return [];
    const truthful = routedPreview(r, picture);
    if (truthful && truthful.length >= 2) return truthful;
    const plain = picture.geometry.edges.length > PLAIN_ABOVE;
    const fixedBox = picture.node(r.fixed);
    const target = r.drop ? picture.node(r.drop.id) : undefined;
    const targetPlace =
      r.drop?.port !== undefined
        ? placesOf([r.drop.id]).find(p => p.port === r.drop?.port)
        : undefined;
    // Where the moving end goes, and the way into the node there.
    const endAt = (from: Point): { at: Point; into: Point | null } => {
      if (r.slide) {
        const out = SIDE_OUT[r.slide.side] as Point;
        return { at: r.slide.point, into: { x: -out.x, y: -out.y } };
      }
      if (targetPlace)
        return {
          at: targetPlace.at,
          into: { x: -targetPlace.out.x, y: -targetPlace.out.y },
        };
      if (target) {
        const s = sideFacing(target, from);
        return { at: s.at, into: { x: -s.out.x, y: -s.out.y } };
      }
      return { at: r.at, into: null };
    };
    let start: { at: Point; out: Point | null };
    if (r.anchor) start = r.anchor;
    else if (r.fixedPort !== undefined) {
      const p = placesOf([r.fixed]).find(q => q.port === r.fixedPort);
      start = p ? { at: p.at, out: p.out } : { at: r.at, out: null };
    } else if (fixedBox) {
      // From the body: the side facing where the edge is heading.
      const toward = target
        ? { x: target.x + target.w / 2, y: target.y + target.h / 2 }
        : r.at;
      start = sideFacing(fixedBox, toward);
    } else start = { at: r.at, out: null };
    let end = endAt(start.at);
    // A loop leaves and arrives by different sides.
    if (
      r.drop?.id === r.fixed &&
      !targetPlace &&
      target &&
      start.out &&
      end.into &&
      start.out.x === -end.into.x &&
      start.out.y === -end.into.y
    ) {
      const turn = { x: -start.out.y, y: start.out.x };
      const s = sideFacing(target, {
        x: target.x + target.w / 2 + turn.x * target.w,
        y: target.y + target.h / 2 + turn.y * target.h,
      });
      end = { at: s.at, into: { x: -s.out.x, y: -s.out.y } };
    }
    const line = previewLine(start.at, start.out, end.at, end.into, plain);
    return r.kind === 'move' && r.end === 'from' ? line.reverse() : line;
  }

  function headOf(r: Run): boolean {
    if (r.kind === 'new' || !r.edge) return true;
    return r.edge.toHead !== 'none';
  }

  function computeHandles(): ConnectOverlay | null {
    const picture = ctx.picture();
    if (settling) {
      if (picture === settling.picture)
        return {
          ports: [],
          ends: [],
          preview: settling.preview,
          target: null,
          side: null,
          head: settling.head,
          refused: null,
          slide: null,
        };
      settling = null;
    }
    if (!picture?.editable) return null;
    if (asking)
      return {
        ports: [],
        ends: [],
        preview: asking.preview,
        target: null,
        side: null,
        head: asking.head,
        refused: null,
        slide: null,
      };
    if (run?.started) {
      const r = run;
      const ports: PortHandle[] = (r.allowed ?? placesOf(r.shown)).map(p => ({
        id: p.id,
        port: p.port,
        x: p.x,
        y: p.y,
        active: r.drop?.id === p.id && r.drop.port === p.port,
        hovered: false,
      }));
      const box =
        r.drop && r.drop.port === undefined ? picture.node(r.drop.id) : null;
      const preview = previewOf(r);
      const slid = r.slide;
      // A slid end shows its handle where it will be drawn, held as the
      // drop will hold it.
      const ends: EndHandle[] =
        slid && r.end
          ? [
              {
                end: r.end,
                x: slid.point.x,
                y: slid.point.y,
                setting: slid.at === null ? 'side' : 'fixed',
                side: slid.side,
                along: slid.along,
              },
            ]
          : [];
      return {
        ports,
        ends,
        preview,
        target: box ? { x: box.x, y: box.y, w: box.w, h: box.h } : null,
        side: slid ? null : sideOf(r, picture, preview),
        head: headOf(r),
        refused: r.refused,
        slide: slid?.overlay ?? null,
      };
    }
    const ports: PortHandle[] = placesOf(shownNodes()).map(p => ({
      id: p.id,
      port: p.port,
      x: p.x,
      y: p.y,
      active: false,
      hovered: hoverPort?.id === p.id && hoverPort.port === p.port,
    }));
    const st = ctx.store.getState();
    const e = endsNow(picture, st.doc, st.selection);
    const first = e?.points[0];
    const last = e?.points.at(-1);
    const ends: EndHandle[] =
      e && first && last
        ? [
            endHandle(picture, st.doc, e.edge, 'from', first),
            endHandle(picture, st.doc, e.edge, 'to', last),
          ]
        : [];
    if (ports.length === 0 && ends.length === 0) return null;
    return {
      ports,
      ends,
      preview: null,
      target: null,
      side: null,
      head: false,
      refused: null,
      slide: null,
    };
  }

  /** The handle at the `end` of `edge`, drawn at `p`, with how the end is
   *  held. */
  function endHandle(
    picture: Picture,
    d: DiagramDoc,
    edge: DiagramEdge,
    end: 'from' | 'to',
    p: Point
  ): EndHandle {
    const setting = endSetting(edge, end);
    const { port } = endFields(edge, end);
    const id = end === 'from' ? edge.from : edge.to;
    const found = lookup(d, id);
    const box = picture.node(id);
    let side: Side | null = null;
    if (port !== undefined && isSideName(port)) side = port;
    else if (port !== undefined && found?.kind === 'node' && box)
      // A named port: the side it leaves by.
      side = fixedEnd(ctx.shapes, found.el, box, port, undefined)?.side ?? null;
    // The way the outline runs where the end is, for its mark.
    const along =
      side && found?.kind === 'node' && box
        ? (fixedEndNear(ctx.shapes, found.el, box, p, Infinity, { side })
            ?.along ?? null)
        : null;
    return { end, x: p.x, y: p.y, setting, side, along };
  }

  /** The side of the dropped-on node that the preview's moving end lies
   *  on, when the preview is the route the drop gives. */
  function sideOf(
    r: Run,
    picture: Picture,
    preview: readonly Point[]
  ): ConnectOverlay['side'] {
    if (!r.drop || !routed?.points || routed.points !== preview) return null;
    const box = picture.node(r.drop.id);
    const end =
      r.kind === 'move' && r.end === 'from' ? preview[0] : preview.at(-1);
    if (!box || !end) return null;
    const near = (v: number, w: number) => Math.abs(v - w) <= 1;
    const x2 = box.x + box.w;
    const y2 = box.y + box.h;
    if (near(end.x, box.x))
      return { a: { x: box.x, y: box.y }, b: { x: box.x, y: y2 } };
    if (near(end.x, x2)) return { a: { x: x2, y: box.y }, b: { x: x2, y: y2 } };
    if (near(end.y, box.y))
      return { a: { x: box.x, y: box.y }, b: { x: x2, y: box.y } };
    if (near(end.y, y2)) return { a: { x: box.x, y: y2 }, b: { x: x2, y: y2 } };
    return null;
  }

  function portHit(at: Point, ids: readonly Id[]): Target | null {
    const reach = PORT_HIT / 2 / ctx.zoom();
    let best: Target | null = null;
    let far = Number.POSITIVE_INFINITY;
    for (const p of placesOf(ids)) {
      const dx = Math.abs(at.x - p.x);
      const dy = Math.abs(at.y - p.y);
      if (dx > reach || dy > reach) continue;
      const d = dx * dx + dy * dy;
      if (d < far) {
        far = d;
        best = { kind: 'port', id: p.id, port: p.port };
      }
    }
    return best;
  }

  function startRun(
    r: Omit<
      Run,
      | 'started'
      | 'left'
      | 'drop'
      | 'shown'
      | 'refused'
      | 'pending'
      | 'exact'
      | 'slide'
    >,
    exact = false
  ): void {
    run = {
      ...r,
      exact,
      started: false,
      left: false,
      drop: null,
      shown: [],
      refused: null,
      pending: false,
      slide: null,
    };
    settling = null;
  }

  function update(r: Run): void {
    r.pending = false;
    if (r.kind === 'new' && !r.left && !near(r.fixed, r.at)) r.left = true;
    answers.clear();
    Object.assign(r, dropAt(r, r.at));
    ctx.changed();
  }

  function finish(r: Run, client: Point): void {
    const picture = ctx.picture();
    let action: DropAction = { type: 'none' };
    if (r.kind === 'new')
      action = newEdgeDrop(r.fixed, r.fixedPort, r.drop, r.left);
    else if (r.edge && r.end && !(r.slide && still(r)))
      action = moveEndDrop(r.edge, r.end, r.drop);
    const preview = action.type === 'none' ? null : previewOf(r);
    const head = headOf(r);
    run = null;
    if (r.refused) {
      const moving = r.kind === 'move' ? r.end : 'to';
      const there = { id: r.refused.id };
      const fixed = {
        id: r.fixed,
        port:
          r.kind === 'new'
            ? r.fixedPort
            : moving === 'to'
              ? r.edge?.fromPort
              : r.edge?.toPort,
      };
      ctx.refuse({
        from: moving === 'to' ? fixed : there,
        to: moving === 'to' ? there : fixed,
        reason: r.refused.reason,
      });
    }
    let changed = false;
    if (action.type === 'connect') {
      const edge = {
        ...(action.fromPort !== undefined ? { fromPort: action.fromPort } : {}),
        ...(action.toPort !== undefined ? { toPort: action.toPort } : {}),
      };
      const out = ctx.store.run(connect, {
        from: action.from,
        to: action.to,
        ...(Object.keys(edge).length > 0 ? { edge } : {}),
      });
      changed = out.ok && out.changed;
      if (changed && ctx.tool() === CONNECT_TOOL) ctx.setTool('select');
    } else if (action.type === 'reconnect') {
      const out = ctx.store.run(reconnect, {
        id: action.id,
        end: action.end,
        target: action.target,
        ...(action.port !== undefined ? { port: action.port } : {}),
        ...(action.at !== undefined ? { at: action.at } : {}),
      });
      changed = out.ok && out.changed;
    }
    if (changed && picture && preview && ctx.picture() === picture)
      settling = { picture, preview, head };
    // A new line let go over empty canvas: a host may say what to make
    // there.
    if (
      action.type === 'none' &&
      r.kind === 'new' &&
      r.left &&
      !r.refused &&
      ctx.targetAt(r.at).kind === 'empty'
    ) {
      const line = previewOf(r);
      const request = ctx.requestNode(
        {
          client,
          at: r.at,
          from: { id: r.fixed, port: r.fixedPort },
        },
        () => {
          asking = null;
          ctx.changed();
        }
      );
      if (request) asking = { request, preview: line, head };
    }
    ctx.changed();
  }

  return {
    hit(at) {
      const picture = ctx.picture();
      if (!picture?.editable || run) return null;
      const st = ctx.store.getState();
      const e = endsNow(picture, st.doc, st.selection);
      if (e) {
        const reach = HANDLE_HIT / 2 / ctx.zoom();
        const ends = [
          ['to', e.points.at(-1)],
          ['from', e.points[0]],
        ] as const;
        for (const [end, p] of ends)
          if (
            p &&
            Math.abs(at.x - p.x) <= reach &&
            Math.abs(at.y - p.y) <= reach
          )
            return { kind: 'end', id: e.edge.id, end };
      }
      return portHit(at, shownNodes());
    },
    press(input) {
      const t = input.target;
      const tool = input.tool;
      if (tool !== 'select' && !isConnectTool(tool)) return false;
      // The second press of a double click on a point that just made a
      // node.
      if (again(input.client)) {
        swallowing = true;
        return true;
      }
      const picture = ctx.picture();
      const d = doc();
      if (t.kind === 'end') {
        const st = ctx.store.getState();
        const e = endsNow(picture, d, st.selection);
        if (!e || e.edge.id !== t.id) return false;
        const pts = e.points;
        const fixedAt =
          t.end === 'to' ? (pts[0] as Point) : (pts.at(-1) as Point);
        const next = t.end === 'to' ? (pts[1] as Point) : (pts.at(-2) as Point);
        startRun(
          {
            kind: 'move',
            fixed: t.end === 'to' ? e.edge.from : e.edge.to,
            edge: e.edge,
            end: t.end,
            anchor: { at: fixedAt, out: unit(fixedAt, next) },
            at: input.at,
            own: slidesOn(picture, d, e.edge, t.end),
            pressedAt: input.at,
          },
          input.mod
        );
        return true;
      }
      if (t.kind === 'port') {
        if (!can(picture, d, t.id)) return false;

        startRun(
          { kind: 'new', fixed: t.id, fixedPort: t.port, at: input.at },
          input.mod
        );
        return true;
      }
      if (
        isConnectTool(tool) &&
        t.kind === 'element' &&
        t.hit.kind === 'node' &&
        can(picture, d, t.hit.id)
      ) {
        startRun({ kind: 'new', fixed: t.hit.id, at: input.at }, input.mod);
        return true;
      }
      return false;
    },
    move(input) {
      const r = run;
      if (!r) return;
      r.started = true;
      r.at = input.at;
      r.exact = input.mod;
      r.pending = true;
      ctx.schedule();
    },
    frame() {
      if (run?.pending) update(run);
    },
    end(input, moved) {
      if (swallowing) {
        swallowing = false;
        return;
      }
      const r = run;
      if (!r) return;
      if (!moved || !r.started) {
        run = null;
        // A click on a point: told to whoever listens. The press has
        // ended (the session lets go of it before `end`), so a listener
        // may perform a command at once.
        if (r.kind === 'new' && r.fixedPort !== undefined) {
          const before = doc();
          const told = ctx.portClicked({
            from: { id: r.fixed, port: r.fixedPort },
            client: input.client,
            at: input.at,
          });
          const made = told ? madeNode(before) : null;
          if (made !== null) {
            hoverPort = null;
            clicked = { client: input.client, time: clock(), made };
            if (ctx.tool() === CONNECT_TOOL) ctx.setTool('select');
          }
        }
        ctx.changed();
        return;
      }
      r.at = input.at;
      update(r);
      finish(r, input.client);
    },
    doubleClick(input) {
      // The second click of a double click on a point that made a node:
      // nothing more, and not the canvas's own double click; the field
      // the second press closed opens again.
      const c = clicked;
      if (!c || !again(input.client)) return false;
      clicked = null;
      ctx.openField(c.made);
      return true;
    },
    cancel() {
      swallowing = false;
      if (!run) return;
      run = null;
      ctx.changed();
    },
    key(e, down) {
      if (asking && down && e.key === 'Escape') {
        e.preventDefault();
        asking.request.cancel();
        return true;
      }
      if (run && (e.key === 'Meta' || e.key === 'Control')) {
        // Snapping to points off or on again where the pointer is.
        run.exact = down;
        run.pending = true;
        ctx.schedule();
        return true;
      }
      if (!down || e.key !== 'Escape' || run || !isConnectTool(ctx.tool()))
        return false;
      e.preventDefault();
      ctx.setTool('select');
      return true;
    },
    hover(at, target) {
      const onPort =
        at && target?.kind === 'port'
          ? { id: target.id, port: target.port }
          : null;
      if (onPort?.id !== hoverPort?.id || onPort?.port !== hoverPort?.port) {
        hoverPort = onPort;
        ctx.changed();
      }
      let next: Id | null = null;
      if (at && target) {
        const d = doc();
        const picture = ctx.picture();
        if (target.kind === 'port') next = target.id;
        else if (
          target.kind === 'element' &&
          target.hit.kind === 'node' &&
          can(picture, d, target.hit.id)
        )
          next = target.hit.id;
        else if (hovered && can(picture, d, hovered) && near(hovered, at))
          next = hovered;
      }
      if (next === hovered) return;
      hovered = next;
      ctx.changed();
    },
    overlay() {
      const next = computeHandles();
      const key = next ? JSON.stringify(next) : '';
      if (key !== handlesKey) {
        handlesKey = key;
        handles = next;
      }
      // Where a click on the point under the pointer would put its node.
      const hp = hoverPort;
      const ghost: Ghost | null =
        hp && !run && !asking && handles?.ports.some(p => p.hovered)
          ? ctx.portGhost(hp.id, hp.port)
          : null;
      if (!handles && !ghost) return null;
      return {
        ...(handles ? { connect: handles } : {}),
        ...(ghost ? { ghost } : {}),
      };
    },
    cursor(t) {
      if (run) return 'crosshair';
      if (t?.kind === 'port' || t?.kind === 'end') return 'crosshair';
      if (
        t?.kind === 'element' &&
        t.hit.kind === 'node' &&
        isConnectTool(ctx.tool()) &&
        can(ctx.picture(), doc(), t.hit.id)
      )
        return 'crosshair';
      return null;
    },
  };
};
