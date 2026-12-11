/* A whole-document mind map or sequence diagram, made into one region on a
   free canvas. The document's own rule then places only what that region
   holds, so anything can be added beside it. */

import {
  groupedOf,
  isSequenceCanvas,
  isSequenceRule,
  kindOf,
} from '../kinds/find';
import type { HostLayouts } from '../parts/layouts';
import { editingOf } from './editing';
import { layoutOf } from './layout-of';
import { regionsOf } from './region';
import type {
  DiagramDoc,
  DiagramGroup,
  DiagramNode,
  GroupLayout,
  GroupLayoutName,
  Id,
} from './types';

const REGION_ID = /^region:(\d+)$/;

/**
 * A region id, `region:<n>`, numbered past every such id among the
 * elements of `doc` and in `taken`.
 * @internal
 */
export function nextRegionId(
  doc: DiagramDoc,
  taken: Iterable<string> = []
): string {
  let n = 0;
  const count = (id: string): void => {
    const m = REGION_ID.exec(id);
    if (m) n = Math.max(n, Number(m[1]));
  };
  for (const list of [doc.nodes, doc.edges, doc.groups ?? []])
    for (const el of list) count(el.id);
  for (const id of taken) count(id);
  return `region:${n + 1}`;
}

/**
 * `doc` as one region on a free canvas: the same diagram, drawn the same,
 * with room to add anything beside it. When the document's own rule seats
 * its nodes (a mind map, a sequence diagram, a host's layout that sets
 * every place itself, read from `host`), every top-level element is put in
 * a new group `region:<n>`, numbered past every such id in use, that is
 * not drawn (`frame: false`) and carries that rule with the document's
 * `direction` and `oneSided`; the document becomes `kind: 'free'` with no
 * rule of its own, and keeps its `notation`, `background`, `icons` and
 * `meta` (and names `layout: 'layered'` where the host's default layout
 * would seat a free document too). The members of a mind map or a host's layout lose any `x` and
 * `y`, which their rule ignores; a sequence diagram's keep theirs, since
 * it keeps them when every lifeline and message has one, and a backdrop
 * keeps its own, as it is no member. Message indices
 * are unchanged: the region holds every message. A document whose own
 * rule arranges is returned as it is, and so is one of a host's kind
 * that is never grouped (`Kind.grouped`). `doc` is never changed. `id`,
 * where given, is the region's id in place of the next free one.
 */
export function asRegion(
  doc: DiagramDoc,
  host?: HostLayouts,
  id: Id = nextRegionId(doc)
): DiagramDoc {
  if (editingOf(doc, null, host).byPosition) return doc;
  // A kind whose things are never one unit leaves them loose.
  if (groupedOf(host?.kinds, doc.kind) === 'never') return doc;
  // A document of a host's kind with a layout stays of that kind as a
  // region, its rule the kind's name, whatever layout the kind names.
  const kind = kindOf(doc, host?.kinds);
  const layout: GroupLayout = {
    name: kind?.layout
      ? (kind.name as GroupLayoutName)
      : isSequenceCanvas(doc, host?.kinds)
        ? 'sequence'
        : layoutOf(doc, host),
  };
  if (doc.direction) layout.direction = doc.direction;
  if (doc.oneSided !== undefined) layout.oneSided = doc.oneSided;
  const region: DiagramGroup = { id, frame: false, layout };
  const { kind: _k, layout: _l, direction: _d, oneSided: _o, ...rest } = doc;
  const into = <T extends { group?: string }>(el: T): T =>
    el.group === undefined ? { ...el, group: id } : el;
  const draft: DiagramDoc = {
    ...rest,
    kind: 'free',
    nodes: doc.nodes.map(into),
    groups: [region, ...(doc.groups ?? []).map(into)],
  };
  // The canvas is free, whatever the host gives a document naming none.
  if (!editingOf(draft, null, host).byPosition) draft.layout = 'layered';
  if (isSequenceRule(layout.name, host?.kinds)) return draft;
  const seated = new Set(regionsOf(draft).byId.get(id)?.nodes);
  return {
    ...draft,
    nodes: draft.nodes.map(node => (seated.has(node) ? unplaced(node) : node)),
  };
}

/** `node` without a place. */
function unplaced(node: DiagramNode): DiagramNode {
  if (node.x === undefined && node.y === undefined) return node;
  const { x: _x, y: _y, ...rest } = node;
  return rest;
}
