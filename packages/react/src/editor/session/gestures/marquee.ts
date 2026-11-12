// A press on empty canvas: a click clears the selection, and a drag draws
// a rectangle that selects what lies wholly inside it on release.

import type { Point, Rect } from '@drawsmith/core';
import { marqueeSelection, type Press, pressClick } from '../selection';
import type { GestureFactory } from './types';

export const createMarquee: GestureFactory = ctx => {
  let press: Press | null = null;
  let origin: Point = { x: 0, y: 0 };
  let rect: { origin: Point; rect: Rect } | null = null;
  let pending: Point | null = null;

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
    end(_input, moved) {
      if (!press) return;
      const p = press;
      press = null;
      if (!moved || !rect) {
        rect = null;
        pending = null;
        ctx.select(pressClick(p, undefined));
        return;
      }
      update();
      const r = rect.rect;
      rect = null;
      const st = ctx.store.getState();
      const found = ctx.index()?.inRect(r, { mode: 'inside' }) ?? [];
      const pic = ctx.picture();
      const ids = marqueeSelection(
        st.doc,
        found,
        st.entered,
        st.selection,
        p.shift,
        id => !!(pic?.node(id) ?? pic?.group(id))
      );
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
