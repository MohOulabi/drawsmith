import { describe, expect, it } from 'vitest';
import { fromMermaid } from '../mermaid';
import type { DiagramDoc, DiagramEdge, Id } from '../model/types';
import { here, listFiles, readText } from '../schema/test-files';
import { fastestOf } from '../schema/test-timing';
import { readGraph } from './read-graph';

/** A flowchart of plain nodes and the edges given as `from>to` or
 *  `from.port>to.port`, each edge `e<n>` in the order given. */
function graph(nodes: string, edges: string[]): DiagramDoc {
  return {
    version: 1,
    kind: 'flowchart',
    nodes: nodes.split(' ').map(id => ({ id })),
    edges: edges.map((s, i) => {
      const [a, b] = s.split('>') as [string, string];
      const [from, fromPort] = a.split('.') as [string, string | undefined];
      const [to, toPort] = b.split('.') as [string, string | undefined];
      return {
        id: `e${i}`,
        from,
        to,
        ...(fromPort ? { fromPort } : {}),
        ...(toPort ? { toPort } : {}),
      };
    }),
  };
}

describe('readGraph', () => {
  it('gives each node its edges in and out, in document order', () => {
    const g = readGraph(graph('a b c', ['a>b', 'b>c', 'a>c']));
    expect(g.nodes).toEqual(['a', 'b', 'c']);
    expect(g.edges).toEqual(['e0', 'e1', 'e2']);
    expect(g.outgoing('a').map(l => [l.edge, l.node])).toEqual([
      ['e0', 'b'],
      ['e2', 'c'],
    ]);
    expect(g.incoming('c').map(l => [l.edge, l.node])).toEqual([
      ['e1', 'b'],
      ['e2', 'a'],
    ]);
    expect(g.outgoing('nobody')).toEqual([]);
    expect(g.successors('nobody')).toEqual([]);
  });

  it('groups the edges by the point they leave and arrive at', () => {
    const doc = graph('if yes no join', [
      'if.no>no.in',
      'if.yes>yes.in',
      'if.yes>join',
      'yes.done>join.in',
      'no>join.in',
    ]);
    (doc.edges[1] as DiagramEdge).label = 'Yes';
    const g = readGraph(doc);
    expect(g.successors('if')).toEqual([
      { port: 'no', links: [{ edge: 'e0', port: 'no', node: 'no' }] },
      {
        port: 'yes',
        links: [
          { edge: 'e1', port: 'yes', label: 'Yes', node: 'yes' },
          { edge: 'e2', port: 'yes', node: 'join' },
        ],
      },
    ]);
    expect(g.predecessors('join')).toEqual([
      { port: null, links: [{ edge: 'e2', node: 'if' }] },
      {
        port: 'in',
        links: [
          { edge: 'e3', port: 'in', node: 'yes' },
          { edge: 'e4', port: 'in', node: 'no' },
        ],
      },
    ]);
  });

  it('finds the starts, the ends and what no start reaches', () => {
    // a → b; c ↔ d, a loop nothing leads into; e alone.
    const g = readGraph(graph('a b c d e', ['a>b', 'c>d', 'd>c']));
    expect(g.starts).toEqual(['a', 'e']);
    expect(g.ends).toEqual(['b', 'e']);
    expect(g.unreachable).toEqual(['c', 'd']);
  });

  it('keeps a node that waits for an edge in out of the starts', () => {
    // a → b; c waits for an edge in and has none; d takes none.
    const doc = graph('a b c d', ['a>b']);
    const waits = new Set(['b', 'c']);
    const g = readGraph(doc, { hasIns: n => waits.has(n.id) });
    expect(g.starts).toEqual(['a', 'd']);
    expect(g.unfed).toEqual(['c']);
    expect(g.unreachable).toEqual(['c']);
    // Without it every node with no edge in starts the graph.
    expect(readGraph(doc).starts).toEqual(['a', 'c', 'd']);
    expect(readGraph(doc).unfed).toEqual([]);
  });

  it('has no cycles and an order where each node follows its way in', () => {
    const g = readGraph(graph('d c b a', ['a>b', 'b>c', 'a>c', 'c>d']));
    expect(g.hasCycles).toBe(false);
    expect(g.closing).toEqual([]);
    expect(g.order).toEqual(['a', 'b', 'c', 'd']);
  });

  it('names the edges that close loops, by the same walk each time', () => {
    // start → check → wait → check: the edge back closes the loop; and a
    // node joined to itself.
    const doc = graph('start check wait done self', [
      'start>check',
      'check.no>wait',
      'wait>check',
      'check.yes>done',
      'self>self',
    ]);
    const g = readGraph(doc);
    expect(g.hasCycles).toBe(true);
    expect(g.closing).toEqual(['e2', 'e4']);
    expect(g.order).toEqual(['start', 'self', 'check', 'wait', 'done']);
    expect(JSON.stringify(readGraph(doc))).toBe(JSON.stringify(g));
    // The same answers whatever runtime: the result is plain data.
    expect(JSON.parse(JSON.stringify(g))).toEqual({
      nodes: g.nodes,
      edges: g.edges,
      ignored: [],
      starts: ['start'],
      unfed: [],
      ends: ['done'],
      unreachable: ['self'],
      hasCycles: true,
      closing: ['e2', 'e4'],
      order: g.order,
    });
  });

  it('walks a loop with no way in from its first node in document order', () => {
    const g = readGraph(graph('x y z', ['y>z', 'z>x', 'x>y']));
    expect(g.starts).toEqual([]);
    expect(g.unreachable).toEqual(['x', 'y', 'z']);
    // From x: x → y → z, and z → x closes it.
    expect(g.closing).toEqual(['e1']);
    expect(g.order).toEqual(['x', 'y', 'z']);
  });

  it('leaves out hidden edges, messages and edges to a group', () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [{ id: 'a' }, { id: 'b', group: 'g' }, { id: 'c', hidden: true }],
      groups: [{ id: 'g', collapsed: true }],
      edges: [
        { id: 'shown', from: 'a', to: 'b' },
        { id: 'hidden', from: 'a', to: 'b', hidden: true },
        { id: 'message', from: 'a', to: 'b', variant: 'message' },
        { id: 'to-group', from: 'a', to: 'g' },
        { id: 'to-hidden-node', from: 'b', to: 'c' },
        { id: 'nowhere', from: 'a', to: 'gone' },
      ],
    };
    const g = readGraph(doc);
    // A collapsed frame's members and a hidden node are nodes as before.
    expect(g.nodes).toEqual(['a', 'b', 'c']);
    expect(g.edges).toEqual(['shown', 'to-hidden-node']);
    expect(g.ignored).toEqual([
      { edge: 'hidden', reason: 'hidden' },
      { edge: 'message', reason: 'message' },
      { edge: 'to-group', reason: 'group' },
      { edge: 'nowhere', reason: 'missing' },
    ]);
  });
});

