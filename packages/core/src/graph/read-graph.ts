/*
 * A document read as a graph: which nodes lead to which, by the named
 * points their edges leave and arrive at, where the graph starts and ends,
 * where it loops and an order to walk it in. For a program that runs what
 * a diagram draws (a workflow, a pipeline, a state machine) and needs the
 * drawing's shape and nothing of how it looks. It reads and changes
 * nothing, has no DOM, and gives the same answers, in the same order, in
 * every runtime: everything is decided by document order.
 */
import type { DiagramDoc, DiagramEdge, DiagramNode, Id } from '../model/types';

/** One edge at a node, seen from that node. */
export interface GraphLink {
  /** The edge's id. */
  readonly edge: Id;
  /** The point it leaves by (`fromPort`) for an outgoing edge, the point
   *  it arrives at (`toPort`) for an incoming one. Absent: the edge names
   *  none at this end. */
  readonly port?: string;
  /** The edge's label. Absent: it has none. */
  readonly label?: string;
  /** The node at the other end. */
  readonly node: Id;
}

/** A node's edges at one of its points, in document order. */
export interface PortLinks {
  /** The point's name. Null for edges that name no point at this end. */
  readonly port: string | null;
  /** The edges there, in document order. */
  readonly links: readonly GraphLink[];
}

/** What `readGraph` leaves out of the graph, by edge id, with the reason. */
export interface IgnoredEdge {
  readonly edge: Id;
  /** `hidden`: the edge is hidden; `message`: a sequence message, which is
   *  time and not flow; `group`: an end is a group, not a node; `missing`:
   *  an end names nothing in the document. */
  readonly reason: 'hidden' | 'message' | 'group' | 'missing';
}

/**
 * A document read as a graph of its nodes and the edges between them. Every
 * list is plain data in document order, and the same document always gives
 * the same answers. Asking about an id that is not a node gives empty
 * lists.
 */
export interface DocGraph {
  /** Every node, in document order. */
  readonly nodes: readonly Id[];
  /** The edges read, in document order. */
  readonly edges: readonly Id[];
  /** The edges left out, in document order. */
  readonly ignored: readonly IgnoredEdge[];
  /** The edges arriving at a node, in document order. */
  incoming(id: Id): readonly GraphLink[];
  /** The edges leaving a node, in document order. */
  outgoing(id: Id): readonly GraphLink[];
  /** The edges leaving a node, grouped by the point they leave by, the
   *  groups in the order their first edge comes in the document. */
  successors(id: Id): readonly PortLinks[];
  /** The edges arriving at a node, grouped by the point they arrive at,
   *  the groups in the order their first edge comes in the document. */
  predecessors(id: Id): readonly PortLinks[];
  /** The nodes no edge arrives at, in document order, leaving out those
   *  `hasIns` says wait for an edge in (they are in `unfed`). */
  readonly starts: readonly Id[];
  /** The nodes `hasIns` says wait for an edge in and no edge arrives at,
   *  in document order: a step whose ins have nothing connected. They are
   *  not starts, so no start reaches them unless a cycle does. Empty
   *  without `hasIns`. */
  readonly unfed: readonly Id[];
  /** The nodes no edge leaves, in document order. */
  readonly ends: readonly Id[];
  /** The nodes no way from a start reaches, in document order: those in a
   *  loop that nothing outside it leads into. */
  readonly unreachable: readonly Id[];
  /** Whether the graph has a cycle (an edge from a node to itself is
   *  one). */
  readonly hasCycles: boolean;
  /**
   * The edges that close the cycles, in document order: those a walk
   * reaches while the node they arrive at is still being walked. The walk
   * goes depth first from each start in document order, edges in document
   * order, then from each node not yet reached in document order, so the
   * same edges are named every time. Without them the graph has no cycle.
   */
  readonly closing: readonly Id[];
  /**
   * The nodes in an order to walk them: each after every node with an
   * edge to it, leaving out the closing edges. The nodes that are free at
   * the start come first, in document order, and each node is placed as
   * soon as its last edge in is placed, by the order those edges were
   * reached; so it is the same every time.
   */
  readonly order: readonly Id[];
}

const NONE: readonly never[] = [];

/** What `readGraph` is told about the nodes beyond the document. */
export interface ReadGraphOptions {
  /**
   * Whether a node waits for an edge in, as a workflow's step with ins
   * does. Such a node with no edge in is in `unfed`, not in `starts`.
   * Absent: every node with no edge in is a start.
   */
  readonly hasIns?: (node: DiagramNode) => boolean;
}

/** Groups links by their port, in the order each port first comes. */
function byPort(links: readonly GraphLink[]): PortLinks[] {
  const out: { port: string | null; links: GraphLink[] }[] = [];
  const at = new Map<string | null, GraphLink[]>();
  for (const link of links) {
    const port = link.port ?? null;
    let list = at.get(port);
    if (!list) {
      list = [];
      at.set(port, list);
      out.push({ port, links: list });
    }
    list.push(link);
  }
  return out;
}

/** One end of an edge as a link from the node at the other end. */
function linkOf(
  edge: DiagramEdge,
  port: string | undefined,
  node: Id
): GraphLink {
  const link: { edge: Id; port?: string; label?: string; node: Id } = {
    edge: edge.id,
    node,
  };
  if (port !== undefined) link.port = port;
  if (edge.label !== undefined) link.label = edge.label;
  return link;
}

/**
 * Reads a document as a graph of its nodes and edges. Hidden edges and
 * sequence messages are left out, and so is an edge with an end on a group:
 * a group stands for nothing here, only nodes are steps. A collapsed frame
 * changes nothing, since it only changes how the frame is drawn: its
 * members are nodes as before. Hidden nodes and backdrops are nodes like
 * any other; a program that skips them filters `nodes` itself. Linear in
 * the nodes and edges. `options.hasIns` tells apart a node that starts
 * the graph from one waiting for an edge that is not there yet.
 */
