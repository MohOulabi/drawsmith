// Drawing only what is in view. A large diagram keeps the items near the
// view in the page and leaves the rest out, so panning and zooming repaint
// hundreds of elements instead of tens of thousands. The view is checked
// every frame without React; React draws again only when the view nears
// the edge of what is drawn, and then only the items that came into it are
// created. Edges that reach far out of what is drawn are cut to it (see
// clip-line.ts).

import type {
  DefaultLayout,
  DiagramDoc,
  Geometry,
  Id,
  Kind,
  ShapeCorners,
  ShapeDefinition,
} from '@drawsmith/core';
import type { DiagramIndex } from '@drawsmith/core/diagram-index';
import type { Scene } from '@drawsmith/core/svg';
import { useEffect, useMemo, useRef, useState } from 'react';
import { defaultLayoutKey } from './input-key';

/**
 * Scenes with more items than this are culled; smaller ones are drawn
 * whole, as before, and never load the index. An item is one node, one
 * edge line, one edge's labels or one frame, so 1,500 items is a diagram of
 * about 400 to 500 nodes. Below it, every frame of a pan already fits in a
 * fraction of a frame's time, and culling would only add work (and a
 * redraw whenever the view moves far).
 * @internal
 */
export const CULL_ABOVE = 1500;

/** A box in canvas units. */
export interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What is drawn now, in canvas units, and which items that is. */
export interface Drawn {
  box: ViewBox;
  items: ReadonlySet<number>;
  /** Edge lines among them that reach out of `box`, drawn cut to it. */
  cut: ReadonlySet<number>;
}

/** The index of one scene, with where each of its parts sits in the
 *  scene. */
export interface Prepared {
  scene: Scene;
  index: DiagramIndex;
  /** For each part of the index, its position in `scene.items`. */
  slots: Int32Array;
  /** Positions of scene items the index does not know (the background,
   *  anything new): always drawn. */
  always: number[];
  /** Positions of each node's items. */
  nodes: Map<Id, number[]>;
  /** The box of each edge line, by its position in the scene. */
  lines: Map<number, ViewBox>;
}

function inside(a: ViewBox, b: ViewBox): boolean {
  return (
    a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h
  );
}

function grow(r: ViewBox, d: number): ViewBox {
  return { x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d };
}

/** Matches the parts of an index to the items of the scene they were
 *  built for. */
export function prepare(scene: Scene, index: DiagramIndex): Prepared {
  const positions = new Map<string, number>();
  const nodes = new Map<Id, number[]>();
  scene.items.forEach((item, i) => {
    if (item.id === undefined) return;
    positions.set(`${item.part}\u0000${item.kind}\u0000${item.id}`, i);
    if (item.kind === 'node')
      nodes.set(item.id, [...(nodes.get(item.id) ?? []), i]);
  });
  const slots = new Int32Array(index.items.length).fill(-1);
  const known = new Set<number>();
  const lines = new Map<number, ViewBox>();
  index.items.forEach((part, i) => {
    const at = positions.get(`${part.part}\u0000${part.kind}\u0000${part.id}`);
    if (at !== undefined) {
      slots[i] = at;
      known.add(at);
      if (part.part === 'edge') lines.set(at, part.box);
    }
  });
  const always: number[] = [];
  scene.items.forEach((_, i) => {
    if (!known.has(i)) always.push(i);
  });
  return { scene, index, slots, always, nodes, lines };
}

/**
 * What to draw for a view: `keep` when what is drawn still covers it with
 * room to spare, null for everything (the view takes in the whole
 * diagram), or a new set of items, those within half a view of it.
 */
export function plan(
  p: Prepared,
  drawn: Drawn | null,
  box: ViewBox
): Drawn | null | 'keep' {
  if (!(box.w > 0 && box.h > 0)) return 'keep';
  const vb = p.scene.viewBox;
  const all: ViewBox = { x: vb.x, y: vb.y, w: vb.w, h: vb.h };
  const margin = Math.max(box.w, box.h) / 2;
  const area = grow(box, margin);
  if (drawn) {
    const covered = inside(box, grow(drawn.box, -margin / 2));
    const tight = drawn.box.w * drawn.box.h <= 16 * area.w * area.h;
    if (covered && tight) return 'keep';
  } else if (inside(all, grow(box, margin / 2))) return 'keep';
  if (inside(all, area)) return drawn ? null : 'keep';
  const items = new Set<number>(p.always);
  const cut = new Set<number>();
  for (const i of p.index.inView(area)) {
    const at = p.slots[i] as number;
    if (at < 0) continue;
    items.add(at);
    const line = p.lines.get(at);
    if (line && !inside(line, area)) cut.add(at);
  }
  return { box: area, items, cut };
}

