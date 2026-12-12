/* What layout works on: the visible part of a document, with the size of
   everything in it. Both layout paths (ELK, and the one for documents that
   already have positions) start from this, so they agree on what is drawn,
   what only shapes the layout, and what is left out. */

import { type Flips, flipFields } from '../geometry/flip';
import { framePaddings } from '../geometry/frame-room';
import type { EdgeLabelSizes, Size, Sizes } from '../geometry/types';
import { anglesOf, flipsOf } from '../model/angle';
import { foldedInto } from '../model/tree-doc';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Id,
  Padding,
} from '../model/types';
import type { HostLayouts } from '../parts/layouts';
import type { ShapeRegistry } from '../shapes/registry';
import { type LayoutNote, layoutNote } from './notes';

export { frameLeast, frameRoom } from '../geometry/frame-room';
export {
  FRAME_PADDING,
  FRAME_TITLE_GAP,
  frameInsets,
  frameMinWidth,
} from '../routing/frames';

/** Nesting deeper than this is treated as a loop. A valid document cannot
 *  have one; the guard only keeps a bad document from hanging layout. */
const MAX_DEPTH = 1_000;

/** The visible graph of a document, ready to lay out. */
export interface Prepared {
  /** Visible nodes, in document order. */
  nodes: DiagramNode[];
  /** The size of each visible node. */
  nodeSize: Map<Id, Size>;
  /** Groups that take part in layout (drawn, or holding something, or an
   *  edge end), in document order. */
  groups: DiagramGroup[];
  /** The parent group of each group in `groups` that has one. */
  groupParent: Map<Id, Id>;
  /** The innermost group of each visible node that is in one. */
  nodeGroup: Map<Id, Id>;
  /** Groups drawn as frames. */
  drawn: Set<Id>;
  /** The title size of each drawn group that has one. */
  titles: Map<Id, Size>;
  /** The padding of each group that gives its own (`style.padding`), or
   *  the theme's for every group when it gives one (`framePaddings`),
   *  which `frameRoom` reads. */
  padding: Map<Id, number | Padding>;
  /** Flow edges between visible ends, in document order. Includes hidden
   *  ones: they shape the layout but are not drawn. */
  edges: DiagramEdge[];
  /** The label sizes of each drawn edge that has labels. */
  labels: Map<Id, EdgeLabelSizes>;
  /** Visible node and live group ids. */
  ends: Set<Id>;
  /** The position of each node in the document, for model order. */
  order: Map<Id, number>;
  /** Nodes drawn as their text on a line with no box (a mind map's
   *  leaves): a branch arrives at the line's near end. */
  underline: Set<Id>;
  /** How far each turned visible node is turned (`angleOf`); a node that
   *  is not turned is absent. */
  angles: Map<Id, number>;
  /** Which ways each mirrored visible node is mirrored (`flipOf`); a node
   *  that is not mirrored is absent. A mirror changes no box, so only the
   *  boxes handed on carry it. */
  flips: Map<Id, Flips>;
  /** Whether the document reads right to left (`direction: 'RL'`), so a
   *  stack stands its members from its right side and its frame is fitted
   *  from there: a frame wider than what it holds grows to the left. */
  fromRight: boolean;
}

/** `box` with the angle its node is turned by and the flips it is
 *  mirrored by in `p`, which every place that makes a node's box stamps on
 *  it before routing; the box itself when the node is neither. */
export function turned<T extends { id: Id }>(
  p: Pick<Prepared, 'angles' | 'flips'>,
  box: T
): T & { angle?: number; flipX?: true; flipY?: true } {
  const angle = p.angles.get(box.id);
  const flips = p.flips.get(box.id);
  if (angle === undefined && flips === undefined) return box;
  return {
    ...box,
    ...(angle !== undefined && { angle }),
    ...flipFields(flips),
  };
}

/** Whether a document is a sequence diagram, which layered layout cannot
 *  draw. */
export function isSequence(doc: DiagramDoc): boolean {
  return (
    doc.kind === 'sequence' ||
    doc.edges.some(e => e.variant === 'message') ||
    doc.nodes.some(n => n.shape === 'lifeline')
  );
}

/** The parent of an id (node or group), following `nodeGroup` and
 *  `groupParent`. */
export function parentOf(p: Prepared, id: Id): Id | undefined {
  return p.nodeGroup.get(id) ?? p.groupParent.get(id);
}

/** The chain of groups holding `id`, outermost first, ending with `id`. */
export function ancestry(p: Prepared, id: Id): Id[] {
  const chain = [id];
  let at = parentOf(p, id);
  while (at !== undefined && chain.length < MAX_DEPTH) {
    chain.unshift(at);
    at = p.groupParent.get(at);
  }
  return chain;
}

