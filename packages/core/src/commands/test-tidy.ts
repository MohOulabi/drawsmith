/* Pictures to tidy, ways to disturb them, and the checks Tidy up must
   pass, for the property tests and the long run in scripts/tidy. Nothing
   in an entry imports this. Every case comes from a seed, so a failure can
   be replayed from the seed it names. */

import { readFixture } from '../arrange/test-fixtures';
import type { Rect } from '../geometry/types';
import { fitFrame, straighten, TIDY_GAP, type TidyBox } from './straighten';

/** A seeded source of numbers in [0, 1). */
export function random(seed: number): () => number {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** A diagram as Tidy up sees it, with a name to report it by. */
export interface Picture {
  name: string;
  boxes: TidyBox[];
}

/** The frames' boxes fitted round their members, innermost first, as the
 *  editor draws frames without bounds of their own. */
export function refit(boxes: TidyBox[]): void {
  const kids = boxes.map(() => [] as number[]);
  boxes.forEach((b, i) => {
    if (b.parent >= 0) (kids[b.parent] as number[]).push(i);
  });
  const depth = (i: number) => {
    let d = 0;
    for (
      let p = (boxes[i] as TidyBox).parent;
      p >= 0 && d < boxes.length;
      p = (boxes[p] as TidyBox).parent
    )
      d++;
    return d;
  };
  const order = boxes
    .map((_, i) => i)
    .filter(
      i => (boxes[i] as TidyBox).frame && (kids[i] as number[]).length > 0
    )
    .sort((p, q) => depth(q) - depth(p) || p - q);
  for (const f of order) {
    const b = boxes[f] as TidyBox;
    b.at = fitFrame(
      b.frame as NonNullable<TidyBox['frame']>,
      (kids[f] as number[]).map(k => (boxes[k] as TidyBox).at)
    );
  }
}

/** Frames holding something fixed are fixed: moving them would move it. */
export function fixFrames(boxes: TidyBox[]): void {
  for (const b of boxes) if (b.frame) b.fixed = false;
  boxes.forEach(b => {
    if (!b.fixed || b.frame) return;
    for (let p = b.parent, d = 0; p >= 0 && d < boxes.length; d++) {
      const f = boxes[p] as TidyBox;
      f.fixed = true;
      p = f.parent;
    }
  });
}

/** A laid-out corpus diagram from the keeper's fixtures, in whole units
 *  as the editor writes positions, with its frames fitted. */
export function fixturePicture(name: string): Picture {
  const f = readFixture(name);
  const index = new Map<string, number>();
  const boxes: TidyBox[] = [];
  for (const g of f.frames) {
    index.set(g.id, boxes.length);
    boxes.push({
      id: g.id,
      parent: -1,
      at: { x: 0, y: 0, w: 0, h: 0 },
      frame: { pad: g.pad ?? [16, 16, 16, 16], minW: g.minW ?? 32 },
    });
  }
  for (const b of f.boxes) {
    index.set(b.id, boxes.length);
    boxes.push({
      id: b.id,
      parent: -1,
      at: { x: Math.round(b.x ?? 0), y: Math.round(b.y ?? 0), w: b.w, h: b.h },
    });
  }
  for (const g of f.frames)
    if (g.frame)
      (boxes[index.get(g.id) as number] as TidyBox).parent =
        index.get(g.frame) ?? -1;
  for (const b of f.boxes)
    if (b.frame)
      (boxes[index.get(b.id) as number] as TidyBox).parent =
        index.get(b.frame) ?? -1;
  refit(boxes);
  return { name, boxes };
}

/** A made-up diagram: frames nested up to three deep, each holding a few
 *  nodes laid out loosely in rows, frames side by side at each level. */
export function generatedPicture(seed: number): Picture {
  const rnd = random(seed * 7919 + 13);
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a));
  const boxes: TidyBox[] = [];
  let count = 0;
  // Lays out the content of one frame (or the top) from (x, y); returns
  // the box it took.
  const fill = (parent: number, x: number, y: number, deep: number): Rect => {
    const cols = int(1, 4);
    const items = int(2, 7);
    let cx = x;
    let cy = y;
    let rowH = 0;
    let right = x;
    for (let i = 0; i < items; i++) {
      if (i > 0 && i % cols === 0) {
        cx = x;
        cy += rowH + int(30, 70);
        rowH = 0;
      }
      let r: Rect;
      if (deep > 0 && rnd() < 0.3) {
        const at = boxes.length;
        const title = rnd() < 0.7;
        boxes.push({
          id: `f${count++}`,
          parent,
          at: { x: 0, y: 0, w: 0, h: 0 },
          frame: {
            pad: [title ? 47 : 16, 16, 16, 16],
            minW: title ? int(60, 160) : 32,
          },
        });
        const inner = fill(at, cx + 16, cy + 47, deep - 1);
        r = {
          x: inner.x - 16,
          y: inner.y - 47,
          w: inner.w + 32,
          h: inner.h + 63,
        };
      } else {
        r = {
          x: cx,
          y: cy + int(-4, 5),
          w: int(8, 18) * 10,
          h: int(4, 9) * 10,
        };
        boxes.push({ id: `n${count++}`, parent, at: r });
      }
      rowH = Math.max(rowH, r.h);
      cx = r.x + r.w + int(30, 90);
      right = Math.max(right, r.x + r.w);
    }
    return { x, y, w: right - x, h: cy + rowH - y };
  };
  fill(-1, 0, 0, int(1, 4));
  refit(boxes);
  return { name: `generated ${seed}`, boxes };
}

