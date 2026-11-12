/* Sizes for tests only. Real sizes come from text measurement; layout does
   not care how they were made, so tests use the author's size or the
   shape's default size for nodes, and a rough fixed-width estimate for
   labels and titles. */

import type { Size, Sizes } from '../geometry/types';
import type { DiagramDoc } from '../model/types';
import { defaultShapeRegistry, type ShapeRegistry } from '../shapes/registry';

/** Average glyph width and line height of the estimate. */
const CHAR_W = 7;
const LINE_H = 16;
const LABEL_PAD = 8;

/** A rough box for a label: lines of fixed-width characters plus padding. */
export function estimateText(text: string): Size {
  const lines = text.split('\n');
  const longest = Math.max(...lines.map(l => l.length));
  return {
    w: longest * CHAR_W + LABEL_PAD,
    h: lines.length * LINE_H + LABEL_PAD / 2,
  };
}

/** Sizes for every visible part of `doc`. */
export function testSizes(
  doc: DiagramDoc,
  shapes: ShapeRegistry = defaultShapeRegistry
): Sizes {
  return {
    nodes: doc.nodes
      .filter(n => !n.hidden)
      .map(n => {
        const d = shapes.get(n.shape).size;
        return { id: n.id, w: n.w ?? d.w, h: n.h ?? d.h };
      }),
    groupTitles: (doc.groups ?? [])
      .filter(g => g.label && !g.hidden && g.frame !== false)
      .map(g => ({ id: g.id, ...estimateText(g.label ?? '') })),
    edgeLabels: doc.edges
      .filter(e => !e.hidden && (e.label || e.fromLabel || e.toLabel))
      .map(e => ({
        id: e.id,
        ...(e.label ? { label: estimateText(e.label) } : {}),
        ...(e.fromLabel ? { fromLabel: estimateText(e.fromLabel) } : {}),
        ...(e.toLabel ? { toLabel: estimateText(e.toLabel) } : {}),
      })),
  };
}
