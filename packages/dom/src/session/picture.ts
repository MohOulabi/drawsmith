// What the editor shows: a document with the sizes it was measured at, the
// geometry it is drawn from and the scene drawn from that, kept together so
// that moving a few nodes changes only their boxes, the frames round them,
// the edges they touch and the scene items of those, and nothing else.
//
// Records are replaced, never changed in place: a geometry handed to the
// router or a scene item handed to a renderer stays as it was given.

import type {
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  EdgePath,
  Geometry,
  GroupBox,
  Id,
  NodeBox,
  Padding,
  Point,
  Rect,
  RegionBox,
  Rows,
  ShapeRegistry,
  Size,
} from '@drawsmith/core';
import {
  anglesOf,
  backdropIds,
  flipsOf,
  isSeated,
  readRows,
  seatsMembers,
  stackOf,
} from '@drawsmith/core/document';
import type { BoxChange } from '@drawsmith/core/routing/edit';
import {
  type BuildSceneOptions,
  buildScene,
  buildSceneItems,
  flipFields,
  fmt,
  isFlipped,
  isTurned,
  type Measured,
  type NodeText,
  type Rotated,
  type RowBox,
  rotatedBounds,
  round2,
  rowBoxes,
  type Scene,
  type SceneItem,
  sameFlips,
  sceneJumps,
} from '@drawsmith/core/svg';
import { DEFAULT_THEME } from '@drawsmith/core/theme';
import { carryPath, exitPoint, fixedEndShift, withSetLabel } from './carry';
import {
  boundedFrames,
  type FrameTree,
  fitFrame,
  framesToFit,
  frameTree,
  groupsAround,
} from './frames';

/** Items built again at a time by `tidy`, doubled while there is time. */
const TIDY_BATCH = 100;

/** The scene's options as the session gives them: the shapes always as
 *  one registry, which the picture's own reading of outlines takes. */
export type SceneOptions = BuildSceneOptions & { shapes: ShapeRegistry };

/** What moving changed in a picture. */
export interface Moved {
  /** Nodes and drawn frames whose boxes changed. */
  ids: Set<Id>;
  /** The same, as the router takes them. */
  changes: BoxChange[];
  /** How far each moved node went. */
  deltas: Map<Id, Point>;
  /** Nodes and drawn frames that only moved, keeping their size, and how
   *  far: their items can be drawn where they were, moved. */
  shifts: Map<Id, Point>;
  /** Edges with a label or an end over where a backdrop that moved or
   *  changed size was or is now: their label backings and hollow heads
   *  take their colour from what is behind them, so they are built
   *  again. */
  over: Set<Id>;
}

/** An item drawn as it was built, moved by a transform; see the session's
 *  `getItemShift`. */
export interface ItemShift {
  /** The item as it was built. */
  base: SceneItem;
  /** How far it has moved since, in canvas units. */
  x: number;
  y: number;
}

const SHIFTS = new WeakMap<SceneItem, ItemShift>();

/** The item `item` was made from by moving it, and how far, when a picture
 *  moved it by a transform instead of drawing it again (a large diagram
 *  while it is edited). A renderer may draw `base` moved by (`x`, `y`): the
 *  same picture as `item`, with only a transform changing from one frame to
 *  the next. */
export function itemShift(item: SceneItem): ItemShift | undefined {
  return SHIFTS.get(item);
}

/** `base` moved by (x, y), as a record any renderer draws. A turned item's
 *  centre of turning moves with it, since the turn is applied outside the
 *  shift. */
function shifted(base: SceneItem, x: number, y: number): SceneItem {
  const r = base.rotation;
  const item: SceneItem = {
    ...base,
    ...(r ? { rotation: { ...r, x: r.x + x, y: r.y + y } } : {}),
    elements: [
      {
        type: 'g',
        transform: `translate(${fmt(x)} ${fmt(y)})`,
        children: base.elements,
      },
    ],
  };
  SHIFTS.set(item, { base, x, y });
  return item;
}

/** Measures one node again at the size the document gives it, as `measure`
 *  would within the whole document; null when it cannot be done now. */
export type MeasureNode = (
  node: DiagramNode
) => { size: Size; text: NodeText } | null;

function itemKey(item: SceneItem): string {
  return `${item.part}:${item.id ?? ''}`;
}

/** Notes in `shifts` that the frame `id` went from `was` to `box` without
 *  changing size. */
function moveOnly(shifts: Map<Id, Point>, id: Id, was: Rect, box: Rect): void {
  if (was.w === box.w && was.h === box.h)
    shifts.set(id, { x: box.x - was.x, y: box.y - was.y });
}