/** What a disturbance did. */
export interface Disturbed {
  boxes: TidyBox[];
  /** Ids of the boxes it moved, resized, added or put in another frame. */
  touched: Set<string>;
  /** What it did, for a failure to report. */
  steps: string[];
}

export const DISTURBANCES = [
  'nudge',
  'shove',
  'out',
  'into',
  'drop-on',
  'resize',
  'add',
  'remove',
  'lock',
] as const;
export type Disturbance = (typeof DISTURBANCES)[number];

function members(boxes: readonly TidyBox[], f: number): number[] {
  const out: number[] = [];
  boxes.forEach((b, i) => {
    if (b.parent === f) out.push(i);
  });
  return out;
}

/**
 * A copy of `picture` changed as a person might change it: nodes nudged a
 * little (inside the tolerance) or shoved a lot, dragged out of their
 * frame to open canvas or into another frame, dropped on one another,
 * resized, added or removed, some locked. `kinds` limits what is done.
 */
export function disturb(
  picture: Picture,
  seed: number,
  kinds: readonly Disturbance[] = DISTURBANCES
): Disturbed {
  const rnd = random(seed);
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a));
  const pick = <T>(list: readonly T[]): T =>
    list[Math.floor(rnd() * list.length)] as T;
  let boxes: TidyBox[] = picture.boxes.map(b => ({
    ...b,
    at: { ...b.at },
    ...(b.frame ? { frame: { ...b.frame } } : {}),
  }));
  const touched = new Set<string>();
  const steps: string[] = [];
  const nodes = () =>
    boxes.map((_, i) => i).filter(i => !(boxes[i] as TidyBox).frame);
  const frames = () =>
    boxes.map((_, i) => i).filter(i => (boxes[i] as TidyBox).frame);
  // A node may leave its frame only if the frame keeps another member.
  const canLeave = (i: number) => {
    const p = (boxes[i] as TidyBox).parent;
    return p < 0 || members(boxes, p).length > 1;
  };
  const all = () => {
    const r = boxes.map(b => b.at);
    return r.reduce(
      (u, b) => ({
        x0: Math.min(u.x0, b.x),
        y0: Math.min(u.y0, b.y),
        x1: Math.max(u.x1, b.x + b.w),
        y1: Math.max(u.y1, b.y + b.h),
      }),
      { x0: 0, y0: 0, x1: 0, y1: 0 }
    );
  };
  const rounds = int(1, 4);
  for (let r = 0; r < rounds; r++) {
    const kind = pick(kinds);
    const ns = nodes();
    if (ns.length === 0) break;
    const many = Math.max(
      1,
      Math.min(ns.length, int(1, Math.ceil(ns.length / 4) + 1))
    );
    if (kind === 'nudge' || kind === 'shove') {
      for (let k = 0; k < many; k++) {
        const b = boxes[pick(ns)] as TidyBox;
        if (b.fixed) continue;
        const reach =
          kind === 'nudge' ? Math.min(b.at.w, b.at.h) * 0.2 : int(40, 300);
        b.at.x += Math.round((rnd() * 2 - 1) * reach);
        b.at.y += Math.round((rnd() * 2 - 1) * reach);
        touched.add(b.id);
        steps.push(`${kind} ${b.id}`);
      }
    } else if (kind === 'out') {
      const inFrame = ns.filter(
        i =>
          (boxes[i] as TidyBox).parent >= 0 &&
          canLeave(i) &&
          !(boxes[i] as TidyBox).fixed
      );
      if (inFrame.length === 0) continue;
      const i = pick(inFrame);
      const b = boxes[i] as TidyBox;
      const u = all();
      // Open canvas: just outside everything, on a random side.
      const side = int(0, 4);
      b.at.x =
        side === 0
          ? u.x1 + int(20, 120)
          : side === 1
            ? u.x0 - b.at.w - int(20, 120)
            : int(u.x0, u.x1);
      b.at.y =
        side === 2
          ? u.y1 + int(20, 120)
          : side === 3
            ? u.y0 - b.at.h - int(20, 120)
            : int(u.y0, u.y1);
      b.parent = -1;
      touched.add(b.id);
      steps.push(`out ${b.id}`);
    } else if (kind === 'into') {
      const fs = frames();
      const free = ns.filter(i => canLeave(i) && !(boxes[i] as TidyBox).fixed);
      if (fs.length === 0 || free.length === 0) continue;
      const i = pick(free);
      const f = pick(fs);
      const b = boxes[i] as TidyBox;
      if (b.parent === f) continue;
      const fr = (boxes[f] as TidyBox).at;
      b.parent = f;
      b.at.x = Math.round(fr.x + rnd() * Math.max(1, fr.w - b.at.w));
      b.at.y = Math.round(fr.y + rnd() * Math.max(1, fr.h - b.at.h));
      touched.add(b.id);
      steps.push(`into ${b.id} ${(boxes[f] as TidyBox).id}`);
    } else if (kind === 'drop-on') {
      const i = pick(ns);
      const j = pick(ns);
      const b = boxes[i] as TidyBox;
      const t = boxes[j] as TidyBox;
      if (i === j || b.fixed) continue;
      // Onto another node in the same frame, or into its frame.
      if (b.parent !== t.parent) {
        if (!canLeave(i)) continue;
        b.parent = t.parent;
      }
      b.at.x = t.at.x + int(-10, 11);
      b.at.y = t.at.y + int(-10, 11);
      touched.add(b.id);
      steps.push(`drop ${b.id} on ${t.id}`);
    } else if (kind === 'resize') {
      for (let k = 0; k < Math.min(many, 3); k++) {
        const b = boxes[pick(ns)] as TidyBox;
        if (b.fixed) continue;
        b.at.w = Math.max(20, Math.round(b.at.w * (0.6 + rnd() * 1.2)));
        b.at.h = Math.max(20, Math.round(b.at.h * (0.6 + rnd() * 1.2)));
        touched.add(b.id);
        steps.push(`resize ${b.id}`);
      }
    } else if (kind === 'add') {
      const fs = frames();
      const parent = fs.length > 0 && rnd() < 0.5 ? pick(fs) : -1;
      const near =
        parent >= 0
          ? (boxes[parent] as TidyBox).at
          : (boxes[pick(ns)] as TidyBox).at;
      const id = `new${r}_${seed}`;
      boxes.push({
        id,
        parent,
        at: {
          x: Math.round(near.x + rnd() * near.w),
          y: Math.round(near.y + rnd() * near.h),
          w: int(8, 18) * 10,
          h: int(4, 9) * 10,
        },
      });
      touched.add(id);
      steps.push(`add ${id}`);
    } else if (kind === 'remove') {
      const free = ns.filter(canLeave);
      if (free.length < 2) continue;
      const gone = pick(free);
      steps.push(`remove ${(boxes[gone] as TidyBox).id}`);
      const map = boxes.map((_, i) => (i < gone ? i : i - 1));
      boxes = boxes
        .filter((_, i) => i !== gone)
        .map(b => ({
          ...b,
          parent: b.parent < 0 ? -1 : (map[b.parent] as number),
        }));
    } else {
      for (let k = 0; k < int(1, 3); k++) {
        const b = boxes[pick(ns)] as TidyBox;
        b.fixed = true;
        steps.push(`lock ${b.id}`);
      }
    }
  }
  refit(boxes);
  fixFrames(boxes);
  return { boxes, touched, steps };
}

