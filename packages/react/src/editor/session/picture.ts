// What the editor shows: a document with the sizes it was measured at, the
// geometry it is drawn from and the scene drawn from that, kept together so
// that moving a few nodes changes only their boxes, the frames round them,
// the edges they touch and the scene items of those, and nothing else.
//
// Records are replaced, never changed in place: a geometry handed to the
// router or a scene item handed to a renderer stays as it was given.

import type {
  DiagramDoc,
  DiagramNode,
  EdgePath,
  Geometry,
  GroupBox,
  Id,
  NodeBox,
  Point,
  Rect,
  Size,
} from '@drawsmith/core';
import type { BoxChange } from '@drawsmith/core/routing/edit';
import {
  buildScene,
  buildSceneItems,
  type Measured,
  type NodeText,
  round2,
  type Scene,
  type SceneItem,
  type SceneOptions,
} from '@drawsmith/core/svg';
import { carryPath } from './carry';
import {
  type FrameTree,
  fitFrame,
  framesToFit,
  frameTree,
  groupsAround,
} from './frames';

/** What moving changed in a picture. */
export interface Moved {
  /** Nodes and drawn frames whose boxes changed. */
  ids: Set<Id>;
  /** The same, as the router takes them. */
  changes: BoxChange[];
  /** How far each moved node went. */
  deltas: Map<Id, Point>;
}

/** Measures one node again at the size the document gives it, as `measure`
 *  would within the whole document; null when it cannot be done now. */
export type MeasureNode = (
  node: DiagramNode
) => { size: Size; text: NodeText } | null;

function itemKey(item: SceneItem): string {
  return `${item.part}:${item.id ?? ''}`;
}

function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

/** The box round everything drawn, as layout computes it. */
export function boundsOf(g: Omit<Geometry, 'bounds'>): Rect {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  const take = (x: number, y: number, w = 0, h = 0) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x + w);
    y1 = Math.max(y1, y + h);
  };
  for (const r of g.nodes) take(r.x, r.y, r.w, r.h + (r.stem ?? 0));
  for (const r of g.groups) take(r.x, r.y, r.w, r.h);
  for (const e of g.edges) {
    for (const p of e.points) take(p.x, p.y);
    for (const l of [e.label, e.fromLabel, e.toLabel])
      if (l) take(l.x, l.y, l.w, l.h);
  }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, w: 0, h: 0 };
  return { x: x0, y: y0, w: round2(x1 - x0), h: round2(y1 - y0) };
}

/** A picture of one document. */
export class Picture {
  doc: DiagramDoc;
  /** Replaced, never changed in place, when a resized node is measured
   *  again. */
  measured: Measured;
  geometry: Geometry;
  scene: Scene;
  /** Whether layout keeps the document's positions, so moving a node
   *  means changing its position: graph documents, not sequence diagrams
   *  or mind maps. */
  readonly editable: boolean;
  /** Bumped whenever the geometry changes, for caches built from it. */
  version = 0;
  private readonly options: SceneOptions;
  private tree: FrameTree;
  /** The nesting as the document says it. */
  private readonly base: FrameTree;
  /** Nodes and groups seated elsewhere for now by `regroup`. */
  private seated: ReadonlyMap<Id, Id | undefined> = new Map();
  /** Frames to fit again at the next `move`, because what they hold
   *  changed. */
  private readonly refit = new Set<Id>();
  /** Elements drawn above everything else for now; see `lift`. */
  private lifted: ReadonlySet<Id> | null = null;
  private liftedFrom: Scene | null = null;
  private liftedScene: Scene | null = null;
  private readonly nodeAt = new Map<Id, number>();
  private readonly groupAt = new Map<Id, number>();
  private readonly edgeAt = new Map<Id, number>();
  /** Boxes of every node and every group that holds something, drawn or
   *  not, for fitting frames. */
  private readonly boxes = new Map<Id, Rect>();
  private itemAt = new Map<string, number>();

