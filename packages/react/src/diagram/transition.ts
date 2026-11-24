// Moving from one drawing of a diagram to the next without a jump. When a
// new scene shares most of its nodes with the one on screen, each item that
// moved is drawn at once in its new place and then carried there from where
// it was, with a CSS transform that runs out to nothing; new items fade in;
// lines that were redrawn cross-fade with their old selves. Only transform
// and opacity change, through the browser's own animations (no frame loop of
// ours), so nothing runs once the movement is over, and a reader who prefers
// reduced motion gets the new picture at once.
//
// Items whose drawing did not change keep the very same record, so React
// leaves their elements alone.

import type { Geometry, Id } from '@drawsmith/core';
import type { Scene, SceneItem } from '@drawsmith/core/svg';
import { CULL_ABOVE } from './cull';

/** A drawing on screen: its scene and where layout put everything. */
export interface Drawing {
  scene: Scene;
  geometry: Geometry;
}

/** A scale and a shift, `x' = a x + e`, `y' = d y + f`: what carries an
 *  item from its new place back to where it was. */
export interface Shift {
  a: number;
  d: number;
  e: number;
  f: number;
}

/** How to go from the drawing on screen to the next. */
export interface TransitionPlan {
  /** The scene to draw: the new one, with every item that did not change
   *  replaced by the record already on screen. */
  scene: Scene;
  /** The scene on screen before, for the items that fade out. */
  before: Scene | null;
  /** Items that moved, by key, with the shift back to their old place. */
  moves: Map<string, Shift>;
  /** Items that grew round where they were, by key, with the shift back
   *  to their old place: drawn at once where they are, unless still moving
   *  from an earlier plan, when they carry on from where they are. */
  grew?: Map<string, Shift>;
  /** Items that are new, by key: they fade in. */
  fresh: Set<string>;
  /** Lines and labels drawn anew in a large rearrangement, by key: they
   *  fade in as their old selves fade out. */
  redrawn: Set<string>;
  /** Positions in `before.items` of the items that fade out. */
  leaving: Set<number>;
  /** A large rearrangement (the layout done afresh), as opposed to a few
   *  nodes making room: slower, and lines cross-fade. */
  large: boolean;
  /** The longest move, in canvas units, along either axis. */
  farthest: number;
}

/** Timings, in ms. A few nodes making room for a new one move briefly; a
 *  diagram laid out afresh moves once, slowly, with lines fading out first
 *  and back in as the nodes arrive. */
export const SMALL_MOTION = { move: 300, fadeIn: 240, delay: 0 } as const;
export const LARGE_MOTION = {
  move: 900,
  fadeOut: 300,
  fadeIn: 360,
  delay: 540,
} as const;
/** The fastest an item may travel on screen, on average, in pixels per
 *  ms: a longer way takes longer, up to `LONGEST_MOVE`, so nothing ever
 *  streaks across the view. About 8 pixels a frame on average and 14 at
 *  the fastest. */
const SPEED = 0.45;
const LONGEST_MOVE = 1400;
const SMALL_EASE = 'cubic-bezier(0.25, 0.1, 0.25, 1)';
const LARGE_EASE = 'cubic-bezier(0.45, 0, 0.55, 1)';

/** A move further than this, in canvas units, makes a rearrangement
 *  large. The keeper moves nodes by a gap or two to make room. */
const LARGE_SHIFT = 120;

/** The key `SceneItems` gives an item, and that the DOM can give back:
 *  `<part>:<kind>:<id>`. Items without an id are never animated. */
export function itemKey(item: SceneItem): string | null {
  return item.id === undefined ? null : `${item.part}:${item.kind}:${item.id}`;
}

