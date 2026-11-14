/* A part of the host's that floats by something drawn on the canvas: a bar
   of actions above the selection, a card beside the element under the
   pointer. It is placed by moving its element's transform outside React
   whenever the view, the drawing or the selection changes, so panning,
   zooming and dragging cost no render; React hears only when the side it
   sits on changes, or it shows or hides. */

import type { Geometry, Id, Rect } from '@drawsmith/core';
import { useLayoutEffect, useMemo, useState } from 'react';
import { DURATION, EASE } from '../canvas/glide';
import type { EditorSession, Outline, Overlay } from '../editor/session';
import { type AnchorSide, type ClientRect, placeBeside } from './anchor-place';
import { useEditorSession } from './use-editor';

export type { AnchorSide } from './anchor-place';

/** What `useAnchor` takes. */
export interface AnchorOptions {
  /** What the part sits by: the selection (the box round every selected
   *  element that is drawn), one element by id (a node, a frame, a line,
   *  or a group by what it holds), or nothing, which hides it. */
  by: 'selection' | { readonly id: Id } | null;
  /** The side it sits on when there is room. With no room there it takes
   *  the opposite side; with room on neither (a box larger than the view)
   *  it stays on this side, inside the canvas. Default `top`. */
  side?: AnchorSide;
  /** Screen pixels between the box and the part: enough to clear what the
   *  editor draws round the box (handles and connection points reach about
   *  28 px out) when the part should not cover them. Default 8. */
  gap?: number;
  /** Screen pixels the part keeps from the canvas's edges. Default 8. */
  inset?: number;
  /** Hides the part while a press moves something (a drag, a resize, a
   *  bend, a new line, the selection rectangle), a text field is open or a
   *  node is being placed, and shows it again when that ends. Default
   *  false. */
  hideWhileEditing?: boolean;
}

/** What `useAnchor` returns. */
export interface AnchorValue {
  /** Give it to the floating element as its `ref`. The element is set to
   *  `position: absolute` at its offset parent's top-left corner and moved
   *  by `transform`; it is hidden with `visibility` while there is nothing
   *  in view to sit by. */
  ref: (element: HTMLElement | null) => void;
  /** The side it sits on now, or null while it is hidden. */
  side: AnchorSide | null;
}

/** Nodes, frames and lines of a geometry by id, made once for each. */
const INDEXES = new WeakMap<Geometry, Map<Id, Rect>>();

function boundsOf(points: readonly { x: number; y: number }[]): Rect | null {
  if (points.length === 0) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of points) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function indexOf(geometry: Geometry): Map<Id, Rect> {
  let index = INDEXES.get(geometry);
  if (!index) {
    index = new Map();
    for (const e of geometry.edges) {
      const b = boundsOf(e.points);
      if (b) index.set(e.id, b);
    }
    for (const b of geometry.groups) index.set(b.id, b);
    for (const b of geometry.nodes) index.set(b.id, b);
    INDEXES.set(geometry, index);
  }
  return index;
}

function outlineBox(o: Outline): Rect | null {
  return o.kind === 'edge' ? boundsOf(o.points) : o.box;
}

