/*
 * `@drawsmith/core/svg/selection`: the picture of part of a diagram, the
 * scene of the elements named, with a view box round them and a margin, so
 * `renderSvg` of it draws only them. Works on the scene's records alone,
 * after the scene is built. An entry of its own, so a page that draws
 * whole diagrams never loads it.
 */
import { rotatedBounds } from '../geometry/angle';
import type { Geometry, Rect } from '../geometry/types';
import type { DiagramDoc, Id } from '../model/types';
import {
  addPoint,
  type Extent,
  elementExtent,
  emptyExtent,
  rotationMatrix,
} from './extent';
import type { Scene, SceneElement, SceneItem, ScenePath } from './scene/types';

/** Options for `selectionScene`. */
export interface SelectionSceneOptions {
  /** Room round what is drawn, in diagram units. Absent: 20, the default
   *  theme's canvas padding, so a selection of everything is framed as
   *  the whole diagram is. */
  margin?: number;
  /**
   * Where everything was laid out, as the scene was built from it. With
   * it, the box round the selection takes in each node's and frame's own
   * box and each edge label's, which hold their text exactly; without it,
   * text is measured roughly from its length.
   */
  geometry?: Geometry;
}

/** A rough box for a line of text: an average advance of 0.62 of the
 *  size a character, from the ascender to the descender. */
function textExtent(el: Extract<SceneElement, { type: 'text' }>): Extent {
  const e = emptyExtent();
  const w = 0.62 * el.fontSize * [...el.text].length;
  let anchor = el.textAnchor;
  if (el.direction === 'rtl')
    anchor = anchor === 'start' ? 'end' : anchor === 'end' ? 'start' : anchor;
  const left =
    anchor === 'start' ? el.x : anchor === 'end' ? el.x - w : el.x - w / 2;
  addPoint(e, left, el.y - 0.95 * el.fontSize);
  addPoint(e, left + w, el.y + 0.3 * el.fontSize);
  return e;
}

function addRect(e: Extent, r: Rect | undefined): void {
  if (!r) return;
  addPoint(e, r.x, r.y);
  addPoint(e, r.x + r.w, r.y + r.h);
}

/** The ids drawn when `ids` are selected: every member of a selected
 *  group at any depth, and every edge selected or with both ends drawn. */
function drawnIds(doc: DiagramDoc, ids: Iterable<Id>): Set<Id> {
  const chosen = new Set(ids);
  const groups = new Set<Id>();
  for (const g of doc.groups ?? []) if (chosen.has(g.id)) groups.add(g.id);
  /* Groups inside a chosen group, however deep, until nothing changes. */
  let grew = groups.size > 0;
  while (grew) {
    grew = false;
    for (const g of doc.groups ?? [])
      if (!groups.has(g.id) && g.group !== undefined && groups.has(g.group)) {
        groups.add(g.id);
        grew = true;
      }
  }
  const out = new Set<Id>(groups);
  for (const n of doc.nodes)
    if (chosen.has(n.id) || (n.group !== undefined && groups.has(n.group)))
      out.add(n.id);
  for (const e of doc.edges)
    if (chosen.has(e.id) || (out.has(e.from) && out.has(e.to))) out.add(e.id);
  return out;
}

/**
 * The scene of the elements `ids` names, with a view box round them and a
 * margin, so `renderSvg` of it is the picture of the selection, drawn
 * exactly as in the whole diagram. A selected group (a frame) brings
 * everything inside it. An edge is drawn when both its ends are, or when
 * it is selected itself: a selected edge whose ends are not selected is
 * drawn alone, its line, arrowheads and labels, without the nodes at its
 * ends. The background is kept, cut to the new view box. Null when
 * nothing selected is drawn in the scene.
 *
 * `scene` must be the scene of `doc` (as `buildScene` or an editing
 * session gives it). Ids that are not in the document are ignored.
 */
export function selectionScene(
  scene: Scene,
  doc: DiagramDoc,
  ids: Iterable<Id>,
  options: SelectionSceneOptions = {}
): Scene | null {
  const wanted = drawnIds(doc, ids);
  const items = scene.items.filter(i => i.id !== undefined && wanted.has(i.id));
  if (items.length === 0) return null;
  const geometry = options.geometry;
  const e = emptyExtent();
  for (const item of items) {
    /* Measured as drawn: a turned node's elements through its turn. */
    const own = emptyExtent();
    const m = rotationMatrix(item.rotation);
    for (const el of item.elements)
      elementExtent(own, el, m, geometry ? undefined : textExtent);
    addPoint(e, own.x0, own.y0);
    addPoint(e, own.x1, own.y1);
    /* A shadow reaches past what casts it: as far as it is moved, and
       one and a half times its blur radius, which is where its ink ends. */
    const s = item.shadow;
    if (s && own.x0 <= own.x1) {
      const far = 1.5 * s.blur;
      addPoint(
        e,
        own.x0 - Math.max(0, far - s.x),
        own.y0 - Math.max(0, far - s.y)
      );
      addPoint(
        e,
        own.x1 + Math.max(0, far + s.x),
        own.y1 + Math.max(0, far + s.y)
      );
    }
  }
  if (geometry) {
    for (const n of geometry.nodes)
      if (wanted.has(n.id)) addRect(e, rotatedBounds(n));
    for (const g of geometry.groups) if (wanted.has(g.id)) addRect(e, g);
    for (const p of geometry.edges)
      if (wanted.has(p.id)) {
        addRect(e, p.label);
        addRect(e, p.fromLabel);
        addRect(e, p.toLabel);
      }
  }
  if (!(e.x0 <= e.x1 && e.y0 <= e.y1)) return null;
  const margin = Math.max(0, options.margin ?? 20);
  const x = Math.floor(e.x0 - margin);
  const y = Math.floor(e.y0 - margin);
  const viewBox: Rect = {
    x,
    y,
    w: Math.ceil(e.x1 + margin) - x,
    h: Math.ceil(e.y1 + margin) - y,
  };
  const out: SceneItem[] = [];
  const background = scene.items.find(i => i.part === 'background');
  const fill = (background?.elements[0] as ScenePath | undefined)?.fill;
  if (background && fill !== undefined)
    out.push({
      kind: 'background',
      part: 'background',
      elements: [
        {
          type: 'path',
          d: `M${x} ${y}H${x + viewBox.w}V${y + viewBox.h}H${x}Z`,
          fill,
          stroke: 'none',
        },
      ],
    });
  out.push(...items);
  const nodes = new Set(items.filter(i => i.part === 'node').map(i => i.id))
    .size;
  const edges = new Set(items.filter(i => i.part === 'edge').map(i => i.id))
    .size;
  return {
    viewBox,
    title: scene.title,
    description: `${nodes} ${nodes === 1 ? 'node' : 'nodes'} and ${edges} ${edges === 1 ? 'connection' : 'connections'}`,
    items: out,
  };
}
