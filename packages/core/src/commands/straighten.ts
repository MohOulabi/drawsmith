/*
 * Tidy up's arithmetic, over plain boxes with no idea of documents: the
 * boxes a person arranged are straightened where they are, never laid out
 * again. The rules, in the order they are applied:
 *
 * - Frames are worked on from the inside out. The members of a frame are
 *   straightened among themselves, the frame is fitted round them again,
 *   and at the level above it is a box like any other; when it moves,
 *   everything in it moves with it. Nothing joins or leaves a frame.
 * - Two boxes at one level are in a row when their centres are nearly
 *   level, and in a column when their centres are nearly in line: within
 *   a quarter of the shorter side of the smaller of the two (`NEAR`). A
 *   row or a column holds no two boxes that must part along it. Each row
 *   becomes exactly level and each column exactly in line, at the average
 *   of where its boxes were (weighted by how much each box carries).
 * - Three or more boxes in a row (or a column) whose gaps differ by no
 *   more than that same quarter side get equal gaps, the outer two
 *   staying where they are.
 * - Order is kept: a box wholly left of another (or above it) stays so.
 * - Boxes that overlapped are parted along the axis that needs the least
 *   movement, their centres keeping their order. Boxes that come closer
 *   than `TIDY_GAP` are parted to it, along the axis they face each other
 *   on.
 * - Each axis is solved with the least weighted squared movement (the
 *   keeper's VPSC solver), so a box moves no further than straightening
 *   and separating need, and a box already where the rules want it does
 *   not move at all.
 * - Fixed boxes never move, and a row or column holding one lines up on
 *   it. Still boxes never move and line up with nothing: they are only
 *   kept clear of. The members of a still frame stay inside the room
 *   they have, so it never grows.
 * - With a grid, rows and columns line up their top and left edges, and
 *   every box that may move ends with its top-left corner on the grid,
 *   since the centres of boxes of different sizes cannot all sit on it.
 *   Without one, places are whole units.
 *
 * Only + - * / and comparisons are used, and boxes are worked on in their
 * given order, so the same input gives the same answer.
 */

import {
  type Con,
  constraint,
  position,
  solve,
  type Var,
  variable,
} from '../arrange/vpsc';
import type { Rect } from '../geometry/types';
import type { Id } from '../model/types';

/** The least space Tidy up keeps between two boxes that face each other,
 *  in canvas units. */
export const TIDY_GAP = 8;
/** Centres this share of the smaller box's shorter side apart or less
 *  count as level; gaps this close count as equal. */
const NEAR = 0.25;
/** Passes over a level before what is still too close is left so. */
const ROUNDS = 8;
/** The pull of the variables that keep order: as good as none. */
const LIGHT = 1e-6;
const EPS = 1e-6;
const SLACK = 1e-3;

/** How a frame sits round its members. */
export interface TidyFrame {
  /** Room left round the members: top, right, bottom, left. */
  pad: readonly [number, number, number, number];
  /** The least width, for the title. */
  minW: number;
  /** The frame's own bounds, which it keeps unless its members leave
   *  them. Absent: it is fitted round its members. */
  bounds?: Rect;
}

/** A node, or a frame round others, to straighten. */
export interface TidyBox {
  id: Id;
  /** The index in the list of the frame it sits in; -1 at the top. */
  parent: number;
  /** Where it is drawn. */
  at: Rect;
  /** A frame: its members are the boxes whose `parent` is this one. A
   *  frame with no members is a box like a node. */
  frame?: TidyFrame;
  /** Never moves; a row or column holding it lines up on it. */
  fixed?: boolean;
  /** Never moves, never grows and lines up with nothing; others are kept
   *  off it. */
  still?: boolean;
}

/** One axis of a rectangle: 0 for x, 1 for y. */
function lo(r: Rect, a: number): number {
  return a ? r.y : r.x;
}

function size(r: Rect, a: number): number {
  return a ? r.h : r.w;
}

function setLo(r: Rect, a: number, v: number): void {
  if (a) r.y = v;
  else r.x = v;
}

