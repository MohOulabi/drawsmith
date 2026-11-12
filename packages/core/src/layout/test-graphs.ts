/* Graphs of a given size for timing layout: a sparse one shaped like a
   large flowchart, and a dense one cut from the largest stress file. */

import { mulberry32 } from '../coerce/test-docs';
import type { DiagramDoc, DiagramEdge, DiagramGroup } from '../model/types';
import { here, readText } from '../schema/test-files';

/**
 * A sparse graph of `n` nodes shaped like a large flowchart: each node
 * hangs off one of the fifteen before it, and one extra edge per ten nodes
 * joins two nodes up to forty apart, in either direction, which makes
 * cycles. With `grouped`, nodes are in groups of twelve. One edge in ten
 * has a label. About 1.1 edges per node.
 */
export function sparseGraph(n: number, grouped = true): DiagramDoc {
  const rand = mulberry32(n);
  const groups: DiagramGroup[] = Array.from(
    { length: Math.ceil(n / 12) },
    (_, i) => ({ id: `g${i}`, label: `Stage ${i}` })
  );
  const nodes = Array.from({ length: n }, (_, i) => ({
    id: `n${i}`,
    label: `Step ${i}`,
    ...(grouped ? { group: `g${Math.floor(i / 12)}` } : {}),
  }));
  const edges: DiagramEdge[] = [];
  const edge = (from: number, to: number) => {
    const e: DiagramEdge = {
      id: `e${edges.length}`,
      from: `n${from}`,
      to: `n${to}`,
    };
    if (rand() < 0.1) e.label = `when ${edges.length}`;
    edges.push(e);
  };
  for (let i = 1; i < n; i++)
    edge(i - 1 - Math.floor(rand() * Math.min(i, 15)), i);
  for (let k = 0; k < Math.floor(n / 10); k++) {
    const a = Math.floor(rand() * n);
    const b = Math.min(n - 1, Math.max(0, a + Math.floor(rand() * 81) - 40));
    edge(a, b);
  }
  return {
    version: 1,
    kind: 'flowchart',
    direction: 'TB',
    nodes,
    edges,
    ...(grouped ? { groups } : {}),
  };
}

/** The first `n` nodes of the 2,000-service stress file, with the edges
 *  between them and their groups: about 2.5 edges per node. */
export function denseGraph(n: number): DiagramDoc {
  const all = JSON.parse(
    readText(here('../../../../corpus/stress/services-2000.json'))
  ) as DiagramDoc;
  const nodes = all.nodes.slice(0, n);
  const ids = new Set(nodes.map(x => x.id));
  const used = new Set(nodes.map(x => x.group));
  return {
    ...all,
    nodes,
    edges: all.edges.filter(e => ids.has(e.from) && ids.has(e.to)),
    groups: (all.groups ?? []).filter(g => used.has(g.id)),
  };
}
