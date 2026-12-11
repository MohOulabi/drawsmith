// What the editor draws over the diagram, as plain records in canvas
// units: the outline round each selected element, the outline under the
// pointer, and the selection rectangle. A renderer draws them in the same
// transformed group as the diagram; sizes that must stay the same on
// screen are given in pixels with the zoom to divide them by.

import type { Id, KindHandleGlyph, Point, Rect, Side } from '@drawsmith/core';
import type { RowRef } from '@drawsmith/core/edit';
import { childrenOf, lookup } from '@drawsmith/core/edit';
import { rotatedBounds } from '@drawsmith/core/svg';
import type { SnapGuide, SnapHandle } from '../snap';
import type { EndSetting } from './ends';
import { DEFAULT_FEEL, type Feel } from './feel';
import type { TextField } from './field';
import type { Picture } from './picture';
import { REGION_CHIP, REGION_MARGIN } from './region-chip';

/** An outline round one element. */
export type Outline =
  /** A node or a frame: round its box; a group that is not drawn: round
   *  the box of everything drawn inside it; a region (a group whose rule
   *  places its members, as a mind map or a sequence diagram on a free
   *  canvas): round its box, all it draws. A turned node's box is the
   *  box before turning, and `angle` says how far it is drawn turned, in
   *  degrees clockwise about the box's centre (absent: not turned). */
  | { type: 'node' | 'group' | 'region'; id: Id; box: Rect; angle?: number }
  /** An edge: along its line. */
  | { type: 'edge'; id: Id; points: readonly Point[] };

/** A region shown in the overlay, never in a picture of the diagram: a
 *  hairline round its box while the pointer is over it or something in it
 *  is selected, and a small chip outside it above its top leading corner
 *  that a press selects it by, a drag moves it by and a double click
 *  names it by. */
export interface RegionMark {
  /** The region's group. */
  id: Id;
  /** The box its hairline is drawn round, in canvas units: its drawn
   *  box with `REGION_MARGIN` screen pixels round it. */
  box: Rect;
  /** The chip, in canvas units: the same size on screen at every zoom. */
  chip: Rect;
  /** What the chip says (the region's name, or the word for its kind);
   *  null where the view is too far out for words, when the chip is a
   *  grip alone. */
  words: string | null;
  /** The chip stands at the box's top right, for a right to left page. */
  rtl: boolean;
  /** The region itself is selected. */
  selected: boolean;
  /** The pointer is over the region or on its chip. Absent: it is not. */
  hovered?: boolean;
}

export { REGION_CHIP, REGION_MARGIN };
/** Below this zoom a region's chip is a grip without words. */
export const REGION_WORDS_ZOOM = 0.5;

/** Where the chip of a region with box `box` stands, in canvas units:
 *  above the box, outside it, at its top leading corner, `width` screen
 *  pixels wide. */
export function regionChip(
  box: Rect,
  width: number,
  zoom: number,
  rtl: boolean
): Rect {
  const w = width / zoom;
  const h = REGION_CHIP.h / zoom;
  return {
    x: rtl ? box.x + box.w - w : box.x,
    y: box.y - h - REGION_CHIP.gap / zoom,
    w,
    h,
  };
}

/** A resize handle: where its middle is, in canvas units. It is drawn the
 *  same size on screen at every zoom. One named otherwise than by the
 *  side or corner it stands at is a handle a diagram kind shows as a
 *  square (`tail`, at the end of the selected lifeline's tail, which
 *  drags it longer or shorter). */
export interface ResizeHandle {
  handle: SnapHandle | (string & {});
  x: number;
  y: number;
  /** How far the square is turned, in degrees clockwise, as the node it
   *  resizes is. Absent: upright. */
  angle?: number;
}

/** The round handle that turns the one selected node: off the top right
 *  corner of the node's own box, along the corner's diagonal, turned with
 *  the node. Drawn the same size on screen at every zoom, with a thin
 *  line to the corner. */
export interface RotateHandle {
  /** The node it turns. */
  id: Id;
  /** Where its middle is, in canvas units. */
  x: number;
  y: number;
  /** The corner of the node's box it stands off, as drawn. */
  corner: Point;
  /** How far the node is turned now, in degrees clockwise. */
  angle: number;
  /** The centre the node turns about. */
  cx: number;
  cy: number;
}