/** How far the `end` of `path` goes to sit where the line from its next
 *  point meets `box`, the turned box of a node turned where it stands. */
function turnedInPlace(
  path: EdgePath,
  end: 'from' | 'to',
  box: Rotated
): Point {
  const pts = path.points;
  const p = end === 'from' ? pts[0] : pts.at(-1);
  const q = end === 'from' ? pts[1] : pts.at(-2);
  if (!p || !q) return { x: 0, y: 0 };
  const at = exitPoint(box, q);
  return { x: at.x - p.x, y: at.y - p.y };
}

/** Whether two plain records of the geometry say the same. */
function sameJson(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

function meets(a: Rect, b: Rect): boolean {
  return (
    a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h
  );
}

/** The edges of `g` with a label, or an end, in one of `areas`. */
function edgesOver(g: Geometry, areas: readonly Rect[]): Id[] {
  const out: Id[] = [];
  if (areas.length === 0) return out;
  for (const e of g.edges) {
    const ends = [e.points[0], e.points[e.points.length - 1]];
    const parts: Rect[] = [];
    for (const p of ends) if (p) parts.push({ x: p.x, y: p.y, w: 0, h: 0 });
    for (const l of [e.label, e.fromLabel, e.toLabel]) if (l) parts.push(l);
    if (parts.some(r => areas.some(a => meets(r, a)))) out.push(e.id);
  }
  return out;
}

/** The box round everything drawn, as layout computes it. */
export function geometryBounds(g: Omit<Geometry, 'bounds'>): Rect {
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
  for (const n of g.nodes) {
    const r = rotatedBounds(n);
    take(r.x, r.y, r.w, r.h + (n.stem ?? 0));
  }
  for (const r of g.groups) take(r.x, r.y, r.w, r.h);
  for (const e of g.edges) {
    for (const p of e.points) take(p.x, p.y);
    for (const l of [e.label, e.fromLabel, e.toLabel])
      if (l) take(l.x, l.y, l.w, l.h);
  }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, w: 0, h: 0 };
  return { x: x0, y: y0, w: round2(x1 - x0), h: round2(y1 - y0) };
}

/** A drawn row with a cell for each column its rows are read with. A row
 *  drawn as one line whose reading gives it more columns, as an entity's
 *  row with key, name, type and comment, has its words as its name and
 *  the other cells empty, with no room, before and after them. */
function listCells(row: RowBox, read: Rows): RowBox {
  const words = row.cells[0];
  const at = read.columns.indexOf('name');
  if (read.form !== 'list' || at < 0 || !words || row.cells.length > 1)
    return row;
  return {
    ...row,
    cells: read.columns.map((_, i) =>
      i === at
        ? words
        : { ...words, x: i < at ? words.x : words.x + words.w, w: 0 }
    ),
  };
}

/** A picture of one document. */
export class Picture {
  doc: DiagramDoc;
  /** Replaced, never changed in place, when a resized node is measured
   *  again. */
  measured: Measured;
  geometry: Geometry;
  scene: Scene;
  /** Bumped whenever the geometry changes, for caches built from it. */
  version = 0;
  private readonly options: SceneOptions;
  private tree: FrameTree;
  /** The nesting as the document says it. */
  private base: FrameTree;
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
  /** Where each region whose rule places its members is in
   *  `geometry.regions`, by its group's id. */
  private readonly regionAt = new Map<Id, number>();
  private itemAt = new Map<string, number>();
  /** Positions of each element's items in the scene. */
  private partsAt = new Map<Id, number[]>();
  /** Elements whose items are drawn moved by a transform; see `shift`. */
  private readonly moved = new Set<Id>();
  /** The line jumps each line is drawn with, written out, by line: a
   *  line another line's move gave jumps or took them from is drawn
   *  again with what changed (`withJumps`). */
  private jumps = new Map<Id, string>();