/** `d` as a tidy of a selection sees it: some nodes chosen, with whole
 *  frames now and then, and everything else still. */
export function selectSome(d: Disturbed, seed: number): Disturbed {
  const rnd = random(seed * 977 + 5);
  const boxes = d.boxes.map(b => ({ ...b }));
  const chosen = new Set<number>();
  boxes.forEach((b, i) => {
    if (b.frame ? rnd() < 0.15 : rnd() < 0.5) chosen.add(i);
  });
  // A chosen frame brings everything in it.
  for (let grew = true; grew; ) {
    grew = false;
    boxes.forEach((b, i) => {
      if (
        !chosen.has(i) &&
        b.parent >= 0 &&
        chosen.has(b.parent) &&
        (boxes[b.parent] as TidyBox).frame
      ) {
        chosen.add(i);
        grew = true;
      }
    });
  }
  boxes.forEach((b, i) => {
    if (!chosen.has(i)) b.still = true;
  });
  return {
    boxes,
    touched: d.touched,
    steps: [...d.steps, `select ${chosen.size}`],
  };
}

/** What a check of one tidy found. */
export interface Findings {
  /** Sibling pairs where one was wholly left of (or above) the other and
   *  is not now. */
  flips: string[];
  /** Sibling pairs that overlap. */
  overlaps: string[];
  /** What was wrong before (an overlap, a frame over what is not its own,
   *  or not round a member) and was left where it was: what could not be
   *  mended without moving what may not move. */
  stuck: string[];
  /** Sibling pairs nearer than the gap along both axes. */
  close: string[];
  /** Frames holding something that is not theirs, or not holding their
   *  members with their padding. */
  frames: string[];
  /** Fixed or still boxes that moved. */
  locked: string[];
  /** How far each node moved, by id, for those that did. */
  moved: Map<string, number>;
}

