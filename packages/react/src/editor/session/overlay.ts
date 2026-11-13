// What the editor draws over the diagram, as plain records in canvas
// units: the outline round each selected element, the outline under the
// pointer, and the selection rectangle. A renderer draws them in the same
// transformed group as the diagram; sizes that must stay the same on
// screen are given in pixels with the zoom to divide them by.

import type { Id, Point, Rect } from '@drawsmith/core';
import { lookup } from '@drawsmith/core/edit';
import type { SnapGuide, SnapHandle } from '../../snap';
import type { TextField } from './field';
import type { Picture } from './picture';

/** An outline round one element. */
export type Outline =
  /** A node or a frame: round its box. */
  | { kind: 'node' | 'group'; id: Id; box: Rect }
  /** An edge: along its line. */
  | { kind: 'edge'; id: Id; points: readonly Point[] };

/** A resize handle: where its middle is, in canvas units. It is drawn the
 *  same size on screen at every zoom. */
export interface HandleMark {
  handle: SnapHandle;
  x: number;
  y: number;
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
  /** The selection rectangle being drawn, in canvas units. */
  marquee: Rect | null;
  /** Lines and gap markers where a moving or resized box snapped. */
  guides: readonly SnapGuide[];
  /** The resize handles round the one selected element that has them. */
  handles: readonly HandleMark[];
  /** Connection points, edge end handles and an edge being drawn. */
  connect: ConnectMarks | null;
  /** The text field over an element whose text is being edited. */
  field: TextField | null;
  /** The frame a drag would drop into, when it is over one. */
  drop: Outline | null;
  /** The node about to be placed, where it would land. */
  ghost: Ghost | null;
  /** The handles that bend the one selected edge. */
  bends: readonly BendMark[];
  /** The last pointer used was a finger: handles are drawn larger. */
  touch: boolean;
  /** Where a long press took effect, for a brief mark there. */
  hold: Point | null;
  /** The element a walk by key reached, while it is selected and until a
   *  pointer goes down, for a focus ring round it. */
  focus: Outline | null;
}

/** A node about to be placed: its box in canvas units and its shape's
 *  outline as path data in the box's own coordinates. */
export interface Ghost {
  box: Rect;
  d: string;
}

/** What gestures add to the overlay. */
export interface OverlayParts {
  /** The selection rectangle being drawn. */
  marquee?: Rect | null;
  /** The guides of a snap that holds. */
  guides?: readonly SnapGuide[];
  /** Resize handles. */
  handles?: readonly HandleMark[];
  /** What connecting draws. */
  connect?: ConnectMarks | null;
  /** A text field. */
  field?: TextField | null;
  /** The frame a drag would drop into. */
  drop?: Outline | null;
  /** The node about to be placed. */
  ghost?: Ghost | null;
  /** Handles that bend an edge. */
  bends?: readonly BendMark[];
  /** The last pointer used was a finger. */
  touch?: boolean;
  /** Where a long press took effect. */
  hold?: Point | null;
  /** The element a walk by key reached. */
  focus?: Id | null;
}

const NO_GUIDES: readonly SnapGuide[] = [];
const NO_HANDLES: readonly HandleMark[] = [];
const NO_BENDS: readonly BendMark[] = [];

/** The overlay with nothing to draw, at zoom 1: what a session hands out
 *  before its first picture. */
export const EMPTY_OVERLAY: Overlay = {
  zoom: 1,
  selection: [],
  hover: null,
  marquee: null,
  guides: NO_GUIDES,
  handles: NO_HANDLES,
  connect: null,
  field: null,
  drop: null,
  ghost: null,
  bends: NO_BENDS,
  touch: false,
  hold: null,
  focus: null,
};

/** The outline of one element as it is drawn now, if it is drawn. */
export function outlineOf(picture: Picture, id: Id): Outline | null {
  const kind = lookup(picture.doc, id)?.kind;
  if (kind === 'node') {
    const b = picture.node(id);
    return b ? { kind, id, box: { x: b.x, y: b.y, w: b.w, h: b.h } } : null;
  }
  if (kind === 'group') {
    const b = picture.group(id);
    return b ? { kind, id, box: { x: b.x, y: b.y, w: b.w, h: b.h } } : null;
  }
  if (kind === 'edge') {
    const p = picture.edge(id);
    return p ? { kind, id, points: p.points } : null;
  }
  return null;
}