  constructor(
    doc: DiagramDoc,
    measured: Measured,
    geometry: Geometry,
    options: SceneOptions,
    scene?: Scene
  ) {
    this.doc = doc;
    this.measured = measured;
    this.options = options;
    this.geometry = {
      nodes: geometry.nodes.slice(),
      groups: geometry.groups.slice(),
      edges: geometry.edges.slice(),
      bounds: geometry.bounds,
      ...(geometry.regions ? { regions: geometry.regions.slice() } : {}),
    };
    this.tree = frameTree(
      doc,
      measured.sizes.groupTitles,
      measured.sizes.framePadding
    );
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
    // A region's box is what its rule drew, never fitted round its members.
    this.geometry.regions?.forEach((r, i) => {
      this.regionAt.set(r.id, i);
      const { id: _, origin: _o, ...box } = r;
      if (!this.boxes.has(r.id)) this.boxes.set(r.id, box);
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

  /** The line jumps of the geometry as it is now, written out by line. */
  private jumpsNow(): Map<Id, string> {
    const out = new Map<Id, string>();
    const now = sceneJumps(this.doc, this.geometry, this.options);
    if (now) for (const [id, j] of now) out.set(id, JSON.stringify(j));
    return out;
  }

  /** `ids` with every line whose jumps are not those it is drawn with:
   *  a line that was not moved may cross a line that was. */
  private withJumps(ids: ReadonlySet<Id>): ReadonlySet<Id> {
    const now = this.jumpsNow();
    if (now.size === 0 && this.jumps.size === 0) return ids;
    const out = new Set(ids);
    for (const id of new Set([...now.keys(), ...this.jumps.keys()]))
      if (now.get(id) !== this.jumps.get(id)) out.add(id);
    this.jumps = now;
    return out;
  }

  private index(): void {
    this.jumps = this.jumpsNow();
    this.itemAt = new Map();
    this.partsAt = new Map();
    this.moved.clear();
    this.scene.items.forEach((it, i) => {
      this.itemAt.set(itemKey(it), i);
      if (it.id === undefined) return;
      const at = this.partsAt.get(it.id);
      if (at) at.push(i);
      else this.partsAt.set(it.id, [i]);
      if (SHIFTS.has(it)) this.moved.add(it.id);
    });
  }

  /** A frame as layout gives it: the author's bounds, or fitted round
   *  the members' boxes as they are now. */
  private frameOf(id: Id): Rect | undefined {
    const region = this.regionAt.get(id);
    const r =
      region === undefined ? undefined : this.geometry.regions?.[region];
    if (r) return { x: r.x, y: r.y, w: r.w, h: r.h };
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

  /** A group's own padding (`style.padding`), when it gives one. */
  padding(id: Id): number | Padding | undefined {
    return this.tree.padding.get(id);
  }

  /** The box of a node, or of a group's frame whether it is drawn or
   *  not. */
  box(id: Id): Rect | undefined {
    return this.boxes.get(id);
  }

  /** The box `id` is drawn in on the page: for a turned node the bounds
   *  of its turned box, for anything else its box. */
  bounds(id: Id): Rect | undefined {
    const b = this.boxes.get(id);
    return b && rotatedBounds(b);
  }

  /** The boxes of those of `ids` that are drawn, by id. */
  boxesOf(ids: Iterable<Id>): Record<Id, Rect> {
    const out: Record<Id, Rect> = {};
    for (const id of ids) {
      const b = this.boxes.get(id);
      if (b) out[id] = b;
    }
    return out;
  }

  node(id: Id): NodeBox | undefined {
    const i = this.nodeAt.get(id);
    return i === undefined ? undefined : this.geometry.nodes[i];
  }

  /** Where the rows of node `id` are drawn now (`rowBoxes`), in the
   *  node's own frame before turning; none for a node without rows or not
   *  drawn. */
  rows(id: Id): RowBox[] {
    const box = this.node(id);
    const text = box && this.measured.nodes.find(t => t.id === id);
    if (!box || !text?.compartments) return [];
    const node = this.doc.nodes.find(n => n.id === id);
    const drawn = rowBoxes(
      text,
      box,
      this.options.theme ?? DEFAULT_THEME,
      node?.style?.padding
    );
    return drawn.map(r => {
      const rs = node?.compartments?.[r.compartment];
      return rs ? listCells(r, readRows(rs, this.doc.kind)) : r;
    });
  }

  group(id: Id): GroupBox | undefined {
    const i = this.groupAt.get(id);
    return i === undefined ? undefined : this.geometry.groups[i];
  }

  edge(id: Id): EdgePath | undefined {
    const i = this.edgeAt.get(id);
    return i === undefined ? undefined : this.geometry.edges[i];
  }

  /** The box of the region whose group is `id`, whose rule places its
   *  members: all it draws. */
  region(id: Id): RegionBox | undefined {
    const i = this.regionAt.get(id);
    return i === undefined ? undefined : this.geometry.regions?.[i];
  }

  /** The innermost region whose rule places its members that holds
   *  `point` in its box, by its group's id. */
  regionUnder(point: Point): Id | undefined {
    let best: RegionBox | undefined;
    const regions = this.geometry.regions;
    if (!regions) return undefined;
    for (const r of regions)
      if (
        point.x >= r.x &&
        point.x <= r.x + r.w &&
        point.y >= r.y &&
        point.y <= r.y + r.h &&
        (!best || r.w * r.h < best.w * best.h) &&
        // A hidden region holds nothing drawn: a press there is outside it.
        !hiddenGroup(this.doc, r.id)
      )
        best = r;
    return best?.id;
  }

  /** A copy that later changes to this picture do not reach, for putting
   *  things back as they were. */
  snapshot(): Picture {
    return new Picture(
      this.doc,
      this.measured,
      this.geometry,
      this.options,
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
   * measured at where the document does not fix it. A frame that was
   * given bounds since the last call, or lost them, is drawn by them or
   * fitted again from then on. Edges are left to the caller.
   */
  move(doc: DiagramDoc, remeasure?: MeasureNode): Moved {
    const was = this.doc.nodes;
    const unbound = doc.groups !== this.doc.groups && this.rebound(doc);
    this.doc = doc;
    const ids = new Set<Id>();
    const changes: BoxChange[] = [];
    const deltas = new Map<Id, Point>();
    const shifts = new Map<Id, Point>();
    const g = this.geometry;
    const touched: Id[] = [];
    const backdrops = backdropIds(doc);
    /** Where backdrops that changed were, and are now. */
    const areas: Rect[] = [];
    // How far each node is drawn turned: never where a rule sets its
    // place.
    const host = {
      defaultLayout: this.options.defaultLayout,
      kinds: this.options.kinds,
    };
    const angles = anglesOf(doc, doc.nodes, host);
    // Which ways each is drawn mirrored, by the same rule.
    const flips = flipsOf(doc, doc.nodes, host, this.options.shapes);
    for (const [k, n] of doc.nodes.entries()) {
      const i = this.nodeAt.get(n.id);
      if (i === undefined) continue;
      // A stack member's place is the stack's, and a region member's its
      // region's, whatever the node says, and it is drawn unturned.
      if (isSeated(doc, n.id)) {
        const box = g.nodes[i] as NodeBox;
        if (box.angle === undefined && !isFlipped(box)) continue;
        const { angle: _, flipX: _x, flipY: _y, ...next } = box;
        this.placeNode(i, next, ids, touched);
        changes.push({
          id: n.id,
          x: next.x,
          y: next.y,
          angle: 0,
          flipX: false,
          flipY: false,
        });
        deltas.set(n.id, { x: 0, y: 0 });
        continue;
      }
      if (n.x === undefined || n.y === undefined) continue;
      const box = g.nodes[i] as NodeBox;
      const angle = angles.get(n.id) ?? 0;
      const turned = angle !== (box.angle ?? 0);
      const flip = flips.get(n.id);
      // A node mirrored and nothing else is routed again as one resized.
      const flipped = !sameFlips(flip, box);
      const sized =
        n.w !== undefined &&
        n.h !== undefined &&
        (n.w !== box.w || n.h !== box.h);
      const relabeled =
        remeasure !== undefined &&
        was[k]?.id === n.id &&
        was[k]?.label !== n.label;
      if (
        box.x === n.x &&
        box.y === n.y &&
        !sized &&
        !relabeled &&
        !turned &&
        !flipped
      )
        continue;
      const { angle: _, flipX: _x, flipY: _y, ...plain } = box;
      let next: NodeBox = {
        ...plain,
        x: n.x,
        y: n.y,
        ...(angle !== 0 ? { angle } : {}),
        ...flipFields(flip),
      };
      const size =
        sized || relabeled ? this.remeasured(n, remeasure) : undefined;
      // The router reads the box before turning, its angle and its flips.
      const turn = {
        ...(angle !== 0 || turned ? { angle } : {}),
        ...(flipped || isFlipped(flip)
          ? { flipX: flip?.flipX === true, flipY: flip?.flipY === true }
          : {}),
      };
      if (size) {
        next = { ...next, w: n.w ?? size.w, h: n.h ?? size.h };
        // Edges carried rather than routed follow the middle of the box.
        deltas.set(n.id, {
          x: next.x + next.w / 2 - (box.x + box.w / 2),
          y: next.y + next.h / 2 - (box.y + box.h / 2),
        });
        changes.push({
          id: n.id,
          x: next.x,
          y: next.y,
          w: next.w,
          h: next.h,
          ...turn,
        });
      } else {
        const d = { x: n.x - box.x, y: n.y - box.y };
        deltas.set(n.id, d);
        // A node that turned is built again; one that only moved is drawn
        // where it was, moved.
        if (!turned && !flipped) shifts.set(n.id, d);
        changes.push({ id: n.id, x: n.x, y: n.y, ...turn });
      }
      this.placeNode(i, next, ids, touched);
      if (backdrops.has(n.id))
        areas.push(rotatedBounds(box), rotatedBounds(next));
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
      if (was) moveOnly(shifts, id, was, box);
    }
    this.moveStacks(doc, ids, changes, deltas, shifts, touched);
    this.moveRegions(doc, ids, changes, deltas, shifts, touched);
    if (ids.size === 0 && !unbound) {
      // Positions only move: a batch that moved nothing drawn (a locked
      // selection, a node without a box) leaves the frames alone.
      return { ids, changes, deltas, shifts, over: new Set() };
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
      if (was) moveOnly(shifts, id, was, box);
    }
    this.version++;
    // Edges carried with what moved are found where they are going.
    const over = new Set(edgesOver(g, areas));
    return { ids, changes, deltas, shifts, over };
  }

  /** Puts `next` in the geometry as node box `i`, noting it moved. */
  private placeNode(i: number, next: NodeBox, ids: Set<Id>, touched: Id[]) {
    this.geometry.nodes[i] = next;
    this.boxes.set(next.id, next);
    ids.add(next.id);
    touched.push(next.id);
  }

  /** Carries each stack that no stack holds to the corner `doc` gives
   *  it, with everything it seats: its members have no place of their
   *  own to follow, so the stack's corner moves them. */
  private moveStacks(
    doc: DiagramDoc,
    ids: Set<Id>,
    changes: BoxChange[],
    deltas: Map<Id, Point>,
    shifts: Map<Id, Point>,
    touched: Id[]
  ): void {
    const g = this.geometry;
    // Read only once a stack has moved: a nudge beside stacks that stay
    // reads none of what they hold.
    let parent: Map<Id, Id> | undefined;
    const within = (id: Id, top: Id): boolean => {
      if (!parent) {
        parent = new Map<Id, Id>();
        for (const el of [...doc.nodes, ...(doc.groups ?? [])])
          if (el.group !== undefined) parent.set(el.id, el.group);
      }
      let at = parent.get(id);
      for (let i = 0; at !== undefined && i < 64; i++) {
        if (at === top) return true;
        at = parent.get(at);
      }
      return false;
    };
    const backdrops = backdropIds(doc);
    for (const s of doc.groups ?? []) {
      if (s.layout?.name !== 'stack' || s.x === undefined || s.y === undefined)
        continue;
      if (stackOf(doc, s.id)) continue;
      const box = this.boxes.get(s.id);
      if (!box || (box.x === s.x && box.y === s.y)) continue;
      const d = { x: s.x - box.x, y: s.y - box.y };
      for (const n of doc.nodes) {
        const i = this.nodeAt.get(n.id);
        if (i === undefined || backdrops.has(n.id) || !within(n.id, s.id))
          continue;
        const was = g.nodes[i] as NodeBox;
        const next: NodeBox = { ...was, x: was.x + d.x, y: was.y + d.y };
        g.nodes[i] = next;
        this.boxes.set(n.id, next);
        deltas.set(n.id, d);
        shifts.set(n.id, d);
        changes.push({ id: n.id, x: next.x, y: next.y });
        ids.add(n.id);
        touched.push(n.id);
      }
      for (const c of doc.groups ?? []) {
        if (c.id !== s.id && !within(c.id, s.id)) continue;
        const was = this.boxes.get(c.id);
        if (!was) continue;
        const next = { ...was, x: was.x + d.x, y: was.y + d.y };
        this.boxes.set(c.id, next);
        const i = this.groupAt.get(c.id);
        if (i === undefined) continue;
        g.groups[i] = { id: c.id, ...next };
        ids.add(c.id);
        changes.push({ id: c.id, ...next });
        shifts.set(c.id, d);
      }
    }
  }

  /** Carries each region whose rule places its members, and that no such
   *  region holds, to the origin `doc` now stores for it, with everything
   *  inside it: its members have no place of their own to follow, so the
   *  region's origin moves them, its box and any region inside it. The
   *  lines the region draws itself move with their ends, which `carry`
   *  does, as for any line whose two ends moved together. */
  private moveRegions(
    doc: DiagramDoc,
    ids: Set<Id>,
    changes: BoxChange[],
    deltas: Map<Id, Point>,
    shifts: Map<Id, Point>,
    touched: Id[]
  ): void {
    const regions = this.geometry.regions;
    if (!regions || regions.length === 0) return;
    const g = this.geometry;
    // Read only once a region has moved: a nudge beside regions that stay
    // reads none of what they hold.
    let parent: Map<Id, Id> | undefined;
    const within = (id: Id, top: Id): boolean => {
      if (!parent) {
        parent = new Map<Id, Id>();
        for (const el of [...doc.nodes, ...(doc.groups ?? [])])
          if (el.group !== undefined) parent.set(el.id, el.group);
      }
      let at = parent.get(id);
      for (let i = 0; at !== undefined && i < 64; i++) {
        if (at === top) return true;
        at = parent.get(at);
      }
      return false;
    };
    const groups = new Map((doc.groups ?? []).map(gr => [gr.id, gr]));
    for (const r of regions.slice()) {
      const s = groups.get(r.id);
      if (!s || !seatsMembers(s.layout?.name)) continue;
      if (s.x === undefined || s.y === undefined) continue;
      const d = { x: s.x - r.origin.x, y: s.y - r.origin.y };
      if (d.x === 0 && d.y === 0) continue;
      if (isSeated(doc, s.id)) continue;
      for (const n of doc.nodes) {
        const i = this.nodeAt.get(n.id);
        if (i === undefined || !within(n.id, s.id)) continue;
        const was = g.nodes[i] as NodeBox;
        const next: NodeBox = { ...was, x: was.x + d.x, y: was.y + d.y };
        if (was.sections) next.sections = was.sections.map(y => y + d.y);
        g.nodes[i] = next;
        this.boxes.set(n.id, next);
        deltas.set(n.id, d);
        shifts.set(n.id, d);
        changes.push({ id: n.id, x: next.x, y: next.y });
        ids.add(n.id);
        touched.push(n.id);
      }
      for (const [k, b] of regions.entries()) {
        if (b.id !== s.id && !within(b.id, s.id)) continue;
        const next = {
          ...b,
          x: b.x + d.x,
          y: b.y + d.y,
          origin: { x: b.origin.x + d.x, y: b.origin.y + d.y },
        };
        regions[k] = next;
        const box = { x: next.x, y: next.y, w: next.w, h: next.h };
        this.boxes.set(b.id, box);
        const i = this.groupAt.get(b.id);
        if (i === undefined) continue;
        g.groups[i] = { id: b.id, ...box };
        ids.add(b.id);
        changes.push({ id: b.id, ...box });
        shifts.set(b.id, d);
      }
      for (const c of doc.groups ?? []) {
        if (!within(c.id, s.id) || this.regionAt.has(c.id)) continue;
        const was = this.boxes.get(c.id);
        if (!was) continue;
        const next = { ...was, x: was.x + d.x, y: was.y + d.y };
        this.boxes.set(c.id, next);
        const i = this.groupAt.get(c.id);
        if (i === undefined) continue;
        g.groups[i] = { id: c.id, ...next };
        ids.add(c.id);
        changes.push({ id: c.id, ...next });
        shifts.set(c.id, d);
      }
    }
  }

  /** Reads again which frames of `doc` have bounds of their own: a frame
   *  fitted until now is drawn at its bounds, and one whose bounds went
   *  is fitted again; true when one lost them. */
  private rebound(doc: DiagramDoc): boolean {
    const now = boundedFrames(doc);
    const before = this.tree.bounded;
    let lost = false;
    for (const id of before)
      if (!now.has(id)) {
        lost = true;
        this.refit.add(id);
      }
    if (!lost && now.size === before.size) return false;
    this.tree = { ...this.tree, bounded: now };
    this.base = { ...this.base, bounded: now };
    return lost;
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
    const seat = <T extends { id: Id }>(el: T): T =>
      parents.has(el.id) ? { ...el, group: parents.get(el.id) } : el;
    const next =
      parents.size === 0
        ? this.base
        : frameTree(
            {
              ...doc,
              nodes: doc.nodes.map(seat),
              groups: doc.groups?.map(seat),
            },
            this.measured.sizes.groupTitles,
            this.measured.sizes.framePadding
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
   *  while they are dragged, but a backdrop only above the other
   *  backdrops, beneath the lines; null puts them back in document order.
   *  The scene itself does not change. */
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
      const backdrops = backdropIds(this.doc);
      const back: SceneItem[] = [];
      /** Where the first lifted backdrop was, and the place just after
       *  the last backdrop not lifted, among the items left. */
      let first = -1;
      let after = -1;
      for (const item of this.scene.items) {
        const id = item.id;
        const backdrop = id !== undefined && backdrops.has(id);
        if (id !== undefined && item.kind !== 'edge' && ids.has(id)) {
          if (!backdrop) top.push(item);
          else {
            if (first < 0) first = rest.length;
            back.push(item);
          }
          continue;
        }
        rest.push(item);
        if (backdrop) after = rest.length;
      }
      const at = Math.max(first, after);
      if (back.length > 0) rest.splice(at, 0, ...back);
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

  /** Takes node `node`'s size and text from `remeasure`, as a resized
   *  node is measured again, for a region its rule lays out again: its box
   *  is the layout's. */
  remeasure(node: DiagramNode, remeasure: MeasureNode): void {
    this.remeasured(node, remeasure);
  }

  /**
   * Takes what a region whose rule places its members draws now, laid out
   * again on its own (`sequenceRegionNow`): its members' boxes, its own
   * lines, the frames inside it and its box. Gives the elements whose
   * drawing changed, and the boxes that changed, for the router.
   */
  placeRegion(drawn: {
    geometry: Pick<Geometry, 'nodes' | 'groups' | 'edges'>;
    region: RegionBox;
  }): { ids: Id[]; changes: BoxChange[] } {
    const ids: Id[] = [];
    const changes: BoxChange[] = [];
    const g = this.geometry;
    for (const b of drawn.geometry.nodes) {
      const i = this.nodeAt.get(b.id);
      if (i === undefined || sameJson(g.nodes[i], b)) continue;
      g.nodes[i] = b;
      this.boxes.set(b.id, b);
      ids.push(b.id);
      changes.push({ id: b.id, x: b.x, y: b.y, w: b.w, h: b.h });
    }
    for (const f of drawn.geometry.groups) {
      const i = this.groupAt.get(f.id);
      if (i === undefined || sameJson(g.groups[i], f)) continue;
      g.groups[i] = f;
      this.boxes.set(f.id, f);
      ids.push(f.id);
      changes.push({ id: f.id, x: f.x, y: f.y, w: f.w, h: f.h });
    }
    for (const p of drawn.geometry.edges) {
      const i = this.edgeAt.get(p.id);
      if (i === undefined || sameJson(g.edges[i], p)) continue;
      g.edges[i] = p;
      ids.push(p.id);
    }
    const r = drawn.region;
    const at = this.regionAt.get(r.id);
    if (g.regions && at !== undefined && !sameJson(g.regions[at], r)) {
      g.regions[at] = r;
      const box = { x: r.x, y: r.y, w: r.w, h: r.h };
      this.boxes.set(r.id, box);
      const i = this.groupAt.get(r.id);
      if (i !== undefined) {
        g.groups[i] = { id: r.id, ...box };
        ids.push(r.id);
        changes.push({ id: r.id, ...box });
      }
    }
    this.version++;
    return { ids, changes };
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

  /** Carries the edges at moved nodes along with them, unrouted; with
   *  `only`, just the edges it names. */
  carry(deltas: ReadonlyMap<Id, Point>, only?: ReadonlySet<Id>): Id[] {
    const paths: EdgePath[] = [];
    const ends = this.fixedEnds();
    for (const e of this.doc.edges) {
      if (only && !only.has(e.id)) continue;
      const from = deltas.get(e.from) ?? null;
      const to = deltas.get(e.to) ?? null;
      if (!from && !to) continue;
      const path = this.edge(e.id);
      if (path)
        paths.push(
          withSetLabel(
            carryPath(
              path,
              ends(e, path, 'from', from),
              ends(e, path, 'to', to)
            ),
            this.doc,
            e,
            this.geometry.nodes
          )
        );
    }
    return this.setPaths(paths);
  }

  /** How far each end of a carried edge goes when its node moved by `d`:
   *  as far, or for a fixed end (`fixedEnd`, the rule every drawer uses)
   *  onto its point at the node's box now, which a resize moves too. A
   *  free end at a node turned where it stands goes to where the line
   *  meets its turned box. */
  private fixedEnds(): (
    e: DiagramEdge,
    path: EdgePath,
    end: 'from' | 'to',
    d: Point | null
  ) => Point | null {
    let nodes: Map<Id, DiagramNode> | undefined;
    return (e, path, end, d) => {
      if (!d) return d;
      const id = end === 'from' ? e.from : e.to;
      const box = this.boxes.get(id);
      if ((end === 'from' ? e.fromPort : e.toPort) === undefined)
        return box && d.x === 0 && d.y === 0 && isTurned(box)
          ? turnedInPlace(path, end, box)
          : d;
      nodes ??= new Map(this.doc.nodes.map(n => [n.id, n]));
      return (
        (box &&
          fixedEndShift(
            this.options.shapes,
            nodes.get(id),
            box,
            e,
            path,
            end
          )) ??
        d
      );
    };
  }

  /**
   * Carries the edges at what `m` moved, as `carry` does, and draws the
   * items of what only moved (nodes and frames that kept their size, and
   * edges whose two ends moved together) where they were, moved by a
   * transform, instead of building them again; the scene stays the same
   * picture. Leaves out `skip`, which is drawn again anyway. Gives the
   * ids whose items must be built again.
   */
  carryShifted(m: Moved, skip: ReadonlySet<Id>): Id[] {
    const out: Id[] = [];
    const by = new Map<Id, Point>();
    for (const id of m.ids) {
      const d = m.shifts.get(id);
      if (d && !skip.has(id)) by.set(id, d);
      else out.push(id);
    }
    const paths: EdgePath[] = [];
    const ends = this.fixedEnds();
    for (const e of this.doc.edges) {
      const from = m.deltas.get(e.from) ?? null;
      const to = m.deltas.get(e.to) ?? null;
      if (!from && !to) continue;
      const path = this.edge(e.id);
      if (!path) continue;
      paths.push(
        withSetLabel(
          carryPath(path, ends(e, path, 'from', from), ends(e, path, 'to', to)),
          this.doc,
          e,
          this.geometry.nodes
        )
      );
      // Both ends carried, by the same distance, with boxes that kept
      // their size: the line moved whole.
      const a = from && m.shifts.get(e.from);
      const b = to && m.shifts.get(e.to);
      if (a && b && a.x === b.x && a.y === b.y && !skip.has(e.id))
        by.set(e.id, a);
      else out.push(e.id);
    }
    this.setPaths(paths);
    this.shift(by);
    return out;
  }

  /** Draws the items of each element in `by` moved that far from where
   *  they are drawn, by a transform. */
  private shift(by: ReadonlyMap<Id, Point>): void {
    if (by.size === 0) return;
    const next = this.scene.items.slice();
    for (const [id, d] of by)
      for (const at of this.partsAt.get(id) ?? []) {
        const item = next[at] as SceneItem;
        const s = SHIFTS.get(item);
        const base = s?.base ?? item;
        const x = (s?.x ?? 0) + d.x;
        const y = (s?.y ?? 0) + d.y;
        next[at] = x === 0 && y === 0 ? base : shifted(base, x, y);
        if (x === 0 && y === 0) this.moved.delete(id);
        else this.moved.add(id);
      }
    this.scene = { ...this.scene, items: next };
  }

  /** Whether some items are drawn moved by a transform rather than as
   *  they would be built now; `tidy` builds them again. */
  get shifted(): boolean {
    return this.moved.size > 0;
  }

  /**
   * Builds again, from the geometry, items drawn moved by a transform, a
   * batch at a time until `timeUp` says to stop (all of them without it),
   * so the scene comes back to the records `buildScene` gives: a label's
   * backing takes the colour of the frame it now lies over. True when
   * nothing is left.
   */
  tidy(timeUp?: () => boolean): boolean {
    let batch = TIDY_BATCH;
    while (this.moved.size > 0) {
      const ids = new Set<Id>();
      for (const id of this.moved) {
        if (timeUp && ids.size >= batch) break;
        ids.add(id);
      }
      this.redraw(ids);
      if (timeUp?.()) break;
      batch *= 2;
    }
    return this.moved.size === 0;
  }

  /** Builds again the scene items of `given` from the geometry as it is
   *  now, and those of every line whose jumps changed, replacing only
   *  those. */
  redraw(given: ReadonlySet<Id>): void {
    const ids = this.withJumps(given);
    if (ids.size === 0) return;
    for (const id of ids) this.moved.delete(id);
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

  /** The item node `node` would be drawn as with `text` as its measured
   *  text and `size` as its size, its box keeping its top left as a node
   *  growing with its text does, without changing the picture: where a
   *  label not written yet will be drawn. */
  nodeItemWith(
    node: DiagramNode,
    text: NodeText,
    size: Size
  ): SceneItem | undefined {
    const doc = {
      ...this.doc,
      nodes: this.doc.nodes.map(n => (n.id === node.id ? node : n)),
    };
    const has = this.measured.nodes.some(t => t.id === node.id);
    const measured = {
      ...this.measured,
      nodes: has
        ? this.measured.nodes.map(t => (t.id === node.id ? text : t))
        : [...this.measured.nodes, text],
    };
    const geometry = {
      ...this.geometry,
      nodes: this.geometry.nodes.map(b =>
        b.id === node.id ? { ...b, w: size.w, h: size.h } : b
      ),
    };
    return buildSceneItems(
      doc,
      measured,
      geometry,
      new Set([node.id]),
      this.options
    ).find(i => i.id === node.id && i.part === 'node');
  }

  /** Builds the whole scene again from the geometry as it is now, with
   *  the bounds and view box that go with it. */
  redrawAll(): void {
    this.geometry = { ...this.geometry, bounds: geometryBounds(this.geometry) };
    this.scene = buildScene(
      this.doc,
      this.measured,
      this.geometry,
      this.options
    );
    this.index();
  }
}

/** Whether the group `id` of `doc` is hidden. */
function hiddenGroup(doc: DiagramDoc, id: Id): boolean {
  return doc.groups?.find(g => g.id === id)?.hidden === true;
}