function union(boxes: readonly Rect[]): Rect | null {
  if (boxes.length === 0) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const b of boxes) {
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The box the part sits by, in canvas units, as drawn now. */
function boxOf(
  session: EditorSession,
  overlay: Overlay,
  by: AnchorOptions['by']
): Rect | null {
  if (by === null) return null;
  if (by === 'selection')
    return union(
      overlay.selection.flatMap(o => {
        const b = outlineBox(o);
        return b ? [b] : [];
      })
    );
  // What the overlay outlines is drawn as it is now, a group with no
  // frame included; anything else is read from the geometry.
  for (const o of [...overlay.selection, overlay.hover, overlay.focus])
    if (o && o.id === by.id) return outlineBox(o);
  const g = session.getGeometry();
  return g ? (indexOf(g).get(by.id) ?? null) : null;
}

function overlaps(a: Rect, b: Rect): boolean {
  return (
    a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h
  );
}

function reducedMotion(el: Element): boolean {
  return (
    el.ownerDocument.defaultView?.matchMedia?.(
      '(prefers-reduced-motion: reduce)'
    ).matches ?? true
  );
}

/**
 * Places a floating element of the host's by the selection or by one
 * element on the canvas under this `EditorRoot`, and keeps it there as the
 * view pans and zooms and the drawing moves (a drag, a resize, a layout,
 * a tidy's glide, which it glides with), inside the canvas, flipping to the
 * other side when there is no room. The element is moved outside React,
 * so following the view renders nothing; the hook's value changes only
 * when the side changes or the part shows or hides. It is hidden while
 * what it sits by is not drawn or wholly out of view, and, with
 * `hideWhileEditing`, while something is being dragged or typed. Several
 * canvases each place their own parts: the anchor follows the canvas the
 * hooks see.
 */
export function useAnchor(options: AnchorOptions): AnchorValue {
  const session = useEditorSession();
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [side, setSide] = useState<AnchorSide | null>(null);
  const { by } = options;
  const target =
    by === null ? '' : by === 'selection' ? 'selection' : `id:${by.id}`;
  const want = options.side ?? 'top';
  const gap = options.gap ?? 8;
  const inset = options.inset ?? 8;
  const hideWhileEditing = options.hideWhileEditing ?? false;

  useLayoutEffect(() => {
    if (!element) return;
    const style = element.style;
    style.position = 'absolute';
    style.left = '0';
    style.top = '0';
    let shown: AnchorSide | null = null;
    const show = (next: AnchorSide | null) => {
      if (next === null) style.visibility = 'hidden';
      else style.visibility = '';
      if (next !== shown) {
        shown = next;
        setSide(next);
      }
    };
    if (!session || target === '') {
      show(null);
      return;
    }
    const anchor: AnchorOptions['by'] =
      target === 'selection' ? 'selection' : { id: target.slice('id:'.length) };
    const vp = session.viewport;
    let glideSeen = session.getGlide()?.id ?? 0;
    let last: { x: number; y: number } | null = null;

    const place = () => {
      const overlay = session.getOverlay();
      if (
        hideWhileEditing &&
        (overlay.dragging || overlay.field !== null || overlay.ghost !== null)
      ) {
        last = null;
        return show(null);
      }
      const box = boxOf(session, overlay, anchor);
      const visible = vp.visibleRect();
      if (!box || !overlaps(box, visible)) {
        last = null;
        return show(null);
      }
      const b0 = vp.toClient(box.x, box.y);
      const b1 = vp.toClient(box.x + box.w, box.y + box.h);
      const c0 = vp.toClient(visible.x, visible.y);
      const c1 = vp.toClient(visible.x + visible.w, visible.y + visible.h);
      const clientBox: ClientRect = {
        x: b0.x,
        y: b0.y,
        w: b1.x - b0.x,
        h: b1.y - b0.y,
      };
      const canvas: ClientRect = {
        x: c0.x,
        y: c0.y,
        w: c1.x - c0.x,
        h: c1.y - c0.y,
      };
      const rtl =
        (want === 'start' || want === 'end') &&
        getComputedStyle(element).direction === 'rtl';
      const placed = placeBeside(
        clientBox,
        { w: element.offsetWidth, h: element.offsetHeight },
        canvas,
        want,
        { gap, inset, rtl }
      );
      // Client pixels to the offset parent's own, where `left: 0` is.
      const parent = element.offsetParent;
      let ox = 0;
      let oy = 0;
      if (parent instanceof HTMLElement) {
        const r = parent.getBoundingClientRect();
        ox = r.left + (parent.clientLeft || 0) - (parent.scrollLeft || 0);
        oy = r.top + (parent.clientTop || 0) - (parent.scrollTop || 0);
      }
      const x = placed.x - ox;
      const y = placed.y - oy;
      style.transform = `translate(${x}px, ${y}px)`;
      // A tidy or a layout glides what it moved; the part glides with it
      // from where it was, with the canvas's own timing.
      const glide = session.getGlide();
      if (glide && glide.id !== glideSeen) {
        glideSeen = glide.id;
        if (
          last &&
          (last.x !== x || last.y !== y) &&
          typeof element.animate === 'function' &&
          !reducedMotion(element)
        )
          element.animate(
            [
              { translate: `${last.x - x}px ${last.y - y}px` },
              { translate: '0px 0px' },
            ],
            { duration: DURATION, easing: EASE }
          );
      }
      last = { x, y };
      show(placed.side);
    };

    place();
    const offSession = session.subscribe(place);
    const offView = vp.subscribe(place);
    const win = element.ownerDocument.defaultView;
    win?.addEventListener('resize', place);
    // The part's own size changes its place (a wider bar, new words).
    const watch =
      typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
    watch?.observe(element);
    return () => {
      offSession();
      offView();
      win?.removeEventListener('resize', place);
      watch?.disconnect();
    };
  }, [element, session, target, want, gap, inset, hideWhileEditing]);

  return useMemo(() => ({ ref: setElement, side }), [side]);
}
