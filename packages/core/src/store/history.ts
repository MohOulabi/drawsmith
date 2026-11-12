/* How history holds its undo steps.

   A step is the inverse of what an action did, as `applyOps` returned it:
   structural ops (add back, remove, reorder), then `replace` ops that put
   each changed element back as it was. Those replaced elements are the bulk
   of history's memory, and most of an old element is usually the same as
   the element the document now holds: a move changes `x` and `y` and keeps
   the label, the size and the style. So a finished step is packed against
   the document it undoes: a `replace` whose old element has the same keys,
   in the same order, as the current one keeps only the values that differ.
   Unpacking against the same document (history is linear, so undo always
   meets the document the step was packed against, byte for byte) gives the
   old element back exactly. Runs of elements that differ in the same keys
   share one key list and store their values in one flat array, so moving
   2,000 nodes costs an id and two numbers per node.

   While an action is still open (a gesture, a transaction), its frames'
   inverses pile up. A long drag would keep one old copy of every moved
   element per frame, so when every op of a frame is a `replace` that leaves
   the element's references and shape alone, a later frame's `replace` of an
   element the step already restores is dropped: the earlier one runs after
   it and wins, and since no reference changes in between, every op is
   checked against the same structure either way. */

import { lookup } from '../commands/model';
import type { ElementKind } from '../commands/types';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Id,
} from '../model/types';
import type { Op, ReplaceOp } from '../ops/types';

/** Elements of one kind whose replaces differ from the current elements in
 *  the same keys. */
interface Run {
  kind: ElementKind;
  keys: readonly string[];
  ids: Id[];
  /** `keys.length` values per id, in order; numbers alone are kept in a
   *  typed array, so each costs 8 bytes however the engine would box it. */
  vals: unknown[] | Float64Array;
}

/** A finished step's ops, packed against the document they undo. */
export type Packed = readonly (Op | Run)[];

type Rec = Record<string, unknown>;

function replaced(op: ReplaceOp): [ElementKind, Rec] {
  if (op.node) return ['node', op.node as unknown as Rec];
  if (op.group) return ['group', op.group as unknown as Rec];
  return ['edge', op.edge as unknown as Rec];
}

function sameKeys(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** True when two JSON values are equal: the same object, or copies. */
function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (!sameKeys(ka, kb)) return false;
  return ka.every(k => equal((a as Rec)[k], (b as Rec)[k]));
}

/**
 * Packs `ops` against `doc`, the document they apply to. A value equal to
 * the current one is not kept even when it is a copy (an undo puts back
 * copies), and a list of ids equal to one in `reuse` (the step before, which
 * often touched the same elements) is shared with it.
 */
export function pack(
  ops: readonly Op[],
  doc: DiagramDoc,
  reuse: Packed = []
): Packed {
  const out: (Op | Run)[] = [];
  let run: Run | undefined;
  for (const op of ops) {
    if (op.op === 'replace') {
      const [kind, old] = replaced(op);
      const cur = lookup(doc, old.id as Id);
      const keys = Object.keys(old);
      if (cur?.kind === kind) {
        const el = cur.el as unknown as Rec;
        if (sameKeys(keys, Object.keys(el))) {
          const diff = keys.filter(k => !equal(old[k], el[k]));
          if (!run || run.kind !== kind || !sameKeys(run.keys, diff)) {
            run = { kind, keys: diff, ids: [], vals: [] };
            out.push(run);
          }
          run.ids.push(old.id as Id);
          for (const k of diff) (run.vals as unknown[]).push(old[k]);
          continue;
        }
      }
    }
    run = undefined;
    out.push(op);
  }
  for (const item of out) {
    if ('op' in item) continue;
    const vals = item.vals as unknown[];
    if (vals.length > 0 && vals.every(v => typeof v === 'number'))
      item.vals = Float64Array.from(vals as number[]);
    const twin = reuse.find(
      r => !('op' in r) && r.kind === item.kind && sameKeys(r.ids, item.ids)
    ) as Run | undefined;
    if (twin) item.ids = twin.ids;
  }
  return out;
}

/** The ops `pack` was given, from the same document. */
export function unpack(packed: Packed, doc: DiagramDoc): Op[] {
  const out: Op[] = [];
  for (const item of packed) {
    if ('op' in item) {
      out.push(item);
      continue;
    }
    const { kind, keys, ids, vals } = item;
    for (let i = 0; i < ids.length; i++) {
      const el = { ...(lookup(doc, ids[i] as Id)?.el as unknown as Rec) };
      for (let k = 0; k < keys.length; k++)
        el[keys[k] as string] = vals[i * keys.length + k];
      out.push({ op: 'replace', [kind]: el } as unknown as ReplaceOp);
    }
  }
  return out;
}

/** An action still being recorded. */
export interface Open {
  /** The inverse so far, newest first. */
  ops: Op[];
  /** True while every op is a `replace` that keeps references and shape. */
  plain: boolean;
  /** Ids the ops restore, while `plain`. */
  ids: Set<Id>;
}

const FIXED: Record<ElementKind, readonly string[]> = {
  node: ['shape', 'lifeline', 'lifelineTo', 'group'],
  group: ['parent'],
  edge: ['from', 'to', 'variant'],
};

/** True when `op` is a `replace` whose element, in `doc`, has the same
 *  references, shape and variant as the content it puts back. */
function isPlain(op: Op, doc: DiagramDoc): boolean {
  if (op.op !== 'replace') return false;
  const [kind, old] = replaced(op);
  const cur = lookup(doc, old.id as Id);
  if (cur?.kind !== kind) return false;
  const el = cur.el as
    | DiagramNode
    | DiagramEdge
    | DiagramGroup as unknown as Rec;
  return FIXED[kind].every(k => old[k] === el[k]);
}

/** Adds a batch's inverse to an open action; `doc` is the document the batch
 *  produced. */
export function absorb(
  open: Open,
  inverse: readonly Op[],
  doc: DiagramDoc
): void {
  if (open.plain && inverse.every(op => isPlain(op, doc))) {
    // The last replace of an element wins, so keep the last of each id:
    // the older step's, else the last in this batch.
    const fresh: Op[] = [];
    for (let i = inverse.length - 1; i >= 0; i--) {
      const op = inverse[i] as ReplaceOp;
      const id = replaced(op)[1].id as Id;
      if (open.ids.has(id)) continue;
      open.ids.add(id);
      fresh.push(op);
    }
    open.ops = fresh.reverse().concat(open.ops);
    return;
  }
  open.plain = false;
  open.ids.clear();
  open.ops = inverse.concat(open.ops);
}
