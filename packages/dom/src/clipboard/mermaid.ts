// Mermaid on the clipboard. Whether a paste is ours has to be decided while
// the event is still being dispatched, before Mermaid can be loaded, so the
// headers are recognised here by a pattern; the import itself, and the
// measuring and layout that place it, are loaded only when one is pasted.

import type { IconSet } from '@drawsmith/core';
import {
  type DiagramDoc,
  type Geometry,
  type Id,
  type Rect,
  type ShapeRegistry,
  shapeRegistry,
  type TextMeasurer,
} from '@drawsmith/core';
import type { LayoutWorkerFactory } from '@drawsmith/core/layout';
import type { Theme } from '@drawsmith/core/theme';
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
 * The box each stack that nothing seats is drawn in (a kanban board, a
 * column on its own) when it has no bounds, round everything it holds.
 * A stack's bounds say where it stands, so writing them lets the stack
 * move with the rest when the document is added somewhere; without them
 * it would stand at the origin, over what is there.
 */
function boardBoxes(
  doc: DiagramDoc,
  geometry: Geometry,
  isSeated: (doc: DiagramDoc, id: Id) => boolean
): Map<Id, Rect> {
  const out = new Map<Id, Rect>();
  const groups = doc.groups ?? [];
  const boards = groups.filter(
    g =>
      g.layout?.name === 'stack' &&
      (g.x === undefined ||
        g.y === undefined ||
        g.w === undefined ||
        g.h === undefined) &&
      !isSeated(doc, g.id)
  );
  if (boards.length === 0) return out;
  const parent = new Map(groups.map(g => [g.id, g.group]));
  /** The boards `group` lies in, at any depth. */
  const within = (group: Id | undefined): Id[] => {
    const found: Id[] = [];
    for (let g = group; g !== undefined; g = parent.get(g))
      if (boards.some(b => b.id === g)) found.push(g);
    return found;
  };
  const grow = (id: Id, r: Rect): void => {
    const was = out.get(id);
    if (!was) {
      out.set(id, { ...r });
      return;
    }
    const x = Math.min(was.x, r.x);
    const y = Math.min(was.y, r.y);
    out.set(id, {
      x,
      y,
      w: Math.max(was.x + was.w, r.x + r.w) - x,
      h: Math.max(was.y + was.h, r.y + r.h) - y,
    });
  };
  const groupOf = new Map(doc.nodes.map(n => [n.id, n.group]));
  for (const b of geometry.nodes)
    for (const id of within(groupOf.get(b.id))) grow(id, b);
  for (const b of geometry.groups) for (const id of within(b.id)) grow(id, b);
  return out;
}

/**
 * Lays out a document on its own and writes every node's position into it
 * in whole units, and each region's origin and size, whose members it
 * seats. Gives the placed document, the box it fills, and a way to
 * find another document's box with measured sizes; or why layout gave
 * nothing. The extent is worked out by laying the other document out
 * when it holds a region, whose members have no place.
 */
export async function layOut(
  doc: DiagramDoc,
  context: LayoutContext
): Promise<
  | {
      doc: DiagramDoc;
      box: Rect;
      extent: (doc: DiagramDoc) => Promise<Rect | null>;
    }
  | string
> {
  const [
    { measure },
    { isSeated, hasSeatingRegions },
    { layoutDoc },
    measurer,
  ] = await Promise.all([
    import('@drawsmith/core/svg'),
    import('@drawsmith/core/document'),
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
  // A region whose rule places its members keeps its origin and size, as
  // the editor writes them, and its members no place.
  const regions = new Map((laid.geometry.regions ?? []).map(r => [r.id, r]));
  const stacks = boardBoxes(doc, laid.geometry, isSeated);
  return {
    doc: {
      ...doc,
      nodes: doc.nodes.map(n => {
        const b = boxes.get(n.id);
        return b && !isSeated(doc, n.id)
          ? { ...n, x: Math.round(b.x), y: Math.round(b.y) }
          : n;
      }),
      ...(doc.groups
        ? {
            groups: doc.groups.map(g => {
              const r = regions.get(g.id);
              if (r)
                return {
                  ...g,
                  x: Math.round(r.origin.x),
                  y: Math.round(r.origin.y),
                  w: Math.round(r.w),
                  h: Math.round(r.h),
                };
              const s = stacks.get(g.id);
              return s
                ? {
                    ...g,
                    x: Math.round(s.x),
                    y: Math.round(s.y),
                    w: Math.round(s.w),
                    h: Math.round(s.h),
                  }
                : g;
            }),
          }
        : {}),
    },
    box: laid.geometry.bounds,
    extent: async d => {
      const m = measure(d, options);
      // A region seats its members, which have no place of their own:
      // what it covers is known once it is laid out.
      if (hasSeatingRegions(d)) {
        const out = await layoutDoc(d, m.sizes, { ...options, routes: 'none' });
        return out.ok && out.geometry.bounds.w > 0 ? out.geometry.bounds : null;
      }
      const sizes = new Map(m.sizes.nodes.map(s => [s.id, s]));
      return placedBounds({ nodes: d.nodes, groups: [] }, id => sizes.get(id));
    },
  };
}
