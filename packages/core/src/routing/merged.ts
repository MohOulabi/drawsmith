/* Which line ends merge, read from the document alone: the name of the
   bus an end rides and the rule that gathers names into buses. Kept apart
   from the rest of routing, with no shapes and no router, so Auto layout
   can ask which ends are merged at a place without loading them. */

import { isSide } from '../model/constants';
import { END_FIELDS } from '../model/ends';
import { regionsOf } from '../model/region';
import { routingOf } from '../model/routing-of';
import type {
  ArrowHead,
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  Id,
} from '../model/types';
import { DEFAULT_STROKE, headsOf } from '../shapes/heads';
import { isBar } from '../shapes/ports';
import type { EdgeBuses } from './bus';
import { foldsOf } from './folds';

/** The heads whose ends at one point of a node ride a bus as tree heads:
 *  a class diagram's generalisation and realisation, aggregation and
 *  composition. */
export const BUS_HEADS: readonly ArrowHead[] = [
  'triangle',
  'diamond',
  'diamondFilled',
];

/**
 * The name of the bus an end of `edge` rides at a place on a side, as
 * `busKey` names it, read from the document alone with no shapes: an end
 * at a named port, at a side with no place or with no side names none
 * here. Auto layout asks it to keep the places of merged ends.
 */
export function placeBusKey(
  edge: DiagramEdge,
  end: 'from' | 'to',
  doc: DiagramDoc
): string | undefined {
  if (edge[END_FIELDS[end].at] === undefined) return undefined;
  return pointBusKey(edge, end, doc, () => false);
}

/** `busKey`, with `isPort` saying whether a name that is not a side is a
    named port of the node's shape.
 *  @internal */
export function pointBusKey(
  edge: DiagramEdge,
  end: 'from' | 'to',
  doc: DiagramDoc,
  isPort: (node: DiagramNode, port: string) => boolean
): string | undefined {
  if (edge.hidden || edge.variant === 'message' || edge.from === edge.to)
    return undefined;
  if ((end === 'from' ? edge.fromLabel : edge.toLabel) !== undefined)
    return undefined;
  const id = end === 'from' ? edge.from : edge.to;
  const node = doc.nodes.find(n => n.id === id);
  // The ends on a fork or join bar are spread along it (`barEnds`), never
  // gathered at one point.
  if (!node || node.hidden || isBar(node)) return undefined;
  const port = end === 'from' ? edge.fromPort : edge.toPort;
  if (port === undefined) return undefined;
  const at = end === 'from' ? edge.fromAt : edge.toAt;
  let point: string;
  if (isSide(port)) point = at === undefined ? port : `${port}@${at}`;
  else if (isPort(node, port)) point = `:${port}`;
  else return undefined;
  const kind = endKind(edge, end, doc);
  // At a stated place or a named port every kind merges. At a side with
  // no place only tails, tree heads and org chart parents do: any other
  // arrowheads there are spread along the side.
  const stated = at !== undefined || !isSide(port);
  if (
    !stated &&
    !TODAY_KINDS.has(kind) &&
    !BUS_HEADS.includes(kind as ArrowHead)
  )
    return undefined;
  return `${id}\n${point}\n${kind}\n${lineLook(doc, edge)}`;
}

/** The kinds of end, besides the tree heads, that ride a bus wherever
 *  they are on their node. */
const TODAY_KINDS: ReadonlySet<string> = new Set(['tail', 'parent']);

/* What an end of `edge` draws, as a bus reads it: `tail` for an end with
   no head on a line with one at its other end, `parent` for the `from`
   end of an org chart's line with no heads, else its head's name, or
   `plain` for an end of a line with no head at either end. */
export function endKind(
  edge: DiagramEdge,
  end: 'from' | 'to',
  doc: DiagramDoc
): string {
  const heads = headsOf(edge);
  const own = heads[end];
  const other = heads[end === 'from' ? 'to' : 'from'];
  if (own === 'none' && other !== 'none') return 'tail';
  if (BUS_HEADS.includes(own)) return own;
  if (
    doc.kind === 'org' &&
    !regionsOf(doc).at.has(edge.id) &&
    end === 'from' &&
    own === 'none'
  )
    return 'parent';
  return own === 'none' ? 'plain' : own;
}

/* How a line is drawn, as far as its ends on one bus must agree: its
   dash and how it is broken, its stroke width and its routing. Colour
   is not read. */
export function lineLook(doc: DiagramDoc, edge: DiagramEdge): string {
  const stroke = edge.style?.strokeWidth ?? DEFAULT_STROKE;
  const dash =
    edge.dash !== true ? 'line' : edge.dashStyle === 'dotted' ? 'dot' : 'dash';
  return `${dash}\n${stroke}\n${routingOf(doc, edge)}`;
}

/**
 * The ends of `doc` merged at a place on a side, by line, with the name of
 * their bus: what `busesOf` gives for those ends, read from the document
 * alone, with no shapes. Ends at a named port or at a side with no place
 * are left out.
 */
export function mergedPlaces(
  doc: DiagramDoc,
  folds: ReadonlyMap<Id, Id> = foldsOf(doc)
): Map<Id, EdgeBuses> {
  return gather(doc, folds, (e, end) => placeBusKey(e, end, doc));
}

/** The buses of `doc` by the names `keyOf` gives its ends, with the rules
 *  `busesOf` states.
 *  @internal */
export function gather(
  doc: DiagramDoc,
  folds: ReadonlyMap<Id, Id>,
  keyOf: (e: DiagramEdge, end: 'from' | 'to') => string | undefined
): Map<Id, EdgeBuses> {
  const groups = new Map<string, { edge: Id; end: 'from' | 'to'; far: Id }[]>();
  for (const e of doc.edges)
    for (const end of ['from', 'to'] as const) {
      const id = end === 'from' ? e.from : e.to;
      if (folds.has(id)) continue;
      const key = keyOf(e, end);
      if (key === undefined) continue;
      const one = { edge: e.id, end, far: end === 'from' ? e.to : e.from };
      const list = groups.get(key);
      if (list) list.push(one);
      else groups.set(key, [one]);
    }
  const out = new Map<Id, EdgeBuses>();
  for (const [key, list] of groups) {
    const fars = new Map<Id, number>();
    for (const x of list) fars.set(x.far, (fars.get(x.far) ?? 0) + 1);
    const riders = list.filter(x => fars.get(x.far) === 1);
    if (riders.length < 2) continue;
    for (const x of riders) {
      const buses = out.get(x.edge) ?? {};
      buses[x.end] = key;
      out.set(x.edge, buses);
    }
  }
  return out;
}
