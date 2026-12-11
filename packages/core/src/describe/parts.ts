/* A document's regions read as the words read them: which region each
   element is told in, and the part of the document each region's rule
   draws. The description and a kind's rules read it, so the main entry
   shares no file with the layout and the diagram index that read regions
   for drawing. */

import type { Kind } from '../kinds/kind';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Id,
} from '../model/types';

/** The kind named `name` among `kinds`, or undefined. Found here rather
 *  than with `kindNamed`: the main entry reads this file, and
 *  `kinds/find.ts` is shared by entries it may share no file with. */
export function kindCalled(
  kinds: readonly Kind[] | undefined,
  name: string | undefined
): Kind | undefined {
  if (!name?.startsWith('custom:') || !Array.isArray(kinds)) return undefined;
  return kinds.find(k => k?.name === name);
}

/** The kind of diagram a region draws, for a group whose rule places
 *  every member (a mind map, a sequence diagram, a layout of the host's);
 *  undefined for any other group. A rule naming a host's kind among
 *  `kinds` laid out by a built-in layout, as a kind made with `extends:
 *  sequence` or `extends: mindMap` is, draws what that layout draws, the
 *  answer `ruleDrawnAs` in `kinds/find.ts` gives the editor. */
export function regionKind(
  g: DiagramGroup,
  kinds?: readonly Kind[]
): string | undefined {
  const rule = g.layout?.name;
  const builtin = kindCalled(kinds, rule)?.layout;
  const drawn = typeof builtin === 'string' ? builtin : rule;
  if (drawn === 'radial') return 'mindmap';
  if (drawn === 'sequence') return 'sequence';
  return rule?.startsWith('custom:') ? 'free' : undefined;
}

/** `nodes` with every message index (`createAt`, `destroyAt`,
 *  `messageRange`, a branch's `at`) counted among the messages of `edges`
 *  instead of every message of `doc`. */
function renumbered(
  doc: DiagramDoc,
  nodes: DiagramNode[],
  edges: readonly DiagramEdge[]
): DiagramNode[] {
  const all = doc.edges.filter(e => e.variant === 'message');
  const kept = new Set(edges.map(e => e.id));
  const mine: number[] = [];
  all.forEach((e, i) => {
    if (kept.has(e.id)) mine.push(i);
  });
  if (mine.length === all.length) return nodes;
  // How many of this part's messages come before message `p` of the whole.
  const at = (p: number): number => {
    let n = 0;
    while (n < mine.length && (mine[n] as number) < p) n++;
    return n + Math.max(0, p - all.length);
  };
  return nodes.map(n => {
    if (
      n.createAt === undefined &&
      n.destroyAt === undefined &&
      n.messageRange === undefined &&
      n.branches === undefined
    )
      return n;
    const out: DiagramNode = { ...n };
    if (n.createAt !== undefined) out.createAt = at(n.createAt);
    if (n.destroyAt !== undefined) out.destroyAt = at(n.destroyAt);
    if (n.messageRange) {
      const from = at(n.messageRange.from);
      const to = at(n.messageRange.to);
      const t = n.messageRange.to;
      const last = mine[to] === t || t >= all.length ? to : to - 1;
      out.messageRange = {
        from,
        to:
          n.shape === 'note' && n.lifeline !== undefined
            ? Math.max(from, to)
            : Math.max(from, last),
      };
    }
    if (n.branches)
      out.branches = n.branches.map(b => ({ ...b, at: at(b.at) }));
    return out;
  });
}

/** A region of a document and the part of it the region's rule draws. */
export interface RegionPart {
  /** The group that is the region. */
  readonly group: DiagramGroup;
  /** Its members (each loose of the region), the lines it owns and its
   *  plain groups, with no region inside it, which are parts of their
   *  own; its `kind` is what the region draws (`regionKind`). */
  readonly doc: DiagramDoc;
  /** Whether no other region holds it. */
  readonly top: boolean;
}

/** What `regionParts` gives: the canvas's own elements, and each region
 *  that is shown with the part it draws. */
export interface RegionParts {
  /** The document without what any region holds. */
  readonly canvas: DiagramDoc;
  /** Every region that is shown, in `groups` order. */
  readonly parts: readonly RegionPart[];
}

/** `doc` split by its regions whose rule places their members: the
 *  canvas's own elements and the part of each region, of the kind it
 *  draws with the host's `kinds`. A hidden region hides all it holds, so
 *  it is left out. With no region the canvas is `doc` itself. */
export function regionParts(
  doc: DiagramDoc,
  kinds?: readonly Kind[]
): RegionParts {
  const seating = (doc.groups ?? []).filter(
    g => regionKind(g) !== undefined && !g.hidden
  );
  if (seating.length === 0) return { canvas: doc, parts: [] };
  const groups = new Map((doc.groups ?? []).map(g => [g.id, g]));
  const nodes = new Map(doc.nodes.map(n => [n.id, n]));
  /* The innermost region at or round the group `start`. */
  const around = (start: Id | undefined): DiagramGroup | undefined => {
    const seen = new Set<Id>();
    for (let id = start; id !== undefined && !seen.has(id); ) {
      seen.add(id);
      const g = groups.get(id);
      if (!g) return undefined;
      if (regionKind(g)) return g;
      id = g.group;
    }
    return undefined;
  };
  /* The region a node is told in: a backdrop only in a sequence diagram,
     which ignores `backdrop`. */
  const nodeIn = (n: DiagramNode): DiagramGroup | undefined => {
    const r = around(n.group);
    return n.backdrop === true && r?.layout?.name !== 'sequence'
      ? undefined
      : r;
  };
  /* The region an end lies in: a node's, a plain group's, and for a
     region's own group the region round it. */
  const endIn = (id: Id): DiagramGroup | undefined => {
    const n = nodes.get(id);
    if (n) return nodeIn(n);
    const g = groups.get(id);
    return g ? around(regionKind(g) ? g.group : g.id) : undefined;
  };
  const lineIn = (e: DiagramEdge): DiagramGroup | undefined => {
    const a = endIn(e.from);
    return a !== undefined && a === endIn(e.to) ? a : undefined;
  };
  const loose = <T extends { group?: Id }>(el: T, r: DiagramGroup): T => {
    if (el.group !== r.id) return el;
    const { group: _g, ...rest } = el;
    return rest as T;
  };
  /* The part of the document a region's rule draws, without the regions
     inside it, which are told on their own. */
  const partOf = (r: DiagramGroup): DiagramDoc => {
    const edges = doc.edges.filter(e => lineIn(e) === r);
    const inner = (doc.groups ?? []).filter(
      g => !regionKind(g) && around(g.group) === r
    );
    const part: DiagramDoc = {
      version: 1,
      kind: regionKind(r, kinds) as DiagramDoc['kind'],
      nodes: renumbered(
        doc,
        doc.nodes.filter(n => nodeIn(n) === r).map(n => loose(n, r)),
        edges
      ),
      edges,
    };
    if (inner.length > 0) part.groups = inner.map(g => loose(g, r));
    const direction = r.layout?.direction ?? doc.direction;
    if (direction) part.direction = direction;
    return part;
  };
  return {
    canvas: {
      ...doc,
      nodes: doc.nodes.filter(n => nodeIn(n) === undefined),
      edges: doc.edges.filter(e => lineIn(e) === undefined),
      groups: (doc.groups ?? []).filter(
        g => !regionKind(g) && around(g.group) === undefined
      ),
    },
    parts: seating.map(g => ({
      group: g,
      doc: partOf(g),
      top: around(g.group) === undefined,
    })),
  };
}
