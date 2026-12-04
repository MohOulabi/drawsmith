import type { EdgePath, LayoutEngine } from '@drawsmith/core';
import { cluster, hierarchy, tree } from 'd3-hierarchy';
import { holdStill } from './hold-still';

/** What `tidyTreeLayout` takes. */
export interface TidyTreeOptions {
  /** `tree` is the tidy tree, each node in the row of its depth. `cluster`
   *  puts every leaf in the last row. Absent: `tree`. */
  kind?: 'tree' | 'cluster';
  /** The room between neighbours in a row, and between rows. */
  gap?: { across: number; along: number };
}

/**
 * A tree by d3-hierarchy. Each node hangs under the node its first line
 * comes from. A line that is not part of the tree is left to the edge
 * router, with a note that says how many there were.
 */
export function tidyTreeLayout(options: TidyTreeOptions = {}): LayoutEngine {
  const gap = options.gap ?? { across: 32, along: 64 };
  return {
    // [!mark name:4]
    name: 'custom:tidy-tree',
    // The tree sets every place and draws its own lines each time it
    // runs, so an editor offers no dragging to a point and no bends.
    editing: { byPosition: false, bends: false },
    async run(doc, { sizes, previous }) {
      // Nothing to place: a document with no visible node.
      if (sizes.nodes.length === 0) return { doc };
      const size = new Map(sizes.nodes.map(s => [s.id, s]));
      const lines = doc.edges.filter(
        e => size.has(e.from) && size.has(e.to) && e.from !== e.to
      );

      // Read the trees. Roots are the nodes no line points at. A ring
      // with no way in is rooted at its first node. Each tree is walked
      // level by level, and the first line to reach a node is its branch.
      const pointedAt = new Set(lines.map(e => e.to));
      const starts = [
        ...sizes.nodes.filter(s => !pointedAt.has(s.id)),
        ...sizes.nodes,
      ];
      const children = new Map<string, string[]>();
      const branches = new Set<string>();
      const seen = new Set<string>();
      const roots: string[] = [];
      for (const { id } of starts) {
        if (seen.has(id)) continue;
        seen.add(id);
        roots.push(id);
        const queue = [id];
        for (const at of queue) {
          for (const edge of lines) {
            if (edge.from !== at || seen.has(edge.to)) continue;
            seen.add(edge.to);
            branches.add(edge.id);
            children.set(at, [...(children.get(at) ?? []), edge.to]);
            queue.push(edge.to);
          }
        }
      }

      // d3 wants one root, so the roots hang under one that is never
      // drawn. `null` stands for it.
      const root = hierarchy<string | null>(null, id =>
        id === null ? roots : (children.get(id) ?? [])
      );
      // Every node gets the room of the largest one.
      const w = Math.max(...sizes.nodes.map(s => s.w));
      const h = Math.max(...sizes.nodes.map(s => s.h));
      const sideways = doc.direction === 'LR' || doc.direction === 'RL';
      const backwards = doc.direction === 'BT' || doc.direction === 'RL';
      const place = options.kind === 'cluster' ? cluster : tree;
      // [!mark call:5]
      const laid = place<string | null>().nodeSize(
        sideways
          ? [h + gap.across, w + gap.along]
          : [w + gap.across, h + gap.along]
      )(root);

      // [!mark turn:11]
      // d3 gives the middle of each node, across in `x` and by depth in
      // `y`. Turn that to the document's direction.
      const middle = new Map<string, { x: number; y: number }>();
      for (const node of laid.descendants()) {
        if (node.data === null) continue;
        const along = backwards ? -node.y : node.y;
        middle.set(
          node.data,
          sideways ? { x: along, y: node.x } : { x: node.x, y: along }
        );
      }
      const places = new Map<string, { x: number; y: number }>();
      for (const [id, at] of middle) {
        const s = size.get(id);
        if (s) places.set(id, { x: at.x - s.w / 2, y: at.y - s.h / 2 });
      }
      const { dx, dy } = holdStill(places, previous);

      // [!mark branches:30]
      // A branch leaves the middle of its parent's far side, turns half a
      // gap further on and arrives at the middle of the child's near side.
      const edges: EdgePath[] = [];
      for (const edge of lines) {
        const from = middle.get(edge.from);
        const to = middle.get(edge.to);
        const a = size.get(edge.from);
        const b = size.get(edge.to);
        if (!branches.has(edge.id) || edge.hidden) continue;
        if (!from || !to || !a || !b) continue;
        const sign = backwards ? -1 : 1;
        const turn = (sign * gap.along) / 2;
        const points = sideways
          ? [
              { x: from.x + (sign * a.w) / 2, y: from.y },
              { x: from.x + (sign * w) / 2 + turn, y: from.y },
              { x: from.x + (sign * w) / 2 + turn, y: to.y },
              { x: to.x - (sign * b.w) / 2, y: to.y },
            ]
          : [
              { x: from.x, y: from.y + (sign * a.h) / 2 },
              { x: from.x, y: from.y + (sign * h) / 2 + turn },
              { x: to.x, y: from.y + (sign * h) / 2 + turn },
              { x: to.x, y: to.y - (sign * b.h) / 2 },
            ];
        edges.push({
          id: edge.id,
          points: points.map(p => ({ x: p.x + dx, y: p.y + dy })),
        });
      }

      const drawn = doc.edges.filter(e => !e.hidden).length;
      return {
        doc: {
          ...doc,
          nodes: doc.nodes.map(node => {
            const at = places.get(node.id);
            return at ? { ...node, x: at.x + dx, y: at.y + dy } : node;
          }),
        },
        edges,
        notes:
          edges.length < drawn
            ? [
                {
                  message: `This document is not a tree. Lines that are no branch of it, left to the router: ${drawn - edges.length} of ${drawn}.`,
                },
              ]
            : [],
      };
    },
  };
}
