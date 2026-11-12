/* Checks on an arrangement, for tests: what must hold whatever the input.
   Each returns a list of problems, empty when all is well, so a failing
   test says what broke and where. */

import type { ArrangeInput, Arrangement, Placed, Rect } from './types';

/** Whether two boxes share some area; touching edges do not count. */
export function overlaps(a: Rect, b: Rect, slack = 1e-6): boolean {
  return (
    a.x < b.x + b.w - slack &&
    b.x < a.x + a.w - slack &&
    a.y < b.y + b.h - slack &&
    b.y < a.y + a.h - slack
  );
}

function inside(outer: Rect, inner: Rect): boolean {
  const s = 1e-6;
  return (
    inner.x >= outer.x - s &&
    inner.y >= outer.y - s &&
    inner.x + inner.w <= outer.x + outer.w + s &&
    inner.y + inner.h <= outer.y + outer.h + s
  );
}

/** The frames round each box and frame, by id. */
function ancestors(input: ArrangeInput): Map<string, Set<string>> {
  const parent = new Map<string, string>();
  for (const f of input.frames ?? []) if (f.frame) parent.set(f.id, f.frame);
  for (const b of input.boxes) if (b.frame) parent.set(b.id, b.frame);
  const out = new Map<string, Set<string>>();
  for (const id of [
    ...input.boxes.map(b => b.id),
    ...(input.frames ?? []).map(f => f.id),
  ]) {
    const up = new Set<string>();
    for (let p = parent.get(id); p && !up.has(p); p = parent.get(p)) up.add(p);
    out.set(id, up);
  }
  return out;
}

/** Every pair of things that overlap: two boxes, two frames neither of
 *  which holds the other, or a box and a frame that does not hold it.
 *  Pairs that can never move (pinned boxes, frames holding one) are left
 *  out: nothing may move them apart. */
export function overlapProblems(
  input: ArrangeInput,
  out: Arrangement
): string[] {
  const up = ancestors(input);
  // Pinned boxes, and frames holding them, can never move.
  const pinned = new Set(input.boxes.filter(b => b.pinned).map(b => b.id));
  for (const b of input.boxes)
    if (b.pinned) for (const f of up.get(b.id) ?? []) pinned.add(f);
  const all: Placed[] = [...out.boxes, ...out.frames];
  const problems: string[] = [];
  const order = [...all].sort((p, q) => p.x - q.x);
  for (let a = 0; a < order.length; a++) {
    const p = order[a] as Placed;
    for (let b = a + 1; b < order.length; b++) {
      const q = order[b] as Placed;
      if (q.x >= p.x + p.w) break;
      if (pinned.has(p.id) && pinned.has(q.id)) continue;
      if (up.get(p.id)?.has(q.id) || up.get(q.id)?.has(p.id)) continue;
      if (overlaps(p, q)) problems.push(`${p.id} overlaps ${q.id}`);
    }
  }
  return problems;
}

/** Every pinned box that moved. */
export function pinnedMoved(input: ArrangeInput, out: Arrangement): string[] {
  const at = new Map(out.boxes.map(b => [b.id, b]));
  return input.boxes
    .filter(b => b.pinned)
    .filter(b => at.get(b.id)?.x !== b.x || at.get(b.id)?.y !== b.y)
    .map(b => `${b.id} moved`);
}

/** Every box or frame that is not inside the frame that holds it. */
export function outsideFrames(input: ArrangeInput, out: Arrangement): string[] {
  const frame = new Map(out.frames.map(f => [f.id, f]));
  const at = new Map([...out.boxes, ...out.frames].map(b => [b.id, b]));
  const problems: string[] = [];
  for (const x of [...input.boxes, ...(input.frames ?? [])]) {
    const f = x.frame === undefined ? undefined : frame.get(x.frame);
    const r = at.get(x.id);
    if (f && r && !inside(f, r)) problems.push(`${x.id} is outside ${f.id}`);
  }
  return problems;
}

/** The checks every arrangement must pass. */
export function arrangementProblems(
  input: ArrangeInput,
  out: Arrangement
): string[] {
  return [
    ...overlapProblems(input, out),
    ...pinnedMoved(input, out),
    ...outsideFrames(input, out),
  ];
}

/** The box of `id`. */
export function boxOf(out: Arrangement, id: string): Placed {
  const b =
    out.boxes.find(x => x.id === id) ?? out.frames.find(x => x.id === id);
  if (!b) throw new Error(`no ${id}`);
  return b;
}