const CORPUS = here('../../../../corpus');

/** Every flowchart in the corpus as a document: the JSON files, and the
 *  Mermaid ones read. */
function corpusFlowcharts(): [string, DiagramDoc][] {
  const out: [string, DiagramDoc][] = [];
  for (const file of listFiles(`${CORPUS}/json`, '.json')) {
    const doc = JSON.parse(readText(file)) as DiagramDoc;
    if (doc.kind === 'flowchart') out.push([file.slice(CORPUS.length), doc]);
  }
  for (const file of listFiles(`${CORPUS}/mermaid/flowchart`, '.mmd')) {
    const read = fromMermaid(readText(file));
    if (read.status === 'ok') out.push([file.slice(CORPUS.length), read.doc]);
  }
  return out;
}

describe('readGraph over the corpus', () => {
  const docs = corpusFlowcharts();

  it('has flowcharts to read', () => {
    expect(docs.length).toBeGreaterThanOrEqual(10);
  });

  it.each(docs)(
    '%s reads, and its counts agree with the document',
    (_, doc) => {
      const g = readGraph(doc);
      expect(g.nodes.length).toBe(doc.nodes.length);
      expect(g.edges.length + g.ignored.length).toBe(doc.edges.length);
      const ins = g.nodes.reduce((n, id) => n + g.incoming(id).length, 0);
      const outs = g.nodes.reduce(
        (n, id) => n + g.successors(id).reduce((m, p) => m + p.links.length, 0),
        0
      );
      expect(ins).toBe(g.edges.length);
      expect(outs).toBe(g.edges.length);
      expect(new Set(g.order).size).toBe(g.nodes.length);
      // Each node comes after every node with an edge to it, but the edges
      // that close a cycle.
      const place = new Map(g.order.map((id, i) => [id, i]));
      const closing = new Set(g.closing);
      for (const id of g.nodes)
        for (const l of g.outgoing(id))
          if (!closing.has(l.edge))
            expect(place.get(id) as number).toBeLessThan(
              place.get(l.node) as number
            );
      expect(g.hasCycles).toBe(g.closing.length > 0);
    }
  );
});

/** A chain of `n` nodes with a branch back every tenth node. */
function chain(n: number): DiagramDoc {
  const nodes = Array.from({ length: n }, (_, i) => ({ id: `n${i}` }));
  const edges: DiagramEdge[] = [];
  for (let i = 1; i < n; i++) {
    edges.push({ id: `f${i}`, from: `n${i - 1}`, to: `n${i}`, fromPort: 'ok' });
    if (i % 10 === 0)
      edges.push({
        id: `b${i}`,
        from: `n${i}`,
        to: `n${i - 5}`,
        fromPort: 'no',
      });
  }
  return { version: 1, kind: 'flowchart', nodes, edges };
}

describe('readGraph timing', () => {
  it('is linear in nodes and edges: 2,000 nodes in a few milliseconds', () => {
    const read = (doc: DiagramDoc) => () => {
      const g = readGraph(doc);
      let n = 0;
      for (const id of g.nodes as Id[]) n += g.successors(id).length;
      return n;
    };
    const pair = [read(chain(2000)), read(chain(200))];
    // A shared runner is several times slower than a laptop, and unevenly.
    const most = process.env.CI ? 100 : 20;
    // There the small run is too short to time, so only the bound holds.
    const ratio = process.env.CI ? Number.POSITIVE_INFINITY : 25;
    let [big, small] = fastestOf(pair) as [number, number];
    // Ten times the nodes take about ten times as long, not a hundred; a
    // pair over the bar is measured again.
    for (
      let again = 0;
      again < 3 && (big >= most || big / Math.max(0.05, small) >= ratio);
      again++
    )
      [big, small] = fastestOf(pair) as [number, number];
    // Typically well under a millisecond in CPU time, the fastest of five.
    expect(big).toBeLessThan(most);
    expect(big / Math.max(0.05, small)).toBeLessThan(ratio);
  });
});