function sizeOf(n: DiagramNode, shapes: ShapeRegistry): Size {
  const d = shapes.get(n.shape).size;
  return { w: n.w ?? d.w, h: n.h ?? d.h };
}

/** Prepares a document for layout. Notes go into `notes`. `host` gives the
 *  host's layouts, which decide whether a node may be turned. */
export function prepare(
  doc: DiagramDoc,
  sizes: Sizes,
  shapes: ShapeRegistry,
  notes: LayoutNote[],
  host?: HostLayouts
): Prepared {
  const given = new Map(sizes.nodes.map(s => [s.id, s]));
  // What a folded branch hides is not laid out, and a line to it ends on
  // the folded node.
  const folded = foldedInto(doc);
  const nodes = doc.nodes.filter(n => !n.hidden && !folded.has(n.id));
  const nodeSize = new Map<Id, Size>();
  let missing = 0;
  for (const n of nodes) {
    const s = given.get(n.id);
    if (s && s.w > 0 && s.h > 0) nodeSize.set(n.id, { w: s.w, h: s.h });
    else {
      missing++;
      nodeSize.set(n.id, sizeOf(n, shapes));
    }
  }
  if (missing > 0)
    notes.push(
      layoutNote(
        'missing-size',
        `${missing} visible node${missing === 1 ? ' has' : 's have'} no size; the author's size or the shape's default size was used.`
      )
    );

  const allGroups = doc.groups ?? [];
  const groupIds = new Set(allGroups.map(g => g.id));
  const parentAll = new Map<Id, Id>();
  for (const g of allGroups)
    if (g.group !== undefined && groupIds.has(g.group) && g.group !== g.id)
      parentAll.set(g.id, g.group);
  const nodeGroup = new Map<Id, Id>();
  for (const n of nodes)
    if (n.group !== undefined && groupIds.has(n.group))
      nodeGroup.set(n.id, n.group);

  const drawn = new Set<Id>();
  for (const g of allGroups)
    if (g.frame !== false && !g.hidden) drawn.add(g.id);

  /* A group takes part when it is drawn, holds a visible node, or is the
     end of an edge between visible things; and then so do the groups
     around it. A group that is not drawn and holds nothing visible would
     only leave an empty gap. */
  const nodeIds = new Set(nodes.map(n => n.id));
  const live = new Set<Id>();
  const mark = (id: Id | undefined) => {
    let at = id;
    let depth = 0;
    while (at !== undefined && !live.has(at) && depth++ < MAX_DEPTH) {
      live.add(at);
      at = parentAll.get(at);
    }
  };
  for (const id of drawn) mark(id);
  for (const g of nodeGroup.values()) mark(g);
  const flow: DiagramEdge[] = [];
  for (const e of doc.edges) {
    if (e.variant === 'message') continue;
    const from = folded.get(e.from) ?? e.from;
    const to = folded.get(e.to) ?? e.to;
    if (from === e.from && to === e.to) flow.push(e);
    else if (from !== to) flow.push({ ...e, from, to });
  }
  const endOk = (id: Id) => nodeIds.has(id) || groupIds.has(id);
  for (const e of flow)
    if (endOk(e.from) && endOk(e.to)) {
      if (groupIds.has(e.from)) mark(e.from);
      if (groupIds.has(e.to)) mark(e.to);
    }

  const groups = allGroups.filter(g => live.has(g.id));
  const groupParent = new Map<Id, Id>();
  for (const [id, parent] of parentAll)
    if (live.has(id)) groupParent.set(id, parent);

  const titleSizes = new Map(sizes.groupTitles.map(t => [t.id, t]));
  const titles = new Map<Id, Size>();
  for (const id of drawn) {
    const t = titleSizes.get(id);
    if (t && t.w > 0 && t.h > 0) titles.set(id, { w: t.w, h: t.h });
  }

  const padding = framePaddings(groups, sizes.framePadding);

  const ends = new Set<Id>([...nodeIds, ...live]);
  const edges = flow.filter(e => ends.has(e.from) && ends.has(e.to));
  const labels = new Map<Id, EdgeLabelSizes>();
  for (const l of sizes.edgeLabels) labels.set(l.id, l);
  for (const e of edges) if (e.hidden) labels.delete(e.id);

  return {
    nodes,
    nodeSize,
    groups,
    groupParent,
    nodeGroup,
    drawn,
    titles,
    padding,
    edges,
    labels,
    ends,
    order: new Map(doc.nodes.map((n, i) => [n.id, i])),
    underline: new Set(sizes.nodes.filter(s => s.underline).map(s => s.id)),
    angles: anglesOf(doc, nodes, host),
    flips: flipsOf(doc, nodes, host, shapes),
    fromRight: doc.direction === 'RL',
  };
}