/** How far apart two boxes are along an axis; negative when they meet. */
function apart(p: Rect, q: Rect, a: number): number {
  return Math.max(
    lo(q, a) - lo(p, a) - size(p, a),
    lo(p, a) - lo(q, a) - size(q, a)
  );
}

/** Pairs of boxes (by index, lower first) closer than `d` along both
 *  axes; with `d` 0, those that overlap. */
function closePairs(rs: readonly Rect[], d: number): [number, number][] {
  const order = rs.map((_, i) => i);
  order.sort((p, q) => (rs[p] as Rect).x - (rs[q] as Rect).x || p - q);
  const out: [number, number][] = [];
  const open: number[] = [];
  for (const i of order) {
    const a = rs[i] as Rect;
    for (let k = open.length - 1; k >= 0; k--) {
      const j = open[k] as number;
      const b = rs[j] as Rect;
      if (b.x + b.w + d <= a.x + EPS) open.splice(k, 1);
      else if (apart(a, b, 1) < d - EPS && apart(a, b, 0) < d - EPS)
        out.push(i < j ? [i, j] : [j, i]);
    }
    open.push(i);
  }
  return out.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
}

function union(rs: readonly Rect[]): Rect {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const r of rs) {
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.w);
    y1 = Math.max(y1, r.y + r.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The box of a frame round its members' boxes. */
export function fitFrame(f: TidyFrame, members: readonly Rect[]): Rect {
  const c = union(members);
  const [t, r, b, l] = f.pad;
  const fit = {
    x: c.x - l,
    y: c.y - t,
    w: Math.max(c.w + l + r, f.minW),
    h: c.h + t + b,
  };
  return f.bounds ? union([f.bounds, fit]) : fit;
}

/** Passes made at most: straightening can bring boxes near enough to
 *  line up with others, so the rules are applied again to what one pass
 *  gave until nothing moves. */
const PASSES = 64;

/**
 * Where each box goes, in the order given: a new rectangle for each, the
 * same values for those that stay. `grid` is the grid's cell size, or 0
 * for none. The rules are applied until they move nothing, so tidying
 * what this gives changes nothing. Where two lines that are nearly equal
 * take turns (one pass evens a gap, the next lines a box up again), the
 * passes go round a cycle: then the first of its pictures in a fixed
 * order is the answer, so a tidy started from any of them gives it too.
 */
export function straighten(boxes: readonly TidyBox[], grid = 0): Rect[] {
  let now = boxes;
  let out: Rect[] = boxes.map(b => b.at);
  const seen = new Map<string, number>();
  const states: Rect[][] = [];
  const keyOf = (rs: readonly Rect[]) =>
    rs.map(r => `${r.x},${r.y},${r.w},${r.h}`).join(';');
  seen.set(keyOf(out), 0);
  states.push(out);
  for (let p = 0; p < PASSES; p++) {
    out = pass(now, grid);
    if (out.every((r, i) => sameRect(r, (now[i] as TidyBox).at))) break;
    const k = keyOf(out);
    const back = seen.get(k);
    if (back !== undefined) {
      // A cycle from `back`: its first picture by key.
      let best = states[back] as Rect[];
      let bestKey = keyOf(best);
      for (let i = back + 1; i < states.length; i++) {
        const ki = keyOf(states[i] as Rect[]);
        if (ki < bestKey) {
          best = states[i] as Rect[];
          bestKey = ki;
        }
      }
      return best;
    }
    seen.set(k, states.length);
    states.push(out);
    now = now.map((b, i) => ({ ...b, at: out[i] as Rect }));
  }
  return out;
}

function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

/** One pass of the rules. */
function pass(boxes: readonly TidyBox[], grid: number): Rect[] {
  const n = boxes.length;
  const cur: Rect[] = boxes.map(b => ({ ...b.at }));
  const kids: number[][] = boxes.map(() => []);
  const top: number[] = [];
  const parent = (i: number): number => {
    const p = (boxes[i] as TidyBox).parent;
    return p >= 0 && p < n && p !== i ? p : -1;
  };
  for (let i = 0; i < n; i++) {
    const p = parent(i);
    (p >= 0 ? (kids[p] as number[]) : top).push(i);
  }
  // Depth, with a guard against a loop in the nesting.
  const depth = boxes.map((_, i) => {
    let d = 0;
    for (let p = parent(i); p >= 0 && d <= n; p = parent(p)) d++;
    return d;
  });
  const isFrame = (i: number) =>
    (boxes[i] as TidyBox).frame !== undefined &&
    (kids[i] as number[]).length > 0 &&
    (depth[i] as number) <= n;
  const movable = (i: number) => {
    const b = boxes[i] as TidyBox;
    return !b.fixed && !b.still;
  };
  // How much each box carries: itself and everything in it.
  const weight = boxes.map(() => 1);
  const below = (i: number, fn: (j: number) => void) => {
    const stack = [...(kids[i] as number[])];
    for (let s = 0; s < stack.length && s <= n; s++) {
      const j = stack[s] as number;
      fn(j);
      stack.push(...(kids[j] as number[]));
    }
  };
  for (let i = 0; i < n; i++) if (isFrame(i)) below(i, () => weight[i]++);
  const changed = boxes.map(() => false);

  const frames = boxes
    .map((_, i) => i)
    .filter(isFrame)
    .sort((p, q) => (depth[q] as number) - (depth[p] as number) || p - q);
  for (const f of frames) {
    const b = boxes[f] as TidyBox;
    const ks = kids[f] as number[];
    // A still frame keeps its box: its members stay within the room
    // inside it, or where they were when that is more.
    const room =
      b.still && b.frame
        ? union([
            inset(b.at, b.frame.pad),
            ...ks.map(k => (boxes[k] as TidyBox).at),
          ])
        : null;
    level(ks, room);
    if (ks.some(k => changed[k]) && !b.still) {
      const fit = fitFrame(
        b.frame as TidyFrame,
        ks.map(k => cur[k] as Rect)
      );
      cur[f] = fit;
      changed[f] = true;
    }
  }
  level(top, null);
  return cur;

  /** Straightens the boxes `ids`, which share a frame (or the top), and
   *  moves what is inside each frame among them with it. */
  function level(ids: readonly number[], room: Rect | null): void {
    if (!ids.some(movable)) return;
    const m = ids.length;
    const R = ids.map(i => ({ ...(cur[i] as Rect) }));
    const O = ids.map(i => (boxes[i] as TidyBox).at);
    const fixed = ids.map(i => !movable(i));
    // Where along each axis a box is held when lined up: its start, its
    // middle or its end, chosen for its whole row or column.
    const anchors: number[][] = [R.map(() => 0), R.map(() => 0)];
    const half = (j: number, a: number) =>
      (anchors[a] as number[])[j] as number;
    const key = (r: Rect, j: number, a: number) => lo(r, a) + half(j, a);
    // How big a box counts as when judging what is nearly level: its
    // shorter side, and for a frame no more than its title band and
    // bottom padding, since frames line up by their edges and a frame's
    // height is what it holds.
    const side = (j: number) => {
      const r = R[j] as Rect;
      const f = (boxes[ids[j] as number] as TidyBox).frame;
      const s0 = Math.min(r.w, r.h);
      return f && isFrame(ids[j] as number)
        ? Math.min(s0, f.pad[0] + f.pad[2])
        : s0;
    };
    const centre = (j: number, a: number) =>
      lo(R[j] as Rect, a) + size(R[j] as Rect, a) / 2;
    /** The lower weighted median of `values`, one for each box in `list`,
     *  each weighing what its box carries. */
    const weightedMedian = (
      list: readonly number[],
      values: readonly number[]
    ) => {
      const order = list.map((_, t) => t);
      order.sort(
        (p, q) => (values[p] as number) - (values[q] as number) || p - q
      );
      let total = 0;
      for (const j of list) total += weight[ids[j] as number] as number;
      let sum = 0;
      for (const t of order) {
        sum += weight[ids[list[t] as number] as number] as number;
        if (sum * 2 >= total) return values[t] as number;
      }
      return values[0] as number;
    };
    const ordered = (p: number, q: number, a: number) =>
      apart(O[p] as Rect, O[q] as Rect, a) >= 0;
    // Before is lower along `a`: by where the boxes were.
    const first = (p: number, q: number, a: number) => {
      const cp = lo(O[p] as Rect, a) + size(O[p] as Rect, a) / 2;
      const cq = lo(O[q] as Rect, a) + size(O[q] as Rect, a) / 2;
      return cp < cq || (cp === cq && p < q);
    };

    // Boxes that overlapped part along the cheaper axis; should that leave
    // them on each other (fixed boxes, or the room in a frame that may not
    // grow, in the way), along the other one.
    const parted = new Map<number, number>();
    for (const [p, q] of closePairs(O, 0)) {
      if (fixed[p] && fixed[q]) continue;
      const need = [0, 1].map(a => {
        const [u, v] = first(p, q, a) ? [p, q] : [q, p];
        return (
          lo(O[u] as Rect, a) +
          size(O[u] as Rect, a) +
          TIDY_GAP -
          lo(O[v] as Rect, a)
        );
      });
      parted.set(p * m + q, (need[0] as number) <= (need[1] as number) ? 0 : 1);
    }
    // Two boxes that must part along `a` share no row or column on it.
    const apartOn = (p: number, q: number, a: number) =>
      ordered(p, q, a) || parted.get(Math.min(p, q) * m + Math.max(p, q)) === a;

    let groups: number[][][] = [];
    let wants: number[][] = [];
    let pairs: [number, number, number][][] = [[], []];
    let pos = attempt();
    const stuck = [...parted.keys()].filter(k => {
      const p = Math.floor(k / m);
      const q = k % m;
      return (
        apart(pos[p] as Rect, pos[q] as Rect, 0) < 0 &&
        apart(pos[p] as Rect, pos[q] as Rect, 1) < 0
      );
    });
    if (stuck.length > 0) {
      for (const k of stuck) parted.set(k, 1 - (parted.get(k) as number));
      pos = attempt();
    }

    /** Lines, anchors and wants for the way pairs part now, then the
     *  passes over both axes until nothing is too close. */
    function attempt(): Rect[] {
      pairs = [[], []];
      for (const [k, a] of parted) {
        const p = Math.floor(k / m);
        const q = k % m;
        (pairs[a] as [number, number, number][]).push(
          first(p, q, a) ? [p, q, a] : [q, p, a]
        );
      }
      groups = [lines(0), lines(1)];
      for (const a of [0, 1])
        for (const list of groups[a] as number[][]) {
          // The edge or middle that lines up with the least movement (the
          // movement to the weighted median of where each box has it, the
          // middle winning a tie); with a grid, the start, which is what
          // lands on it.
          const at = (j: number, mode: number) =>
            mode === 0
              ? 0
              : mode === 1
                ? Math.floor(size(R[j] as Rect, a) / 2)
                : size(R[j] as Rect, a);
          let best = 0;
          let least = Number.POSITIVE_INFINITY;
          for (const mode of grid > 0 ? [0] : [1, 0, 2]) {
            const ks = list.map(j => lo(R[j] as Rect, a) + at(j, mode));
            const mid = weightedMedian(list, ks);
            let cost = 0;
            list.forEach((j, t) => {
              cost +=
                (weight[ids[j] as number] as number) *
                Math.abs((ks[t] as number) - mid);
            });
            if (cost < least - EPS) {
              least = cost;
              best = mode;
            }
          }
          for (const j of list) (anchors[a] as number[])[j] = at(j, best);
        }
      wants = [0, 1].map(a => R.map((r, j) => key(r, j, a)));
      evenGaps(0, groups[1] as number[][], wants[0] as number[]);
      evenGaps(1, groups[0] as number[][], wants[1] as number[]);

      const seen = new Set<number>();
      let placed: Rect[] = R;
      for (let round = 0; ; round++) {
        placed = R.map(r => ({ ...r }));
        solveAxis(0, placed);
        solveAxis(1, placed);
        let more = false;
        for (const [p, q] of closePairs(placed, TIDY_GAP)) {
          if ((fixed[p] && fixed[q]) || parted.has(p * m + q)) continue;
          if (seen.has(p * m + q)) continue;
          seen.add(p * m + q);
          more = true;
          const P = placed[p] as Rect;
          const Q = placed[q] as Rect;
          const x = ordered(p, q, 0);
          const y = ordered(p, q, 1);
          const a =
            x && y ? (apart(P, Q, 0) >= apart(P, Q, 1) ? 0 : 1) : x ? 0 : 1;
          (pairs[a] as [number, number, number][]).push(
            first(p, q, a) ? [p, q, a] : [q, p, a]
          );
        }
        if (!more || round >= ROUNDS) break;
      }
      return placed;
    }

    // Where fixed boxes or a frame that may not grow leave no room for
    // everything the rules ask, the solver gives up on some of it; then
    // this level, with everything in it, is left as it was rather than put
    // out of order, onto something it was clear of or out of its frame.
    if ((room || fixed.some(Boolean)) && worse(pos)) {
      for (const i of ids) {
        if (!changed[i]) continue;
        cur[i] = { ...(boxes[i] as TidyBox).at };
        changed[i] = false;
        below(i, k => {
          cur[k] = { ...(boxes[k] as TidyBox).at };
          changed[k] = false;
        });
      }
      return;
    }
    ids.forEach((i, j) => {
      const was = cur[i] as Rect;
      const now = pos[j] as Rect;
      const dx = now.x - was.x;
      const dy = now.y - was.y;
      if (dx === 0 && dy === 0) return;
      changed[i] = true;
      cur[i] = now;
      below(i, k => {
        const r = cur[k] as Rect;
        cur[k] = { ...r, x: r.x + dx, y: r.y + dy };
        changed[k] = true;
      });
    });

    /** Whether `at` leaves two boxes out of the order they had or on each
     *  other, or a box outside the room it has. */
    function worse(at: readonly Rect[]): boolean {
      if (room)
        for (let p = 0; p < m; p++)
          for (const a of [0, 1])
            if (
              !fixed[p] &&
              (lo(at[p] as Rect, a) < lo(room, a) - EPS ||
                lo(at[p] as Rect, a) + size(at[p] as Rect, a) >
                  lo(room, a) + size(room, a) + EPS)
            )
              return true;
      for (let p = 0; p < m; p++)
        for (let q = p + 1; q < m; q++) {
          if (fixed[p] && fixed[q]) continue;
          const P = at[p] as Rect;
          const Q = at[q] as Rect;
          for (const a of [0, 1])
            if (ordered(p, q, a) && apart(P, Q, a) < -EPS) return true;
          // Any overlap left: one that was not there, or one that could
          // not be parted along either axis.
          if (apart(P, Q, 0) < -EPS && apart(P, Q, 1) < -EPS) return true;
        }
      return false;
    }

    /** The rows (`a` 1: centres level) or columns (`a` 0) of this level,
     *  as lists of indices; every box is in exactly one. */
    function lines(a: number): number[][] {
      const order = R.map((_, j) => j);
      const k = (j: number) => centre(j, a);
      order.sort((p, q) => k(p) - k(q) || p - q);
      const out: number[][] = [];
      const fixedAt: (number | undefined)[] = [];
      let reach = 0;
      for (let j = 0; j < m; j++) reach = Math.max(reach, side(j) * NEAR);
      let from = 0;
      for (const j of order) {
        const b = boxes[ids[j] as number] as TidyBox;
        let home = -1;
        if (!b.still)
          for (let c = from; c < out.length; c++) {
            const list = out[c] as number[];
            const head = list[0] as number;
            if (k(j) - k(head) > reach + EPS) {
              if (c === from) from++;
              continue;
            }
            if ((boxes[ids[head] as number] as TidyBox).still) continue;
            if (fixed[j] && fixedAt[c] !== undefined && fixedAt[c] !== k(j))
              continue;
            const fits = list.every(
              q =>
                Math.abs(k(j) - k(q)) <=
                  NEAR * Math.min(side(j), side(q)) + EPS && !apartOn(j, q, a)
            );
            if (fits) {
              home = c;
              break;
            }
          }
        if (home < 0) {
          out.push([j]);
          fixedAt.push(fixed[j] ? k(j) : undefined);
        } else {
          (out[home] as number[]).push(j);
          if (fixed[j]) fixedAt[home] = k(j);
        }
      }
      return out;
    }

    /** Equal gaps along `a` for runs of three or more in a row (or column)
     *  whose gaps are nearly equal: new wants for the boxes between. */
    function evenGaps(a: number, rows: number[][], want: number[]): void {
      for (const row of rows) {
        if (row.length < 3) continue;
        const list = [...row].sort(
          (p, q) => lo(R[p] as Rect, a) - lo(R[q] as Rect, a) || p - q
        );
        const gap = (t: number) =>
          lo(R[list[t + 1] as number] as Rect, a) -
          lo(R[list[t] as number] as Rect, a) -
          size(R[list[t] as number] as Rect, a);
        let s = 0;
        while (s < list.length - 2) {
          let e = s;
          let gMin = gap(s);
          let gMax = gMin;
          let short = Math.min(
            side(list[s] as number),
            side(list[s + 1] as number)
          );
          while (gMin >= 0 && e + 1 < list.length - 1) {
            const g = gap(e + 1);
            const sh = Math.min(short, side(list[e + 2] as number));
            if (
              g < 0 ||
              Math.max(gMax, g) - Math.min(gMin, g) > sh * NEAR + EPS
            )
              break;
            e++;
            gMin = Math.min(gMin, g);
            gMax = Math.max(gMax, g);
            short = sh;
          }
          const run = list.slice(s, e + 2);
          if (
            gMin >= 0 &&
            run.length >= 3 &&
            !run.slice(1, -1).some(j => fixed[j])
          ) {
            const lead = R[run[0] as number] as Rect;
            const last = R[run.at(-1) as number] as Rect;
            let room = lo(last, a) + size(last, a) - lo(lead, a);
            for (const j of run) room -= size(R[j] as Rect, a);
            const g = room / (run.length - 1);
            let at = lo(lead, a);
            for (const j of run) {
              want[j] = at + half(j, a);
              at += size(R[j] as Rect, a) + g;
            }
          }
          s = e + 1;
        }
      }
    }

    /** Solves one axis: rows or columns as one variable each, order kept
     *  through a chain of light variables, parting and room as
     *  constraints; then places land on whole units or the grid. */
    function solveAxis(a: number, at: Rect[]): void {
      const vars: Var[] = [];
      const cons: Con[] = [];
      const lineOf: Var[] = new Array(m);
      // Lines whose boxes all want to stay exactly where they are.
      const resting = new Set<Var>();
      // Where the grid's lines fall for each line: on the grid itself, or
      // for a line holding a frame, whole cells from where the frame is,
      // so what the frame holds stays on the grid as it moves.
      const base = new Map<Var, number>();
      for (const list of groups[a] as number[][]) {
        let fixedKey: number | undefined;
        let sw = 0;
        const k0 = key(R[list[0] as number] as Rect, list[0] as number, a);
        let rest = true;
        for (const j of list) {
          const w = (wants[a] as number[])[j] as number;
          if (fixed[j]) fixedKey = key(R[j] as Rect, j, a);
          if (w !== k0 || key(R[j] as Rect, j, a) !== k0) rest = false;
          sw += weight[ids[j] as number] as number;
        }
        // The line goes where most of its weight already is: the lower
        // weighted median, so the box out of line is the one that moves.
        const median = weightedMedian(
          list,
          list.map(j => (wants[a] as number[])[j] as number)
        );
        const v =
          fixedKey !== undefined
            ? variable(fixedKey, true)
            : variable(rest ? k0 : median, false, sw);
        if (rest) resting.add(v);
        const frame = list.find(j => isFrame(ids[j] as number));
        if (grid > 0 && frame !== undefined) {
          const kf = key(R[frame] as Rect, frame, a);
          base.set(v, kf - Math.floor(kf / grid) * grid);
        }
        vars.push(v);
        for (const j of list) lineOf[j] = v;
      }
      const lineCount = vars.length;
      const ext = (j: number) => size(R[j] as Rect, a) - half(j, a);
      const link = (p: number, q: number, gap: number) => {
        const u = lineOf[p] as Var;
        const v = lineOf[q] as Var;
        if (u !== v) cons.push(constraint(u, v, ext(p) + gap + half(q, a)));
      };
      // Order: every box wholly before another stays so. One light
      // variable for each place a box starts, in a chain, with each box
      // ending before the first such place at or after where it ended.
      const starts = [...new Set(O.map(r => lo(r, a)))].sort((p, q) => p - q);
      const marks = starts.map(s => variable(s, false, LIGHT));
      const markAt = new Map(starts.map((s, k) => [s, marks[k] as Var]));
      vars.push(...marks);
      for (let k = 1; k < marks.length; k++)
        cons.push(constraint(marks[k - 1] as Var, marks[k] as Var, 0));
      for (let j = 0; j < m; j++) {
        const o = O[j] as Rect;
        const end = lo(o, a) + size(o, a);
        let k = 0;
        let hi = starts.length;
        while (k < hi) {
          const mid = (k + hi) >> 1;
          if ((starts[mid] as number) < end - EPS) k = mid + 1;
          else hi = mid;
        }
        if (k < marks.length)
          cons.push(constraint(lineOf[j] as Var, marks[k] as Var, ext(j)));
        const own = markAt.get(lo(o, a)) as Var;
        cons.push(constraint(own, lineOf[j] as Var, half(j, a)));
      }
      for (const [p, q] of pairs[a] as [number, number, number][])
        link(p, q, TIDY_GAP);
      if (room) {
        const l = variable(lo(room, a), true);
        const r = variable(lo(room, a) + size(room, a), true);
        vars.push(l, r);
        for (let j = 0; j < m; j++) {
          if (fixed[j]) continue;
          cons.push(constraint(l, lineOf[j] as Var, half(j, a)));
          cons.push(constraint(lineOf[j] as Var, r, ext(j)));
        }
      }
      solve(vars, cons);

      // Whole units, or the grid; then anything a rounding brought too
      // close is pushed on until every constraint holds again.
      const place = new Map<Var, number>();
      vars.forEach((v, i) => {
        const p = position(v);
        if (v.fixed || i >= lineCount) place.set(v, v.fixed ? v.want : p);
        else if (grid > 0) {
          const b0 = base.get(v) ?? 0;
          place.set(v, b0 + Math.round((p - b0) / grid) * grid);
        } else
          place.set(
            v,
            resting.has(v) && Math.abs(p - v.want) < 1e-3
              ? v.want
              : Math.round(p)
          );
      });
      // Drift below a thousandth of a unit is the solver's, not a push.
      const up = (x: number, v: Var) => {
        const b0 = base.get(v) ?? 0;
        return grid > 0
          ? b0 + Math.ceil((x - b0) / grid - SLACK) * grid
          : Math.ceil(x - SLACK);
      };
      const lineVar = new Set(vars.slice(0, lineCount));
      const short = (c: Con) =>
        !c.right.fixed &&
        (place.get(c.right) as number) <
          (place.get(c.left) as number) + c.gap - SLACK;
      // Usually nothing is: then there is nothing to push.
      const order = cons.some(short)
        ? [...cons].sort(
            (p, q) =>
              (place.get(p.left) as number) - (place.get(q.left) as number)
          )
        : [];
      for (
        let pass = 0, moved = order.length > 0;
        moved && pass < vars.length;
        pass++
      ) {
        moved = false;
        for (const c of order) {
          const l = place.get(c.left) as number;
          const r = place.get(c.right) as number;
          if (r >= l + c.gap - SLACK || c.right.fixed) continue;
          place.set(
            c.right,
            lineVar.has(c.right) ? up(l + c.gap, c.right) : l + c.gap
          );
          moved = true;
        }
      }
      for (let j = 0; j < m; j++) {
        if (fixed[j]) continue;
        setLo(
          at[j] as Rect,
          a,
          (place.get(lineOf[j] as Var) as number) - half(j, a)
        );
      }
    }
  }
}

function inset(r: Rect, pad: readonly [number, number, number, number]): Rect {
  const [t, right, b, l] = pad;
  return {
    x: r.x + l,
    y: r.y + t,
    w: Math.max(0, r.w - l - right),
    h: Math.max(0, r.h - t - b),
  };
}
