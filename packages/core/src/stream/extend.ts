/* A second answer that adds to the diagram on the canvas (`extend`). The
   host sent the diagram as it was when the writing opened and asked for
   more, so what the answer repeats of it refers to what is there: such a
   part is a reference, which the merge maps to the element on the canvas
   and never writes. Everything else is new, joined to what is there.

   What the answer may refer to is only what was on the canvas when the
   writing opened. A part with a name is matched by that name: the id
   itself, or the name the host's text gave an id it could not hold
   (`ToMermaidResult.names`). A line the text does not name is matched by
   its two ends as an ordered pair, so a return arrow is new: in each pair
   the answer's lines are lined up with the canvas's by their labels, and
   those left over are new. A note is matched by what it is about and its
   label, and a frame with no name by where its members sit on the canvas.

   A sequence diagram's messages are lines like any other, matched by
   their two lifelines in order and their labels, so a reply is never
   taken for its request, and a new one goes after the reference before
   it. A node with no name in a tree (a mind map's topic) is matched by
   its parent's match, its label and its turn among the siblings with
   that label; one that finds no partner is new, under that parent. A
   sequence diagram's other parts (bars, notes, fragments) are matched by
   their shape, the lifelines they stand on and their words.

   A reference never changes its element. What the answer says otherwise
   of one (a label, a shape, an end) is counted and said once as a
   warning. Timelines, journeys and kanban boards, whose boxes the text
   does not name and which are not trees of their own, are not matched:
   the answer lands beside. */

import type { DiagramDoc, DiagramGroup, Id } from '../model/types';
import type { StreamBase } from './merge';

/** What a writing that extends the canvas is given.
 *  @internal */
export interface ExtendOptions {
  /** The name the host's text gave each id it renamed, by the id, as
   *  `toMermaid` gives it. */
  readonly names?: Readonly<Record<string, string>> | undefined;
  /** Whether the text is Mermaid, whose reader makes up ids (`link:3`)
   *  for what the text does not name. Otherwise every id is a name. */
  readonly mermaid: boolean;
}

/** What a writing that extends the canvas reports.
 *  @internal */
export interface ExtendWarning {
  code: 'extend-changes-ignored' | 'extend-not-matched';
  severity: 'warning';
  /** A sentence for people and models. Not stable. */
  message: string;
  /** With `extend-changes-ignored`: how many references the answer said
   *  otherwise of. */
  count?: number;
}

/** One answer's references, made again for each read.
 *  @internal */
export interface Extending {
  /** The base to merge `arriving` with, its references mapped to the
   *  canvas, the document to merge (a frame with nothing new in it left
   *  out) and what to say. */
  refer(
    base: StreamBase,
    arriving: DiagramDoc
  ): { base: StreamBase; doc: DiagramDoc; warnings: ExtendWarning[] };
}

/** The ids a reader makes up for what the text does not name. */
const COUNTED = /^([a-z-]+:\d+|(start|end):.*)$/;

/** Kinds whose boxes the text does not name. */
const UNMATCHED = new Set(['timeline', 'journey', 'kanban']);

type El = {
  id: Id;
  group?: Id | undefined;
  label?: string | undefined;
  shape?: string | undefined;
  from?: Id;
  to?: Id;
  variant?: string | undefined;
  lifeline?: Id | undefined;
  lifelineTo?: Id | undefined;
  guard?: string | undefined;
};

/** The parent of each node of `doc` laid out as a tree, a whole document
 *  or a region (a mind map on a free canvas): where its first line comes
 *  from, as the tree layout reads it, or undefined for a root. */
function treeParents(doc: DiagramDoc): Map<Id, Id | undefined> {
  const tree = (rule: unknown) => rule === 'tree' || rule === 'radial';
  const whole = tree(doc.layout) || (!doc.layout && doc.kind === 'mindmap');
  const regions = new Set(
    (doc.groups ?? []).filter(g => tree(g.layout?.name)).map(g => g.id)
  );
  const out = new Map<Id, Id | undefined>();
  for (const n of doc.nodes)
    if (whole || regions.has(n.group as Id)) out.set(n.id, undefined);
  for (const e of doc.edges as readonly El[])
    if (
      e.variant !== 'message' &&
      e.from !== e.to &&
      out.has(e.to as Id) &&
      out.get(e.to as Id) === undefined
    )
      out.set(e.to as Id, e.from);
  return out;
}

let warned = false;

/**
 * The matching of an answer that extends `opening`, the canvas when the
 * writing opened.
 * @internal
 */