  constructor(
    doc: DiagramDoc,
    measured: Measured,
    geometry: Geometry,
    options: SceneOptions,
    editable: boolean,
    scene?: Scene
  ) {
    this.doc = doc;
    this.measured = measured;
    this.options = options;
    this.editable = editable;
    this.geometry = {
      nodes: geometry.nodes.slice(),
      groups: geometry.groups.slice(),
      edges: geometry.edges.slice(),
      bounds: geometry.bounds,
    };
    this.tree = frameTree(doc, measured.sizes.groupTitles);
    this.base = this.tree;
    this.geometry.nodes.forEach((b, i) => {
      this.nodeAt.set(b.id, i);
      this.boxes.set(b.id, b);
    });
    this.geometry.groups.forEach((b, i) => {
      this.groupAt.set(b.id, i);
      this.boxes.set(b.id, b);
    });
    this.geometry.edges.forEach((p, i) => {
      this.edgeAt.set(p.id, i);
    });
    // Groups that are not drawn still have a box for the frames round
    // them: fit those once, innermost first.
    for (const g of framesToFit(this.tree, this.nodeAt.keys()))
      if (!this.boxes.has(g)) {
        const box = this.frameOf(g);
        if (box) this.boxes.set(g, box);
      }
    this.scene = scene ?? buildScene(doc, measured, this.geometry, options);
    this.index();
  }

  private index(): void {
    this.itemAt = new Map(this.scene.items.map((it, i) => [itemKey(it), i]));
  }

  /** A frame as layout gives it: the author's bounds, or fitted round
   *  the members' boxes as they are now. */
  private frameOf(id: Id): Rect | undefined {
    if (this.tree.bounded.has(id)) {
      const g = this.doc.groups?.find(gr => gr.id === id);
      if (
        g?.x !== undefined &&
        g.y !== undefined &&
        g.w !== undefined &&
        g.h !== undefined
      )
        return { x: g.x, y: g.y, w: g.w, h: g.h };
    }
    return fitFrame(this.tree, id, this.boxes);
  }

  /** The frame of a group fitted round its members as they are now,
   *  whatever bounds its author gave it; undefined when it holds nothing
   *  drawn. */
  fitted(id: Id): Rect | undefined {
    return fitFrame(this.tree, id, this.boxes);
  }

  /** The size of a group's title, when it has one. */
  title(id: Id): Size | undefined {
    return this.tree.titles.get(id);
  }

  /** The box of a node, or of a group's frame whether it is drawn or
   *  not. */
  box(id: Id): Rect | undefined {
    return this.boxes.get(id);
  }

  node(id: Id): NodeBox | undefined {
    const i = this.nodeAt.get(id);
    return i === undefined ? undefined : this.geometry.nodes[i];
  }

  group(id: Id): GroupBox | undefined {
    const i = this.groupAt.get(id);
    return i === undefined ? undefined : this.geometry.groups[i];
  }

  edge(id: Id): EdgePath | undefined {
    const i = this.edgeAt.get(id);
    return i === undefined ? undefined : this.geometry.edges[i];
  }

  /** A copy that later changes to this picture do not reach, for putting
   *  things back as they were. */
  snapshot(): Picture {
    return new Picture(
      this.doc,
      this.measured,
      this.geometry,
      this.options,
      this.editable,
      this.scene
    );
  }

