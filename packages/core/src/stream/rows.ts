/* The rows of a box merged as lists, part by part. Rows carry no ids, so a
   row is known by its words and its place among the rows of its part, and
   a part by the rows it shares with another.

   Three lists are read: the base, what the other two began from; ours,
   which keeps what it did; and theirs, whose changes since the base are
   carried onto ours. Items of ours and of theirs are matched to the base
   along the longest run they share in order. A base item theirs dropped is
   dropped from ours. An item theirs added goes after the base item before
   it, past any items of ours that follow that one and are not the base's,
   so what ours added keeps its place among its neighbours and what theirs
   adds lands after it. Everything else of ours stays. Rows are matched by
   their words, and parts by how many rows they share, so a part a person
   took away whole does not shift the others.

   The merge of arriving text reads it with the writing's last text as the
   base, the canvas as ours and the text as theirs: untouched rows follow
   the text, a row a person changed stays, one they deleted stays deleted
   and one they added keeps its place. History reads it to undo a step part
   by part: the base is the rows as the step left them, ours the rows now
   and theirs the rows before the step, so undoing one deleted row puts
   that row back where it was and leaves rows written since. With ours equal to the
   base it gives theirs exactly. */

type Rows = readonly (readonly string[])[];

/** For each item of `a`, the index of the item of `b` it is matched to,
 *  else -1: the matching in order whose items' `weight` adds up to the
 *  most, each match counting one more, so of two that tie the one with
 *  more matches wins. */
function align<T>(
  a: readonly T[],
  b: readonly T[],
  weight: (x: T, y: T) => number
): number[] {
  const n = a.length;
  const m = b.length;
  const out = new Array<number>(n).fill(-1);
  if (n === 0 || m === 0) return out;
  const w = m + 1;
  const best = new Float64Array((n + 1) * w);
  const pair = (i: number, j: number) => {
    const v = weight(a[i] as T, b[j] as T);
    return v < 0 ? -1 : v * (n + m + 1) + 1;
  };
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) {
      const p = pair(i, j);
      best[i * w + j] = Math.max(
        best[(i + 1) * w + j] as number,
        best[i * w + j + 1] as number,
        p < 0 ? -1 : (best[(i + 1) * w + j + 1] as number) + p
      );
    }
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    const here = best[i * w + j] as number;
    const p = pair(i, j);
    if (p >= 0 && here === (best[(i + 1) * w + j + 1] as number) + p) {
      out[i] = j;
      i++;
      j++;
    } else if (here === (best[(i + 1) * w + j] as number)) i++;
    else j++;
  }
  return out;
}

/** Rows match when they are the same words. */
const sameRow = (x: string, y: string): number => (x === y ? 0 : -1);

/** How many rows two parts share in order. */
function shared(x: readonly string[], y: readonly string[]): number {
  return align(x, y, sameRow).filter(j => j >= 0).length;
}

/**
 * `ours` with the changes `theirs` made to `base`, matched by `toOurs` and
 * `toTheirs` (from `align`). `both` gives an item ours and theirs kept,
 * `oursAlone` one theirs dropped and `theirsAlone` one ours dropped, null
 * leaving it out; theirs's own items are taken as they are.
 */
function merge3<T>(
  base: readonly T[],
  ours: readonly T[],
  theirs: readonly T[],
  toOurs: readonly number[],
  toTheirs: readonly number[],
  both: (b: T, o: T, t: T) => T,
  oursAlone: (b: T, o: T) => T | null,
  theirsAlone: (b: T, t: T) => T | null,
  ownFirst: boolean
): T[] {
  /** Which base item each item of ours or theirs is, else -1. */
  const back = (to: readonly number[], length: number) => {
    const out = new Array<number>(length).fill(-1);
    to.forEach((j, i) => {
      if (j >= 0) out[j] = i;
    });
    return out;
  };
  const fromOurs = back(toOurs, ours.length);
  const fromTheirs = back(toTheirs, theirs.length);
  // What theirs adds, by the base item it follows (-1: the start). A base
  // item ours dropped and theirs kept counts as added, as `theirsAlone`
  // gives it.
  const after = new Map<number, T[]>();
  let anchor = -1;
  theirs.forEach((item, k) => {
    const b = fromTheirs[k] as number;
    let added: T | null = item;
    if (b >= 0) {
      added = toOurs[b] === -1 ? theirsAlone(base[b] as T, item) : null;
      // Added items after a base item ours dropped go after the nearest
      // one before it that ours keeps.
      if (toOurs[b] !== -1) anchor = b;
    }
    if (added === null) return;
    const list = after.get(anchor);
    if (list) list.push(added);
    else after.set(anchor, [added]);
  });
  const out: T[] = [];
  const add = (b: number) => {
    const items = after.get(b);
    if (items) out.push(...items);
  };
  let k = 0;
  if (ownFirst)
    while (k < ours.length && fromOurs[k] === -1) out.push(ours[k++] as T);
  add(-1);
  for (; k < ours.length; k++) {
    const b = fromOurs[k] as number;
    const item = ours[k] as T;
    if (b === -1) {
      out.push(item);
      continue;
    }
    const t = toTheirs[b] as number;
    const kept =
      t === -1
        ? oursAlone(base[b] as T, item)
        : both(base[b] as T, item, theirs[t] as T);
    if (kept !== null) out.push(kept);
    // With `ownFirst`, its own items that follow it come before what
    // theirs adds after it.
    if (ownFirst)
      while (k + 1 < ours.length && fromOurs[k + 1] === -1)
        out.push(ours[++k] as T);
    add(b);
  }
  return out;
}

/**
 * One part's rows: `ours` with the changes `theirs` made to `base`. With
 * `ownFirst` (the default), what theirs adds after a row goes after the
 * rows ours added there, as a row the text adds goes at the end of its
 * part. Without, it goes straight after that row, as a row undo puts back
 * goes where it was.
 * @internal
 */
export function mergeRowList(
  base: readonly string[],
  ours: readonly string[],
  theirs: readonly string[],
  ownFirst = true
): string[] {
  return merge3(
    base,
    ours,
    theirs,
    align(base, ours, sameRow),
    align(base, theirs, sameRow),
    (_, o) => o,
    () => null,
    () => null,
    ownFirst
  );
}

/**
 * A box's parts, `ours` with the changes `theirs` made to `base`, each
 * part's rows merged with `mergeRowList`. A part theirs took away keeps
 * only rows ours added to it, and goes when there are none. A part ours
 * took away comes back only with rows theirs added to it. `ownFirst` is
 * as `mergeRowList` reads it, for rows and for parts.
 * @internal
 */
export function mergeRows(
  base: Rows | undefined,
  ours: Rows | undefined,
  theirs: Rows | undefined,
  ownFirst = true
): string[][] {
  const b = base ?? [];
  const o = ours ?? [];
  const t = theirs ?? [];
  const rest = (x: readonly string[]) => (x.length > 0 ? x : null);
  return merge3<readonly string[]>(
    b,
    o,
    t,
    align(b, o, shared),
    align(b, t, shared),
    (bp, op, tp) => mergeRowList(bp, op, tp, ownFirst),
    (bp, op) => rest(mergeRowList(bp, op, [], ownFirst)),
    (bp, tp) => rest(mergeRowList(bp, [], tp, ownFirst)),
    ownFirst
  ).map(p => [...p]);
}
