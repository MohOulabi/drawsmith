/**
 * The check that text never overflows an auto-sized node, shared by the
 * corpus tests. Test use only.
 *
 * For every node whose author gave no width or height: each label line fits
 * the content box (the shape's label box less padding, less the icon's
 * room) and the lines together fit its height. In a diamond, an ellipse, a
 * circle or a stadium every line fits the outline's width at the block's
 * top and bottom, less the padding; those widths are written out here, not
 * taken from the code under test. Class and entity boxes hold their title
 * and every row.
 */
import type { DiagramDoc } from '../model/types';
import { DEFAULT_THEME } from '../theme/theme';
import { contentBox, nodePadding } from './measure/fit';
import type { Measured } from './measure/measure';
import { SHAPES } from './test-setup';

type Outline = (w: number, h: number, y: number) => number;

const OUTLINES: Record<string, Outline> = {
  diamond: (w, h, y) => w * (1 - Math.abs((2 * y) / h - 1)),
  ellipse: (w, h, y) => w * Math.sqrt(Math.max(0, 1 - ((2 * y) / h - 1) ** 2)),
  circle: (w, h, y) => {
    const r = Math.min(w, h) / 2;
    return 2 * Math.sqrt(Math.max(0, r * r - (y - h / 2) ** 2));
  },
  stadium: (w, h, y) => {
    const r = Math.min(w, h) / 2;
    const d = Math.min(r, Math.abs(y - h / 2));
    return w - 2 * (r - Math.sqrt(r * r - d * d));
  },
};

const SLACK = 0.01;

/** Every way the text of an auto-sized node overflows it, as sentences. */
export function fitProblems(doc: DiagramDoc, m: Measured): string[] {
  const out: string[] = [];
  const sizes = new Map(m.sizes.nodes.map(s => [s.id, s]));
  const texts = new Map(m.nodes.map(t => [t.id, t]));
  for (const node of doc.nodes) {
    if (node.w !== undefined || node.h !== undefined) continue;
    const size = sizes.get(node.id);
    const text = texts.get(node.id);
    if (!size || !text || text.placement === 'below') continue;
    const def = SHAPES.get(text.shape);
    if (def.fitLabel === false && !node.compartments) continue;
    const pad = nodePadding(
      def,
      node.style?.padding,
      DEFAULT_THEME.node.padding
    );
    const where = `${node.id} (${def.name}, ${size.w}x${size.h})`;
    const over = (what: string, value: number, limit: number): void => {
      if (value > limit + SLACK)
        out.push(`${where}: ${what} ${value} > ${limit}`);
    };
    if (text.compartments) {
      const inner = size.w - pad.l - pad.r;
      over('title', text.label.w, inner);
      for (const comp of text.compartments) {
        over('compartment bottom', comp.y + comp.h, size.h);
        for (const row of comp.rows)
          row.forEach((cell, i) => {
            // An empty cell draws nothing, so it has nothing to fit.
            if (cell.w > 0) over('row', (comp.columns[i] ?? 0) + cell.w, inner);
          });
      }
      continue;
    }
    const h = text.label.h + (text.stereotype?.h ?? 0);
    const outline = OUTLINES[def.name];
    if (outline) {
      const inner = size.h - pad.t - pad.b;
      const top = pad.t + (inner - h) / 2;
      over('block height', h, inner);
      const room =
        Math.min(
          outline(size.w, size.h, top),
          outline(size.w, size.h, top + h)
        ) -
        pad.l -
        pad.r;
      for (const w of text.label.widths) over('line', w, room);
    } else {
      const c = contentBox(def, node, size.w, size.h, pad, text.iconRoom);
      /* An icon that is one block with the words takes its room from
         theirs: beside them, or above them. */
      const part = text.figure || def.name === 'icon' ? undefined : text.icon;
      const beside = part && part.place !== 'above' ? part.size + part.gap : 0;
      const above = part && part.place === 'above' ? part.size + part.gap : 0;
      for (const w of text.label.widths) over('line', w, c.w - beside);
      over('block height', h, c.h - above);
    }
  }
  return out;
}
