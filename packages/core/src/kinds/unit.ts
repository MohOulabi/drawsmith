/* One unit of a kind as the document holds it: a whole document of the
   kind, or a group whose rule is the kind's name. What a kind's commands
   and its `needs` read is made here, from the document alone, so it is
   the same in an editor, in a test and on a server. */

import { lookup, SEQUENTIAL_IDS } from '../commands/model';
import type { ElementKind, NewId } from '../commands/types';
import { layoutOf } from '../model/layout-of';
import { placingRegion, regionsOf } from '../model/region';
import { innerDoc } from '../model/region-doc';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Id,
} from '../model/types';
import { applyOps } from '../ops/apply';
import type { Op } from '../ops/types';
import { isSequenceCanvas, isSequenceRule, kindNamed, kindOf } from './find';
import type { Kind, KindUnit } from './kind';

/** Where a unit of a kind is in a document. @internal */
export interface UnitPlace {
  readonly kind: Kind;
  /** The group that is the unit, or null for the whole document. */
  readonly region: Id | null;
}

/** Every unit of the kinds `kinds` that `doc` holds: the document itself
 *  when its `kind` names one, then each group whose rule does, in
 *  `groups` order.
 *  @internal */
export function unitsOf(
  doc: DiagramDoc,
  kinds: readonly Kind[] | undefined
): UnitPlace[] {
  if (!Array.isArray(kinds) || kinds.length === 0) return [];
  const out: UnitPlace[] = [];
  const whole = kindOf(doc, kinds);
  if (whole) out.push({ kind: whole, region: null });
  for (const r of regionsOf(doc).regions) {
    const kind = kindNamed(kinds, r.rule);
    if (kind && r.group) out.push({ kind, region: r.group.id });
  }
  return out;
}

/**
 * The unit of `kind` the elements `ids` of `doc` all lie in, or undefined
 * when they lie in none or in more than one. With no ids it is the
 * document itself when that is of the kind, and else the only unit of
 * the kind the document holds.
 * @internal
 */
export function unitHolding(
  doc: DiagramDoc,
  kinds: readonly Kind[] | undefined,
  kind: Kind,
  ids: readonly Id[]
): UnitPlace | undefined {
  const first = ids[0];
  if (first === undefined) {
    if (kindAt(doc, kinds, undefined) === kind) return { kind, region: null };
    const own = unitsOf(doc, kinds).filter(u => u.kind === kind);
    return (
      own.find(u => u.region === null) ??
      (own.length === 1 ? own[0] : undefined)
    );
  }
  const region = placingRegion(doc, first);
  for (const id of ids) if (placingRegion(doc, id) !== region) return undefined;
  if (kindAt(doc, kinds, region?.rule) !== kind) return undefined;
  return { kind, region: region?.group?.id ?? null };
}

/** The kind the unit drawn by `rule` is of, or the document itself where
 *  `rule` is undefined: the host's kind it names, else the kind given
 *  under the library's own name for what draws it, as one that starts
 *  from the library's mind map is named `mindmap` and holds whatever is
 *  laid out round a root, and one that starts from its sequence diagram
 *  is named `sequence` and holds whatever the sequence layout draws. */
function kindAt(
  doc: DiagramDoc,
  kinds: readonly Kind[] | undefined,
  rule: string | undefined
): Kind | undefined {
  const host = rule === undefined ? kindOf(doc, kinds) : kindNamed(kinds, rule);
  if (host || !Array.isArray(kinds)) return host;
  const sequence =
    rule === undefined
      ? isSequenceCanvas(doc, kinds)
      : isSequenceRule(rule, kinds);
  const name = sequence
    ? 'sequence'
    : (rule ?? layoutOf(doc, { kinds })) === 'radial'
      ? 'mindmap'
      : undefined;
  return name === undefined ? undefined : kinds.find(k => k?.name === name);
}

/** What `kindUnit` is given besides the document. @internal */
export interface UnitOptions {
  /** The selection of the whole document. Absent: nothing. */
  readonly selection?: readonly Id[];
  /** Names new elements. Absent: the first free of `n1`, `e1`, `g1`. */
  readonly newId?: NewId;
}

/**
 * The unit `region` of `doc` (null for the whole document) as a kind
 * reads it, or undefined when `region` names no region.
 * @internal
 */
export function kindUnit(
  doc: DiagramDoc,
  region: Id | null,
  options: UnitOptions = {}
): KindUnit | undefined {
  const inner = innerDoc(doc, region);
  if (!inner) return undefined;
  let nodes: Map<Id, DiagramNode> | undefined;
  let edges: Map<Id, DiagramEdge> | undefined;
  let newId = options.newId;
  return {
    doc: inner,
    nodes: inner.nodes,
    edges: inner.edges,
    node(id) {
      nodes ??= new Map(inner.nodes.map(n => [n.id, n]));
      return nodes.get(id);
    },
    edge(id) {
      edges ??= new Map(inner.edges.map(e => [e.id, e]));
      return edges.get(id);
    },
    selection: (options.selection ?? []).filter(id => holds(inner, id)),
    region,
    direction: inner.direction ?? 'TB',
    newId(type) {
      newId ??= SEQUENTIAL_IDS(doc);
      return newId(type);
    },
  };
}

/** Whether the unit document `inner` holds an element with this id. */
function holds(inner: DiagramDoc, id: Id): boolean {
  return lookup(inner, id) !== undefined;
}

/**
 * The elements of `doc` that cannot stay as it stands: each one, in a
 * unit of a kind that says what its things need (`editing.needs`), that
 * needs something its unit does not hold. Asked once of every unit;
 * whoever takes them away asks again, since what goes may be needed in
 * turn. Empty when no kind given says what its things need.
 * @internal
 */
export function unmetNeeds(
  doc: DiagramDoc,
  kinds: readonly Kind[] | undefined
): Id[] {
  if (!Array.isArray(kinds) || !kinds.some(k => k?.editing?.needs)) return [];
  const out: Id[] = [];
  for (const place of unitsOf(doc, kinds)) {
    const needs = place.kind.editing?.needs;
    const unit = needs && kindUnit(doc, place.region);
    if (!needs || !unit) continue;
    const ask = (
      type: ElementKind,
      el: DiagramNode | DiagramEdge | DiagramGroup
    ) => {
      // A region inside the unit stands in it as one node, which is not
      // the kind's own thing to ask about.
      if (lookup(doc, el.id)?.kind !== type) return;
      const needed: unknown = needs(unit, el);
      if (!Array.isArray(needed)) return;
      if (needed.some(id => !holds(unit.doc, id as Id))) out.push(el.id);
    };
    for (const g of unit.doc.groups ?? []) ask('group', g);
    for (const n of unit.doc.nodes) ask('node', n);
    for (const e of unit.doc.edges) ask('edge', e);
  }
  return out;
}

/**
 * The elements that cannot stay once `ops` are applied to `doc`, and can
 * as it stands: what a change would leave lacking something it needs
 * (`unmetNeeds` after, less `unmetNeeds` before). Empty when no kind says
 * what its things need, and when the ops cannot be applied.
 * @internal
 */
export function unmetAfter(
  doc: DiagramDoc,
  ops: readonly Op[],
  kinds: readonly Kind[] | undefined
): Id[] {
  if (!Array.isArray(kinds) || !kinds.some(k => k?.editing?.needs)) return [];
  const after = applyOps(doc, ops);
  if (!after.ok) return [];
  // What already lacked something is not this change's doing.
  const before = new Set(unmetNeeds(doc, kinds));
  return unmetNeeds(after.doc, kinds).filter(id => !before.has(id));
}
