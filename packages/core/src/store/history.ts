/* How history holds its undo steps.

   A step is the inverse of what an action did, as `applyOps` returned it:
   structural ops (add back, remove, reorder), then `replace` ops that put
   each changed element back as it was. Those replaced elements are the bulk
   of history's memory, and most of an old element is usually the same as
   the element the document now holds: a move changes `x` and `y` and keeps
   the label, the size and the style. So a finished step is packed against
   the document it undoes: a `replace` keeps only the keys whose values
   differ from the current element's, the keys to drop (those the element
   gained since), and the old key order where it differs. `style` and
   `meta` are compared one key deep, so undoing a fill puts back the old
   fill and leaves a stroke set later alone, and a `style` left empty by
   the undo goes when the old element had none. Unpacking against the same
   document (history is linear, so undo always meets the document the step
   was packed against, byte for byte) gives the old element back exactly,
   key order included. Runs of elements that differ in the same keys share
   one key list and store their values in one flat array, so moving 2,000
   nodes costs an id and two numbers per node.

   Rows are kept part by part: a step that changed a box's rows keeps its
   rows before and after, and its undo carries that change alone onto the
   rows the box has then (`mergeRows`), so a row put back by undo comes
   back among rows written since, and those stay. An element put back by
   an `add` keeps the element its list had before it, and goes after that
   one wherever it is now, so a card put back in a column whose cards were
   added to or taken from since keeps its turn.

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
import type { AddOp, Op, ReplaceOp } from '../ops/types';
import { mergeRows } from '../stream/rows';

/** Elements of one kind whose replaces differ from the current elements in
 *  the same way. A key of `style` or `meta` is written `style.fill`. */
interface Run {
  kind: ElementKind;
  /** The keys to set. */
  keys: readonly string[];
  ids: Id[];
  /** `keys.length` values per id, in order; numbers alone are kept in a
   *  typed array, so each costs 8 bytes however the engine would box it. */
  vals: unknown[] | Float64Array;
  /** The keys to take off, which the old elements did not have. `style` or
   *  `meta` alone takes the group off only once nothing is left in it, so
   *  what was set there since stays. Absent: none. */
  drop?: readonly string[];
  /** The old order of the keys, by group (`''` for the element's own),
   *  where it differs from the current one. Keys not named keep their own
   *  order after those named. Absent: the current order. */
  order?: Readonly<Record<string, readonly string[]>>;
}

/** An `add` that puts an element back, with the element before it in its
 *  list when the step was packed (null: it was first), which it goes after
 *  again wherever that one is then. */
interface Put {
  put: AddOp;
  after: Id | null;
}

/** A finished step's ops, packed against the document they undo. */
export type Packed = readonly (Op | Run | Put)[];

/** A box's rows a step changed: as the step left them and as they were. */
class RowsBack {
  readonly now: readonly (readonly string[])[] | undefined;
  readonly was: readonly (readonly string[])[] | undefined;
  constructor(
    now: readonly (readonly string[])[] | undefined,
    was: readonly (readonly string[])[] | undefined
  ) {
    this.now = now;
    this.was = was;
  }
}

/** The key that holds a box's rows. */
const ROWS = 'compartments';

function isRowList(v: unknown): v is string[][] {
  return Array.isArray(v) && v.every(Array.isArray);
}

type Rec = Record<string, unknown>;

/** The keys compared one key deep. */
const GROUPS = new Set(['style', 'meta']);

function replaced(op: ReplaceOp): [ElementKind, Rec] {
  if (op.node) return ['node', op.node as unknown as Rec];
  if (op.group) return ['group', op.group as unknown as Rec];
  return ['edge', op.edge as unknown as Rec];
}

function sameKeys(
  a: readonly string[] | undefined,
  b: readonly string[] | undefined
): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function sameOrder(a: Run['order'], b: Run['order']): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const ka = Object.keys(a);
  return sameKeys(ka, Object.keys(b)) && ka.every(k => sameKeys(a[k], b[k]));
}

