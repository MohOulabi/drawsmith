/* Where the rows of a class or entity box are drawn, and which row and cell
   a point is on. The scene draws each cell's words where these boxes start,
   so an editor can place a band or a field on a row without measuring. */

import type { Rect } from '../../geometry/types';
import type { RowRef } from '../../model/rows';
import type { Padding, Point } from '../../model/types';
import type { Theme } from '../../theme/theme';
import { resolvePadding } from '../measure/fit';
import type { NodeText } from '../measure/measure';

/** One row of a box as drawn. */
export interface RowBox {
  /** Which compartment, from 0. */
  compartment: number;
  /** Which row of it, from 0. */
  row: number;
  /** The row's band, the full width of the box. */
  box: Rect;
  /** One per column: where the cell's words start and the room it has
   *  up to the next column, or to the box's inner edge for the last. A
   *  column no row fills, before another, has no room. */
  cells: readonly Rect[];
}

/**
 * The rows of a node as drawn, in canvas units, in the node's own frame
 * before turning. `box` is the node's box and `padding` its own
 * `style.padding`. Rows a fixed height hides are left out, as the scene
 * leaves them out.
 */
export function rowBoxes(
  text: NodeText,
  box: Rect,
  theme: Theme,
  padding?: number | Padding
): RowBox[] {
  const out: RowBox[] = [];
  if (!text.compartments) return out;
  const tc = theme.compartment;
  const pad = resolvePadding(padding, theme.node.padding);
  const left = box.x + pad.l;
  const right = box.x + box.w - pad.r;
  text.compartments.forEach((comp, c) => {
    const y = box.y + comp.y;
    if (y >= box.y + box.h - 0.5) return;
    const starts = comp.columns.map(x => left + x);
    const cells = starts.map((x, i) => {
      const next = starts[i + 1];
      const room =
        next === undefined ? right - x : next > x ? next - x - tc.columnGap : 0;
      return { x, w: Math.max(0, room) };
    });
    let top = y + tc.padY;
    comp.rows.forEach((row, r) => {
      if (top >= box.y + box.h) return;
      const h = row.reduce((m, cell) => Math.max(m, cell.h), 0);
      out.push({
        compartment: c,
        row: r,
        box: { x: box.x, y: top, w: box.w, h },
        cells: (row.length > 1 ? cells : [{ x: left, w: right - left }]).map(
          cell => ({ x: cell.x, y: top, w: cell.w, h })
        ),
      });
      top += h;
    });
  });
  return out;
}

/**
 * The row and cell at a point in the node's own frame, or null. A point
 * on a row but between its cells gives the row with no column.
 */
export function rowAtPoint(
  boxes: readonly RowBox[],
  at: Point
): Omit<RowRef, 'id'> | null {
  for (const b of boxes) {
    if (at.y < b.box.y || at.y >= b.box.y + b.box.h) continue;
    if (at.x < b.box.x || at.x > b.box.x + b.box.w) continue;
    const found = { compartment: b.compartment, row: b.row };
    const column = b.cells.findIndex(
      c => c.w > 0 && at.x >= c.x && at.x <= c.x + c.w
    );
    return column < 0 ? found : { ...found, column };
  }
  return null;
}
