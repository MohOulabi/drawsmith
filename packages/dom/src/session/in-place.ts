import type { DiagramDoc, DiagramEdge, DiagramNode, Id } from '@drawsmith/core';

/**
 * The nodes and lines a node is measured among in a mind map, so that it
 * takes the look of its place: the chain of topics above it, itself, and
 * one topic below it when it has any. A mind map draws a topic by where it
 * hangs (the root bolder, a first level topic as a pill, a leaf as text on
 * a line), so a topic measured alone would be measured as a root.
 *
 * `node` is measured as given, its own id first among the nodes. A node
 * the document does not hold, or one no line comes into, is measured
 * alone.
 */
export function inPlace(
  doc: DiagramDoc,
  node: DiagramNode
): { nodes: DiagramNode[]; edges: DiagramEdge[] } {
  const ids = new Set(doc.nodes.map(n => n.id));
  const byId = new Map(doc.nodes.map(n => [n.id, n]));
  const parentOf = (id: Id): Id | undefined =>
    doc.edges.find(e => e.to === id && e.from !== id && ids.has(e.from))?.from;
  const nodes: DiagramNode[] = [node];
  const edges: DiagramEdge[] = [];
  if (!ids.has(node.id)) return { nodes, edges };
  const seen = new Set<Id>([node.id]);
  let at: Id = node.id;
  for (let up = parentOf(at); up !== undefined && !seen.has(up); ) {
    seen.add(up);
    const { group: _g, ...above } = byId.get(up) as DiagramNode;
    nodes.push(above);
    edges.push({ id: `\u0000${at}`, from: up, to: at });
    at = up;
    up = parentOf(at);
  }
  const below = doc.edges.find(
    e =>
      e.from === node.id && e.to !== node.id && ids.has(e.to) && !seen.has(e.to)
  );
  if (below) {
    const { group: _g, ...child } = byId.get(below.to) as DiagramNode;
    nodes.push(child);
    edges.push({ id: `\u0000${below.to}`, from: node.id, to: below.to });
  }
  return { nodes, edges };
}