function sameItem(a: SceneItem, b: SceneItem): boolean {
  return (
    a.kind === b.kind &&
    a.part === b.part &&
    a.id === b.id &&
    JSON.stringify(a.elements) === JSON.stringify(b.elements)
  );
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function shiftOf(from: Box, to: Box, scale: boolean): Shift {
  const a = scale && to.w > 0 ? from.w / to.w : 1;
  const d = scale && to.h > 0 ? from.h / to.h : 1;
  return { a, d, e: from.x - to.x * a, f: from.y - to.y * d };
}

/** Whether `outer` holds all of `inner`. */
function holds(outer: Box, inner: Box): boolean {
  return (
    outer.x <= inner.x &&
    outer.y <= inner.y &&
    outer.x + outer.w >= inner.x + inner.w &&
    outer.y + outer.h >= inner.y + inner.h
  );
}

function isStill(s: Shift): boolean {
  return (
    Math.abs(s.a - 1) < 1e-6 &&
    Math.abs(s.d - 1) < 1e-6 &&
    Math.abs(s.e) < 0.01 &&
    Math.abs(s.f) < 0.01
  );
}

/** A plan that animates nothing: the new scene as it is. */
function still(scene: Scene): TransitionPlan {
  return {
    scene,
    before: null,
    moves: new Map(),
    fresh: new Set(),
    redrawn: new Set(),
    leaving: new Set(),
    large: false,
    farthest: 0,
  };
}

/** Whether two drawings are mostly the same diagram: at least half the
 *  nodes of each are in the other (the rule `drawDiagram` uses). */
function mostlySame(a: Geometry, b: Geometry): boolean {
  const ids = new Set(a.nodes.map(n => n.id));
  let shared = 0;
  for (const n of b.nodes) if (ids.has(n.id)) shared++;
  return shared > 0 && 2 * shared >= Math.max(a.nodes.length, b.nodes.length);
}

/**
 * How to go from the drawing on screen to the next: which items move and
 * from where, which fade in and out. A different diagram, a scene too large
 * to be worth animating (it is culled, and most of it is out of view), or no
 * drawing before, gives a plan that animates nothing.
 */
export function planTransition(
  before: Drawing | null,
  next: Drawing
): TransitionPlan {
  if (
    !before ||
    before.scene === next.scene ||
    before.scene.items.length > CULL_ABOVE ||
    next.scene.items.length > CULL_ABOVE ||
    !mostlySame(before.geometry, next.geometry)
  )
    return still(next.scene);

  const old = new Map<string, { item: SceneItem; at: number }>();
  before.scene.items.forEach((item, at) => {
    const key = itemKey(item);
    if (key !== null) old.set(key, { item, at });
  });
  const oldNodes = new Map<Id, Box>(before.geometry.nodes.map(n => [n.id, n]));
  const newNodes = new Map<Id, Box>(next.geometry.nodes.map(n => [n.id, n]));
  const oldGroups = new Map<Id, Box>(
    before.geometry.groups.map(g => [g.id, g])
  );
  const newGroups = new Map<Id, Box>(next.geometry.groups.map(g => [g.id, g]));

  const plan = still(next.scene);
  plan.before = before.scene;
  const changedLines: [string, number][] = [];
  const kept = new Set<string>();
  let largest = 0;
  const items = next.scene.items.map((item, i) => {
    const key = itemKey(item);
    if (key === null) {
      // The background, which has no id: the same record if unchanged.
      const was = before.scene.items[i];
      return was && sameItem(was, item) ? was : item;
    }
    const was = old.get(key);
    if (!was) {
      plan.fresh.add(key);
      return item;
    }
    kept.add(key);
    if (sameItem(was.item, item)) return was.item;
    const id = item.id as Id;
    let shift: Shift | null = null;
    if (item.part === 'frame' || item.part === 'frame-title') {
      const from = oldGroups.get(id);
      const to = newGroups.get(id);
      if (from && to) shift = shiftOf(from, to, item.part === 'frame');
    } else if (item.kind === 'node' || item.part === 'collapsed') {
      const from = oldNodes.get(id) ?? oldGroups.get(id);
      const to = newNodes.get(id) ?? newGroups.get(id);
      // A box that grew round where it was (a fragment taking a message
      // further left, an entity given its rows) is drawn at once where it
      // is: carried from its old corner it would slide into place.
      if (from && to) {
        shift = shiftOf(from, to, false);
        if (holds(to, from)) {
          if (!isStill(shift)) {
            plan.grew ??= new Map();
            plan.grew.set(key, shift);
          }
          shift = null;
        }
      }
    } else if (item.kind === 'edge') changedLines.push([key, was.at]);
    if (shift && !isStill(shift)) {
      plan.moves.set(key, shift);
      largest = Math.max(largest, Math.abs(shift.e), Math.abs(shift.f));
    }
    return item;
  });
  const same =
    items.length === before.scene.items.length &&
    items.every((item, i) => item === before.scene.items[i]) &&
    JSON.stringify({ ...next.scene, items: [] }) ===
      JSON.stringify({ ...before.scene, items: [] });
  // Nothing changed: the scene on screen stays, and so does every element.
  if (same) return still(before.scene);
  plan.scene = { ...next.scene, items };
  plan.large = largest > LARGE_SHIFT;
  plan.farthest = largest;
  // In a large rearrangement a line's old route crosses the picture while
  // its nodes travel, so it fades out and its new route fades in as they
  // arrive. When a few nodes make room, routes change by a little and are
  // simply redrawn.
  if (plan.large)
    for (const [key, at] of changedLines) {
      plan.redrawn.add(key);
      plan.leaving.add(at);
    }
  for (const [key, { at }] of old) if (!kept.has(key)) plan.leaving.add(at);
  return plan;
}

/** Whether the reader asked for less motion. False where it cannot be
 *  known (a server, a test). */
export function prefersReducedMotion(): boolean {
  return (
    typeof matchMedia === 'function' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function css(s: Shift): string {
  return `matrix(${s.a}, 0, 0, ${s.d}, ${s.e}, ${s.f})`;
}

/** The transform an element shows at this moment, part way through a
 *  movement: a scale and a shift, or null for none. */
function currentShift(el: Element): Shift | null {
  const t = getComputedStyle(el).transform;
  const m = /^matrix\(([^)]+)\)$/.exec(t ?? '');
  if (!m) return null;
  const [a, , , d, e, f] = (m[1] as string).split(',').map(Number);
  if (![a, d, e, f].every(Number.isFinite)) return null;
  return { a: a as number, d: d as number, e: e as number, f: f as number };
}

/** `outer` after `inner`. */
function compose(outer: Shift, inner: Shift): Shift {
  return {
    a: outer.a * inner.a,
    d: outer.d * inner.d,
    e: outer.a * inner.e + outer.e,
    f: outer.d * inner.f + outer.f,
  };
}

/** What a viewer remembers between plans: the movement each element is
 *  making, so a new plan carries it on from where it is. */
export type Movements = WeakMap<Element, Animation>;

/**
 * Starts the plan's movements on the items drawn inside `layer` (each a
 * `<g>` with `data-drawsmith-kind`, `data-drawsmith-id` and a `drawsmith-<part>` class, as
 * `SceneItems` draws them, or an element with `data-drawsmith-part`, as a host's
 * content is placed). Call it after the new scene is in the page and
 * before the browser paints. An element still moving from an earlier plan
 * starts from where it is now. Does nothing where the browser has no
 * element animations.
 */
export function startTransition(
  layer: Element,
  plan: TransitionPlan,
  moving: Movements,
  zoom = 1
): void {
  const timing = plan.large ? LARGE_MOTION : SMALL_MOTION;
  const ease = plan.large ? LARGE_EASE : SMALL_EASE;
  const pace = (units: number): number =>
    Math.min(LONGEST_MOVE, Math.max(timing.move, (units * zoom) / SPEED));
  // Everything in one plan moves together, at the pace of the longest move.
  const together = pace(plan.farthest);
  // In a large rearrangement new lines wait until the nodes are most of
  // the way there, so no line is drawn to where a node is not yet.
  const delay = plan.large ? together * 0.75 : timing.delay;
  for (const el of layer.children) {
    if (typeof (el as Partial<Element>).animate !== 'function') return;
    const kind = el.getAttribute('data-drawsmith-kind');
    const id = el.getAttribute('data-drawsmith-id');
    if (kind === null || id === null) continue;
    // A host's content names its part; a scene item has it as its class.
    const part =
      el.getAttribute('data-drawsmith-part') ??
      (el.getAttribute('class') ?? '').replace(/^drawsmith-/, '');
    const key = `${part}:${kind}:${id}`;
    let shift = plan.moves.get(key) ?? null;
    const running = moving.get(el);
    if (running && running.playState === 'running') {
      const now = currentShift(el);
      running.cancel();
      const step = shift ?? plan.grew?.get(key) ?? null;
      if (now) shift = step ? compose(now, step) : now;
    }
    if (shift && !isStill(shift)) {
      // One carried on from an earlier plan may have further to go.
      const plain = shift.a === 1 && shift.d === 1;
      const far = plain ? Math.max(Math.abs(shift.e), Math.abs(shift.f)) : 0;
      moving.set(
        el,
        el.animate([{ transform: css(shift) }, { transform: 'none' }], {
          duration: Math.max(together, pace(far)),
          easing: ease,
        })
      );
    }
    if (plan.fresh.has(key) || plan.redrawn.has(key))
      // From nothing to the item's own opacity, whatever that is: one
      // keyframe at the start, and the browser ends on the value it has.
      el.animate([{ opacity: 0, offset: 0 }], {
        duration: timing.fadeIn,
        delay,
        easing: 'ease-out',
        fill: 'backwards',
      });
  }
}

/** Fades out the layer of items leaving, then calls `done`. */
export function fadeOut(layer: Element, done: () => void): void {
  if (typeof (layer as Partial<Element>).animate !== 'function') {
    done();
    return;
  }
  const a = layer.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: LARGE_MOTION.fadeOut,
    easing: 'ease-in',
    fill: 'forwards',
  });
  a.onfinish = done;
}
