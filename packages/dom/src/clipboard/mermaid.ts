// Mermaid on the clipboard. Whether a paste is ours has to be decided while
// the event is still being dispatched, before Mermaid can be loaded, so the
// headers are recognised here by a pattern; the import itself, and the
// measuring and layout that place it, are loaded only when one is pasted.

import {
  type DiagramDoc,
  type Rect,
  type ShapeRegistry,
  shapeRegistry,
  type TextMeasurer,
} from '@drawsmith/core';
import type { LayoutWorkerFactory } from '@drawsmith/core/layout';
import type { IconSet, Theme } from '@drawsmith/core/svg';
import { DEFAULT_LABELS, type Labels } from '../labels';
import { placedBounds } from './fragment';

/** A line that is the header of a diagram `fromMermaid` reads, as its
 *  scanner reads one: a flowchart's keyword may take a direction, the others
 *  stand alone. */
const DRAWN =
  /^[ \t]*(flowchart(-elk)?|graph|sequenceDiagram|classDiagram(-v2)?|erDiagram|stateDiagram(-v2)?|mindmap|timeline|journey|architecture(-beta)?|requirementDiagram|kanban|C4(Context|Container|Component|Dynamic|Deployment))([ \t]+(TB|TD|BT|LR|RL))?[ \t]*;?\r?$/im;

/** A line that is the header of a Mermaid type that cannot be drawn yet,
 *  alone or with a title. */
const NOT_DRAWN =
  /^[ \t]*(gantt|pie|gitGraph|quadrantChart|(sankey|xychart|block|packet|radar|treemap)-beta|zenuml)([ \t]+(title|showData)\b.*)?\r?$/im;

/** True when the text holds a diagram that can be drawn; the keyword of a
 *  Mermaid type that cannot; null when it holds neither. */
export function mermaidKind(text: string): true | string | null {
  return DRAWN.test(text) || (NOT_DRAWN.exec(text)?.[1] ?? null);
}

/** What laying out pasted elements needs; the session has all of it. */
export interface LayoutContext {
  /** Shapes to measure and lay out with. Absent: the built-in ones. */
  shapes?: ShapeRegistry;
  /** Measures label text. Absent: the default font tables, loaded on
   *  first use. */
  measurer?: TextMeasurer;
  /** The icons nodes are drawn with. Absent: none. */
  icons?: IconSet;
  /** The theme text is measured with. Absent: the default one. */
  theme?: Theme;
  /** Where layout runs; see `layoutDoc`. */
  worker?: LayoutWorkerFactory | false;
  /** What the editor says. Absent: the English defaults. */
  labels?: () => Labels;
}

let tables: Promise<TextMeasurer> | undefined;

/** The default measurer: the font tables, loaded once. */
function defaultMeasurer(): Promise<TextMeasurer> {
  tables ??= Promise.all([
    import('@drawsmith/core/text'),
    import('@drawsmith/core/text/faces/default'),
  ]).then(([text, faces]) => text.createTableMeasurer(faces.DEFAULT_FACES));
  tables.catch(() => {
    tables = undefined;
  });
  return tables;
}

/**
 * Lays out a document on its own and writes every node's position into it
 * in whole units. Gives the placed document, the box it fills, and a way to
 * find another document's box with measured sizes; or why layout gave
 * nothing.
 */
export async function layOut(
  doc: DiagramDoc,
  context: LayoutContext
): Promise<
  | { doc: DiagramDoc; box: Rect; extent: (doc: DiagramDoc) => Rect | null }
  | string
> {
  const [{ measure }, { layoutDoc }, measurer] = await Promise.all([
    import('@drawsmith/core/svg'),
    import('@drawsmith/core/layout'),
    context.measurer ?? defaultMeasurer(),
  ]);
  const options = { shapes: shapeRegistry(), ...context, measurer };
  const laid = await layoutDoc(doc, measure(doc, options).sizes, options);
  if (!laid.ok)
    return (
      laid.notes[0]?.message ??
      (context.labels?.() ?? DEFAULT_LABELS).layoutFailed
    );
  const boxes = new Map(laid.geometry.nodes.map(b => [b.id, b]));
  return {
    doc: {
      ...doc,
      nodes: doc.nodes.map(n => {
        const b = boxes.get(n.id);
        return b ? { ...n, x: Math.round(b.x), y: Math.round(b.y) } : n;
      }),
    },
    box: laid.geometry.bounds,
    extent: d => {
      const sizes = new Map(
        measure(d, options).sizes.nodes.map(s => [s.id, s])
      );
      return placedBounds({ nodes: d.nodes, groups: [] }, id => sizes.get(id));
    },
  };
}