/** Options for `useCulling`. */
export interface CullingOptions {
  scene: Scene | null;
  doc: DiagramDoc | undefined;
  geometry: Geometry | undefined;
  /** False on a server, before mounting, and for a still picture: then
   *  everything is drawn, as the server drew it. */
  live: boolean;
  /** Build the index for a small diagram too (for clicks). */
  wantIndex: boolean;
  /** The corner scale the scene was drawn on, so nodes are hit by the
   *  outline drawn. Absent: the default theme's. */
  corners?: ShapeCorners | undefined;
  /** The host's own shapes the scene was drawn with, which the index
   *  hits by their outlines. */
  shapes?: readonly ShapeDefinition[] | undefined;
  /** The host's kinds the scene was drawn with, whose own shapes the
   *  index hits as it hits the host's. */
  kinds?: readonly Kind[] | undefined;
  /** The layout of a document that names none, as the scene was drawn
   *  with: it decides which folded branches the index leaves out. */
  defaultLayout?: DefaultLayout | undefined;
  /** Nodes always drawn, wherever the view is: the one in the tab order
   *  and the one with focus, so the keyboard can always reach them. */
  pinned: readonly (Id | null | undefined)[];
}

/** What `useCulling` gives back. */
export interface Culling {
  /** Positions in `scene.items` to draw; undefined: all of them. */
  visible: ReadonlySet<number> | undefined;
  /** Edge lines to draw cut to a box, because they reach far out of it. */
  cut: { box: ViewBox; items: ReadonlySet<number> } | undefined;
  /** The index, once built, for hit testing. */
  index: DiagramIndex | null;
  /** Tells it what part of the diagram is in view, in canvas units. Call
   *  it every frame the view moves; it draws again only when needed. */
  view(box: ViewBox): void;
  /** While held, the set drawn is kept whatever the view: a view drawn
   *  merged from far away (see far.ts) shows none of it but the nodes a
   *  keyboard reaches, so nothing is created as it moves. */
  hold(on: boolean): void;
}

/**
 * Keeps the set of items to draw for a scene: everything for a small one,
 * and for a large one the items within half a view of the view on every
 * side. That set is replaced when the view comes within a quarter of a view
 * of its edge, or has shrunk to a sixteenth of it, so a steady pan draws
 * again every few hundred pixels and the edges never show a gap.
 */
export function useCulling(options: CullingOptions): Culling {
  const {
    scene,
    doc,
    geometry,
    live,
    wantIndex,
    pinned,
    corners,
    shapes,
    kinds,
  } = options;
  // Kept while it says the same, so one written in place on every render
  // does not build the index again.
  const kept = useRef(options.defaultLayout);
  if (
    defaultLayoutKey(kept.current) !== defaultLayoutKey(options.defaultLayout)
  )
    kept.current = options.defaultLayout;
  const defaultLayout = kept.current;
  const big = scene !== null && scene.items.length > CULL_ABOVE;
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const current = prepared?.scene === scene ? prepared : null;

  // The index is built off the first paint, from the engine already
  // loaded for drawing, and only for scenes that need it.
  useEffect(() => {
    if (!live || !scene || !doc || !geometry || !(big || wantIndex)) return;
    let alive = true;
    Promise.all([
      import('@drawsmith/core'),
      import('@drawsmith/core/diagram-index'),
    ])
      .then(([core, g]) => {
        if (!alive) return;
        const index = g.createDiagramIndex(doc, geometry, {
          shapes: core.withCorners(
            core.shapeRegistry(core.shapesWithKinds(shapes, kinds)),
            corners
          ),
          defaultLayout,
        });
        setPrepared(prepare(scene, index));
      })
      .catch(() => {
        // Without the index the diagram is drawn whole, as it was.
      });
    return () => {
      alive = false;
    };
  }, [
    live,
    scene,
    doc,
    geometry,
    big,
    wantIndex,
    corners,
    shapes,
    kinds,
    defaultLayout,
  ]);

  // A new scene is drawn whole until its own view says otherwise.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on a new scene only
  useEffect(() => {
    setDrawn(null);
  }, [scene]);

  const state = useRef({
    current,
    big,
    live,
    drawn,
    last: null as ViewBox | null,
    held: false,
  });
  state.current.current = current;
  state.current.big = big;
  state.current.live = live;
  state.current.drawn = drawn;

  const view = useRef((box: ViewBox): void => {
    const s = state.current;
    s.last = box;
    const p = s.current;
    if (!p || !s.big || !s.live || s.held) return;
    const next = plan(p, s.drawn, box);
    if (next === 'keep') return;
    s.drawn = next;
    setDrawn(next);
  }).current;

  // The index arrived, or a new one: apply the last view the host gave.
  useEffect(() => {
    const last = state.current.last;
    if (current && last) view(last);
  }, [current, view]);

  const [first, second] = pinned;
  const visible = useMemo(() => {
    if (!current || !drawn || !big || !live) return undefined;
    const out = new Set(drawn.items);
    for (const id of [first, second])
      if (id != null) for (const i of current.nodes.get(id) ?? []) out.add(i);
    return out;
  }, [current, drawn, big, live, first, second]);

  const cut = useMemo(
    () =>
      visible && drawn && drawn.cut.size > 0
        ? { box: drawn.box, items: drawn.cut }
        : undefined,
    [visible, drawn]
  );

  const hold = useRef((on: boolean): void => {
    const s = state.current;
    if (s.held === on) return;
    s.held = on;
    if (!on && s.last) view(s.last);
  }).current;

  return { visible, cut, index: current?.index ?? null, view, hold };
}