function overlap(a: Rect, b: Rect): boolean {
  const s = 1e-6;
  return (
    a.x < b.x + b.w - s &&
    b.x < a.x + a.w - s &&
    a.y < b.y + b.h - s &&
    b.y < a.y + a.h - s
  );
}

function gapBetween(a: Rect, b: Rect, ax: number): number {
  return ax
    ? Math.max(b.y - a.y - a.h, a.y - b.y - b.h)
    : Math.max(b.x - a.x - a.w, a.x - b.x - b.w);
}

/** Pairs of boxes within `d` of each other along both axes, by index. */
function near(
  rs: readonly Rect[],
  ids: readonly number[],
  d: number
): [number, number][] {
  const order = [...ids].sort(
    (p, q) => (rs[p] as Rect).x - (rs[q] as Rect).x || p - q
  );
  const out: [number, number][] = [];
  const open: number[] = [];
  for (const i of order) {
    const a = rs[i] as Rect;
    for (let k = open.length - 1; k >= 0; k--) {
      const j = open[k] as number;
      const b = rs[j] as Rect;
      if (b.x + b.w + d < a.x - 1e-6) open.splice(k, 1);
      else if (gapBetween(a, b, 0) < d - 1e-6 && gapBetween(a, b, 1) < d - 1e-6)
        out.push([j, i]);
    }
    open.push(i);
  }
  return out;
}

