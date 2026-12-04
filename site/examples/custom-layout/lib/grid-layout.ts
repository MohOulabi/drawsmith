import type { EdgePath, LayoutEngine } from '@drawsmith/core';

/** What `gridLayout` takes. */
export interface GridOptions {
  /** How many cells a row holds. */
  columns?: number;
  /** The size of one cell. Every node is centred in its own. */
  cell?: { w: number; h: number };
}

/**
 * A layout of your own: nodes in the cells of a grid, in document order.
 *
 * It grows from the drawing before. A node that was drawn keeps its cell,
 * and a new node takes the first free one, so nothing on screen jumps when
 * a node is added or taken away.
 *
 * It draws the lines between neighbours itself, straight from side to
 * side, and leaves every other line out, so the edge router draws those.
 */
export function gridLayout(options: GridOptions = {}): LayoutEngine {
  const columns = Math.max(1, options.columns ?? 3);
  const cell = options.cell ?? { w: 220, h: 120 };
  // [!mark name:2]
  return {
    name: 'custom:grid',
    // The grid sets every place and draws its own lines each time it
    // runs, so an editor offers no dragging to a point and no bends.
    editing: { byPosition: false, bends: false }, // [!mark editing]
    // [!mark run] [!note sizes holds every visible node's size. previous is where everything was drawn last time, absent on a first drawing.]
    async run(doc, { sizes, previous }) {
      const size = new Map(sizes.nodes.map(s => [s.id, s]));
      const cellOf = new Map<string, number>();
      const taken = new Set<number>();

      // Nodes drawn before keep the cell their middle was in. [!mark kept:11]
      for (const box of previous?.nodes ?? []) {
        if (!size.has(box.id)) continue;
        const column = Math.floor((box.x + box.w / 2) / cell.w);
        const row = Math.floor((box.y + box.h / 2) / cell.h);
        const at = row * columns + column;
        if (column < 0 || column >= columns || row < 0 || taken.has(at))
          continue;
        cellOf.set(box.id, at);
        taken.add(at);
      }
      // New nodes take the first free cells, in document order. [!mark new:8]
      let next = 0;
      for (const node of doc.nodes) {
        if (!size.has(node.id) || cellOf.has(node.id)) continue;
        while (taken.has(next)) next++;
        cellOf.set(node.id, next);
        taken.add(next);
      }

      const boxOf = (id: string) => {
        const at = cellOf.get(id);
        const s = size.get(id);
        if (at === undefined || !s) return undefined;
        const column = at % columns;
        const row = Math.floor(at / columns);
        return {
          column,
          row,
          x: column * cell.w + (cell.w - s.w) / 2,
          y: row * cell.h + (cell.h - s.h) / 2,
          w: s.w,
          h: s.h,
        };
      };

      // A line between neighbours in a row or a column runs straight from
      // one side to the facing side. Any other line is left to the router.
      const edges: EdgePath[] = []; // [!mark lines:28]
      for (const edge of doc.edges) {
        const a = boxOf(edge.from);
        const b = boxOf(edge.to);
        if (!a || !b || edge.hidden) continue;
        const across = a.row === b.row && Math.abs(a.column - b.column) === 1;
        const down = a.column === b.column && Math.abs(a.row - b.row) === 1;
        if (across) {
          const y = a.y + a.h / 2;
          const forward = b.column > a.column;
          edges.push({
            id: edge.id,
            points: [
              { x: forward ? a.x + a.w : a.x, y },
              { x: forward ? b.x : b.x + b.w, y },
            ],
          });
        } else if (down) {
          const x = a.x + a.w / 2;
          const forward = b.row > a.row;
          edges.push({
            id: edge.id,
            points: [
              { x, y: forward ? a.y + a.h : a.y },
              { x, y: forward ? b.y : b.y + b.h },
            ],
          });
        }
      }

      // [!mark result:18]
      return {
        doc: {
          ...doc,
          nodes: doc.nodes.map(node => {
            const box = boxOf(node.id);
            return box ? { ...node, x: box.x, y: box.y } : node;
          }),
        },
        edges,
        notes:
          edges.length < doc.edges.length
            ? [
                {
                  message: `The grid drew ${edges.length} of ${doc.edges.length} lines itself. The router drew the rest.`,
                },
              ]
            : [],
      };
    },
  };
}
