/*
 * Separation constraints along one axis, solved with the least weighted
 * squared movement: each variable wants to stay at `want`, and each
 * constraint says `left + gap <= right`.
 *
 * Ported from the VPSC solver in WebCola (src/vpsc.ts, version 3.4.0,
 * https://github.com/tgdwyer/WebCola), copyright (c) 2013 Tim Dwyer, used
 * under the MIT licence (see THIRD-PARTY-NOTICES.md in this package). The
 * method is from "Fast Node Overlap Removal" by Tim Dwyer, Kim Marriott and
 * Peter J. Stuckey (Graph Drawing 2005).
 *
 * How it works: variables joined by constraints that are tight form blocks
 * that move as one, each block sitting where its members' total squared
 * movement is least. The most violated constraint is made tight by merging
 * the blocks on either side, and a block is split again where a tight
 * constraint is pulling rather than pushing (its Lagrange multiplier is
 * negative), until nothing is violated and nothing wants to split.
 *
 * What changed from WebCola: variables may be fixed, which WebCola only
 * approximated with heavy weights. A block holding a fixed variable sits
 * where that variable must be, its multipliers are worked out from the
 * fixed variable outwards, and two blocks that are both fixed are never
 * merged (the constraint between them cannot be met, and is set aside as
 * WebCola sets aside a cycle). Scales and equality constraints, which
 * nothing here uses, are left out, and so is the debugging code. Only
 * + - * / are used, so the answer is the same in every engine.
 */

export interface Var {
  /** Where the variable wants to be. */
  want: number;
  weight: number;
  /** Must stay exactly at `want`. */
  fixed: boolean;
  /** Its place relative to its block. */
  offset: number;
  block: Block;
  cIn: Con[];
  cOut: Con[];
}

export interface Con {
  left: Var;
  right: Var;
  gap: number;
  /** The Lagrange multiplier, while working. */
  lm: number;
  active: boolean;
  /** Cannot be met: part of a cycle, or between two fixed blocks. */
  unsat: boolean;
}

interface Block {
  vars: Var[];
  /** Sums for the block's best position: of weight times offset, of weight
   *  times wanted place, and of weight. */
  ab: number;
  ad: number;
  a2: number;
  pos: number;
  fixed: Var | undefined;
  index: number;
}

const LM_TOLERANCE = -1e-4;
const ZERO = -1e-10;

/** A free variable that wants to be at `want`, or a fixed one. */
export function variable(want: number, fixed = false, weight = 1): Var {
  return {
    want,
    weight,
    fixed,
    offset: 0,
    block: undefined as unknown as Block,
    cIn: [],
    cOut: [],
  };
}

/** The constraint `left + gap <= right`. */
export function constraint(left: Var, right: Var, gap: number): Con {
  return { left, right, gap, lm: 0, active: false, unsat: false };
}

/** Where a variable is now. */
export function position(v: Var): number {
  return v.block.pos + v.offset;
}

function slack(c: Con): number {
  return c.unsat
    ? Number.MAX_VALUE
    : position(c.right) - c.gap - position(c.left);
}

function setPos(b: Block): void {
  b.pos = b.fixed ? b.fixed.want - b.fixed.offset : (b.ad - b.ab) / b.a2;
}

function addVar(b: Block, v: Var): void {
  v.block = b;
  b.vars.push(v);
  b.ab += v.weight * v.offset;
  b.ad += v.weight * v.want;
  b.a2 += v.weight;
  if (v.fixed && !b.fixed) b.fixed = v;
  setPos(b);
}

function newBlock(v: Var): Block {
  v.offset = 0;
  const b: Block = {
    vars: [],
    ab: 0,
    ad: 0,
    a2: 0,
    pos: 0,
    fixed: undefined,
    index: 0,
  };
  addVar(b, v);
  return b;
}

/** Visits the active constraints of `v`, except the one back to `prev`. */
function eachActive(
  v: Var,
  prev: Var | null,
  f: (c: Con, next: Var) => void
): void {
  for (const c of v.cOut) if (c.active && c.right !== prev) f(c, c.right);
  for (const c of v.cIn) if (c.active && c.left !== prev) f(c, c.left);
}

/** Sets the multiplier of every active constraint below `v` in the tree
 *  of tight constraints, reached from `u`, and returns the pull on `v`. */
function computeLm(v: Var, u: Var | null, post: (c: Con) => void): number {
  let dfdv = 2 * v.weight * (position(v) - v.want);
  eachActive(v, u, (c, next) => {
    const d = computeLm(next, v, post);
    dfdv += d;
    c.lm = next === c.right ? d : -d;
    post(c);
  });
  return dfdv;
}

/** The tight constraint with the least multiplier, rooted where the block
 *  is held: at its fixed variable when it has one. */
function findMinLm(b: Block): Con | undefined {
  let m: Con | undefined;
  computeLm(b.fixed ?? (b.vars[0] as Var), null, c => {
    if (m === undefined || c.lm < m.lm) m = c;
  });
  return m;
}

