// A press on empty canvas: a click clears the selection, and a drag draws
// a rectangle that selects what lies wholly inside it on release, nodes
// and lines alike; with Alt held as it is let go, everything it touches.
// A press on an element no other gesture took (a locked node) does the
// same, but a click on it selects it, as a click on any element does, so
// it can be unlocked; so does a press on a drawn frame's body, where no
// member is: a click selects the frame, and a drag draws the rectangle,
// so the frame's members can be boxed. Once the frame is selected, a
// press on its body is the move gesture's, which comes first. A region (a
// mind map or a sequence diagram on a free canvas) wholly inside the
// rectangle is selected whole.

import type { Point, Rect } from '@drawsmith/core';
import {
  marqueeSelection,
  type Press,
  pressClick,
  pressDown,
  type SelectionChange,
  withRegions,
} from '../selection';
import type { GestureFactory } from './types';

export const createMarquee: GestureFactory = ctx => {
  let press: Press | null = null;
  let origin: Point = { x: 0, y: 0 };
  let rect: { origin: Point; rect: Rect } | null = null;
  let pending: Point | null = null;
  /** What a click selects when the press was on an element. */
  let click: SelectionChange[] | null = null;

  function update(): void {
    if (!rect || !pending) return;
    const o = rect.origin;
    const p = pending;
    pending = null;
    rect = {
      origin: o,
      rect: {
        x: Math.min(o.x, p.x),
        y: Math.min(o.y, p.y),
        w: Math.abs(p.x - o.x),
        h: Math.abs(p.y - o.y),
      },
    };
    ctx.changed();
  }

  return {
    press(input) {
      if (input.tool !== 'select') return false;
      const t = input.target;
      if (t.kind !== 'empty' && t.kind !== 'element') return false;
      press = { on: 'empty', shift: input.shift };
      click = null;
      const on = t.kind === 'element' ? t.hit.id : t.frame;
      if (on !== undefined) {
        const st = ctx.store.getState();
        const down = pressDown(
          st.doc,
          st.selection,
          st.entered,
          on,
          input.shift
        );
        if (down.press.on === 'element')
          click = [down.change, pressClick(down.press, on)];
      }
      rect = null;
      pending = null;
      origin = input.at;
      return true;
    },
    move(input) {
      if (!rect) rect = { origin, rect: { ...origin, w: 0, h: 0 } };
      pending = input.at;
      ctx.schedule();
    },
    frame: update,
    end(input, moved) {
      if (!press) return;
      const p = press;
      press = null;
      if (!moved || !rect) {
        rect = null;
        pending = null;
        if (click) for (const change of click) ctx.select(change);
        else ctx.select(pressClick(p, undefined));
        click = null;
        return;
      }
      update();
      const r = rect.rect;
      rect = null;
      const st = ctx.store.getState();
      // Alt: what the rectangle touches, frames by their border or title.
      const touching = input.alt;
      const found =
        ctx.hits.index()?.inRect(r, { mode: touching ? 'touch' : 'inside' }) ??
        [];
      const pic = ctx.picture();
      const units = marqueeSelection(
        st.doc,
        found,
        st.entered,
        st.selection,
        p.shift,
        id => !!(pic?.node(id) ?? pic?.group(id)),
        touching
      );
      // A region wholly inside is selected whole, not its members.
      const regions = touching
        ? []
        : (pic?.geometry.regions ?? [])
            .filter(
              b =>
                b.x >= r.x &&
                b.y >= r.y &&
                b.x + b.w <= r.x + r.w &&
                b.y + b.h <= r.y + r.h
            )
            .map(b => b.id);
      const ids = withRegions(st.doc, units, regions);
      ctx.select({ type: 'set', ids });
      ctx.changed();
    },
    cancel() {
      press = null;
      pending = null;
      if (rect) {
        rect = null;
        ctx.changed();
      }
    },
    overlay: () => (rect ? { marquee: rect.rect } : null),
  };
};