/** A handle a diagram kind shows by one of its things (`Kind.handles`):
 *  where its middle is, in canvas units, and what it is. Drawn the same
 *  size on screen at every zoom. */
export interface KindHandleMark {
  /** The thing it stands by. */
  id: Id;
  /** Its name among the handles of its thing. */
  name: string;
  x: number;
  y: number;
  /** What is drawn in it (`KindHandle.glyph`). */
  glyph: KindHandleGlyph;
  /** `run`: a button, which a click runs. `grip`: dragged, it starts a
   *  move of the kind's. */
  type: 'run' | 'grip';
  /** Its name aloud, from the kind's words. */
  word: string;
  /** The keys are on it. */
  focused: boolean;
}

/** The selected row of a table or a class box (`StoreState.row`), where
 *  it is drawn: a band the width of the node's box over the row, in
 *  canvas units, in the node's own frame before turning. */
export interface RowMark {
  /** The node. */
  id: Id;
  /** Which compartment, from 0. */
  compartment: number;
  /** Which row of it, from 0. */
  row: number;
  /** Which column, when one cell of the row is selected. Absent: the row
   *  as a whole. */
  column?: number;
  /** The row's band, as `rowBoxes` gives it. */
  box: Rect;
  /** The room of the selected cell, when a column is selected. */
  cell?: Rect;
  /** The node's box, which a turned node turns about the middle of. */
  node: Rect;
  /** How far the node is turned, in degrees clockwise about the middle
   *  of `node`. Absent: not turned. */
  angle?: number;
}

/** Everything drawn over the diagram. */
export interface Overlay {
  /** The zoom the view is at, so a renderer can keep gaps and handles the
   *  same size on screen. */
  zoom: number;
  /** One outline for each selected element that is drawn. */
  selection: readonly Outline[];
  /** The element under the pointer, when it is not selected. */
  hover: Outline | null;
  /** The regions shown: under the pointer, holding the selection, or
   *  selected. */
  regions: readonly RegionMark[];
  /** The selection rectangle being drawn, in canvas units. */
  marquee: Rect | null;
  /** What to draw where a moving or resized box snapped: lines, gap
   *  markers and size markers. */
  guides: readonly SnapGuide[];
  /** The resize handles round the one selected element that has them, or
   *  round several selected elements, which they resize together. */
  handles: readonly ResizeHandle[];
  /** With several selected, the box round what the handles resize, in
   *  canvas units; null for one element's handles or none. */
  resizeBox: Rect | null;
  /** The handle that turns the one selected node, when it may turn. */
  rotate: RotateHandle | null;
  /** Connection points, edge end handles and an edge being drawn. */
  connect: ConnectOverlay | null;
  /** The text field over an element whose text is being edited. */
  field: TextField | null;
  /** The frame a drag would drop into, when it is over one. */
  drop: Outline | null;
  /** The node about to be placed, where it would land; the member of a
   *  stack being dragged, under the pointer; or, while the pointer is on
   *  a connection point and a listener for clicks on points asked for it
   *  (`onPortClick` with `ghost`), where a connected copy would go. */
  ghost: Ghost | null;
  /** Where a topic dragged in a mind map will land among the children of
   *  the topic `drop` outlines, or where what is dragged or placed into
   *  the stack `drop` outlines takes its turn: a short line in the gap it
   *  goes into. */
  insert: { from: Point; to: Point } | null;
  /** Where a drag is held because going on would break the diagram (a
   *  tail at the last thing on its lifeline): a short bar across it. */
  stop: { from: Point; to: Point } | null;
  /** The handles that bend the one selected edge. */
  bends: readonly BendHandle[];
  /** The handles a diagram kind shows by its selected things and the one
   *  under the pointer. */
  kindHandles: readonly KindHandleMark[];
  /** The last pointer used was a finger: handles are drawn larger. */
  touch: boolean;
  /** Where a long press took effect, for a brief ring there. */
  hold: Point | null;
  /** The element a walk by key reached, while it is selected and until a
   *  pointer goes down, for a focus ring round it. */
  focus: Outline | null;
  /** The group that is not drawn the selection is inside, round what it
   *  holds, for a faint outline that shows where a person is working. */
  entered: Outline | null;
  /** The selected row of the one selected table or class box. */
  row: RowMark | null;
  /** The middle label of the one selected line whose label is set by
   *  hand, or of the line whose label is being dragged. */
  labelPlace: LabelPlaceMark | null;
  /** The words near the pointer over a selected line's end or bend
   *  handle, while nothing is pressed. */
  hint: PointerHint | null;
  /** A press is moving something: a drag, a resize, a bend, a line being
   *  drawn or the selection rectangle (not a pan). What floats by the
   *  selection steps aside meanwhile. */
  dragging: boolean;
  /** How the editor feels in the hand: the sizes handles and points are
   *  drawn at are read from here, so each matches the area a press finds
   *  it in. */
  feel: Feel;
  /** The handle under a resting pointer, or the one a press holds, for a
   *  renderer to show it so. Absent or null: none. */
  pointed?: PointedHandle | null;
}

