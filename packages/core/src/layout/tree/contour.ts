/* Subtrees packed side by side as closely as their outlines allow.

   Each subtree is summed up by its contour: for every row from its own
   down, how far it reaches to the left and to the right of its attach
   point (the middle of its root, where the line from its parent arrives).
   Siblings are packed against those contours, not against their bounding
   boxes, so a small subtree tucks in under a wide neighbour's narrow top.

   The packing is the idea of Reingold and Tilford as Walker and then
   Buchheim, Jünger and Leipert refined it, with two departures. A sibling
   is placed by sweeping from the left (each as far left as the contour of
   those before it allows), and again from the right, and the two are
   averaged. Both sweeps are free of overlaps, the constraints between
   subtrees are linear, so their average is free of overlaps too, and it
   centres small subtrees between large ones the way Walker's spreading of
   shifts does, and is the mirror image of itself for a mirrored tree. And
   contours are arrays, one entry a row, kept deepest row first so that a
   parent adds its own row at the end: a parent reuses its tallest child's
   arrays and merges the others into them, so the work a parent does is
   the height of its other children, which adds up to the number of nodes
   over the whole tree. A sweep compares a sibling only over the rows it
   shares with those before it, and finds whose contour it is up against
   with a stack, so it is linear too.

   Only addition, subtraction, multiplication and division are used. */

/** How far a subtree reaches to the left (`l`, negative) and the right
 *  (`r`) of its attach point, row by row, deepest row first, each entry
 *  plus `base`. */
export interface Contour {
  l: number[];
  r: number[];
  base: number;
}

/** The room across kept between two packed subtrees on their row `t`
 *  below the top of the pack (0 for the row they start on). */
export type Gap = (t: number) => number;

/** A contour of one row. */
export function single(l: number, r: number): Contour {
  return { l: [l], r: [r], base: 0 };
}

function at(a: number[], t: number): number {
  return a[a.length - 1 - t] as number;
}

/**
 * Places `cs` side by side in their order, each as close to the ones
 * already placed as `gap` allows, sweeping from the left (`sign` 1) or the
 * right (-1) in `order`. A unit with a `fixed` place stays there; a unit
 * with a `floor` goes no further towards the start of the sweep than it.
 * Places are attach points and are written into `pos`.
 */
export function sweep(
  cs: Contour[],
  gap: Gap,
  order: number[],
  sign: 1 | -1,
  pos: number[],
  fixed?: (i: number) => boolean,
  floor?: (number | undefined)[]
): void {
  /* Units whose contour faces the next one, from the row the pack starts
     on downwards: the top entry covers the rows down to its height, the
     next from there to its own, and so on. */
  const stack: number[] = [];
  const face = (i: number, t: number, front: boolean): number => {
    const c = cs[i] as Contour;
    const v = at(front === sign > 0 ? c.r : c.l, t) + c.base;
    return sign * v;
  };
  for (const i of order) {
    const c = cs[i] as Contour;
    const h = c.l.length;
    let q: number;
    if (fixed?.(i)) q = sign * (pos[i] as number);
    else {
      let need = Number.NEGATIVE_INFINITY;
      let t = 0;
      for (let s = stack.length - 1; s >= 0 && t < h; s--) {
        const e = stack[s] as number;
        const he = (cs[e] as Contour).l.length;
        const end = Math.min(he, h);
        const pe = sign * (pos[e] as number);
        for (; t < end; t++) {
          const v = pe + face(e, t, true) - face(i, t, false) + gap(t);
          if (v > need) need = v;
        }
      }
      const f = floor?.[i];
      if (need === Number.NEGATIVE_INFINITY) need = f ?? 0;
      else if (f !== undefined && f > need) need = f;
      q = need;
    }
    pos[i] = sign * q;
    while (stack.length > 0) {
      const top = stack[stack.length - 1] as number;
      if ((cs[top] as Contour).l.length > h) break;
      stack.pop();
    }
    stack.push(i);
  }
}

/** Places `cs` freshly: the average of a sweep from each side, with the
 *  middle of the first and last attach points at 0. */
export function packFresh(cs: Contour[], gap: Gap): number[] {
  const k = cs.length;
  const left: number[] = new Array(k).fill(0);
  const right: number[] = new Array(k).fill(0);
  const order = cs.map((_, i) => i);
  sweep(cs, gap, order, 1, left);
  sweep(cs, gap, order.reverse(), -1, right);
  const ml = ((left[0] as number) + (left[k - 1] as number)) / 2;
  const mr = ((right[0] as number) + (right[k - 1] as number)) / 2;
  return left.map((v, i) => (v - ml + (right[i] as number) - mr) / 2);
}

/**
 * Places `cs` keeping what was drawn: a unit with a `want` keeps it unless
 * the ones before it push it on; a new unit goes just after the one before
 * it, and new units before the first drawn one go just before it. With no
 * unit drawn, places them freshly.
 */
export function packKept(
  cs: Contour[],
  gap: Gap,
  want: (number | undefined)[]
): number[] {
  const k = cs.length;
  let first = 0;
  while (first < k && want[first] === undefined) first++;
  if (first === k) return packFresh(cs, gap);
  const pos: number[] = new Array(k).fill(0);
  const order: number[] = [];
  for (let i = first; i < k; i++) order.push(i);
  sweep(cs, gap, order, 1, pos, undefined, want);
  if (first > 0) {
    const back: number[] = [];
    for (let i = k - 1; i >= 0; i--) back.push(i);
    sweep(cs, gap, back, -1, pos, i => i >= first);
  }
  return pos;
}

/**
 * The contour of a parent whose own row reaches from `l` to `r` and whose
 * units `cs` hang below it at `pos`. The tallest unit's arrays are taken
 * over, so `cs` must not be used afterwards.
 */
export function merge(
  cs: Contour[],
  pos: number[],
  l: number,
  r: number
): Contour {
  if (cs.length === 0) return single(l, r);
  let tall = 0;
  for (let i = 1; i < cs.length; i++)
    if ((cs[i] as Contour).l.length > (cs[tall] as Contour).l.length) tall = i;
  const t0 = cs[tall] as Contour;
  const out: Contour = {
    l: t0.l,
    r: t0.r,
    base: t0.base + (pos[tall] as number),
  };
  const n = out.l.length;
  for (let i = 0; i < cs.length; i++) {
    if (i === tall) continue;
    const c = cs[i] as Contour;
    const shift = c.base + (pos[i] as number) - out.base;
    const h = c.l.length;
    for (let t = 0; t < h; t++) {
      const j = n - 1 - t;
      const lv = (c.l[h - 1 - t] as number) + shift;
      const rv = (c.r[h - 1 - t] as number) + shift;
      if (lv < (out.l[j] as number)) out.l[j] = lv;
      if (rv > (out.r[j] as number)) out.r[j] = rv;
    }
  }
  out.l.push(l - out.base);
  out.r.push(r - out.base);
  return out;
}

/** Makes `c` one rectangle from `l` to `r` over `rows` rows (at least its
 *  own), as a frame round the subtree is. */
export function fill(c: Contour, l: number, r: number, rows: number): void {
  const n = Math.max(rows, c.l.length);
  c.l = new Array(n).fill(l - c.base);
  c.r = new Array(n).fill(r - c.base);
}

/** The furthest `c` reaches to the left and the right on any row. */
export function reach(c: Contour): [number, number] {
  let l = Number.POSITIVE_INFINITY;
  let r = Number.NEGATIVE_INFINITY;
  for (const v of c.l) if (v < l) l = v;
  for (const v of c.r) if (v > r) r = v;
  return [l + c.base, r + c.base];
}
