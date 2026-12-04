import {
  type EdgeLabel,
  Graph,
  type GraphLabel,
  layout,
  type NodeLabel,
} from '@dagrejs/dagre';
import type { EdgePath, LayoutEngine } from '@drawsmith/core';
import { holdStill } from './hold-still';

/** dagre's own settings for the whole graph, passed to it as they are. */
export type DagreOptions = Pick<
  GraphLabel,
  'align' | 'nodesep' | 'edgesep' | 'ranksep' | 'ranker' | 'acyclicer'
>;

/**
 * A layered layout by dagre. Nodes go where dagre puts them, and every
 * line between two nodes follows the points dagre worked out for it.
 */
export function dagreLayout(options: DagreOptions = {}): LayoutEngine {
  return {
    // [!mark name]
    name: 'custom:dagre',
    async run(doc, { sizes, previous }) {
      // Two nodes may share several lines, so each line is named by its id.
      const graph = new Graph<GraphLabel, NodeLabel, EdgeLabel>({
        multigraph: true,
      });
      graph.setGraph({ rankdir: doc.direction ?? 'TB', ...options });
      for (const s of sizes.nodes)
        graph.setNode(s.id, { width: s.w, height: s.h });
      const labels = new Map(sizes.edgeLabels.map(l => [l.id, l.label]));
      for (const edge of doc.edges) {
        // A line to a hidden node or to a frame is not dagre's to draw.
        if (!graph.hasNode(edge.from) || !graph.hasNode(edge.to)) continue;
        // dagre leaves room for a label when it knows its size.
        const label = labels.get(edge.id);
        graph.setEdge(
          edge.from,
          edge.to,
          { width: label?.w ?? 0, height: label?.h ?? 0, labelpos: 'c' },
          edge.id
        );
      }
      // [!mark call]
      layout(graph);

      // [!mark corner:9]
      // dagre gives the middle of each node. A document wants its corner.
      const places = new Map<string, { x: number; y: number }>();
      for (const s of sizes.nodes) {
        const at = graph.node(s.id);
        places.set(s.id, {
          x: (at.x ?? 0) - s.w / 2,
          y: (at.y ?? 0) - s.h / 2,
        });
      }
      // [!mark still:3]
      // dagre starts from its own corner each time. Slide the result so a
      // diagram that changes on screen stays where it was.
      const { dx, dy } = holdStill(places, previous);

      // [!mark lines:20]
      const edges: EdgePath[] = [];
      for (const e of graph.edges()) {
        const laid = graph.edge(e);
        const edge = doc.edges.find(d => d.id === e.name);
        if (!edge || edge.hidden || !laid.points) continue;
        const path: EdgePath = {
          id: edge.id,
          points: laid.points.map(p => ({ x: p.x + dx, y: p.y + dy })),
        };
        // The room dagre left for the label, as the box it is drawn in.
        const label = labels.get(edge.id);
        if (label && laid.x !== undefined && laid.y !== undefined)
          path.label = {
            x: laid.x - label.w / 2 + dx,
            y: laid.y - label.h / 2 + dy,
            w: label.w,
            h: label.h,
          };
        edges.push(path);
      }

      return {
        doc: {
          ...doc,
          nodes: doc.nodes.map(node => {
            const at = places.get(node.id);
            return at ? { ...node, x: at.x + dx, y: at.y + dy } : node;
          }),
        },
        edges,
      };
    },
  };
}