/** A handle the session draws, as a press finds it: a resize handle, the
 *  rotate handle, a connection point (`port`), a line's end or one of its
 *  bends. */
export type HandleTarget =
  /** A resize handle round element `id`. */
  | { kind: 'handle'; id: Id; handle: SnapHandle }
  /** The handle that turns node `id`. */
  | { kind: 'rotate'; id: Id }
  /** A point on element `id` that edges attach to. */
  | { kind: 'port'; id: Id; port: string }
  /** The handle at the `from` or `to` end of edge `id`. */
  | { kind: 'end'; id: Id; end: 'from' | 'to' }
  /** A handle that bends edge `id`: at bend `index`, or with `middle` at
   *  the middle of the segment from point `index`. */
  | { kind: 'bend'; id: Id; index: number; middle: boolean }
  /** The handle called `name` that a diagram kind shows by its thing
   *  `id`. */
  | { kind: 'kindHandle'; id: Id; name: string };

/** The handle under the pointer or held by a press. */
export interface PointedHandle {
  target: HandleTarget;
  /** A press holds it. False: the pointer rests on it. */
  pressed: boolean;
}

/** A small mark at a line's middle label placed by hand, and while it is
 *  dragged, the automatic spot a drop gives it back on. */
export interface LabelPlaceMark {
  /** The line. */
  id: Id;
  /** The label's box as drawn, in canvas units; the mark is drawn at its
   *  top corner on the inline-end side. */
  box: Rect;
  /** While dragging, the box of the label's automatic spot; null when it
   *  has none or is not being dragged. */
  auto: Rect | null;
  /** The dragged label is on its automatic spot: a drop gives it back. */
  onAuto: boolean;
}

/** A short line of words near the pointer naming how the handle under it
 *  is held, with the way back to automatic beside it. Drawn still, the
 *  same size on screen at every zoom. */
export interface PointerHint {
  /** The pointer, in canvas units. */
  x: number;
  y: number;
  /** What the handle is: "On the right side". */
  text: string;
  /** How to give it back; null when it is automatic already. */
  back: string | null;
  /** A point the words keep clear of, in canvas units: they are drawn on
   *  the far side of the pointer from it (the centre of a node being
   *  turned). Absent: above and after the pointer. */
  away?: Point;
}

/** A node about to be placed: its box in canvas units and its shape's
 *  outline as path data in the box's own coordinates. */
export interface Ghost {
  /** The box before turning. */
  box: Rect;
  d: string;
  /** How far the node is turned about the middle of `box`, in degrees
   *  clockwise. Absent: upright. */
  angle?: number;
}

/** What gestures add to the overlay. */
export interface GestureOverlay {
  /** The regions shown. */
  regions?: readonly RegionMark[];
  /** The selection rectangle being drawn. */
  marquee?: Rect | null;
  /** What letting go now would select, outlined as the selection is in
   *  its place while the gesture runs. */
  selecting?: readonly Id[];
  /** The guides of a snap that holds. */
  guides?: readonly SnapGuide[];
  /** Resize handles. */
  handles?: readonly ResizeHandle[];
  /** The box round several elements that the handles resize together. */
  resizeBox?: Rect | null;
  /** The handle that turns the one selected node. */
  rotate?: RotateHandle | null;
  /** What connecting draws. */
  connect?: ConnectOverlay | null;
  /** A text field. */
  field?: TextField | null;
  /** The frame a drag would drop into. */
  drop?: Outline | null;
  /** The node about to be placed. */
  ghost?: Ghost | null;
  /** Where a dragged topic will land. */
  insert?: { from: Point; to: Point } | null;
  /** Where a drag stops. */
  stop?: { from: Point; to: Point } | null;
  /** Handles that bend an edge. */
  bends?: readonly BendHandle[];
  /** The handles a diagram kind shows. */
  kindHandles?: readonly KindHandleMark[];
  /** The last pointer used was a finger. */
  touch?: boolean;
  /** Where a long press took effect. */
  hold?: Point | null;
  /** The element a walk by key reached. */
  focus?: Id | null;
  /** The entered group. */
  entered?: Id | null;
  /** The selected row. */
  row?: RowRef | null;
  /** The mark at a label placed by hand. */
  labelPlace?: LabelPlaceMark | null;
  /** The words near the pointer. */
  hint?: PointerHint | null;
  /** A press is moving something. */
  dragging?: boolean;
  /** The handle under the pointer or held. */
  pointed?: PointedHandle | null;
}

