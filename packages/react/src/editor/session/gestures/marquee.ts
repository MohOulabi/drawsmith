// A press on empty canvas: a click clears the selection, and a drag draws
// a rectangle that selects what lies wholly inside it on release. A press
// on an element no other gesture took (a locked node) does the same, but
// a click on it selects it, as a click on any element does, so it can be
// unlocked.

import type { Point, Rect } from '@drawsmith/core';
import {
  marqueeSelection,
  type Press,
  pressClick,
  pressDown,
  type SelectionChange,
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
      if (t.kind === 'element') {
        const st = ctx.store.getState();
        const down = pressDown(
          st.doc,
          st.selection,
          st.entered,
          t.hit.id,
          input.shift
        );
        if (down.press.on === 'element')
          click = [down.change, pressClick(down.press, t.hit.id)];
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
    end(_input, moved) {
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
