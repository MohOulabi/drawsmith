/* Where ends go along the sides of boxes, as plain sums over places along
   a side: the flat part of a side, where two facing sides line up, ends
   kept apart by what they draw, ends fitted round the ones that hold, and
   the middle of a side shared among the ends that wish it. The router
   places its ends with these among the rest of its work, and the drawers
   that do not run it (ELK's routes, the plain lines) call `shareMiddle`,
   so every drawer puts the same ends at the same places. */

import { face, lat, span } from './geom';
import { place } from './settle';
import type { Box, Point } from './types';

/** A box as the side rules read it: its outline, and whether it is a
 *  frame, whose border is its outline. */
export interface SideItem extends Box {
  outline?: Point[][];
  frame: boolean;
}

/** How strongly an end on a shared side holds to its wish, against an end
 *  spread evenly. */
export const MIDDLE_WEIGHT = 20;

/**
 * How far along from where it would stand each end of a side is placed,
 * so that neighbours keep what they draw apart: half of each one's width
 * across the line (`widths`) and `spacing` between them, never less than
 * `gap`. The extra is taken out of the side's far end, so the plain `gap`
 * between places becomes the wider one between ends. All zero when the
 * side, `room` long, cannot hold it.
 */
export function apartOffsets(
  widths: readonly number[],
  gap: number,
  spacing: number,
  room: number
): number[] {
  let o = 0;
  const off = widths.map((w, k) => {
    if (k > 0) {
      const need = ((widths[k - 1] as number) + w) / 2 + spacing;
      o += Math.max(0, need - gap);
    }
    return o;
  });
  return room - o < widths.length * gap ? widths.map(() => 0) : off;
}

/**
 * The places along a side running from `lo` to `hi` of ends that all wish
 * its middle, in their order, by what each draws across its line
 * (`widths`): kept apart as `apartOffsets` says, at least the router's
 * gap (twice `spacing`, less on a short side), as near the middle as that
 * allows and inside the side.
 */
export function shareMiddle(
  lo: number,
  hi: number,
  widths: readonly number[],
  spacing: number
): number[] {
  const n = widths.length;
  const mid = (lo + hi) / 2;
  const gap = Math.min(2 * spacing, (hi - lo) / (n + 1));
  const off =
    n > 1 ? apartOffsets(widths, gap, spacing, hi - lo) : widths.map(() => 0);
  const top = hi - (off[n - 1] ?? 0);
  const wish = off.map(o => mid - o);
  const at =
    n < 2
      ? wish.map(w => Math.min(top, Math.max(lo, w)))
      : (place(
          wish,
          wish.map(() => lo + gap / 2),
          wish.map(() => top - gap / 2),
          gap,
          true,
          wish.map(() => MIDDLE_WEIGHT)
        ) as number[]);
  return at.map((v, k) => v + (off[k] as number));
}

/** How far the shape reaches along side `s`: the extent of its outline's
 *  corners, or the box's; a port outside it would be in the air beside the
 *  shape. With `flat`, only where the side is straight and on its box (all
 *  of it for a box), or undefined when the outline only touches it at a
 *  point: an end can slide along that part and stay at the same depth. */
export function reach(
  x: SideItem,
  s: number,
  flat: boolean
): [number, number] | undefined {
  if (!x.outline || x.frame) return span(x, s);
  const at = lat(face(x, s, 0), s + 1);
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (const poly of x.outline)
    for (const p of poly)
      if (!flat || Math.abs(lat(p, s + 1) - at) < 0.01) {
        lo = Math.min(lo, lat(p, s));
        hi = Math.max(hi, lat(p, s));
      }
  return hi > lo || !flat ? [lo, hi] : undefined;
}

/** The middle of the stretch where side `s` of `a` and the opposite side
 *  of `b` face each other across a gap, along the flat parts of both;
 *  undefined when they do not, or share less than `room`. */
export function aligned(
  a: SideItem,
  b: SideItem,
  s: number,
  room: number
): number | undefined {
  const gap =
    s === 0
      ? b.x - a.x - a.w
      : s === 2
        ? a.x - b.x - b.w
        : s === 1
          ? b.y - a.y - a.h
          : a.y - b.y - b.h;
  // A side with no flat part (a diamond's corner, a circle) meets the
  // line only at its middle.
  const mid = (x: SideItem, t: number): [number, number] => {
    const [l, h] = reach(x, t, false) as [number, number];
    return [(l + h) / 2, (l + h) / 2];
  };
  const fa = reach(a, s, true) ?? mid(a, s);
  const fb = reach(b, (s + 2) & 3, true) ?? mid(b, (s + 2) & 3);
  const lo = Math.max(fa[0], fb[0]);
  const hi = Math.min(fa[1], fb[1]);
  // Two flat sides must share some room, not just touch at a corner.
  const point = fa[0] === fa[1] || fb[0] === fb[1];
  return gap > 0 && hi - lo >= (point ? 0 : room) ? (lo + hi) / 2 : undefined;
}

