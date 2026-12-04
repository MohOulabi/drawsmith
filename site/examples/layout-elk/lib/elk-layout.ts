import type { EdgePath, LayoutEngine } from '@drawsmith/core';
import type { ELK, ElkNode, LayoutOptions } from 'elkjs/lib/elk-api';
import { holdStill } from './hold-still';

// ELK is large, so it is loaded the first time a layout is asked for and
// kept for the next.
let loading: Promise<ELK> | undefined;
function loadElk(): Promise<ELK> {
  // [!mark load]
  loading ??= import('elkjs/lib/elk.bundled.js').then(m => new m.default());
  return loading;
}

/**
 * A layout by an ELK of your own. `options` are ELK's layout options for
 * the whole graph, passed to it as they are, so any algorithm ELK has and
 * any setting it reads can be used.
 */
export function elkLayout(options: LayoutOptions): LayoutEngine {
  return {
    // [!mark name]
    name: 'custom:elk',
    async run(doc, { sizes, previous }) {
      const size = new Map(sizes.nodes.map(s => [s.id, s]));
      const labels = new Map(sizes.edgeLabels.map(l => [l.id, l.label]));
      const graph: ElkNode = {
        id: 'custom:elk/graph',
        layoutOptions: {
          'elk.direction': DIRECTIONS[doc.direction ?? 'TB'],
          ...options,
        },
        children: sizes.nodes.map(s => ({
          id: s.id,
          width: s.w,
          height: s.h,
        })),
        edges: doc.edges
          // A line to a hidden node or to a frame is not ELK's to draw.
          .filter(e => size.has(e.from) && size.has(e.to))
          .map(e => {
            const label = labels.get(e.id);
            return {
              id: e.id,
              sources: [e.from],
              targets: [e.to],
              // An algorithm that makes room for labels needs their size.
              // The label is then set half way along the line.
              labels: label ? [{ width: label.w, height: label.h }] : [],
            };
          }),
      };
      const elk = await loadElk();
      // [!mark call]
      const laid = await elk.layout(graph);

      const places = new Map<string, { x: number; y: number }>();
      for (const child of laid.children ?? [])
        places.set(child.id, { x: child.x ?? 0, y: child.y ?? 0 });
      const { dx, dy } = holdStill(places, previous);

      // An algorithm that routes its lines gives each one a section.
      // Those are drawn as ELK gave them. An algorithm that only places
      // nodes gives none, and the edge router draws every line.
      const hidden = new Set(doc.edges.filter(e => e.hidden).map(e => e.id));
      const edges: EdgePath[] = [];
      for (const edge of laid.edges ?? []) {
        const section = edge.sections?.[0];
        if (!section || hidden.has(edge.id)) continue;
        edges.push({
          id: edge.id,
          points: [
            section.startPoint,
            ...(section.bendPoints ?? []),
            section.endPoint,
          ].map(p => ({ x: p.x + dx, y: p.y + dy })),
        });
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

/** A document's direction in ELK's words. */
const DIRECTIONS = { TB: 'DOWN', BT: 'UP', LR: 'RIGHT', RL: 'LEFT' } as const;