/** Checks the contract of Tidy up on one result. */
export function checkTidy(
  before: readonly TidyBox[],
  after: readonly Rect[]
): Findings {
  const out: Findings = {
    flips: [],
    overlaps: [],
    stuck: [],
    close: [],
    frames: [],
    locked: [],
    moved: new Map(),
  };
  const n = before.length;
  const id = (i: number) => (before[i] as TidyBox).id;
  const levels = new Map<number, number[]>();
  before.forEach((b, i) => {
    const list = levels.get(b.parent) ?? [];
    list.push(i);
    levels.set(b.parent, list);
  });
  const free = (i: number) =>
    !(before[i] as TidyBox).fixed && !(before[i] as TidyBox).still;
  // Left where it was, for a pair that was already wrong: what the rules
  // could not mend without moving what may not move.
  const kept = (p: number, q: number) =>
    sameBox((before[p] as TidyBox).at, after[p] as Rect) &&
    sameBox((before[q] as TidyBox).at, after[q] as Rect);
  for (const ids of levels.values()) {
    // Order: every pair at the level.
    for (let s = 0; s < ids.length; s++)
      for (let t = s + 1; t < ids.length; t++) {
        const p = ids[s] as number;
        const q = ids[t] as number;
        const P = (before[p] as TidyBox).at;
        const Q = (before[q] as TidyBox).at;
        const P2 = after[p] as Rect;
        const Q2 = after[q] as Rect;
        for (const ax of [0, 1]) {
          const lo = (r: Rect) => (ax ? r.y : r.x);
          const hi = (r: Rect) => (ax ? r.y + r.h : r.x + r.w);
          if (hi(P) <= lo(Q) && hi(P2) > lo(Q2) + 1e-6)
            out.flips.push(`${id(p)} before ${id(q)} on ${ax ? 'y' : 'x'}`);
          if (hi(Q) <= lo(P) && hi(Q2) > lo(P2) + 1e-6)
            out.flips.push(`${id(q)} before ${id(p)} on ${ax ? 'y' : 'x'}`);
        }
      }
    for (const [p, q] of near(after, ids, TIDY_GAP)) {
      if (!free(p) && !free(q)) continue;
      const pair = `${id(p)} and ${id(q)}`;
      const was = overlap((before[p] as TidyBox).at, (before[q] as TidyBox).at);
      if (overlap(after[p] as Rect, after[q] as Rect))
        (was && kept(p, q) ? out.stuck : out.overlaps).push(pair);
      else out.close.push(pair);
    }
  }
  // Frames: their members inside with padding, nothing else on them.
  const up = before.map((_, i) => {
    const s = new Set<number>();
    for (
      let p = (before[i] as TidyBox).parent;
      p >= 0 && !s.has(p);
      p = (before[p] as TidyBox).parent
    )
      s.add(p);
    return s;
  });
  before.forEach((f, i) => {
    if (!f.frame) return;
    const F = after[i] as Rect;
    const [t, r, b, l] = f.frame.pad;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const J = after[j] as Rect;
      if ((before[j] as TidyBox).parent === i) {
        if (
          J.x < F.x + l - 0.5 ||
          J.y < F.y + t - 0.5 ||
          J.x + J.w > F.x + F.w - r + 0.5 ||
          J.y + J.h > F.y + F.h - b + 0.5
        )
          (kept(i, j) ? out.stuck : out.frames).push(
            `${f.id} does not hold ${id(j)}`
          );
      } else if (!up[j]?.has(i) && !up[i]?.has(j) && overlap(F, J)) {
        // Over it before, and left so, or a frame that may not move.
        const was = overlap(f.at, (before[j] as TidyBox).at);
        (was && (kept(i, j) || !free(i)) ? out.stuck : out.frames).push(
          `${f.id} is over ${id(j)}`
        );
      }
    }
  });
  before.forEach((b, i) => {
    const A = after[i] as Rect;
    const d = Math.hypot(A.x - b.at.x, A.y - b.at.y);
    if (!free(i) && !b.frame && d > 0) out.locked.push(b.id);
    if (!b.frame && d > 0) out.moved.set(b.id, d);
  });
  return out;
}