/** The part of `line` between `lo` and `hi`, or undefined when there is
 *  none. */
export function within(
  line: [number, number] | undefined,
  lo: number,
  hi: number
): [number, number] | undefined {
  if (!line) return undefined;
  const l = Math.max(lo, line[0]);
  const h = Math.min(hi, line[1]);
  return l <= h + 1e-9 ? [l, Math.max(l, h)] : undefined;
}

/**
 * Places the ends along a side so that every straight edge's end stays on
 * its `line`: first `gap` apart, then, where that leaves no room, at the
 * router's `spacing`, the corners kept half a gap clear either way. Each
 * end goes as near its wish as that allows. Undefined when no end has a
 * line, or neither spacing fits; the edges then bend where they must.
 */
export function straightened(
  wish: number[],
  lines: ([number, number] | undefined)[],
  weight: number[],
  lo: number,
  hi: number,
  gap: number,
  spacing: number
): number[] | undefined {
  if (lines.every(l => !l)) return undefined;
  for (const g of spacing < gap ? [gap, spacing] : [gap]) {
    const a = lo + g / 2;
    const b = hi - g / 2;
    const ls: number[] = [];
    const hs: number[] = [];
    const want: number[] = [];
    let room = true;
    wish.forEach((w, k) => {
      const line = lines[k];
      const part = line ? within(line, a, b) : [a, b];
      if (!part) room = false;
      const [l, h] = part ?? [a, b];
      ls.push(l);
      hs.push(h);
      want.push(Math.min(h, Math.max(l, w)));
    });
    if (!room) continue;
    const v = place(want, ls, hs, g, false, weight);
    if (!v) continue;
    let ok = true;
    for (let k = 0; k < v.length; k++) {
      const x = v[k] as number;
      if (x < (ls[k] as number) - 1e-9 || x > (hs[k] as number) + 1e-9)
        ok = false;
      if (k && x - (v[k - 1] as number) < g - 1e-9) ok = false;
    }
    if (ok) return v;
  }
  return undefined;
}

/**
 * Places the ends along a side that `held` does not fix, `gap` apart from
 * each other and from the held ones, between `lo` and `hi`: in their order
 * where the held ends leave room, spread evenly unless `weight` says an end
 * wants its own spot, else each at the free spot nearest its wish. Gives
 * the index of the held end nearest an end that finds no room, to let go,
 * never a `fixed` one; -1 when only fixed ends hold and there is no room.
 */
export function fitAround(
  wish: number[],
  held: (number | undefined)[],
  lo: number,
  hi: number,
  gap: number,
  weight: number[],
  fixed: readonly boolean[] = []
): number[] | number {
  const n = wish.length;
  const at = held.map((h, k) => h ?? (wish[k] as number));
  const taken = held.filter((h): h is number => h !== undefined);
  // The held end that may let go nearest `v`; -1 when every held end is
  // fixed and none can.
  const nearest = (v: number): number => {
    let best = -1;
    held.forEach((h, k) => {
      if (h === undefined || fixed[k]) return;
      const b = best < 0 ? undefined : (held[best] as number);
      if (b === undefined || Math.abs(h - v) < Math.abs(b - v)) best = k;
    });
    return best;
  };
  for (let k = 0; k < n; ) {
    if (held[k] !== undefined) {
      k++;
      continue;
    }
    let j = k;
    while (j < n && held[j] === undefined) j++;
    let a = lo;
    let b = hi;
    held.forEach((h, i) => {
      if (h === undefined) return;
      if (i < k) a = Math.max(a, h + gap);
      else b = Math.min(b, h - gap);
    });
    const m = j - k;
    if (b - a >= (m - 1) * gap - 1e-9) {
      const want = wish
        .slice(k, j)
        .map((w, i) =>
          (weight[k + i] as number) > 1 ? w : a + ((i + 1) * (b - a)) / (m + 1)
        );
      const part = place(
        want,
        want.map(() => a),
        want.map(() => b),
        gap,
        true,
        weight.slice(k, j)
      ) as number[];
      part.forEach((v, i) => {
        at[k + i] = v;
        taken.push(v);
      });
    } else
      for (let i = k; i < j; i++) {
        const w = Math.min(hi, Math.max(lo, wish[i] as number));
        let best: number | undefined;
        for (const c of [w, ...taken.flatMap(t => [t - gap, t + gap])]) {
          if (c < lo - 1e-9 || c > hi + 1e-9) continue;
          if (taken.some(t => Math.abs(t - c) < gap - 1e-9)) continue;
          if (best === undefined || Math.abs(c - w) < Math.abs(best - w))
            best = c;
        }
        if (best === undefined) return nearest(w);
        at[i] = best;
        taken.push(best);
      }
    k = j;
  }
  return at;
}