export function startExtend(
  opening: DiagramDoc,
  options: ExtendOptions
): Extending {
  const names = options.names ?? {};
  const named = (id: Id) => !options.mermaid || !COUNTED.test(id);
  /** The opening's elements by id, each list kept apart. */
  const lists = {
    node: opening.nodes as readonly El[],
    group: (opening.groups ?? []) as readonly El[],
    edge: opening.edges as readonly El[],
  };
  const at = {
    node: new Map(lists.node.map(n => [n.id, n])),
    group: new Map(lists.group.map(g => [g.id, g])),
    edge: new Map(lists.edge.map(e => [e.id, e])),
  };
  /** The opening's trees, each node's parent by id. */
  const canvasTree = treeParents(opening);
  /** A written name to the id it stands for. */
  const byName = new Map<string, Id>();
  for (const [id, name] of Object.entries(names)) byName.set(name, id);

  if (
    options.mermaid &&
    !options.names &&
    !warned &&
    [...lists.node, ...lists.group].some(
      el => named(el.id) && /[^\p{L}\p{N}_]/u.test(el.id)
    )
  ) {
    warned = true;
    console.warn(
      'Drawsmith: the canvas holds ids Mermaid cannot write as they are. Pass `extend: { names }` with the names `toMermaid` gave, or the answer adds those boxes again.'
    );
  }

  /** The references of the last read. */
  let prior = new Map<Id, Id>();

  return {
    refer(base, arriving) {
      // The last read's references come out; a written element keeps its
      // own entry.
      const ids = new Map(base.ids);
      for (const [t, c] of prior) if (ids.get(t) === c) ids.delete(t);
      const kind = arriving.notation?.type ?? arriving.kind;
      if (kind !== undefined && UNMATCHED.has(kind)) {
        prior = new Map();
        return {
          base: { ...base, ids },
          doc: arriving,
          warnings: [
            {
              code: 'extend-not-matched',
              severity: 'warning',
              message:
                'What the answer repeats of a diagram of this kind is not matched with the canvas: the answer is added beside it.',
            },
          ],
        };
      }
      const written = new Set<Id>();
      for (const w of base.written.values()) written.add(w.textId);
      const refs = new Map<Id, Id>();
      const taken = new Set<Id>();
      const refer = (t: Id, c: Id) => {
        refs.set(t, c);
        taken.add(c);
      };
      const nodes = arriving.nodes as readonly El[];
      const groups = (arriving.groups ?? []) as readonly El[];
      const edges = arriving.edges as readonly El[];

      // Rule 1: a part with a name, by the name the host's text gave it.
      // A box and a frame are one kind here: a state is a box until the
      // text opens it as a composite.
      const byOwnName = (list: readonly El[], box: boolean) => {
        for (const el of list) {
          if (written.has(el.id) || !named(el.id)) continue;
          const c =
            byName.get(el.id) ??
            (Object.hasOwn(names, el.id) ? undefined : el.id);
          if (
            c !== undefined &&
            !taken.has(c) &&
            (box ? at.node.has(c) || at.group.has(c) : at.edge.has(c))
          )
            refer(el.id, c);
        }
      };
      byOwnName(groups, true);
      byOwnName(nodes, true);
      byOwnName(edges, false);

      // Rule 4: a node with no name in a tree, by its parent's match, its
      // label and its turn among the siblings with that label, parents
      // first as the text writes them.
      const tree = treeParents(arriving);
      const sibling = (parent: Id | undefined, label: string | undefined) =>
        `${parent ?? ''}\u0000${label ?? ''}`;
      const canvasKids = new Map<string, Id[]>();
      for (const [id, parent] of canvasTree) {
        if (taken.has(id)) continue;
        const key = sibling(parent, at.node.get(id)?.label);
        canvasKids.set(key, [...(canvasKids.get(key) ?? []), id]);
      }
      for (const n of nodes) {
        if (!tree.has(n.id) || named(n.id) || refs.has(n.id)) continue;
        if (written.has(n.id)) continue;
        const up = tree.get(n.id);
        const parent = up === undefined ? undefined : refs.get(up);
        if (up !== undefined && parent === undefined) continue;
        const c = canvasKids.get(sibling(parent, n.label))?.shift();
        if (c !== undefined) refer(n.id, c);
      }

      // Rule 5: a frame with no name, by where its members sit. Inner
      // frames first, so an outer one sees what became of them.
      const left = new Set<Id>();
      const parentOf = new Map(groups.map(g => [g.id, g.group]));
      const depth = (g: El) => {
        let d = 0;
        for (let p = g.group; p !== undefined && d < groups.length; d++)
          p = parentOf.get(p);
        return d;
      };
      const unnamed = groups
        .filter(g => !named(g.id) && !refs.has(g.id) && !written.has(g.id))
        .sort((a, b) => depth(b) - depth(a));
      for (const g of unnamed) {
        const members = [...nodes, ...groups].filter(
          m => m.group === g.id && !left.has(m.id)
        );
        const sits = new Set<Id | undefined>();
        let fresh = 0;
        for (const m of members) {
          const c = refs.get(m.id);
          if (c === undefined) fresh++;
          else sits.add((at.node.get(c) ?? at.group.get(c))?.group);
        }
        const [p] = sits;
        if (sits.size === 1 && p !== undefined && !taken.has(p)) refer(g.id, p);
        else if (fresh === 0) left.add(g.id);
      }

      // Rule 6: a note, by what it is about and its label. Any other box
      // the text does not name (a state diagram's start and end, a
      // sequence diagram's bars and fragments) by its shape, the frame it
      // sits in and its label. Both by the lifelines they stand on.
      const keyOf = (n: El, list: readonly El[], map: (x: Id) => Id) =>
        `${
          n.shape === 'note'
            ? list
                .filter(e => e.from === n.id || e.to === n.id)
                .map(e => map((e.from === n.id ? e.to : e.from) as Id))
                .sort()
                .join('\u0000')
            : `${n.shape === 'circle' ? 'initial' : n.shape}\u0000${n.group === undefined ? '' : map(n.group)}`
        }\u0001${n.label ?? ''}\u0001${n.guard ?? ''}\u0001${[n.lifeline, n.lifelineTo].map(l => (l === undefined ? '' : map(l))).join('\u0000')}`;
      const canvasBoxes = new Map<string, Id[]>();
      for (const n of lists.node) {
        if (taken.has(n.id) || canvasTree.has(n.id)) continue;
        const key = keyOf(n, lists.edge, x => x);
        canvasBoxes.set(key, [...(canvasBoxes.get(key) ?? []), n.id]);
      }
      for (const n of nodes) {
        if (named(n.id) || refs.has(n.id) || written.has(n.id)) continue;
        if (tree.has(n.id)) continue;
        const c = canvasBoxes
          .get(keyOf(n, edges, x => refs.get(x) ?? `\u0002${x}`))
          ?.shift();
        if (c !== undefined) refer(n.id, c);
      }

      // Rule 2: a line with no name, by its two ends as an ordered pair.
      const pairOf = (e: El, map: (x: Id) => Id | undefined) => {
        const f = map(e.from as Id);
        const t = map(e.to as Id);
        return f === undefined || t === undefined
          ? undefined
          : `${f}\u0000${t}`;
      };
      const canvasLines = new Map<string, El[]>();
      for (const e of lists.edge) {
        if (taken.has(e.id)) continue;
        const key = pairOf(e, x => x) as string;
        canvasLines.set(key, [...(canvasLines.get(key) ?? []), e]);
      }
      const answerLines = new Map<string, El[]>();
      for (const e of edges) {
        if (refs.has(e.id) || written.has(e.id) || named(e.id)) continue;
        const key = pairOf(e, x => refs.get(x));
        if (key === undefined || !canvasLines.has(key)) continue;
        answerLines.set(key, [...(answerLines.get(key) ?? []), e]);
      }
      for (const [key, answer] of answerLines) {
        const canvas = canvasLines.get(key) as El[];
        const free = new Set(answer);
        const rest: El[] = [];
        // Lined up by their labels first, in order, so with equal labels
        // the last ones are left over; then what is left, in order.
        for (const c of canvas) {
          const u = [...free].find(u => (u.label ?? '') === (c.label ?? ''));
          if (u) {
            free.delete(u);
            refer(u.id, c.id);
          } else rest.push(c);
        }
        for (const c of rest) {
          const [u] = free;
          if (!u) break;
          free.delete(u);
          refer(u.id, c.id);
        }
      }

      // What the answer says otherwise of a reference is not applied.
      let changed = 0;
      for (const el of [...nodes, ...groups, ...edges]) {
        const c = refs.get(el.id);
        if (c === undefined) continue;
        const was = (at.node.get(c) ?? at.group.get(c) ?? at.edge.get(c)) as El;
        // A text that gives a box no words reads its name as them.
        const label = el.label === el.id ? was.label : el.label;
        if (
          (label ?? '') !== (was.label ?? '') ||
          (el.from !== undefined && refs.get(el.from) !== was.from) ||
          (el.to !== undefined && refs.get(el.to) !== was.to)
        )
          changed++;
      }

      for (const [t, c] of refs) ids.set(t, c);
      prior = refs;
      return {
        base: { ...base, ids },
        doc:
          left.size > 0
            ? {
                ...arriving,
                groups: (arriving.groups as DiagramGroup[]).filter(
                  g => !left.has(g.id)
                ),
              }
            : arriving,
        warnings:
          changed > 0
            ? [
                {
                  code: 'extend-changes-ignored',
                  severity: 'warning',
                  message: `The answer changes ${changed === 1 ? 'one thing' : `${changed} things`} already on the canvas, which ${changed === 1 ? 'was' : 'were'} left as ${changed === 1 ? 'it was' : 'they were'}.`,
                  count: changed,
                },
              ]
            : [],
      };
    },
  };
}