/** The overlay for a selection, a hovered element and what gestures
 *  draw. */
export function overlayOf(
  picture: Picture | null,
  selection: readonly Id[],
  hover: Id | null,
  parts: OverlayParts,
  zoom: number
): Overlay {
  const marquee = parts.marquee ?? null;
  const guides = parts.guides ?? NO_GUIDES;
  const handles = parts.handles ?? NO_HANDLES;
  const drop = parts.drop ?? null;
  const ghost = parts.ghost ?? null;
  if (!picture)
    return {
      ...EMPTY_OVERLAY,
      zoom,
      marquee,
      guides,
      handles: NO_HANDLES,
      drop,
      ghost,
      touch: parts.touch ?? false,
      hold: parts.hold ?? null,
    };
  const outlines: Outline[] = [];
  for (const id of selection) {
    const o = outlineOf(picture, id);
    if (o) outlines.push(o);
  }
  const over =
    hover !== null && !selection.includes(hover)
      ? outlineOf(picture, hover)
      : null;
  const connect = parts.connect ?? null;
  const field = parts.field ?? null;
  return {
    zoom,
    selection: outlines,
    hover: over,
    marquee,
    guides,
    handles,
    connect,
    field,
    drop,
    ghost,
    bends: parts.bends ?? NO_BENDS,
    touch: parts.touch ?? false,
    hold: parts.hold ?? null,
    focus: parts.focus ? outlineOf(picture, parts.focus) : null,
  };
}

/** Whether two overlays draw the same thing. */
export function sameOverlay(a: Overlay, b: Overlay): boolean {
  if (a.zoom !== b.zoom || a.selection.length !== b.selection.length)
    return false;
  if (!sameRect(a.marquee, b.marquee) || a.guides !== b.guides) return false;
  if (a.field !== b.field || a.bends !== b.bends) return false;
  if (
    a.handles.length !== b.handles.length ||
    a.handles.some((h, i) => {
      const k = b.handles[i] as HandleMark;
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
  if (!sameOutline(a.focus, b.focus)) return false;
  return a.selection.every((o, i) => sameOutline(o, b.selection[i] ?? null));
}

function sameRect(a: Rect | null, b: Rect | null): boolean {
  if (!a || !b) return a === b;
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

function sameOutline(a: Outline | null, b: Outline | null): boolean {
  if (!a || !b) return a === b;
  if (a.id !== b.id || a.kind !== b.kind) return false;
  if (a.kind === 'edge' && b.kind === 'edge') return a.points === b.points;
  if (a.kind !== 'edge' && b.kind !== 'edge') return sameRect(a.box, b.box);
  return false;
}

/** A point an edge attaches to, where its middle is drawn, in canvas
 *  units. It is drawn the same size on screen at every zoom. */
export interface PortMark {
  /** The node. */
  id: Id;
  /** A side, or a port the node's shape names. */
  port: string;
  x: number;
  y: number;
  /** The end of the edge being drawn is snapped to it. */
  active: boolean;
}

/** A handle at one end of the selected edge. */
export interface EndMark {
  end: 'from' | 'to';
  x: number;
  y: number;
}

/** What connecting draws: the connection points shown, the handles at the
 *  ends of the selected edge, and the edge being drawn with where it would
 *  land. The gesture keeps one object while nothing in it changes. */
export interface ConnectMarks {
  ports: readonly PortMark[];
  ends: readonly EndMark[];
  /** The line of the edge being drawn or moved, from its fixed end. */
  preview: readonly Point[] | null;
  /** The node the edge would end at as a whole, with no port, to outline. */
  target: Rect | null;
  /** The preview has an arrowhead at its last point. */
  head: boolean;
  /** The node under the pointer that the host's connection rule refuses,
   *  if any: a drop there changes nothing. */
  refused: RefusedMark | null;
}

/** A node a connection may not be made to, with the host's reason. */
export interface RefusedMark {
  id: Id;
  /** Its box, in canvas units. */
  box: Rect;
  reason: string | undefined;
}

/** A handle on the one selected edge: at a bend, or a smaller one at the
 *  middle of a segment. It is drawn the same size on screen at every
 *  zoom. */
export interface BendMark {
  /** A bend: its index among the route's points. A middle: the index of
   *  the segment's first point. */
  index: number;
  middle: boolean;
  x: number;
  y: number;
}