function sameBox(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

/** `boxes` as they stand after a tidy that gave `after`. */
export function settled(
  boxes: readonly TidyBox[],
  after: readonly Rect[]
): TidyBox[] {
  return boxes.map((b, i) => ({ ...b, at: { ...(after[i] as Rect) } }));
}

/** Boxes that differ between two results, by id. */
export function differences(
  boxes: readonly TidyBox[],
  a: readonly Rect[],
  b: readonly Rect[]
): string[] {
  return boxes.flatMap((x, i) =>
    sameBox(a[i] as Rect, b[i] as Rect) ? [] : [x.id]
  );
}

/** The totals of many cases. */
export interface Totals {
  cases: number;
  flips: number;
  overlaps: number;
  stuck: number;
  close: number;
  frames: number;
  locked: number;
  secondRun: number;
  repeat: number;
  moved: number[];
  movedUntouched: number;
  nodes: number;
  failures: string[];
}

export function emptyTotals(): Totals {
  return {
    cases: 0,
    flips: 0,
    overlaps: 0,
    stuck: 0,
    close: 0,
    frames: 0,
    locked: 0,
    secondRun: 0,
    repeat: 0,
    moved: [],
    movedUntouched: 0,
    nodes: 0,
    failures: [],
  };
}

/** Tidies one disturbed picture and adds what the checks found to `t`. */
export function runCase(
  t: Totals,
  d: Disturbed,
  label: string,
  grid = 0
): Findings {
  const after = straighten(d.boxes, grid);
  const f = checkTidy(d.boxes, after);
  const again = straighten(settled(d.boxes, after), grid);
  const second = differences(d.boxes, after, again);
  const repeat = differences(d.boxes, after, straighten(d.boxes, grid));
  t.cases++;
  t.flips += f.flips.length;
  t.overlaps += f.overlaps.length;
  t.stuck += f.stuck.length;
  t.close += f.close.length;
  t.frames += f.frames.length;
  t.locked += f.locked.length;
  t.secondRun += second.length > 0 ? 1 : 0;
  t.repeat += repeat.length > 0 ? 1 : 0;
  t.nodes += d.boxes.filter(b => !b.frame).length;
  for (const [id, dist] of f.moved) {
    t.moved.push(dist);
    if (!d.touched.has(id)) t.movedUntouched++;
  }
  const bad = [
    ...f.flips,
    ...f.overlaps,
    ...f.frames,
    ...f.locked.map(x => `locked ${x} moved`),
    ...second.map(x => `second run moved ${x}`),
    ...repeat.map(x => `repeat differs at ${x}`),
  ];
  if (bad.length > 0)
    t.failures.push(
      `${label} [${d.steps.join(', ')}]: ${bad.slice(0, 4).join('; ')}`
    );
  return f;
}

/** The median and the largest of some numbers. */
export function spread(xs: readonly number[]): {
  median: number;
  worst: number;
} {
  if (xs.length === 0) return { median: 0, worst: 0 };
  const s = [...xs].sort((a, b) => a - b);
  return {
    median: s[Math.floor(s.length / 2)] as number,
    worst: s.at(-1) as number,
  };
}