const NO_GUIDES: readonly SnapGuide[] = [];
const NO_HANDLES: readonly ResizeHandle[] = [];
const NO_BENDS: readonly BendHandle[] = [];
const NO_REGIONS: readonly RegionMark[] = [];
const NO_KIND_HANDLES: readonly KindHandleMark[] = [];

/** The overlay with nothing to draw, at zoom 1: what a session hands out
 *  before its first picture. */
export const EMPTY_OVERLAY: Overlay = {
  zoom: 1,
  selection: [],
  hover: null,
  regions: NO_REGIONS,
  marquee: null,
  guides: NO_GUIDES,
  handles: NO_HANDLES,
  resizeBox: null,
  rotate: null,
  connect: null,
  field: null,
  drop: null,
  ghost: null,
  insert: null,
  stop: null,
  bends: NO_BENDS,
  kindHandles: NO_KIND_HANDLES,
  touch: false,
  hold: null,
  focus: null,
  entered: null,
  row: null,
  labelPlace: null,
  hint: null,
  dragging: false,
  feel: DEFAULT_FEEL,
};

/** The outline of one element as it is drawn now, if it is drawn. */
export function outlineOf(picture: Picture, id: Id): Outline | null {
  const kind = lookup(picture.doc, id)?.kind;
  if (kind === 'node') {
    const b = picture.node(id);
    if (!b) return null;
    const box = { x: b.x, y: b.y, w: b.w, h: b.h };
    return b.angle
      ? { type: kind, id, box, angle: b.angle }
      : { type: kind, id, box };
  }
  if (kind === 'group') {
    const r = picture.region(id);
    if (r)
      return { type: 'region', id, box: { x: r.x, y: r.y, w: r.w, h: r.h } };
    const b = picture.group(id) ?? membersBox(picture, id);
    return b
      ? { type: kind, id, box: { x: b.x, y: b.y, w: b.w, h: b.h } }
      : null;
  }
  if (kind === 'edge') {
    const p = picture.edge(id);
    return p ? { type: kind, id, points: p.points } : null;
  }
  return null;
}

/** Where the selected row `ref` is drawn now, if it is. */
export function rowMarkOf(picture: Picture, ref: RowRef): RowMark | null {
  const b = picture.node(ref.id);
  const found = picture
    .rows(ref.id)
    .find(r => r.compartment === ref.compartment && r.row === ref.row);
  if (!b || !found) return null;
  const cell = ref.column === undefined ? undefined : found.cells[ref.column];
  return {
    id: ref.id,
    compartment: ref.compartment,
    row: ref.row,
    ...(ref.column === undefined ? {} : { column: ref.column }),
    box: found.box,
    ...(cell ? { cell } : {}),
    node: { x: b.x, y: b.y, w: b.w, h: b.h },
    ...(b.angle ? { angle: b.angle } : {}),
  };
}

/** The box round every node and frame drawn inside group `id`, for a
 *  group that has no frame of its own drawn, a turned node by its bounds;
 *  undefined when nothing in it is drawn. */