export function readGraph(
  doc: DiagramDoc,
  options: ReadGraphOptions = {}
): DocGraph {
  const nodes = doc.nodes.map(n => n.id);
  const index = new Map<Id, number>();
  nodes.forEach((id, i) => {
    if (!index.has(id)) index.set(id, i);
  });
  const groups = new Set((doc.groups ?? []).map(g => g.id));
  const outs: GraphLink[][] = nodes.map(() => []);
  const ins: GraphLink[][] = nodes.map(() => []);
  // The node index at the far end of each outgoing link, for the walks.
  const outTo: number[][] = nodes.map(() => []);
  const outEdge: Id[][] = nodes.map(() => []);
  const edges: Id[] = [];
  const ignored: IgnoredEdge[] = [];
  for (const e of doc.edges) {
    const from = index.get(e.from);
    const to = index.get(e.to);
    let reason: IgnoredEdge['reason'] | null = null;
    if (e.hidden) reason = 'hidden';
    else if (e.variant === 'message') reason = 'message';
    else if (from === undefined || to === undefined)
      reason = groups.has(e.from) || groups.has(e.to) ? 'group' : 'missing';
    if (reason !== null || from === undefined || to === undefined) {
      ignored.push({ edge: e.id, reason: reason ?? 'missing' });
      continue;
    }
    edges.push(e.id);
    (outs[from] as GraphLink[]).push(linkOf(e, e.fromPort, e.to));
    (ins[to] as GraphLink[]).push(linkOf(e, e.toPort, e.from));
    (outTo[from] as number[]).push(to);
    (outEdge[from] as Id[]).push(e.id);
  }

  const starts: Id[] = [];
  const unfed: Id[] = [];
  const ends: Id[] = [];
  const { hasIns } = options;
  nodes.forEach((id, i) => {
    if ((ins[i] as GraphLink[]).length === 0)
      (hasIns?.(doc.nodes[i] as DiagramNode) ? unfed : starts).push(id);
    if ((outs[i] as GraphLink[]).length === 0) ends.push(id);
  });

  // One depth-first walk, without recursion, from the starts and then from
  // whatever is left: what the starts reach, and the edges that close a
  // cycle (to a node still on the walk's path).
  const WHITE = 0;
  const GREY = 1;
  const BLACK = 2;
  const colour = new Uint8Array(nodes.length);
  const closingSet = new Set<Id>();
  const reached = new Uint8Array(nodes.length);
  const walk = (root: number, fromStart: boolean) => {
    if (colour[root] !== WHITE) return;
    const stack: number[] = [root];
    const next: number[] = [0];
    colour[root] = GREY;
    if (fromStart) reached[root] = 1;
    while (stack.length) {
      const top = stack.length - 1;
      const at = stack[top] as number;
      const k = next[top] as number;
      const targets = outTo[at] as number[];
      if (k >= targets.length) {
        colour[at] = BLACK;
        stack.pop();
        next.pop();
        continue;
      }
      next[top] = k + 1;
      const to = targets[k] as number;
      if (colour[to] === GREY) closingSet.add((outEdge[at] as Id[])[k] as Id);
      else if (colour[to] === WHITE) {
        colour[to] = GREY;
        if (fromStart) reached[to] = 1;
        stack.push(to);
        next.push(0);
      }
    }
  };
  const startIndex = starts.map(id => index.get(id) as number);
  for (const i of startIndex) walk(i, true);
  for (let i = 0; i < nodes.length; i++) walk(i, false);
  const unreachable = nodes.filter((_, i) => reached[i] !== 1);
  const closing = edges.filter(id => closingSet.has(id));

  // Kahn's order over the edges that do not close a cycle, a first-in
  // first-out queue seeded in document order.
  const waiting = new Int32Array(nodes.length);
  for (let i = 0; i < nodes.length; i++)
    (outTo[i] as number[]).forEach((to, k) => {
      if (!closingSet.has((outEdge[i] as Id[])[k] as Id)) waiting[to]++;
    });
  const queue: number[] = [];
  for (let i = 0; i < nodes.length; i++) if (waiting[i] === 0) queue.push(i);
  for (let head = 0; head < queue.length; head++) {
    const at = queue[head] as number;
    (outTo[at] as number[]).forEach((to, k) => {
      if (closingSet.has((outEdge[at] as Id[])[k] as Id)) return;
      if (--waiting[to] === 0) queue.push(to);
    });
  }
  const order = queue.map(i => nodes[i] as Id);

  const of = (id: Id) => index.get(id);
  const successorCache = new Map<number, PortLinks[]>();
  const predecessorCache = new Map<number, PortLinks[]>();
  return {
    nodes,
    edges,
    ignored,
    incoming: id => {
      const i = of(id);
      return i === undefined ? NONE : (ins[i] as GraphLink[]);
    },
    outgoing: id => {
      const i = of(id);
      return i === undefined ? NONE : (outs[i] as GraphLink[]);
    },
    successors: id => {
      const i = of(id);
      if (i === undefined) return NONE;
      let list = successorCache.get(i);
      if (!list) {
        list = byPort(outs[i] as GraphLink[]);
        successorCache.set(i, list);
      }
      return list;
    },
    predecessors: id => {
      const i = of(id);
      if (i === undefined) return NONE;
      let list = predecessorCache.get(i);
      if (!list) {
        list = byPort(ins[i] as GraphLink[]);
        predecessorCache.set(i, list);
      }
      return list;
    },
    starts,
    unfed,
    ends,
    unreachable,
    hasCycles: closing.length > 0,
    closing,
    order,
  };
}
