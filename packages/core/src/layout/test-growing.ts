// For tests only: a Mermaid diagram read a line at a time, as a model's
// reply arrives, each drawing laid out from the one before (`previous`),
// as the viewer does while text arrives.

import type { Geometry, NodeBox, Sizes } from '../geometry/types';
import { fromMermaid } from '../mermaid/from-mermaid';
import type { DiagramDoc } from '../model/types';
import { defaultShapeRegistry } from '../shapes/registry';
import { measure } from '../svg/measure/measure';
import { DEFAULT_FACES } from '../text/faces/default';
import { createTableMeasurer } from '../text/measure';
import { layoutDoc } from './layout-doc';

const MEASURER = createTableMeasurer(DEFAULT_FACES);

/** One drawing on the way. */
export interface Grown {
  /** The last line read. */
  line: string;
  doc: DiagramDoc;
  sizes: Sizes;
  geometry: Geometry;
}

/** Lays out `doc`, from `previous` when given. */
export async function laidOut(
  doc: DiagramDoc,
  previous?: Geometry
): Promise<{ sizes: Sizes; geometry: Geometry; method: string }> {
  const shapes = defaultShapeRegistry;
  const { sizes } = measure(doc, { shapes, measurer: MEASURER });
  const out = await layoutDoc(doc, sizes, {
    shapes,
    worker: false,
    ...(previous ? { previous } : {}),
  });
  if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
  return { sizes, geometry: out.geometry, method: out.method };
}

/** Every drawing of `text` read a line at a time with `streaming`, each
 *  laid out from the one before. */
export async function growByLines(text: string): Promise<Grown[]> {
  const out: Grown[] = [];
  let previous: Geometry | undefined;
  for (let at = text.indexOf('\n'); ; at = text.indexOf('\n', at + 1)) {
    const end = at < 0 ? text.length : at + 1;
    const read = fromMermaid(text.slice(0, end), { streaming: true });
    if (read.status === 'ok' && read.doc.nodes.length > 0) {
      const { sizes, geometry } = await laidOut(read.doc, previous);
      const line = text.slice(0, end).trimEnd().split('\n').at(-1) ?? '';
      out.push({ line, doc: read.doc, sizes, geometry });
      previous = geometry;
    }
    if (at < 0) break;
  }
  return out;
}

/** -1 when `p` is wholly before `q` along an axis, 1 when wholly after,
 *  0 when they overlap along it. */
function order(p: NodeBox, q: NodeBox, axis: 'x' | 'y'): number {
  const [a, aw, b, bw] =
    axis === 'x' ? [p.x, p.w, q.x, q.w] : [p.y, p.h, q.y, q.h];
  return a + aw <= b ? -1 : b + bw <= a ? 1 : 0;
}

/** The pairs of nodes in both drawings whose order along x or y turned
 *  round: one wholly before the other, then wholly after it. */
export function swapped(a: Geometry, b: Geometry): string[] {
  const now = new Map(b.nodes.map(n => [n.id, n]));
  const both = a.nodes.filter(n => now.has(n.id));
  const out: string[] = [];
  for (let i = 0; i < both.length; i++)
    for (let j = i + 1; j < both.length; j++) {
      const p = both[i] as NodeBox;
      const q = both[j] as NodeBox;
      for (const axis of ['x', 'y'] as const)
        if (
          order(p, q, axis) *
            order(now.get(p.id) as NodeBox, now.get(q.id) as NodeBox, axis) <
          0
        )
          out.push(`${p.id} ${q.id} ${axis}`);
    }
  return out;
}