export function membersBox(picture: Picture, id: Id): Rect | undefined {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const seen = new Set<Id>([id]);
  const todo = [...childrenOf(picture.doc, id)];
  for (let d = todo.pop(); d !== undefined; d = todo.pop()) {
    if (seen.has(d)) continue;
    seen.add(d);
    const node = picture.node(d);
    const b = node ? rotatedBounds(node) : picture.group(d);
    if (b) {
      x0 = Math.min(x0, b.x);
      y0 = Math.min(y0, b.y);
      x1 = Math.max(x1, b.x + b.w);
      y1 = Math.max(y1, b.y + b.h);
    }
    // A frame's box holds what is in it; a group that is not drawn is
    // looked into.
    if (!picture.group(d)) todo.push(...childrenOf(picture.doc, d));
  }
  return x0 <= x1 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : undefined;
}

/** The overlay for a selection, a hovered element and what gestures
 *  draw, as `feel` says (the hovered element is outlined only while
 *  `feel.hover.outline` is on). */
export function overlayOf(
  picture: Picture | null,
  selection: readonly Id[],
  hover: Id | null,
  parts: GestureOverlay,
  zoom: number,
  feel: Feel = DEFAULT_FEEL
): Overlay {
  const marquee = parts.marquee ?? null;
  const guides = parts.guides ?? NO_GUIDES;
  const handles = parts.handles ?? NO_HANDLES;
  const drop = parts.drop ?? null;
  const ghost = parts.ghost ?? null;
  const insert = parts.insert ?? null;
  const stop = parts.stop ?? null;
  if (!picture)
    return {
      ...EMPTY_OVERLAY,
      zoom,
      marquee,
      guides,
      handles: NO_HANDLES,
      resizeBox: null,
      rotate: null,
      drop,
      ghost,
      insert,
      stop,
      touch: parts.touch ?? false,
      hold: parts.hold ?? null,
      hint: null,
      dragging: parts.dragging ?? false,
      feel,
    };
  const outlines: Outline[] = [];
  for (const id of selection) {
    const o = outlineOf(picture, id);
    if (o) outlines.push(o);
  }
  const over =
    hover !== null && feel.hover.outline && !selection.includes(hover)
      ? outlineOf(picture, hover)
      : null;
  const connect = parts.connect ?? null;
  const field = parts.field ?? null;
  return {
    zoom,
    selection: outlines,
    hover: over,
    regions: parts.regions ?? NO_REGIONS,
    marquee,
    guides,
    handles,
    resizeBox: parts.resizeBox ?? null,
    rotate: parts.rotate ?? null,
    connect,
    field,
    drop,
    ghost,
    insert,
    stop,
    bends: parts.bends ?? NO_BENDS,
    kindHandles: parts.kindHandles ?? NO_KIND_HANDLES,
    touch: parts.touch ?? false,
    hold: parts.hold ?? null,
    focus: parts.focus ? outlineOf(picture, parts.focus) : null,
    entered: parts.entered ? outlineOf(picture, parts.entered) : null,
    row: parts.row ? rowMarkOf(picture, parts.row) : null,
    labelPlace: parts.labelPlace ?? null,
    hint: parts.hint ?? null,
    dragging: parts.dragging ?? false,
    feel,
    ...(parts.pointed ? { pointed: parts.pointed } : {}),
  };
}

/** Whether two overlays draw the same thing. */
export function sameOverlay(a: Overlay, b: Overlay): boolean {
  if (a.zoom !== b.zoom || a.selection.length !== b.selection.length)
    return false;
  if (!sameRect(a.marquee, b.marquee) || a.guides !== b.guides) return false;
  if (!sameRect(a.resizeBox, b.resizeBox)) return false;
  if (!sameRotate(a.rotate, b.rotate)) return false;
  if (a.field !== b.field || a.bends !== b.bends) return false;
  if (a.kindHandles !== b.kindHandles) return false;
  if (
    a.handles.length !== b.handles.length ||
    a.handles.some((h, i) => {
      const k = b.handles[i] as ResizeHandle;
      return h.handle !== k.handle || h.x !== k.x || h.y !== k.y;
    })
  )
    return false;
  if (
    !sameOutline(a.hover, b.hover) ||
    !sameOutline(a.drop, b.drop) ||
    a.connect !== b.connect
  )
    return false;
  if (a.ghost !== b.ghost || a.touch !== b.touch || a.hold !== b.hold)
    return false;
  if (a.labelPlace !== b.labelPlace) return false;
  if (!sameRegions(a.regions, b.regions)) return false;
  if (!sameHint(a.hint, b.hint)) return false;
  if (a.dragging !== b.dragging || a.feel !== b.feel) return false;
  if (!samePointed(a.pointed ?? null, b.pointed ?? null)) return false;
  if (a.insert !== b.insert || !sameLine(a.stop, b.stop)) return false;
  if (!sameOutline(a.focus, b.focus) || !sameOutline(a.entered, b.entered))
    return false;
  if (!sameRowMark(a.row, b.row)) return false;
  return a.selection.every((o, i) => sameOutline(o, b.selection[i] ?? null));
}