  /**
   * Takes the positions of `doc`, where nodes were moved, and the sizes of
   * nodes and bounded frames that were resized: their boxes follow, a
   * resized node is measured again with `remeasure` so its label wraps at
   * its new width, and the frames round them are fitted again (frames the
   * author gave bounds to take them from the document). A node whose
   * label changed is measured again too, and takes the size it is
   * measured at where the document does not fix it. Edges are left to the
   * caller.
   */
  move(doc: DiagramDoc, remeasure?: MeasureNode): Moved {
    const was = this.doc.nodes;
    this.doc = doc;
    const ids = new Set<Id>();
    const changes: BoxChange[] = [];
    const deltas = new Map<Id, Point>();
    const g = this.geometry;
    const touched: Id[] = [];
    for (const [k, n] of doc.nodes.entries()) {
      const i = this.nodeAt.get(n.id);
      if (i === undefined || n.x === undefined || n.y === undefined) continue;
      const box = g.nodes[i] as NodeBox;
      const sized =
        n.w !== undefined &&
        n.h !== undefined &&
        (n.w !== box.w || n.h !== box.h);
      const relabelled =
        remeasure !== undefined &&
        was[k]?.id === n.id &&
        was[k]?.label !== n.label;
      if (box.x === n.x && box.y === n.y && !sized && !relabelled) continue;
      let next: NodeBox = { ...box, x: n.x, y: n.y };
      const size =
        sized || relabelled ? this.remeasured(n, remeasure) : undefined;
      if (size) {
        next = { ...next, w: n.w ?? size.w, h: n.h ?? size.h };
        // Edges carried rather than routed follow the middle of the box.
        deltas.set(n.id, {
          x: next.x + next.w / 2 - (box.x + box.w / 2),
          y: next.y + next.h / 2 - (box.y + box.h / 2),
        });
        changes.push({ id: n.id, x: next.x, y: next.y, w: next.w, h: next.h });
      } else {
        deltas.set(n.id, { x: n.x - box.x, y: n.y - box.y });
        changes.push({ id: n.id, x: n.x, y: n.y });
      }
      g.nodes[i] = next;
      this.boxes.set(n.id, next);
      ids.add(n.id);
      touched.push(n.id);
    }
    for (const id of this.tree.bounded) {
      const box = this.frameOf(id);
      const was = this.boxes.get(id);
      if (!box || (was && sameRect(was, box))) continue;
      this.boxes.set(id, box);
      touched.push(id);
      const i = this.groupAt.get(id);
      if (i === undefined) continue;
      g.groups[i] = { id, ...box };
      ids.add(id);
      changes.push({ id, ...box });
    }
    if (ids.size === 0) {
      // Positions only move: a batch that moved nothing drawn (a locked
      // selection, a node without a box) leaves the frames alone.
      return { ids, changes, deltas };
    }
    const fit = framesToFit(this.tree, [...touched, ...this.refit]);
    for (const id of this.refit) if (!fit.includes(id)) fit.push(id);
    this.refit.clear();
    // Deepest first, so a frame is fitted after every frame it holds.
    const depth = (id: Id) => groupsAround(this.tree, id).length;
    fit.sort((a, b) => depth(b) - depth(a));
    for (const id of fit) {
      if (this.tree.bounded.has(id)) continue;
      const box = this.frameOf(id);
      if (!box) continue;
      const was = this.boxes.get(id);
      if (was && sameRect(was, box)) continue;
      this.boxes.set(id, box);
      const i = this.groupAt.get(id);
      if (i === undefined) continue;
      g.groups[i] = { id, ...box };
      ids.add(id);
      changes.push({ id, ...box });
    }
    this.version++;
    return { ids, changes, deltas };
  }

  /**
   * Seats nodes and groups in another group (`undefined`: none) for now,
   * so the frames round them are fitted as if the document said so: a
   * frame a dragged node has left no longer grows to follow it. Replaces
   * what an earlier call seated; an empty map goes back to the document's
   * nesting. The frames take effect at the next `move`.
   */
  regroup(parents: ReadonlyMap<Id, Id | undefined>): void {
    const doc = this.doc;
    const seat = <T extends { id: Id }>(el: T, key: 'group' | 'parent'): T =>
      parents.has(el.id) ? { ...el, [key]: parents.get(el.id) } : el;
    const next =
      parents.size === 0
        ? this.base
        : frameTree(
            {
              ...doc,
              nodes: doc.nodes.map(n => seat(n, 'group')),
              groups: doc.groups?.map(g => seat(g, 'parent')),
            },
            this.measured.sizes.groupTitles
          );
    for (const id of new Set([...this.seated.keys(), ...parents.keys()])) {
      for (const g of groupsAround(this.tree, id)) this.refit.add(g);
      for (const g of groupsAround(next, id)) this.refit.add(g);
    }
    this.tree = next;
    this.seated = new Map(parents);
  }

