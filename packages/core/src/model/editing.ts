/* How a document is edited: the one answer to whether a person's places
   count, which diagram's own commands and keys apply, and whether a line's
   bends can be set and whether its ends are drawn as the document says.
   Commands, the session and the hooks ask it rather than testing kinds
   and layouts each in their own way, so a bend is offered exactly where
   it is kept. */

import {
  isSequenceCanvas,
  kindBuiltinLayout,
  kindNamed,
  kindOf,
  ruleDrawnAs,
} from '../kinds/find';
import type { Kind } from '../kinds/kind';
import type { HostLayouts } from '../parts/layouts';
import { backdropIds } from './backdrop';
import { DIRECTIONS } from './constants';
import { layoutOf } from './layout-of';
import { placingRegion, type Region, regionsOf } from './region';
import { stackOf } from './stack';
import type {
  DiagramDoc,
  Direction,
  GroupLayoutName,
  Id,
  LayoutName,
} from './types';

/** The diagram whose own model of editing applies: a mind map's tree, a
 *  sequence diagram's lifelines and messages, or a host's kind or layout
 *  by its name. */
export type EditingModel = 'mindmap' | 'sequence' | `custom:${string}`;

/** How a document is edited (`editingOf`). */
export interface DocEditing {
  /** Whether the places a person gives nodes are written and drawn: false
   *  where the diagram's layout sets every place itself (a sequence
   *  diagram, a mind map, a host's layout that says so), so nothing can
   *  be dragged out of the place the layout gives it and adding a node at
   *  a point, tidying and resizing several together do nothing there. */
  readonly byPosition: boolean;
  /** Whether the sizes a person gives nodes are written and drawn: false
   *  wherever `byPosition` is, and where the layout gives every node its
   *  size (`LayoutEditing.bySize`), so no resize handle or size field is
   *  offered there. */
  readonly bySize: boolean;
  /** The diagram whose own commands and keys apply, or null for one with
   *  none of its own: a plain diagram of boxes and lines (layered, or an
   *  org chart laid out as a tree). */
  readonly model: EditingModel | null;
  /** The library's own diagram its things are laid out and drawn as: a
   *  mind map, a sequence diagram, or null for neither. The same as
   *  `model` for the library's own, and for a host's kind laid out by the
   *  radial or sequence layout (one made with `extends: mindMap` or
   *  `extends: sequence`) the diagram that layout draws, where `model` is
   *  the kind's name. What a layout decides (a lifeline's header sized by
   *  hand, no node turned) asks this; whose moves and keys apply asks
   *  `model`. */
  readonly drawnAs: 'mindmap' | 'sequence' | null;
  /** Whether a line's bends, the places of its ends along their sides
   *  and its label's place can be set, and are kept through a move: false
   *  in a sequence diagram and a mind map, whose layouts draw every line
   *  themselves, and under a host's layout that says so. A tree keeps
   *  them: a line a person bent leaves the shared
   *  stem and is drawn through its bends, the others as the tree draws
   *  them. The session offers bend, end and label handles only where this
   *  is true, and the commands that set them do nothing where it is
   *  false. */
  readonly bends: boolean;
  /** Whether a line's ends are drawn as the document says: its arrowheads,
   *  and the side and place where each end meets its node. False in a
   *  mind map, whose branches have no arrowheads and leave and meet their
   *  topics where the map puts them, so nothing offers to set them. */
  readonly ends: boolean;
}

/**
 * How the element `id` of `doc` is edited, or the canvas itself where
 * `id` is null: by the rule of the region that places it. A node or a
 * group asks the region that holds it (a region's own group the region
 * round it), and a line asks the region that owns it; a stack answers
 * as the region round it does. An element no region holds, or an id
 * that names nothing, answers as the canvas.
 *
 * The canvas is edited by the document's own rule. A sequence diagram
 * (`kind: 'sequence'`, or a lifeline or message of the canvas's own) is
 * laid out by its own rules; otherwise the document's layout
 * (`layoutOf`, with the host's default) decides: radial is a mind map, a
 * tree is edited as a plain diagram is, and layered is plain. A region's
 * rule decides for its members the same way. A host's layout is its own
 * model, and says what it keeps in its `editing`
 * (`LayoutEngine.editing`), read from `host.layouts`; one that says
 * nothing, or is not among them, is edited as a plain diagram is.
 *
 * A host's kind is asked before any of that: a document whose `kind`
 * names one of `host.kinds`, and a region whose rule does, is edited as
 * the kind's `editing` says, each facet it leaves out as the kind's
 * layout has it, and the kind's name is the model. A kind the host did
 * not give is edited as a plain diagram is.
 */