function sameRowMark(a: RowMark | null, b: RowMark | null): boolean {
  if (!a || !b) return a === b;
  return (
    a.id === b.id &&
    a.compartment === b.compartment &&
    a.row === b.row &&
    a.column === b.column &&
    a.angle === b.angle &&
    sameRect(a.box, b.box) &&
    sameRect(a.cell ?? null, b.cell ?? null) &&
    sameRect(a.node, b.node)
  );
}

function samePointed(
  a: PointedHandle | null,
  b: PointedHandle | null
): boolean {
  if (!a || !b) return a === b;
  if (a.pressed !== b.pressed) return false;
  const p = a.target as Record<string, unknown>;
  const q = b.target as Record<string, unknown>;
  return [
    'kind',
    'id',
    'handle',
    'port',
    'end',
    'index',
    'middle',
    'name',
  ].every(k => p[k] === q[k]);
}

function sameLine(
  a: { from: Point; to: Point } | null,
  b: { from: Point; to: Point } | null
): boolean {
  if (!a || !b) return a === b;
  return (
    a.from.x === b.from.x &&
    a.from.y === b.from.y &&
    a.to.x === b.to.x &&
    a.to.y === b.to.y
  );
}

function sameRegions(
  a: readonly RegionMark[],
  b: readonly RegionMark[]
): boolean {
  if (a === b) return true;
  return (
    a.length === b.length &&
    a.every((m, i) => {
      const n = b[i] as RegionMark;
      return (
        m.id === n.id &&
        m.words === n.words &&
        m.rtl === n.rtl &&
        m.selected === n.selected &&
        (m.hovered ?? false) === (n.hovered ?? false) &&
        sameRect(m.box, n.box) &&
        sameRect(m.chip, n.chip)
      );
    })
  );
}

function sameHint(a: PointerHint | null, b: PointerHint | null): boolean {
  if (!a || !b) return a === b;
  return (
    a.x === b.x &&
    a.y === b.y &&
    a.text === b.text &&
    a.back === b.back &&
    a.away?.x === b.away?.x &&
    a.away?.y === b.away?.y
  );
}

function sameRotate(a: RotateHandle | null, b: RotateHandle | null): boolean {
  if (!a || !b) return a === b;
  return (
    a.id === b.id &&
    a.x === b.x &&
    a.y === b.y &&
    a.angle === b.angle &&
    a.corner.x === b.corner.x &&
    a.corner.y === b.corner.y
  );
}

