// A region on a free canvas (a mind map or a sequence diagram, a group
// whose rule places its members) shows in the overlay only: a hairline
// round its box while the pointer is over it or something in it is
// selected, and a chip above its top leading corner, outside the box,
// saying what it is. The chip is the region's own handle: a press on it
// selects the region and a drag moves it by its origin (the move gesture
// does both, as for any element), and a double click names it (the text
// gesture). For a finger the chip is hit 44 pixels across; far out it is a
// grip without words. Nothing of this is drawn in a picture of the
// diagram, and nothing at all while the session's `regions` overlay is
// off.

import type { Id, Point, Rect } from '@drawsmith/core';
import { regionOf } from '@drawsmith/core/document';
import { lookup } from '@drawsmith/core/edit';
import { regionWords } from '../../labels';
import {
  REGION_CHIP,
  REGION_MARGIN,
  REGION_WORDS_ZOOM,
  type RegionMark,
  regionChip,
} from '../overlay';
import type { Picture } from '../picture';
import type { GestureContext, GestureFactory, Target } from './types';

/** The press target a region's chip is: the region's group, by its title,
 *  as a frame's title is pressed. */
function chipTarget(id: Id): Target {
  return { kind: 'element', hit: { kind: 'group', id, part: 'frame-title' } };
}

/** Whether `p` lies in `r`. */
function inside(p: Point, r: Rect): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

/** Whether the page round `element` reads right to left. The element's
 *  parent is asked: a canvas sets its own text left to right, as every
 *  drawing does, whatever the page round it reads. */
function rightToLeft(element: Element): boolean {
  const view = element.ownerDocument.defaultView;
  const page = element.parentElement ?? element;
  return view?.getComputedStyle(page).direction === 'rtl';
}

export const createRegionChip: GestureFactory = (ctx: GestureContext) => {
  /** The region under the pointer, or whose chip it is on. */
  let hovered: Id | null = null;
  /** The marks last handed out, for hit-testing their chips. */
  let marks: readonly RegionMark[] = [];

  /** The regions to show now: under the pointer, holding the selection,
   *  or selected, each once, in the order the picture holds them. */
  function shown(p: Picture): Id[] {
    if (!ctx.shows('regions')) return [];
    const st = ctx.store.getState();
    const want = new Set<Id>();
    if (hovered !== null) want.add(hovered);
    for (const id of st.selection) {
      if (p.region(id)) want.add(id);
      const around = regionOf(st.doc, id);
      if (around?.layout && p.region(around.id)) want.add(around.id);
    }
    return (p.geometry.regions ?? []).map(r => r.id).filter(id => want.has(id));
  }

  /** The chip's width on screen for `words`, or a grip's. */
  function width(words: string | null): number {
    const m = ctx.measurer();
    if (words === null || !m) return REGION_CHIP.h;
    const w = m.measure(words, { size: REGION_CHIP.font, weight: 600 });
    return Math.ceil(w + 2 * REGION_CHIP.pad);
  }

  function marksNow(): readonly RegionMark[] {
    const p = ctx.picture();
    if (!p) return [];
    const st = ctx.store.getState();
    const ids = shown(p);
    // Nothing shown asks no style of the page, which would flush it.
    if (ids.length === 0) return [];
    const zoom = ctx.view.zoom();
    const rtl = rightToLeft(ctx.element);
    const out: RegionMark[] = [];
    for (const id of ids) {
      const r = p.region(id);
      const found = lookup(st.doc, id);
      if (!r || found?.kind !== 'group') continue;
      const m = REGION_MARGIN / zoom;
      const box = { x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m };
      const words =
        zoom >= REGION_WORDS_ZOOM ? regionWords(found.el, ctx.labels()) : null;
      out.push({
        id,
        box,
        chip: regionChip(box, width(words), zoom, rtl),
        words,
        rtl,
        selected: st.selection.includes(id),
        hovered: id === hovered,
      });
    }
    return out;
  }

  /** The chip under `at`, at a finger's reach when the last press was
   *  one. */
  function chipAt(at: Point): Id | null {
    const zoom = ctx.view.zoom();
    const touch = ctx.pointerType() === 'touch';
    for (const m of marks) {
      let c = m.chip;
      if (touch) {
        const reach = ctx.feel().touch.hit / zoom;
        const cx = c.x + c.w / 2;
        const cy = c.y + c.h / 2;
        const w = Math.max(c.w, reach);
        const h = Math.max(c.h, reach);
        c = { x: cx - w / 2, y: cy - h / 2, w, h };
      }
      if (inside(at, c)) return m.id;
    }
    return null;
  }

  return {
    hit(at) {
      const id = chipAt(at);
      return id === null ? null : chipTarget(id);
    },
    hover(at) {
      const p = ctx.picture();
      const next =
        at === null || !p ? null : (chipAt(at) ?? p.regionUnder(at) ?? null);
      if (next === hovered) return;
      hovered = next;
      ctx.changed();
    },
    cursor(t) {
      if (t?.kind !== 'element' || t.hit.part !== 'frame-title') return null;
      return marks.some(m => m.id === t.hit.id)
        ? ctx.feel().cursors.grab
        : null;
    },
    overlay() {
      marks = marksNow();
      return marks.length > 0 ? { regions: marks } : null;
    },
    shown() {
      const p = ctx.picture();
      if (hovered !== null && !p?.region(hovered)) hovered = null;
    },
  };
};
