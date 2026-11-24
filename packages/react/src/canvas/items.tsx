// The items of a large scene, as the canvas draws them while editing. A
// scene above the viewer's culling threshold keeps in the page only what
// lies within half a view of the view, as the viewer does, plus what is
// selected; and an item the session moved by a transform (its `getItemShift`)
// is drawn as it was built with the transform on its own group, so a drag
// of hundreds of nodes changes one attribute on each instead of building
// and writing every path again. Smaller scenes are drawn by `SceneItems`,
// exactly as the viewer draws them.

import type { Geometry, Id, Rect } from '@drawsmith/core';
import { contains, grow } from '@drawsmith/core/edit';
import {
  collectShadows,
  fmt,
  itemAttributes,
  type Scene,
  type SceneElement,
  type SceneItem,
} from '@drawsmith/core/svg';
import type { ItemShift } from '@drawsmith/dom/edit';
import {
  groupProps,
  idSafe,
  MarkContext,
  SceneNode,
  ShadowDefs,
  useMarkOf,
} from '@drawsmith/react';
import { memo, type ReactElement, useContext, useId } from 'react';

/** The part of the canvas drawn, in canvas units; null for everything. */
export type DrawnArea = Rect | null;

/**
 * What to draw for the view `view` of a scene whose view box is `all`,
 * when `drawn` is drawn now: `keep` while what is drawn still covers the
 * view with room to spare, null for everything (the view takes in the
 * whole diagram), or the view grown by half a view on every side. The
 * viewer's rules: replaced when the view comes within a quarter of a view
 * of the edge of what is drawn, or has shrunk to a sixteenth of it.
 */
export function planArea(
  drawn: DrawnArea,
  view: Rect,
  all: Rect
): DrawnArea | 'keep' {
  if (!(view.w > 0 && view.h > 0)) return 'keep';
  const margin = Math.max(view.w, view.h) / 2;
  const area = grow(view, margin);
  if (drawn) {
    const covered = contains(grow(drawn, -margin / 2), view);
    const tight = drawn.w * drawn.h <= 16 * area.w * area.h;
    if (covered && tight) return 'keep';
  } else if (contains(grow(view, margin / 2), all)) return 'keep';
  if (contains(area, all)) return drawn ? null : 'keep';
  return area;
}

/** Whether the box from (x0, y0) to (x1, y1) touches `a`. */
export function meets(
  a: Rect,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): boolean {
  return x1 >= a.x && y1 >= a.y && x0 <= a.x + a.w && y0 <= a.y + a.h;
}

/** The elements of `geometry` with anything drawn inside `area`. One pass
 *  over plain boxes, cheap enough to run on every frame of a drag. */
export function inArea(geometry: Geometry, area: Rect): Set<Id> {
  const out = new Set<Id>();
  const box = (r: Rect, extra = 0) =>
    meets(area, r.x, r.y, r.x + r.w, r.y + r.h + extra);
  for (const b of geometry.nodes) if (box(b, b.stem ?? 0)) out.add(b.id);
  for (const b of geometry.groups) if (box(b)) out.add(b.id);
  for (const e of geometry.edges) {
    let x0 = Number.POSITIVE_INFINITY;
    let y0 = Number.POSITIVE_INFINITY;
    let x1 = Number.NEGATIVE_INFINITY;
    let y1 = Number.NEGATIVE_INFINITY;
    for (const p of e.points) {
      if (p.x < x0) x0 = p.x;
      if (p.y < y0) y0 = p.y;
      if (p.x > x1) x1 = p.x;
      if (p.y > y1) y1 = p.y;
    }
    if (
      meets(area, x0, y0, x1, y1) ||
      [e.label, e.fromLabel, e.toLabel].some(l => l && box(l))
    )
      out.add(e.id);
  }
  return out;
}

const Elements = memo(function Elements(props: {
  elements: SceneElement[];
}): ReactElement {
  return (
    <>
      {props.elements.map((el, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: records never reorder
        <SceneNode key={i} el={el} />
      ))}
    </>
  );
});

interface ItemProps {
  part: SceneItem['part'];
  kind: SceneItem['kind'];
  id: Id | undefined;
  opacity: number | undefined;
  /** The name of the item's shadow and the id of the filter that draws
   *  it, as two strings: a record would be new on every build. */
  shadow: string | undefined;
  filter: string | undefined;
  elements: SceneElement[];
  x: number;
  y: number;
}

/** One item, as the viewer draws it, with an optional move. It is given
 *  an item's fields one by one, so one whose fields are the same is not
 *  drawn again, and never its link: an editor does not follow one. */
const Item = memo(function Item(props: ItemProps): ReactElement {
  const { part, kind, id, opacity, shadow, filter, elements, x, y } = props;
  const mark = useMarkOf(useContext(MarkContext), id);
  return (
    <g
      {...groupProps(
        itemAttributes(
          {
            part,
            kind,
            id,
            opacity,
            shadow: shadow === undefined ? undefined : { name: shadow },
          },
          filter
        )
      )}
      data-drawsmith-mark={mark}
      transform={
        x !== 0 || y !== 0 ? `translate(${fmt(x)} ${fmt(y)})` : undefined
      }
    >
      <Elements elements={elements} />
    </g>
  );
});

/** Props of `CanvasItems`. */
export interface CanvasItemsProps {
  scene: Scene;
  /** Ids of the elements to draw; absent: all of them. The background is
   *  always drawn. */
  only?: ReadonlySet<Id> | undefined;
  /** The item to draw in place of each, as `SceneItems` takes it; given
   *  the item as built, before any move. */
  swap?: ((item: SceneItem) => SceneItem) | undefined;
  /** The session's `getItemShift`: how far it moved an item by a
   *  transform. Asked of the session that made the scene and never of a
   *  module, so a second copy of the session's code on a page cannot draw
   *  a moved item where it was. */
  shift: (item: SceneItem) => ItemShift | undefined;
}

/** The items of a large scene, in paint order. */
export function CanvasItems(props: CanvasItemsProps): ReactElement {
  const { scene, only, swap, shift } = props;
  const out: ReactElement[] = [];
  /* Asked for each item as it is written, after its move and swap, so
     every filter an item names is one written here. */
  const shadows = collectShadows(idSafe(`drawsmith${useId()}`));
  scene.items.forEach((item, index) => {
    if (only && item.id !== undefined && !only.has(item.id)) return;
    const s = shift(item);
    const built = s?.base ?? item;
    const shown = swap ? swap(built) : built;
    out.push(
      <Item
        key={
          item.id === undefined
            ? `${item.part}:${index}`
            : `${item.part}:${item.kind}:${item.id}`
        }
        part={shown.part}
        kind={shown.kind}
        id={shown.id}
        opacity={shown.opacity}
        shadow={shown.shadow?.name}
        filter={shadows.of(shown.shadow)}
        elements={shown.elements}
        x={s?.x ?? 0}
        y={s?.y ?? 0}
      />
    );
  });
  return (
    <>
      <ShadowDefs filters={shadows.filters} />
      {out}
    </>
  );
}
