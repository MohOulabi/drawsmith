/* Routing for a document being edited. It keeps one router for the life of
   an editing session so that moving a node reroutes only the edges the move
   affects, a few at a time within a frame's budget while the pointer is
   down, and everything exactly when it is let go. Each call hands back the
   edge paths that changed, with their labels placed clear of every label
   that did not.

   It knows nothing of pointers, frames or any UI framework: the host calls
   `move` when boxes change, `step` once per animation frame and `settle`
   on drop. A read-only page never loads it. */

import type { EdgePath, Rect } from '../geometry/types';
import type { DiagramDoc, Id } from '../model/types';
import {
  createRouter,
  type EdgeRequest,
  type Frame,
  type LabelSlot,
  type Obstacle,
  type Router,
} from '../router';
import {
  DocRouting,
  type RoutingBoxes,
  type RoutingOptions,
  type RoutingSizes,
} from './input';

/** A node or group's new box. Width and height default to the old ones. */
export interface BoxChange {
  id: Id;
  x: number;
  y: number;
  w?: number;
  h?: number;
}

/** What a step of rerouting gives back. */
export interface RoutingStep {
  /** True when no edge is left waiting for a new route. */
  done: boolean;
  /** The paths that changed since the last call, in document order. */
  changed: EdgePath[];
}

/** A router for one document while it is edited. */
export interface EditRouter {
  /** Every drawn edge's current path, in document order. */
  paths(): EdgePath[];
  /** Tells the router that nodes or group frames moved or were resized.
   *  Edges the change affects are marked; straight and curved edges at a
   *  moved end are redrawn at the next `step`. Nothing is rerouted yet. */
  move(changes: readonly BoxChange[]): void;
  /** Reroutes marked edges until `timeUp` says the frame's time is up (at
   *  least one per call). Edges still waiting keep their old route with
   *  the moved end carried along. */
  step(timeUp?: () => boolean): RoutingStep;
  /** Reroutes every marked edge exactly and settles every corridor, for
   *  when the drag ends. Gives back the paths that changed. */
  settle(): EdgePath[];
}

function same(a: EdgePath | undefined, b: EdgePath): boolean {
  if (!a || a.points.length !== b.points.length) return false;
  for (let i = 0; i < a.points.length; i++) {
    const p = a.points[i];
    const q = b.points[i];
    if (!p || !q || p.x !== q.x || p.y !== q.y) return false;
  }
  return true;
}

/**
 * A router for `doc` as laid out in `boxes` (a `Geometry`'s nodes and
 * groups), whose labels have the sizes in `sizes`. Its first paths are the
 * ones `routeDoc` gives for the same input.
 */
export function createEditRouter(
  doc: DiagramDoc,
  boxes: RoutingBoxes,
  sizes: RoutingSizes,
  options: RoutingOptions = {}
): EditRouter {
  const r = new DocRouting(doc, boxes, sizes, options);
  const input = r.input();
  const requests = new Map<Id, EdgeRequest>(input.edges.map(e => [e.id, e]));
  const router: Router = createRouter(input, r.options);
  const current = new Map<Id, EdgePath>();
  for (const p of r.read(router.routes())) current.set(p.id, p);
  const frames = new Set(input.frames?.map(f => f.id) ?? []);
  const nodes = new Set(r.nodes.map(n => n.id));
  /** Plain edges with an end that moved, to redraw at the next step. */
  const plainDirty = new Set<Id>();

  const collect = (): EdgePath[] => {
    const routes = router.routes();
    const fresh = new Map<Id, EdgePath>();
    const slots = new Map<Id, LabelSlot[]>();
    const edgeById = new Map(r.edges.map(e => [e.id, e]));
    for (const route of routes) {
      const e = edgeById.get(route.id);
      if (!e) continue;
      const path = r.path(route, e);
      if (same(current.get(route.id), path)) continue;
      fresh.set(route.id, path);
      if (route.slots) slots.set(route.id, route.slots);
    }
    for (const id of plainDirty) {
      const e = edgeById.get(id);
      const path = e && r.plain(e);
      if (path) fresh.set(id, path);
    }
    plainDirty.clear();
    if (fresh.size === 0) return [];
    // Labels of the edges that did not change stay where they are, and
    // the new ones keep clear of them.
    const taken: Rect[] = [];
    for (const [id, p] of current)
      if (!fresh.has(id) && p.label) taken.push(p.label);
    const all = r.edges
      .map(e => fresh.get(e.id) ?? current.get(e.id))
      .filter((p): p is EdgePath => p !== undefined);
    r.placeLabels(all, slots, new Set(fresh.keys()), taken);
    for (const [id, p] of fresh) current.set(id, p);
    return r.edges
      .map(e => fresh.get(e.id))
      .filter((p): p is EdgePath => p !== undefined);
  };

  return {
    paths() {
      return r.edges
        .map(e => current.get(e.id))
        .filter((p): p is EdgePath => p !== undefined);
    },
    move(changes) {
      const moved: (Obstacle | Frame)[] = [];
      const ids = new Set<Id>();
      for (const c of changes) {
        const box = r.boxes.get(c.id);
        if (!box) continue;
        box.x = c.x;
        box.y = c.y;
        if (c.w !== undefined) box.w = c.w;
        if (c.h !== undefined) box.h = c.h;
        ids.add(c.id);
        if (frames.has(c.id))
          moved.push({ id: c.id, x: box.x, y: box.y, w: box.w, h: box.h });
        else if (nodes.has(c.id)) moved.push(r.obstacle(c.id, box));
      }
      for (const e of r.edges) {
        if (!ids.has(e.from) && !ids.has(e.to)) continue;
        const req = requests.get(e.id);
        if (!req) {
          plainDirty.add(e.id);
          continue;
        }
        /* An exact port is a point on the canvas; the router keeps it
           where it was given, so a port on a moved node is carried along
           here, in the request the router holds. */
        const now = r.request(e);
        if (now.from.port) req.from.port = now.from.port;
        if (now.to.port) req.to.port = now.to.port;
      }
      router.move(moved);
    },
    step(timeUp) {
      const done = router.step(timeUp);
      return { done, changed: collect() };
    },
    settle() {
      router.settle();
      return collect();
    },
  };
}
