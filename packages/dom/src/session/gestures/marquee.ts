// A press on empty canvas: a click clears the selection, and a drag draws
// a rectangle that selects on release by `feel.marquee.rule`: by default
// the nodes it touches and the lines and frames wholly inside it, or
// everything wholly inside it (`inside`), or everything it touches
// (`touch`). Alt held as it is let go turns `touch` into `inside` and
// either of the others into `touch`.
// A press on an element no other gesture took (a locked node) does the
// same, but a click on it selects it, as a click on any element does, so
// it can be unlocked; so does a press on a drawn frame's body, where no
// member is: a click selects the frame, and a drag draws the rectangle,
// so the frame's members can be boxed. Once the frame is selected, a
// press on its body is the move gesture's, which comes first. A region (a
// mind map or a sequence diagram on a free canvas) wholly inside the
// rectangle is selected whole, unless the rectangle takes all it touches.
// While the rectangle is drawn, what letting go would select is outlined
// in place of the selection.

import type { Id, Point, Rect } from '@drawsmith/core';
import type { ElementRef } from '@drawsmith/core/diagram-index';
import type { MarqueeRule } from '../feel';
import {
  marqueeSelection,
  type Press,
  pressClick,
  pressDown,
  type SelectionChange,
  withRegions,
} from '../selection';
import type { GestureContext, GestureFactory } from './types';

/** The rule a rectangle let go now selects by: the host's, turned the
 *  other way by Alt. */
function ruleOf(rule: MarqueeRule, alt: boolean): MarqueeRule {
  if (!alt) return rule;
  return rule === 'touch' ? 'inside' : 'touch';
}

/** What the rectangle `r` finds by `rule`, in paint order. */
function foundIn(
  ctx: GestureContext,
  r: Rect,
  rule: MarqueeRule
): ElementRef[] {
  const index = ctx.hits.index();
  if (!index) return [];
  if (rule !== 'touch-nodes') return index.inRect(r, { mode: rule });
  const inside = index.inRect(r, { mode: 'inside' });
  const whole = new Set(inside.map(f => f.id));
  const out = index
    .inRect(r, { mode: 'touch' })
    .filter(f => f.kind === 'node' || whole.has(f.id));
  // Anything wholly inside, in case touch passed over it.
  const kept = new Set(out.map(f => f.id));
  for (const f of inside) if (!kept.has(f.id)) out.push(f);
  return out;
}

/** Whether two lists hold the same ids in the same order. */
function sameIds(a: readonly Id[], b: readonly Id[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

/** What a rectangle let go at `r` selects. */
function selectedBy(
  ctx: GestureContext,
  r: Rect,
  alt: boolean,
  shift: boolean
): Id[] {
  const st = ctx.store.getState();
  const rule = ruleOf(ctx.feel().marquee.rule, alt);
  const touching = rule === 'touch';
  const pic = ctx.picture();
  const units = marqueeSelection(
    st.doc,
    foundIn(ctx, r, rule),
    st.entered,
    st.selection,
    shift,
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
  return withRegions(st.doc, units, regions);
}

export const createMarquee: GestureFactory = ctx => {
  let press: Press | null = null;
  let origin: Point = { x: 0, y: 0 };
  let rect: { origin: Point; rect: Rect } | null = null;
  let pending: Point | null = null;
  /** Alt as the pointer last moved. */
  let alt = false;
  /** What letting go now would select, outlined while it is drawn. */
  let selecting: readonly Id[] | null = null;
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
    if (press) {
      const next = selectedBy(ctx, rect.rect, alt, press.shift);
      // The same list kept while it says the same, so the outlines are
      // not drawn again.
      if (!selecting || !sameIds(selecting, next)) selecting = next;
    }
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
      selecting = null;
      alt = input.alt;
      origin = input.at;
      return true;
    },
    move(input) {
      if (!rect) rect = { origin, rect: { ...origin, w: 0, h: 0 } };
      pending = input.at;
      alt = input.alt;
      ctx.schedule();
    },
    frame: update,
    end(input, moved) {
      if (!press) return;
      const p = press;
      press = null;
      selecting = null;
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
      ctx.select({ type: 'set', ids: selectedBy(ctx, r, input.alt, p.shift) });
      ctx.changed();
    },
    cancel() {
      press = null;
      pending = null;
      selecting = null;
      if (rect) {
        rect = null;
        ctx.changed();
      }
    },
    overlay: () =>
      rect
        ? selecting
          ? { marquee: rect.rect, selecting }
          : { marquee: rect.rect }
        : null,
  };
};