export function editingOf(
  doc: DiagramDoc,
  id: Id | null,
  host?: HostLayouts
): DocEditing {
  const region = id === null ? undefined : placingRegion(doc, id);
  return region ? ruleEditing(region.rule, host) : canvasEditing(doc, host);
}

/**
 * `editingOf` for many elements of one document, each region read once:
 * the function answers as `editingOf(doc, id, host)` does.
 * @internal
 */
export function editingReader(
  doc: DiagramDoc,
  host?: HostLayouts
): (id: Id | null) => DocEditing {
  let canvas: DocEditing | undefined;
  const known = new Map<Region, DocEditing>();
  return id => {
    const region = id === null ? undefined : placingRegion(doc, id);
    if (!region) {
      canvas ??= canvasEditing(doc, host);
      return canvas;
    }
    let out = known.get(region);
    if (!out) {
      out = ruleEditing(region.rule, host);
      known.set(region, out);
    }
    return out;
  };
}

/**
 * The model of editing that applies to the elements `ids` of `doc`
 * together: the one their region's rule gives when every one of them
 * lies in one region, the canvas's when `ids` is empty, and none when
 * they lie in more than one, so a model's keys and gestures never act on
 * a selection that spans regions.
 * @internal
 */
export function modelOf(
  doc: DiagramDoc,
  ids: readonly Id[],
  host?: HostLayouts
): EditingModel | null {
  const first = ids[0];
  if (first === undefined) return canvasEditing(doc, host).model;
  const region = placingRegion(doc, first);
  for (const id of ids) if (placingRegion(doc, id) !== region) return null;
  return region
    ? ruleEditing(region.rule, host).model
    : canvasEditing(doc, host).model;
}

/* How the canvas of `doc` is edited: by the document's own rule. */
function canvasEditing(doc: DiagramDoc, host?: HostLayouts): DocEditing {
  const kind = kindOf(doc, host?.kinds);
  if (kind?.layout) return kindEditing(kind, undefined, host);
  if (isSequenceCanvas(doc, host?.kinds)) return SEQUENCE;
  if (kind) return kindEditing(kind, layoutOf(doc, host), host);
  return layoutEditing(layoutOf(doc, host), host);
}

/* How what the kind `kind` draws is edited, laid out by `layout` where
   the kind names no layout of its own: what the kind says, and for a
   facet it leaves out what its layout keeps. */
function kindEditing(
  kind: Kind,
  layout?: LayoutName,
  host?: HostLayouts
): DocEditing {
  const own = kind.layout ? kindBuiltinLayout(kind) : layout;
  const base = own ? layoutEditing(own, host) : PLAIN;
  const says = kind.editing;
  const byPosition = says?.byPosition ?? base.byPosition;
  return {
    byPosition,
    bySize: byPosition && (says?.bySize ?? base.bySize),
    model: kind.name as EditingModel,
    drawnAs: base.drawnAs,
    bends: says?.bends ?? base.bends,
    ends: says?.ends ?? base.ends,
  };
}

/* How the members of a region with the rule `rule` are edited. */
function ruleEditing(
  rule: GroupLayoutName | undefined,
  host?: HostLayouts
): DocEditing {
  if (rule === 'sequence') return SEQUENCE;
  return layoutEditing(rule === 'stack' || !rule ? 'layered' : rule, host);
}

/* How what the layout `layout` places is edited. */
function layoutEditing(
  layout: LayoutName | GroupLayoutName,
  host?: HostLayouts
): DocEditing {
  if (layout === 'radial') return MIND_MAP;
  if (layout === 'sequence') return SEQUENCE;
  if (layout === 'tree' || layout === 'layered' || layout === 'stack')
    return PLAIN;
  const kind = kindNamed(host?.kinds, layout);
  if (kind) return kindEditing(kind);
  // Read from the list as given, never a registry: this guards edits, so
  // it must answer for a list that has a problem elsewhere in it.
  const list = host?.layouts;
  const keeps = Array.isArray(list)
    ? list.find(l => l?.name === layout)?.editing
    : undefined;
  const byPosition = keeps?.byPosition !== false;
  return {
    byPosition,
    bySize: byPosition && keeps?.bySize !== false,
    model: layout,
    drawnAs: null,
    bends: keeps?.bends !== false,
    ends: true,
  };
}