  /** Whether `regroup` seated anything, so the picture's frames no longer
   *  follow the nesting it was drawn from. */
  get regrouped(): boolean {
    return this.seated.size > 0;
  }

  /** Draws the scene items of `ids` above everything else in `shown`, as
   *  while they are dragged; null puts them back in document order. The
   *  scene itself does not change. */
  lift(ids: ReadonlySet<Id> | null): void {
    this.lifted = ids && ids.size > 0 ? ids : null;
    this.liftedFrom = null;
  }

  /** The scene to show: `scene`, with lifted items drawn last. */
  shown(): Scene {
    const ids = this.lifted;
    if (!ids) return this.scene;
    if (this.liftedFrom !== this.scene || !this.liftedScene) {
      const rest: SceneItem[] = [];
      const top: SceneItem[] = [];
      for (const item of this.scene.items)
        (item.id !== undefined && item.kind !== 'edge' && ids.has(item.id)
          ? top
          : rest
        ).push(item);
      this.liftedScene = { ...this.scene, items: rest.concat(top) };
      this.liftedFrom = this.scene;
    }
    return this.liftedScene;
  }

  /** Takes a node's size and text from `remeasure`, and gives the size;
   *  undefined when it cannot be measured now, so its box keeps its
   *  size. */
  private remeasured(
    node: DiagramNode,
    remeasure?: MeasureNode
  ): Size | undefined {
    const m = remeasure?.(node);
    if (!m) return undefined;
    const { sizes } = this.measured;
    this.measured = {
      ...this.measured,
      sizes: {
        ...sizes,
        nodes: sizes.nodes.map(s =>
          s.id === node.id ? { ...s, w: m.size.w, h: m.size.h } : s
        ),
      },
      nodes: this.measured.nodes.map(t => (t.id === node.id ? m.text : t)),
    };
    return m.size;
  }

  /** Replaces the paths of some edges. */
  setPaths(paths: readonly EdgePath[]): Id[] {
    const out: Id[] = [];
    for (const p of paths) {
      const i = this.edgeAt.get(p.id);
      if (i === undefined) continue;
      this.geometry.edges[i] = p;
      out.push(p.id);
    }
    if (out.length > 0) this.version++;
    return out;
  }

  /** Carries the edges at moved nodes along with them, unrouted. */
  carry(deltas: ReadonlyMap<Id, Point>): Id[] {
    const paths: EdgePath[] = [];
    for (const e of this.doc.edges) {
      const from = deltas.get(e.from) ?? null;
      const to = deltas.get(e.to) ?? null;
      if (!from && !to) continue;
      const path = this.edge(e.id);
      if (path) paths.push(carryPath(path, from, to));
    }
    return this.setPaths(paths);
  }

  /** Builds again the scene items of `ids` from the geometry as it is now,
   *  replacing only those. */
  redraw(ids: ReadonlySet<Id>): void {
    if (ids.size === 0) return;
    const items = buildSceneItems(
      this.doc,
      this.measured,
      this.geometry,
      ids,
      this.options
    );
    const next = this.scene.items.slice();
    for (const item of items) {
      const at = this.itemAt.get(itemKey(item));
      // An item that was not drawn before (a label that now fits, say)
      // cannot be put in its place: draw everything again.
      if (at === undefined) {
        this.redrawAll();
        return;
      }
      next[at] = item;
    }
    this.scene = { ...this.scene, items: next };
  }

  /** Builds the whole scene again from the geometry as it is now, with
   *  the bounds and view box that go with it. */
  redrawAll(): void {
    this.geometry = { ...this.geometry, bounds: boundsOf(this.geometry) };
    this.scene = buildScene(
      this.doc,
      this.measured,
      this.geometry,
      this.options
    );
    this.index();
  }
}