function sameRect(a: Rect | null, b: Rect | null): boolean {
  if (!a || !b) return a === b;
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

function sameOutline(a: Outline | null, b: Outline | null): boolean {
  if (!a || !b) return a === b;
  if (a.id !== b.id || a.type !== b.type) return false;
  if (a.type === 'edge' && b.type === 'edge') return a.points === b.points;
  if (a.type !== 'edge' && b.type !== 'edge')
    return sameRect(a.box, b.box) && (a.angle ?? 0) === (b.angle ?? 0);
  return false;
}

/** A point an edge attaches to, where its middle is drawn, in canvas
 *  units. It is drawn the same size on screen at every zoom. */
export interface PortHandle {
  /** The node. */
  id: Id;
  /** A side, or a port the node's shape names. */
  port: string;
  x: number;
  y: number;
  /** The end of the edge being drawn is snapped to it. */
  active: boolean;
  /** The pointer is on it, with nothing pressed: drawn a little larger
   *  for every editor, since it is also how a person aims a drag. A click
   *  there is reported (`onPortClick`). */
  hovered: boolean;
}

/** A handle at one end of the selected edge, where the end is drawn. */
export interface EndHandle {
  end: 'from' | 'to';
  x: number;
  y: number;
  /** How the end is held, for a renderer to show: hollow when automatic,
   *  its side marked when on a side, filled with a mark at its place when
   *  fixed. */
  setting: EndSetting;
  /** The side the end is on: the side it names, or the side a named port
   *  leaves by; null when automatic. */
  side: Side | null;
  /** The way the node's outline runs at the end, a unit vector, for the
   *  bar of an end on a side to lie along: along a slanted edge of a
   *  diamond, along the side of a box. Null when automatic. */
  along: Point | null;
}

/** An end handle being slid along a side of its own node: the side, and
 *  the marks along it the end snaps to. */
export interface EndSlide {
  side: Side;
  /** The side as it is drawn on the outline: where its places, from 0 to
   *  1, put an end, in canvas units. */
  line: readonly Point[];
  /** The marks: the side's middle, which gives the place back, and the
   *  place that makes the line straight when there is one on the side. */
  ticks: readonly SlideTick[];
}

/** A mark along a side that a slid end snaps to. */
export interface SlideTick {
  x: number;
  y: number;
  /** The way the outline runs there, a unit vector; the mark is drawn
   *  across it. */
  along: Point;
  /** The end is snapped to it. */
  active: boolean;
}

/** What connecting draws: the connection points shown, the handles at the
 *  ends of the selected edge, and the edge being drawn with where it would
 *  land. The gesture keeps one object while nothing in it changes. */
export interface ConnectOverlay {
  ports: readonly PortHandle[];
  ends: readonly EndHandle[];
  /** The line of the edge being drawn or moved, from its fixed end. */
  preview: readonly Point[] | null;
  /** The node the edge would end at as a whole, with no port, to outline. */
  target: Rect | null;
  /** The side of the node the moving end arrives on after a drop, from
   *  corner to corner, to show: where the end will really be, which is
   *  not always the connection point the pointer is on. */
  side: { a: Point; b: Point } | null;
  /** The preview has an arrowhead at its last point. */
  head: boolean;
  /** The node under the pointer that `canConnect` refuses,
   *  if any: a drop there changes nothing. */
  refused: RefusedNode | null;
  /** While an end is slid along a side of its node: that side and its
   *  marks. */
  slide: EndSlide | null;
  /** While the pointer is on the end of other lines, which a drop puts
   *  the end on the same point with (`mergeOnDrop`): a ring there. Absent
   *  or null: none. */
  merge?: MergeRing | null;
  /** The other lines whose route the drop changes, each as it will be
   *  drawn after it. Absent: none. */
  moved?: readonly (readonly Point[])[];
}

/** The point of other lines' ends a dragged end would land on: drawn as a
 *  ring, open when the lines will not merge, with words beside it. */
export interface MergeRing {
  x: number;
  y: number;
  /** How many lines the end will run in with, or with `merges` false,
   *  how many end on the point. */
  count: number;
  /** The lines look alike and merge into one there. */
  merges: boolean;
  /** What the hint beside it says: "Merges with 2 lines". */
  text: string;
}

/** A node a connection may not be made to, with the host's reason. */
export interface RefusedNode {
  id: Id;
  /** Its box, in canvas units. */
  box: Rect;
  reason: string | undefined;
}

/** A handle on the one selected edge: at a bend, or a smaller one at the
 *  middle of a segment. It is drawn the same size on screen at every
 *  zoom. */
export interface BendHandle {
  /** A bend: its index among the route's points. A middle: the index of
   *  the segment's first point. */
  index: number;
  middle: boolean;
  x: number;
  y: number;
  /** A bend a person set (one of the line's waypoints), drawn solid; the
   *  router's own corners and the middles are drawn hollow. */
  set: boolean;
}

/** What two gestures draw of connecting, together: the points and end
 *  handles of both, and the line, target, side, refusal and slide of the
 *  first that has one. */
export function joinConnect(
  a: ConnectOverlay | null,
  b: ConnectOverlay | null
): ConnectOverlay | null {
  if (!a || !b) return a ?? b;
  return {
    ports: [...a.ports, ...b.ports],
    ends: [...a.ends, ...b.ends],
    preview: a.preview ?? b.preview,
    target: a.target ?? b.target,
    side: a.side ?? b.side,
    head: a.preview ? a.head : b.head,
    refused: a.refused ?? b.refused,
    slide: a.slide ?? b.slide,
    ...(a.merge || b.merge ? { merge: a.merge ?? b.merge } : {}),
    ...(a.moved || b.moved ? { moved: a.moved ?? b.moved } : {}),
  };
}