const SEQUENCE: DocEditing = Object.freeze({
  byPosition: false,
  bySize: false,
  model: 'sequence',
  drawnAs: 'sequence',
  bends: false,
  ends: true,
});
const MIND_MAP: DocEditing = Object.freeze({
  byPosition: false,
  bySize: false,
  model: 'mindmap',
  drawnAs: 'mindmap',
  bends: false,
  ends: false,
});
const PLAIN: DocEditing = Object.freeze({
  byPosition: true,
  bySize: true,
  model: null,
  drawnAs: null,
  bends: true,
  ends: true,
});

/**
 * Whether `doc` holds a node a person places: a node drawn, backdrops
 * aside, that is not a member of a stack (which seats it, as on a kanban
 * board) and whose place counts (`editingOf(doc, id, host).byPosition`):
 * false where the layout sets every place itself, and where every such
 * node lies in a region that does. Tidying and laying out afresh have
 * nothing to move where it is false.
 */
export function placesByHand(doc: DiagramDoc, host?: HostLayouts): boolean {
  const editing = editingReader(doc, host);
  if (regionsOf(doc).regions.length === 0 && !editing(null).byPosition)
    return false;
  const backdrops = backdropIds(doc);
  return doc.nodes.some(
    n =>
      !n.hidden &&
      !backdrops.has(n.id) &&
      !stackOf(doc, n.id) &&
      editing(n.id).byPosition
  );
}

/** The flow directions a document's layout draws (`directionsOf`). */
export interface DocDirections {
  /** The directions that draw the diagram differently from each other,
   *  in the order a picker shows them. */
  readonly offered: readonly Direction[];
  /** The one among them the diagram is drawn in now. */
  readonly current: Direction;
}

/** Where a layout reads one way across or the other: left to right, or
 *  mirrored. */
const ACROSS: readonly Direction[] = ['LR', 'RL'];

/**
 * The flow directions the element `id` of `doc` can be drawn in, and the
 * one it is drawn in, as the rule of the region that places it draws them
 * (`editingOf` says which region that is), or the canvas's where `id` is
 * null. A sequence diagram, a mind map and a diagram whose every node is
 * placed by a stack (a kanban board) only read left to right or mirrored,
 * so they offer Right and Left, Right unless the rule's direction says
 * `RL`; every other diagram offers all four, Down unless it says
 * otherwise. A region that names no direction takes the document's. A
 * region's own group answers for its own rule, which its direction
 * turns. Every picker of a direction asks here, and `setDirection`
 * refuses the rest.
 */
export function directionsOf(
  doc: DiagramDoc,
  id: Id | null,
  host?: HostLayouts
): DocDirections {
  const own = id === null ? undefined : regionsOf(doc).byId.get(id);
  const region =
    own?.rule !== undefined && own.rule !== 'stack'
      ? own
      : id === null
        ? undefined
        : placingRegion(doc, id);
  const drawn = region && ruleDrawnAs(region.rule, host?.kinds);
  const across = region
    ? drawn === 'radial' || drawn === 'sequence'
    : readsAcross(doc, host);
  const direction = region?.group?.layout?.direction ?? doc.direction;
  if (across)
    return { offered: ACROSS, current: direction === 'RL' ? 'RL' : 'LR' };
  return { offered: DIRECTIONS, current: direction ?? 'TB' };
}

function readsAcross(doc: DiagramDoc, host?: HostLayouts): boolean {
  if (isSequenceCanvas(doc, host?.kinds) || layoutOf(doc, host) === 'radial')
    return true;
  const backdrops = backdropIds(doc);
  const drawn = doc.nodes.filter(n => !n.hidden && !backdrops.has(n.id));
  return drawn.length > 0 && drawn.every(n => stackOf(doc, n.id));
}