function isRec(v: unknown): v is Rec {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const has = (o: Rec, k: string): boolean => Object.hasOwn(o, k);

/** Sets a key, `__proto__` included, as an own property. */
function put(o: Rec, k: string, v: unknown): void {
  if (k === '__proto__')
    Object.defineProperty(o, k, {
      value: v,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  else o[k] = v;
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

/** How an old element differs from the current one. */
interface Diff {
  keys: string[];
  vals: unknown[];
  drop?: string[];
  order?: Record<string, readonly string[]>;
}

function setKey(d: Diff, key: string, value: unknown): void {
  d.keys.push(key);
  d.vals.push(value);
}

function dropKey(d: Diff, key: string): void {
  if (d.drop) d.drop.push(key);
  else d.drop = [key];
}

function keepOrder(d: Diff, group: string, keys: readonly string[]): void {
  d.order = { ...d.order, [group]: keys };
}

/** The keys of `style` or `meta` that differ, when the old element has the
 *  group; `cur` is the current group, if any. */
function diffInner(d: Diff, group: string, old: Rec, cur?: Rec): void {
  const ok = Object.keys(old);
  for (const k of ok)
    if (!cur || !has(cur, k) || !equal(old[k], cur[k]))
      setKey(d, `${group}.${k}`, old[k]);
  if (!cur) return;
  const ck = Object.keys(cur);
  for (const k of ck) if (!has(old, k)) dropKey(d, `${group}.${k}`);
  if (!sameKeys(ok, ck)) keepOrder(d, group, ok);
}

function diffOf(old: Rec, cur: Rec): Diff {
  const d: Diff = { keys: [], vals: [] };
  const ok = Object.keys(old);
  const ck = Object.keys(cur);
  for (const k of ok) {
    const o = old[k];
    const here = has(cur, k);
    const c = here ? cur[k] : undefined;
    if (here && equal(o, c)) continue;
    if (k === ROWS && isRowList(o) && (!here || isRowList(c)))
      setKey(d, k, new RowsBack(here ? (c as string[][]) : undefined, o));
    else if (
      GROUPS.has(k) &&
      isRec(o) &&
      (here ? isRec(c) : Object.keys(o).length > 0)
    )
      diffInner(d, k, o, here ? (c as Rec) : undefined);
    else setKey(d, k, o);
  }
  for (const k of ck) {
    if (has(old, k)) continue;
    const c = cur[k];
    if (k === ROWS && isRowList(c)) {
      setKey(d, k, new RowsBack(c, undefined));
      continue;
    }
    if (GROUPS.has(k) && isRec(c))
      for (const j of Object.keys(c)) dropKey(d, `${k}.${j}`);
    dropKey(d, k);
  }
  if (!sameKeys(ok, ck)) keepOrder(d, '', ok);
  return d;
}

function isRun(item: Op | Run | Put): item is Run {
  return !('op' in item) && !('put' in item);
}

function kindOf(op: AddOp): ElementKind {
  return op.node ? 'node' : op.group ? 'group' : 'edge';
}

/* The ids of a document's lists, followed through a step's ops in turn, to
   find the element each `add` comes after. Adds, removes, reorders and
   changes to fields are followed; after any other op that changes a list
   nothing is told any more, and each `add` keeps its place. */
class Lists {
  private readonly ids: Record<ElementKind, Id[]>;
  /** Each line's ends, so a box that goes takes its lines. */
  private readonly ends = new Map<Id, readonly unknown[]>();
  /** Nodes pinned to another, which a removal would take too. */
  private readonly pinned = new Set<unknown>();
  private lost = false;

  constructor(doc: DiagramDoc) {
    this.ids = {
      node: doc.nodes.map(n => n.id),
      edge: doc.edges.map(e => e.id),
      group: (doc.groups ?? []).map(g => g.id),
    };
    for (const e of doc.edges) this.ends.set(e.id, [e.from, e.to]);
    for (const n of doc.nodes) {
      if (n.lifeline !== undefined) this.pinned.add(n.lifeline);
      if (n.lifelineTo !== undefined) this.pinned.add(n.lifelineTo);
    }
  }

  /** The element before the place `op` puts its element: null at the
   *  start, undefined when not known. */
  before(op: AddOp): Id | null | undefined {
    const list = this.ids[kindOf(op)];
    const at = op.at as number;
    if (this.lost || at > list.length) return undefined;
    return at === 0 ? null : list[at - 1];
  }

  /** The place after `after` in the list `op` adds to, else its own. */
  after(after: Id | null, op: AddOp): number | undefined {
    if (this.lost) return op.at;
    if (after === null) return 0;
    const k = this.ids[kindOf(op)].indexOf(after);
    return k < 0 ? op.at : k + 1;
  }

  /** Follows `op`. */
  take(op: Op): void {
    if (this.lost) return;
    if (op.op === 'add') {
      const kind = kindOf(op);
      const el = (op.node ?? op.group ?? op.edge) as unknown as Rec;
      const list = this.ids[kind];
      list.splice(op.at ?? list.length, 0, el.id as Id);
      if (kind === 'edge') this.ends.set(el.id as Id, [el.from, el.to]);
      if (
        kind === 'node' &&
        (el.lifeline !== undefined || el.lifelineTo !== undefined)
      )
        this.lost = true;
    } else if (op.op === 'remove') {
      if (this.pinned.has(op.id)) {
        this.lost = true;
        return;
      }
      for (const kind of ['node', 'edge', 'group'] as const) {
        const list = this.ids[kind];
        const k = list.indexOf(op.id);
        if (k < 0) continue;
        list.splice(k, 1);
        if (kind !== 'edge')
          this.ids.edge = this.ids.edge.filter(
            e => !this.ends.get(e)?.includes(op.id)
          );
        return;
      }
    } else if (op.op === 'reorder') {
      for (const kind of ['node', 'edge', 'group'] as const) {
        const list = this.ids[kind];
        const k = list.indexOf(op.id);
        if (k < 0) continue;
        list.splice(k, 1);
        list.splice(op.to, 0, op.id);
        return;
      }
    } else if (op.op !== 'replace' && op.op !== 'update') this.lost = true;
  }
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
  const out: (Op | Run | Put)[] = [];
  let run: Run | undefined;
  const lists = new Lists(doc);
  for (const op of ops) {
    if (op.op === 'add' && op.at !== undefined) {
      const after = lists.before(op);
      lists.take(op);
      if (after !== undefined) {
        run = undefined;
        out.push({ put: op, after });
        continue;
      }
    } else lists.take(op);
    if (op.op === 'replace') {
      const [kind, old] = replaced(op);
      const cur = lookup(doc, old.id as Id);
      if (cur?.kind === kind) {
        const d = diffOf(old, cur.el as unknown as Rec);
        if (
          !run ||
          run.kind !== kind ||
          !sameKeys(run.keys, d.keys) ||
          !sameKeys(run.drop, d.drop) ||
          !sameOrder(run.order, d.order)
        ) {
          run = { kind, keys: d.keys, ids: [], vals: [] };
          if (d.drop) run.drop = d.drop;
          if (d.order) run.order = d.order;
          out.push(run);
        }
        run.ids.push(old.id as Id);
        for (const v of d.vals) (run.vals as unknown[]).push(v);
        continue;
      }
    }
    run = undefined;
    out.push(op);
  }
  for (const item of out) {
    if (!isRun(item)) continue;
    const vals = item.vals as unknown[];
    if (vals.length > 0 && vals.every(v => typeof v === 'number'))
      item.vals = Float64Array.from(vals as number[]);
    const twin = reuse.find(
      r => isRun(r) && r.kind === item.kind && sameKeys(r.ids, item.ids)
    ) as Run | undefined;
    if (twin) item.ids = twin.ids;
  }
  return out;
}

/** A copy of `o` with the keys `order` names first, in that order. */
function reorder(o: Rec, order: readonly string[]): Rec {
  const out: Rec = {};
  for (const k of order) if (has(o, k)) put(out, k, o[k]);
  for (const k of Object.keys(o)) if (!has(out, k)) put(out, k, o[k]);
  return out;
}

/** The group `g` of `el` as a copy of its own, made once per element. */
function own(el: Rec, g: string, copied: string[]): Rec {
  if (!copied.includes(g)) {
    copied.push(g);
    el[g] = isRec(el[g]) ? { ...el[g] } : {};
  }
  return el[g] as Rec;
}

/** The group a key belongs to and its key there, or undefined for a key of
 *  the element's own. */
function split(key: string): [string, string] | undefined {
  const dot = key.indexOf('.');
  if (dot < 0) return undefined;
  const g = key.slice(0, dot);
  return GROUPS.has(g) ? [g, key.slice(dot + 1)] : undefined;
}

/** The ops `pack` was given, from the same document. */
export function unpack(packed: Packed, doc: DiagramDoc): Op[] {
  const out: Op[] = [];
  const lists = new Lists(doc);
  for (const item of packed) {
    if ('put' in item) {
      const at = lists.after(item.after, item.put);
      const op = at === item.put.at ? item.put : { ...item.put, at };
      lists.take(op);
      out.push(op);
      continue;
    }
    if ('op' in item) {
      lists.take(item);
      out.push(item);
      continue;
    }
    const { kind, keys, ids, vals, drop, order } = item;
    const copied: string[] = [];
    for (let i = 0; i < ids.length; i++) {
      copied.length = 0;
      let el: Rec = { ...(lookup(doc, ids[i] as Id)?.el as unknown as Rec) };
      for (let k = 0; k < keys.length; k++) {
        const key = keys[k] as string;
        const v = vals[i * keys.length + k];
        const at = split(key);
        if (at) put(own(el, at[0], copied), at[1], v);
        else if (v instanceof RowsBack) {
          const rows = mergeRows(
            v.now,
            el[key] as string[][] | undefined,
            v.was,
            false
          );
          if (rows.length > 0 || v.was) put(el, key, rows);
          else delete el[key];
        } else put(el, key, v);
      }
      if (drop)
        for (const key of drop) {
          const at = split(key);
          if (at) {
            // A group the step's key was the last of goes, as the ops
            // take off a `style` or `meta` an unset leaves empty: what
            // was there before was written over or taken since.
            if (!isRec(el[at[0]])) continue;
            const g = own(el, at[0], copied);
            delete g[at[1]];
            if (Object.keys(g).length === 0) delete el[at[0]];
          } else if (!GROUPS.has(key)) delete el[key];
          else {
            const g = el[key];
            if (!isRec(g) || Object.keys(g).length === 0) delete el[key];
          }
        }
      if (order) {
        for (const g of GROUPS) {
          const o = order[g];
          const inner = el[g];
          if (o && isRec(inner)) el[g] = reorder(inner, o);
        }
        if (order['']) el = reorder(el, order['']);
      }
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
  group: ['group'],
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

/* A writing: text that arrives while a person edits is one step, beneath
   every step the person makes while it is open. Until it is undone it is
   kept as a record, not as ops: the ids it added, and the first value of
   each field it set on an element it did not add. Its undo is worked out
   from that record when it is undone, against the document as it is then,
   so whatever the writing added after a person's edits is taken too. */

/** What a writing found where it set a key that was not there. */
const ABSENT: unique symbol = Symbol('absent');

/** The first values a writing set on one element it did not add. */
interface Firsts {
  kind: ElementKind;
  /** By key, `style.fill` for a key of `style` or `meta`; `ABSENT` where
   *  there was none. A group key alone (`style`) is `ABSENT` when the
   *  element had no such group, so it goes once nothing is left in it. */
  keys: Map<string, unknown>;
  /** The element as it was and its place, when the writing removed it. */
  gone?: { el: Rec; at: number };
}

/** What a writing did, kept while it can still grow. */
export interface WritingRecord {
  /** Ids it added that it has not taken back. */
  added: Set<Id>;
  /** What it first set on elements it did not add, by id. */
  first: Map<Id, Firsts>;
  /** What it first set on the document's own fields. */
  doc: Map<string, unknown>;
}

/** An empty record. */
export function writingRecord(): WritingRecord {
  return { added: new Set(), first: new Map(), doc: new Map() };
}

/** Records the first value of each key `old` and `cur` differ in, one key
 *  deep in `style` and `meta`, where `keys` has none yet. */
function firstValues(
  keys: Map<string, unknown>,
  old: Rec,
  cur: Rec,
  skip?: ReadonlySet<string>
): void {
  const note = (k: string, v: unknown) => {
    if (!keys.has(k)) keys.set(k, v);
  };
  for (const k of new Set([...Object.keys(old), ...Object.keys(cur)])) {
    if (skip?.has(k)) continue;
    const o = has(old, k) ? old[k] : ABSENT;
    const c = has(cur, k) ? cur[k] : ABSENT;
    if (o !== ABSENT && c !== ABSENT && equal(o, c)) continue;
    if (
      GROUPS.has(k) &&
      (o === ABSENT || isRec(o)) &&
      (c === ABSENT || isRec(c))
    ) {
      const oi = o === ABSENT ? {} : (o as Rec);
      const ci = c === ABSENT ? {} : (c as Rec);
      if (o === ABSENT) note(k, ABSENT);
      for (const j of new Set([...Object.keys(oi), ...Object.keys(ci)]))
        if (!(has(oi, j) && has(ci, j) && equal(oi[j], ci[j])))
          note(`${k}.${j}`, has(oi, j) ? oi[j] : ABSENT);
    } else note(k, o);
  }
}

const LISTS = { node: 'nodes', edge: 'edges', group: 'groups' } as const;
const DOC_LISTS: ReadonlySet<string> = new Set(['nodes', 'edges', 'groups']);

/**
 * Records in `w` what one batch did, from its inverse and the documents
 * before and after it, and gives the ids of the elements it added or
 * changed.
 */
export function recordWriting(
  w: WritingRecord,
  inverse: readonly Op[],
  before: DiagramDoc,
  after: DiagramDoc
): Id[] {
  const touched: Id[] = [];
  for (const op of inverse) {
    if (op.op === 'remove') {
      // The batch added it.
      if (!lookup(before, op.id)) w.added.add(op.id);
      touched.push(op.id);
    } else if (op.op === 'add') {
      const kind: ElementKind = op.node ? 'node' : op.group ? 'group' : 'edge';
      const el = (op.node ?? op.group ?? op.edge) as unknown as Rec;
      const id = el.id as Id;
      if (w.added.delete(id)) continue;
      const f: Firsts = w.first.get(id) ?? { kind, keys: new Map() };
      f.gone ??= { el, at: op.at ?? before[LISTS[kind]]?.length ?? 0 };
      w.first.set(id, f);
    } else if (op.op === 'replace') {
      const [kind, old] = replaced(op);
      const id = old.id as Id;
      touched.push(id);
      if (w.added.has(id)) continue;
      const cur = lookup(after, id);
      if (!cur) continue;
      const f: Firsts = w.first.get(id) ?? { kind, keys: new Map() };
      // An element put back after it was removed is compared with what
      // it was when the writing first removed it.
      const was = f.gone && !lookup(before, id) ? f.gone.el : old;
      firstValues(f.keys, was, cur.el as unknown as Rec);
      w.first.set(id, f);
    } else if (op.op === 'document')
      firstValues(
        w.doc,
        before as unknown as Rec,
        after as unknown as Rec,
        DOC_LISTS
      );
  }
  return touched;
}

/** `el` with the keys of `keys` put back to their first values. */
function withFirsts(el: Rec, keys: ReadonlyMap<string, unknown>): Rec {
  const out: Rec = { ...el };
  const copied: string[] = [];
  const emptied: string[] = [];
  for (const [key, v] of keys) {
    const at = split(key);
    if (at) {
      const g = own(out, at[0], copied);
      if (v === ABSENT) delete g[at[1]];
      else put(g, at[1], v);
    } else if (v === ABSENT) {
      if (GROUPS.has(key)) emptied.push(key);
      else delete out[key];
    } else put(out, key, v);
  }
  // A group the element did not have goes when nothing is left in it; one
  // left empty by a key the element did have stays as it was.
  for (const g of GROUPS) {
    const inner = out[g];
    if (
      isRec(inner) &&
      Object.keys(inner).length === 0 &&
      (emptied.includes(g) || !has(el, g))
    )
      delete out[g];
  }
  return out;
}

/**
 * The ops that undo a writing, worked out against `doc`: remove every
 * element it added that is still there, put back what it removed, and put
 * the first value back on each field it set elsewhere. An element that is
 * gone is passed over.
 */
export function undoWriting(w: WritingRecord, doc: DiagramDoc): Op[] {
  const out: Op[] = [];
  const gone = new Set<Id>();
  const edgesAt = (id: Id) => {
    for (const e of doc.edges) if (e.from === id || e.to === id) gone.add(e.id);
  };
  const takeNode = (id: Id) => {
    if (gone.has(id)) return;
    gone.add(id);
    edgesAt(id);
    for (const n of doc.nodes)
      if (n.lifeline === id || n.lifelineTo === id) takeNode(n.id);
  };
  for (const kind of ['edge', 'node', 'group'] as const)
    for (const id of w.added) {
      const found = lookup(doc, id);
      if (found?.kind !== kind || gone.has(id)) continue;
      out.push({ op: 'remove', id });
      if (kind === 'node') takeNode(id);
      else {
        gone.add(id);
        if (kind === 'group') edgesAt(id);
      }
    }
  // What it removed comes back: groups, then nodes, then edges, so that
  // what each refers to is there first.
  for (const kind of ['group', 'node', 'edge'] as const)
    for (const [id, f] of w.first)
      if (f.kind === kind && f.gone && !lookup(doc, id))
        out.push({
          op: 'add',
          [kind]: withFirsts(f.gone.el, f.keys),
          at: f.gone.at,
        } as unknown as Op);
  for (const [id, f] of w.first) {
    const found = lookup(doc, id);
    if (!found || gone.has(id) || found.kind !== f.kind || f.keys.size === 0)
      continue;
    const el = found.el as unknown as Rec;
    const next = withFirsts(el, f.keys);
    if (!equal(next, el))
      out.push({ op: 'replace', [f.kind]: next } as unknown as ReplaceOp);
  }
  if (w.doc.size > 0) {
    const set: Rec = {};
    const unset: string[] = [];
    const cur = doc as unknown as Rec;
    const next = withFirsts(cur, w.doc);
    for (const k of new Set([...Object.keys(cur), ...Object.keys(next)])) {
      if (DOC_LISTS.has(k)) continue;
      if (!has(next, k)) unset.push(k);
      else if (!has(cur, k) || !equal(cur[k], next[k])) set[k] = next[k];
    }
    if (unset.length > 0 || Object.keys(set).length > 0)
      out.push({
        op: 'document',
        ...(Object.keys(set).length > 0 ? { set } : {}),
        ...(unset.length > 0 ? { unset } : {}),
      });
  }
  return out;
}

/** The fields of an element that name another. */
const REFS = ['from', 'to', 'group', 'lifeline', 'lifelineTo'] as const;

function content(op: Op): Rec | undefined {
  if (op.op === 'add' || op.op === 'replace')
    return (op.node ?? op.group ?? op.edge) as unknown as Rec | undefined;
  return undefined;
}

/**
 * Adds to `into` the ids `ops` name: the elements they act on and, with
 * `refs`, the elements those refer to (the ends of a line put back, the
 * frame of a node put back).
 */
export function namedIds(
  ops: readonly (Op | Run | Put)[],
  into: Set<Id>,
  refs = true
): Set<Id> {
  for (const item of ops) {
    const op = 'put' in item ? item.put : item;
    if (!('op' in op)) {
      for (const id of op.ids) into.add(id);
      if (refs) {
        const n = op.keys.length;
        op.keys.forEach((k, i) => {
          if (!(REFS as readonly string[]).includes(k)) return;
          for (let j = i; j < op.vals.length; j += n) {
            const v = op.vals[j];
            if (typeof v === 'string') into.add(v);
          }
        });
      }
      continue;
    }
    const c = content(op);
    if (c) {
      if (typeof c.id === 'string') into.add(c.id);
      if (refs)
        for (const k of REFS) if (typeof c[k] === 'string') into.add(c[k]);
    } else if ('id' in op && typeof op.id === 'string') into.add(op.id);
    else if (op.op === 'move' || op.op === 'group')
      for (const id of op.ids) into.add(id);
    if (op.op === 'connect' && refs) {
      into.add(op.from);
      into.add(op.to);
      if (op.edge?.id) into.add(op.edge.id);
    }
  }
  return into;
}