function findPath(
  v: Var,
  prev: Var | null,
  to: Var,
  visit: (c: Con, next: Var) => void
): boolean {
  let found = false;
  eachActive(v, prev, (c, next) => {
    if (!found && (next === to || findPath(next, v, to, visit))) {
      found = true;
      visit(c, next);
    }
  });
  return found;
}

function directedPath(u: Var, v: Var): boolean {
  if (u === v) return true;
  for (let i = u.cOut.length - 1; i >= 0; i--) {
    const c = u.cOut[i] as Con;
    if (c.active && directedPath(c.right, v)) return true;
  }
  return false;
}

function populate(b: Block, v: Var, prev: Var | null): void {
  eachActive(v, prev, (c, next) => {
    next.offset = v.offset + (next === c.right ? c.gap : -c.gap);
    addVar(b, next);
    populate(b, next, v);
  });
}

function splitBlock(start: Var): Block {
  const b = newBlock(start);
  populate(b, start, null);
  return b;
}

function split(c: Con): [Block, Block] {
  c.active = false;
  return [splitBlock(c.left), splitBlock(c.right)];
}

/** Solves one set of variables and constraints in place: afterwards
 *  `position` gives each variable's place. Constraints that cannot be met
 *  are marked `unsat` and left unmet. */
export function solve(vars: Var[], cons: Con[]): void {
  for (const c of cons) {
    c.left.cOut.push(c);
    c.right.cIn.push(c);
  }
  const inactive = cons.slice();
  const list: Block[] = [];
  const insert = (b: Block) => {
    b.index = list.length;
    list.push(b);
  };
  const remove = (b: Block) => {
    const last = list.pop() as Block;
    if (b !== last) {
      list[b.index] = last;
      last.index = b.index;
    }
  };
  for (const v of vars) insert(newBlock(v));

  const merge = (c: Con) => {
    const l = c.left.block;
    const r = c.right.block;
    const dist = c.right.offset - c.left.offset - c.gap;
    const [into, from, d] =
      l.vars.length < r.vars.length ? [r, l, dist] : [l, r, -dist];
    c.active = true;
    for (const v of from.vars) {
      v.offset += d;
      addVar(into, v);
    }
    setPos(into);
    remove(from);
  };

  const mostViolated = (): Con | undefined => {
    let min = Number.MAX_VALUE;
    let found: Con | undefined;
    let at = inactive.length;
    for (let i = 0; i < inactive.length; i++) {
      const c = inactive[i] as Con;
      if (c.unsat) continue;
      const s = slack(c);
      if (s < min) {
        min = s;
        found = c;
        at = i;
      }
    }
    if (found && min < ZERO && !found.active) {
      inactive[at] = inactive[inactive.length - 1] as Con;
      inactive.pop();
    }
    return found;
  };

  const satisfy = () => {
    // Split every block where a tight constraint pulls.
    const n = list.length;
    for (let i = 0; i < n && i < list.length; i++) {
      const b = list[i] as Block;
      b.ab = b.ad = b.a2 = 0;
      const vs = b.vars;
      b.vars = [];
      b.fixed = undefined;
      for (const v of vs) addVar(b, v);
    }
    for (let i = 0; i < n && i < list.length; i++) {
      const b = list[i] as Block;
      const c = findMinLm(b);
      if (c && c.lm < LM_TOLERANCE) {
        const old = c.left.block;
        for (const nb of split(c)) insert(nb);
        remove(old);
        inactive.push(c);
      }
    }
    for (;;) {
      const c = mostViolated();
      if (!c || !(slack(c) < ZERO && !c.active)) break;
      const lb = c.left.block;
      const rb = c.right.block;
      if (lb !== rb) {
        if (lb.fixed && rb.fixed) c.unsat = true;
        else merge(c);
        continue;
      }
      if (directedPath(c.right, c.left)) {
        c.unsat = true;
        continue;
      }
      // The violated constraint lies within one block: split it first
      // where the multiplier on the path between the two ends is least.
      computeLm(lb.fixed ?? c.left, null, () => {});
      let m: Con | undefined;
      findPath(c.left, null, c.right, (k, next) => {
        if (k.right === next && (m === undefined || k.lm < m.lm)) m = k;
      });
      if (!m) {
        c.unsat = true;
        continue;
      }
      for (const nb of split(m)) insert(nb);
      remove(lb);
      inactive.push(m);
      if (slack(c) >= 0) inactive.push(c);
      else if (c.left.block.fixed && c.right.block.fixed) c.unsat = true;
      else merge(c);
    }
  };

  const cost = () => {
    let sum = 0;
    for (const v of vars) {
      const d = position(v) - v.want;
      sum += d * d * v.weight;
    }
    return sum;
  };

  satisfy();
  let last = Number.MAX_VALUE;
  let now = cost();
  for (let i = 0; i < 100 && Math.abs(last - now) > 1e-4; i++) {
    satisfy();
    last = now;
    now = cost();
  }
}
