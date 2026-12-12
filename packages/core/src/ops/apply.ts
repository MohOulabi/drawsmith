import type { Rec } from '../coerce/fields';
import { isRec, own } from '../coerce/fields';
import type { JsonCopy } from '../coerce/json';
import { jsonCopy } from '../coerce/json';
import type { Notes } from '../coerce/notes';
import { describe, finishNotes, note } from '../coerce/notes';
import { LIMITS } from '../model/constants';
import { END_FIELDS, ENDS } from '../model/ends';
import { RUN_FIELDS } from '../model/runs';
import type { DiagramDoc } from '../model/types';
import { formatPath } from '../schema/issues';
import type { Kind } from './content';
import {
  applySet,
  dropKeptLists,
  readElement,
  settleRuns,
  unsetPath,
  without,
} from './content';
import type { Shift } from './messages';
import { shiftAt, shiftPoint, shiftRange } from './messages';
import type { ApplyOpsResult, CreatedId, OpCode, OpIssue } from './result';
import type { Op } from './types';

/* How it works. A batch runs against a working copy of the document's top
   level: each list (nodes, edges, groups) is copied the first time an op
   changes it, and an element that changes is replaced by a new object, so
   everything else is shared with the input and the input is never written.
   Every op records what it did to the lists as primitive steps (insert,
   delete, reorder, replace, and the document's own fields). Its inverse is
   built from those steps: the structural ones undone in reverse order, then
   every element it changed put back as it was. Putting elements back last
   makes the inverse exact even where a rule cannot be run backwards, such
   as an index that named a removed message. A refusal throws inside and is
   caught at the top, which discards the working copy. */

class Refusal extends Error {
  issue: OpIssue;
  constructor(issue: OpIssue) {
    super(issue.message);
    this.issue = issue;
  }
}

function refuse(
  path: readonly PropertyKey[],
  code: OpCode,
  message: string
): never {
  throw new Refusal({ path: formatPath(path), code, message });
}

const LIST: Record<Kind, 'nodes' | 'groups' | 'edges'> = {
  node: 'nodes',
  group: 'groups',
  edge: 'edges',
};
const KINDS: readonly Kind[] = ['node', 'group', 'edge'];
const ARTICLE: Record<Kind, string> = {
  node: 'a node',
  group: 'a group',
  edge: 'an edge',
};
const PREFIX: Record<Kind, string> = { node: 'n', group: 'g', edge: 'e' };

/** The fields each op may have. */
const FIELDS: Record<string, readonly string[]> = {
  add: ['op', 'node', 'group', 'edge', 'at'],
  connect: ['op', 'from', 'to', 'edge', 'at'],
  update: ['op', 'id', 'set', 'unset'],
  replace: ['op', 'node', 'group', 'edge'],
  remove: ['op', 'id'],
  move: ['op', 'ids', 'by'],
  group: ['op', 'ids', 'group', 'at'],
  ungroup: ['op', 'id'],
  reorder: ['op', 'id', 'to'],
  document: ['op', 'set', 'unset', 'order'],
};

type Entry =
  | { t: 'ins'; id: string }
  | { t: 'del'; kind: Kind; at: number; el: Rec }
  | { t: 'mov'; id: string; from: number }
  | { t: 'chg'; kind: Kind; id: string; old: Rec }
  | { t: 'head'; old: Rec };

interface Slot {
  kind: Kind;
  el: Rec;
}

interface State {
  doc: Rec;
  lists: Record<Kind, Rec[]>;
  owned: Record<Kind, boolean>;
  byId: Map<string, Slot>;
  ops: readonly unknown[];
  copy: JsonCopy;
  notes: Notes;
  created: CreatedId[];
  /** Strings the batch uses as ids or references, which minting skips. */
  taken?: Set<string>;
  counters: Record<Kind, number>;
  /** What the current op did. */
  log: Entry[];
  /** Nodes holding message indices, as they were before the current op
   *  first changed the message order. */
  indexed?: Map<string, Rec>;
}

/**
 * Applies `ops` to `doc`, in order, and returns the new document with the
 * ops that undo the change.
 *
 * - `doc` must be valid (as `validateDoc` checks, and `coerceDoc` returns);
 *   the result is then valid too.
 * - The batch is atomic: if any op is refused, nothing is applied, and the
 *   result says which op and why. It never throws.
 * - The input document is never changed. Elements no op touched are the same
 *   objects in the result.
 * - `inverse` applied to the result gives back a document deep-equal to
 *   `doc`, with the same JSON bytes.
 * - The same document and ops give the same result, ids minted included.
 */
export function applyOps(
  doc: DiagramDoc,
  ops: readonly Op[] | readonly unknown[]
): ApplyOpsResult {
  const notes: Notes = { list: [], more: 0 };
  try {
    if (!Array.isArray(ops))
      refuse([], 'invalid-op', `Expected a list of ops, got ${describe(ops)}.`);
    if (ops.length === 0)
      return { ok: true, doc, inverse: [], created: [], notes: [] };
    const s = start(doc, ops, notes);
    const inverses: Op[][] = [];
    for (let i = 0; i < ops.length; i++) {
      s.log = [];
      s.indexed = undefined;
      applyOne(s, ops[i], i);
      inverses.push(inverseOf(s));
    }
    return {
      ok: true,
      doc: finish(s),
      inverse: inverses.reverse().flat(),
      created: s.created,
      notes: finishNotes(notes),
    };
  } catch (error) {
    const issue: OpIssue =
      error instanceof Refusal
        ? error.issue
        : {
            path: '',
            code: 'invalid-op',
            message: `The ops could not be read (${error instanceof Error ? error.message : 'unknown error'}).`,
          };
    return { ok: false, doc, issue, notes: finishNotes(notes) };
  }
}

function start(doc: DiagramDoc, ops: readonly unknown[], notes: Notes): State {
  const d = doc as unknown as Rec;
  const lists: Record<Kind, Rec[]> = {
    node: d.nodes as Rec[],
    group: (d.groups as Rec[] | undefined) ?? [],
    edge: d.edges as Rec[],
  };
  const byId = new Map<string, Slot>();
  for (const kind of KINDS)
    for (const el of lists[kind]) byId.set(el.id as string, { kind, el });
  return {
    doc: { ...d },
    lists,
    owned: { node: false, group: false, edge: false },
    byId,
    ops,
    copy: jsonCopy(notes),
    notes,
    created: [],
    counters: { node: 0, group: 0, edge: 0 },
    log: [],
  };
}

function finish(s: State): DiagramDoc {
  for (const kind of KINDS)
    if (s.owned[kind] && (kind !== 'group' || Object.hasOwn(s.doc, 'groups')))
      s.doc[LIST[kind]] = s.lists[kind];
  return s.doc as unknown as DiagramDoc;
}

// ------------------------------------------------------------ primitives ---

/** Records the document's own fields before the current op first changes
 *  them. */
function logHead(s: State): void {
  if (!s.log.some(e => e.t === 'head'))
    s.log.push({ t: 'head', old: { ...s.doc } });
}

/** The list of `kind`, copied once per batch before it is first written. */
function writable(s: State, kind: Kind): Rec[] {
  if (!s.owned[kind]) {
    s.lists[kind] = s.lists[kind].slice();
    s.owned[kind] = true;
  }
  if (kind === 'group' && !Object.hasOwn(s.doc, 'groups')) {
    logHead(s);
    s.doc.groups = s.lists.group;
  }
  return s.lists[kind];
}

function isMessage(el: Rec): boolean {
  return el.variant === 'message';
}

/** The message index an edge at `at` in `edges` has, or would have. */
function messageIndex(edges: Rec[], at: number): number {
  let k = 0;
  for (let a = 0; a < at; a++) if (isMessage(edges[a] as Rec)) k++;
  return k;
}

function insert(s: State, kind: Kind, at: number, el: Rec): void {
  const list = writable(s, kind);
  list.splice(at, 0, el);
  s.byId.set(el.id as string, { kind, el });
  s.log.push({ t: 'ins', id: el.id as string });
  if (kind === 'edge' && isMessage(el))
    shift(s, { t: 'insert', k: messageIndex(list, at) });
}

function removeAt(s: State, kind: Kind, at: number): void {
  const list = writable(s, kind);
  const el = list[at] as Rec;
  const k = kind === 'edge' && isMessage(el) ? messageIndex(list, at) : -1;
  list.splice(at, 1);
  s.byId.delete(el.id as string);
  s.log.push({ t: 'del', kind, at, el });
  if (k >= 0) shift(s, { t: 'remove', k });
}

function reorderTo(s: State, kind: Kind, from: number, to: number): void {
  const list = writable(s, kind);
  const el = list[from] as Rec;
  const i = kind === 'edge' && isMessage(el) ? messageIndex(list, from) : -1;
  list.splice(from, 1);
  list.splice(to, 0, el);
  s.log.push({ t: 'mov', id: el.id as string, from });
  if (i >= 0) {
    const j = messageIndex(list, to);
    if (i !== j) shift(s, { t: 'move', i, j });
  }
}

/** Replaces the element with id `id` by `next`, in place. */
function put(s: State, kind: Kind, id: string, next: Rec): void {
  const slot = s.byId.get(id) as Slot;
  const old = slot.el;
  const list = writable(s, kind);
  const at = list.indexOf(old);
  list[at] = next;
  slot.el = next;
  s.log.push({ t: 'chg', kind, id, old });
  if (kind === 'edge' && isMessage(old) !== isMessage(next))
    shift(s, {
      t: isMessage(next) ? 'insert' : 'remove',
      k: messageIndex(list, at),
    });
}

function holdsIndices(n: Rec): boolean {
  return (
    n.createAt !== undefined ||
    n.destroyAt !== undefined ||
    n.messageRange !== undefined ||
    n.branches !== undefined
  );
}

/** `n` with its message indices moved by `sh`, or undefined when none
 *  moves. */
function shifted(n: Rec, sh: Shift): Rec | undefined {
  let out: Rec | undefined;
  for (const key of ['createAt', 'destroyAt'])
    if (typeof n[key] === 'number') {
      const p = shiftPoint(sh, n[key] as number);
      if (p !== n[key]) {
        out ??= { ...n };
        out[key] = p;
      }
    }
  const r = n.messageRange;
  if (isRec(r)) {
    const [from, to] = shiftRange(sh, r.from as number, r.to as number);
    if (from !== r.from || to !== r.to) {
      out ??= { ...n };
      out.messageRange = { ...r, from, to };
    }
  }
  const branches = n.branches;
  if (Array.isArray(branches)) {
    let moved = false;
    const next = branches.map((b: Rec) => {
      const at = shiftAt(sh, b.at as number);
      if (at === b.at) return b;
      moved = true;
      return { ...b, at };
    });
    if (moved) {
      out ??= { ...n };
      out.branches = next;
    }
  }
  return out;
}

/** Keeps every message index in the document on its message. */
function shift(s: State, sh: Shift): void {
  if (!s.indexed) {
    s.indexed = new Map();
    for (const n of s.lists.node)
      if (holdsIndices(n)) s.indexed.set(n.id as string, n);
  }
  for (let a = 0; a < s.lists.node.length; a++) {
    const n = s.lists.node[a] as Rec;
    if (!holdsIndices(n)) continue;
    const next = shifted(n, sh);
    if (next) put(s, 'node', n.id as string, next);
  }
}

// ---------------------------------------------------------------- checks ---

function find(s: State, id: string, path: PropertyKey[]): Slot {
  const slot = s.byId.get(id);
  if (!slot)
    refuse(path, 'not-found', `No element has the id ${JSON.stringify(id)}.`);
  return slot;
}

/** Checks a reference and returns what it names. */
function target(
  s: State,
  ref: unknown,
  kinds: readonly Kind[],
  path: PropertyKey[],
  what: string
): Rec {
  const slot = s.byId.get(ref as string);
  if (!slot)
    refuse(
      path,
      'unknown-reference',
      `No element has the id ${JSON.stringify(ref)}.`
    );
  if (!kinds.includes(slot.kind))
    refuse(
      path,
      'wrong-reference',
      `${JSON.stringify(ref)} is ${ARTICLE[slot.kind]}; ${what}.`
    );
  return slot.el;
}

/** Where a problem with the given fields is reported: at the first of them
 *  the op wrote (in `set`, `unset` or content), or else where the caller
 *  would write the first. For a field that is missing, that is where the
 *  fix goes. */
type Where = (...fields: string[]) => PropertyKey[];

/**
 * A `Where` for an op that writes `written` under `base`. `top` names fields
 * the op holds at its own top level (`connect`'s `from` and `to`); `unset`
 * is a list of cleared fields and its path, for `update`.
 */
function where(
  base: PropertyKey[],
  written: Rec,
  top: readonly string[] = [],
  unset?: { list: string[]; path: PropertyKey[] }
): Where {
  return (...fields) => {
    for (const f of fields) {
      if (top.includes(f)) return [base[0] as number, f];
      if (Object.hasOwn(written, f)) return [...base, f];
      const k = unset ? unset.list.indexOf(f) : -1;
      if (k >= 0) return [...(unset?.path ?? []), k];
    }
    return [...base, fields[0] as string];
  };
}

/** Checks an element about to be written: its references, and the fields
 *  that come together. `old` is the element it replaces, if any; `at` says
 *  where in the op a problem is reported. */
function check(
  s: State,
  kind: Kind,
  el: Rec,
  old: Rec | undefined,
  at: Where
): void {
  if (kind === 'node') {
    if ((el.x === undefined) !== (el.y === undefined))
      refuse(
        at(el.x === undefined ? 'x' : 'y'),
        'incomplete-position',
        'x and y are set together or not at all.'
      );
    if (el.group !== undefined)
      target(s, el.group, ['group'], at('group'), 'a node belongs to a group');
    for (const key of PIN_KEYS) {
      if (el[key] === undefined) continue;
      const host =
        el[key] === el.id
          ? el
          : target(
              s,
              el[key],
              ['node'],
              at(key),
              `${key} names a lifeline node`
            );
      if (host.shape !== 'lifeline')
        refuse(
          at(key),
          'wrong-reference',
          `${JSON.stringify(el[key])} is not a lifeline (its shape is not "lifeline").`
        );
    }
    if (old?.shape === 'lifeline' && el.shape !== 'lifeline') {
      const pinned = s.lists.node.find(
        n => pinnedTo(n, el.id) && n.id !== el.id
      );
      if (pinned)
        refuse(
          at('shape'),
          'lifeline-in-use',
          `${JSON.stringify(pinned.id)} is pinned to this lifeline; unpin it or remove it first.`
        );
    }
  } else if (kind === 'group') {
    const bounds = ['x', 'y', 'w', 'h'].filter(k => el[k] !== undefined);
    if (bounds.length > 0 && bounds.length < 4)
      refuse(
        at(...['x', 'y', 'w', 'h'].filter(k => el[k] === undefined)),
        'incomplete-bounds',
        `Bounds need x, y, w and h together; only ${bounds.join(', ')} would be set.`
      );
    if (el.group !== undefined) {
      if (el.group === el.id)
        refuse(at('group'), 'group-cycle', 'A group cannot nest in itself.');
      target(s, el.group, ['group'], at('group'), 'a group nests in a group');
      let p: unknown = el.group;
      for (let n = 0; p !== undefined && n <= s.lists.group.length; n++) {
        if (p === el.id)
          refuse(
            at('group'),
            'group-cycle',
            `${JSON.stringify(el.group)} is nested in ${JSON.stringify(el.id)}, so this would make a loop.`
          );
        p = s.byId.get(p as string)?.el.group;
      }
    }
  } else
    for (const end of ['from', 'to'] as const) {
      if (typeof el[end] !== 'string')
        refuse(at(end), 'required', `An edge needs "${end}".`);
      target(
        s,
        el[end],
        ['node', 'group'],
        at(end),
        'an edge ends on a node or a group'
      );
    }
}

// ---------------------------------------------------------------- inputs ---

function readId(raw: unknown, path: PropertyKey[], s: State): string {
  if (typeof raw === 'string' && raw !== '') return raw;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    note(
      s.notes,
      path,
      'converted',
      `Read the number ${raw} as the id "${raw}".`
    );
    return String(raw);
  }
  return refuse(path, 'invalid-op', `Expected an id, got ${describe(raw)}.`);
}

function readIds(raw: unknown, path: PropertyKey[], s: State): string[] {
  if (!Array.isArray(raw) || raw.length === 0)
    refuse(path, 'invalid-op', 'Expected a non-empty list of ids.');
  const ids = raw.map((v, k) => readId(v, [...path, k], s));
  return [...new Set(ids)];
}

/** An index into a list of `length`, at most `max`; `fallback` when
 *  absent. */
function readIndex(
  raw: unknown,
  path: PropertyKey[],
  max: number,
  fallback?: number
): number {
  if (raw === undefined && fallback !== undefined) return fallback;
  if (typeof raw !== 'number' || !Number.isInteger(raw))
    refuse(
      path,
      'invalid-op',
      `Expected a whole number, got ${describe(raw)}.`
    );
  if (raw < 0 || raw > max)
    refuse(path, 'out-of-range', `${raw} is outside 0 to ${max}.`);
  return raw;
}

/**
 * Refuses a dotted key in `set` (`"meta.owner"`). `unset` takes one level
 * of dotted path, but `set` is a merge of nested objects, so a dotted key
 * would otherwise be read as an unknown field and kept under
 * `meta.$drawsmith` without a word.
 */
function noDottedKeys(set: Rec, path: PropertyKey[]): void {
  for (const key of Object.keys(set)) {
    const dot = key.indexOf('.');
    if (dot < 0) continue;
    const v = set[key];
    const shown =
      v === null || ['string', 'number', 'boolean'].includes(typeof v)
        ? describe(v)
        : '...';
    refuse(
      [...path, key],
      'invalid-op',
      `"set" takes no dotted keys; to set a field inside "${key.slice(0, dot)}", nest it: "set": { "${key.slice(0, dot)}": { "${key.slice(dot + 1)}": ${shown} } }.`
    );
  }
}

function readPaths(raw: unknown, path: PropertyKey[], doc: boolean): string[] {
  if (
    !Array.isArray(raw) ||
    !raw.every((p): p is string => typeof p === 'string')
  )
    refuse(path, 'invalid-op', 'Expected a list of field names.');
  for (const [k, p] of raw.entries()) {
    const dot = p.indexOf('.');
    const head = dot < 0 ? p : p.slice(0, dot);
    if (
      p === '' ||
      (dot >= 0 &&
        (p.indexOf('.', dot + 1) >= 0 ||
          (head !== 'meta' && (doc || head !== 'style'))))
    )
      refuse(
        [...path, k],
        'invalid-op',
        `${describe(p)} is not a field name, or one level into ${doc ? 'meta' : 'style or meta'}.`
      );
  }
  return raw;
}

/** The one of `node`, `group` and `edge` an op gives. */
function contentKind(raw: Rec, i: number): Kind {
  const given = KINDS.filter(k => raw[k] !== undefined);
  if (given.length !== 1)
    refuse(
      [i],
      'invalid-op',
      'Give exactly one of "node", "group" and "edge".'
    );
  const kind = given[0] as Kind;
  if (!isRec(raw[kind]))
    refuse(
      [i, kind],
      'invalid-op',
      `Expected an object, got ${describe(raw[kind])}.`
    );
  return kind;
}

const REF_KEYS = ['id', 'from', 'to', 'group', 'lifeline', 'lifelineTo'];

/** The node fields that pin a node to a lifeline. A node pinned by either
 *  goes when its lifeline goes, and keeps the lifeline from changing
 *  shape. */
const PIN_KEYS = ['lifeline', 'lifelineTo'] as const;

/** Whether `n` is pinned to `id` through any of `PIN_KEYS`. */
function pinnedTo(n: Rec, id: unknown): boolean {
  return n.lifeline === id || n.lifelineTo === id;
}

/** Every string the batch uses as an id or reference. */
function takenBy(ops: readonly unknown[]): Set<string> {
  const taken = new Set<string>();
  const add = (o: unknown) => {
    if (!isRec(o)) return;
    for (const key of REF_KEYS) {
      const v = own(o, key);
      if (typeof v === 'string') taken.add(v);
    }
  };
  for (const op of ops) {
    if (!isRec(op)) continue;
    add(op);
    for (const key of ['node', 'group', 'edge', 'set']) add(own(op, key));
    const ids = own(op, 'ids');
    if (Array.isArray(ids))
      for (const v of ids) if (typeof v === 'string') taken.add(v);
  }
  return taken;
}

/** Reads a new element's content and checks the id it was given. */
function newElement(s: State, kind: Kind, raw: Rec, path: PropertyKey[]): Rec {
  const el = readElement(kind, raw, path, s.copy);
  const id = el.id as string | undefined;
  if (id !== undefined) {
    if (id.length > LIMITS.idLength)
      refuse(
        [...path, 'id'],
        'invalid-id',
        `An id is at most ${LIMITS.idLength} characters.`
      );
    const holder = s.byId.get(id);
    if (holder)
      refuse(
        [...path, 'id'],
        'duplicate-id',
        `Id ${JSON.stringify(id)} is already used by ${ARTICLE[holder.kind]}.`
      );
  }
  return el;
}

/** Gives a new element without an id one, once it has passed its checks,
 *  so that a refused batch notes nothing it did not do. */
function withId(s: State, kind: Kind, el: Rec, path: PropertyKey[]): Rec {
  if (el.id !== undefined) return el;
  s.taken ??= takenBy(s.ops);
  let minted: string;
  do minted = PREFIX[kind] + ++s.counters[kind];
  while (s.byId.has(minted) || s.taken.has(minted));
  note(
    s.notes,
    [...path, 'id'],
    'minted-id',
    `No id given; minted "${minted}".`
  );
  return { id: minted, ...el };
}

// ------------------------------------------------------------------- ops ---

function applyOne(s: State, raw: unknown, i: number): void {
  if (!isRec(raw))
    refuse([i], 'invalid-op', `Expected an op object, got ${describe(raw)}.`);
  const name = raw.op;
  if (typeof name !== 'string' || !Object.hasOwn(FIELDS, name))
    refuse(
      [i, 'op'],
      'invalid-op',
      `${describe(name)} is not an op. Ops: ${Object.keys(FIELDS).join(', ')}.`
    );
  for (const key of Object.keys(raw))
    if (!(FIELDS[name] as readonly string[]).includes(key))
      refuse([i, key], 'invalid-op', `"${key}" is not a field of ${name}.`);

  if (name === 'add') {
    const kind = contentKind(raw, i);
    add(s, raw, i, kind, raw[kind] as Rec);
  } else if (name === 'connect') connect(s, raw, i);
  else if (name === 'update') update(s, raw, i);
  else if (name === 'replace') replace(s, raw, i);
  else if (name === 'remove' || name === 'ungroup') {
    const id = readId(raw.id, [i, 'id'], s);
    const { kind } = find(s, id, [i, 'id']);
    if (name === 'ungroup' && kind !== 'group')
      refuse([i, 'id'], 'wrong-kind', `${JSON.stringify(id)} is not a group.`);
    remove(s, kind, id);
  } else if (name === 'move') move(s, raw, i);
  else if (name === 'group') group(s, raw, i);
  else if (name === 'reorder') reorder(s, raw, i);
  else document(s, raw, i);
}

function add(
  s: State,
  raw: Rec,
  i: number,
  kind: Kind,
  content: Rec,
  at: Where = where([i, kind], content)
): void {
  const path = [i, kind];
  const read = newElement(s, kind, content, path);
  check(s, kind, read, undefined, at);
  const length = s.lists[kind].length;
  const index = readIndex(raw.at, [i, 'at'], length, length);
  const el = withId(s, kind, read, path);
  insert(s, kind, index, el);
  s.created.push({ op: i, id: el.id as string });
}

function connect(s: State, raw: Rec, i: number): void {
  const from = readId(raw.from, [i, 'from'], s);
  const to = readId(raw.to, [i, 'to'], s);
  const extra = raw.edge ?? {};
  if (!isRec(extra))
    refuse(
      [i, 'edge'],
      'invalid-op',
      `Expected an object, got ${describe(extra)}.`
    );
  if (Object.hasOwn(extra, 'from') || Object.hasOwn(extra, 'to'))
    refuse(
      [i, 'edge'],
      'invalid-op',
      'Give "from" and "to" on the op, not in "edge".'
    );
  const edge: Rec = {};
  if (Object.hasOwn(extra, 'id')) edge.id = extra.id;
  edge.from = from;
  edge.to = to;
  for (const key of Object.keys(extra))
    if (key !== 'id') edge[key] = extra[key];
  // The ends are the op's own fields; the rest was written under `edge`.
  add(s, raw, i, 'edge', edge, where([i, 'edge'], extra, ['from', 'to']));
}

/**
 * Keeps each label and its runs in step through an update, before they
 * are fitted: clearing a label clears its runs, and runs set without
 * their label write it. A label set alone keeps the runs it had, which
 * are then fitted to the new text, so its looks stay on what is left.
 */
function syncRuns(next: Rec, set: Rec | undefined, unset: string[]): void {
  for (const [field, runsField] of RUN_FIELDS) {
    const sets = (key: string): boolean => !!set && Object.hasOwn(set, key);
    if (unset.includes(field) && !sets(runsField)) delete next[runsField];
    if (sets(runsField) && !sets(field) && next[runsField] !== undefined)
      delete next[field];
  }
}

function update(s: State, raw: Rec, i: number): void {
  const id = readId(raw.id, [i, 'id'], s);
  const slot = find(s, id, [i, 'id']);
  const { kind, el: old } = slot;
  const next: Rec = { ...old };
  const unset =
    raw.unset === undefined ? [] : readPaths(raw.unset, [i, 'unset'], false);
  for (const [k, p] of unset.entries()) {
    if (p === 'id')
      refuse([i, 'unset', k], 'immutable-id', 'An id cannot change.');
    unsetPath(next, p);
  }
  let set: Rec | undefined;
  if (raw.set !== undefined) {
    if (!isRec(raw.set))
      refuse(
        [i, 'set'],
        'invalid-op',
        `Expected an object, got ${describe(raw.set)}.`
      );
    set = raw.set;
    noDottedKeys(set, [i, 'set']);
    if (Object.hasOwn(set, 'id')) {
      if (set.id !== id)
        refuse([i, 'set', 'id'], 'immutable-id', 'An id cannot change.');
      set = without(set, 'id');
    }
    applySet(kind, next, set, [i, 'set'], s.copy);
  }
  if (kind === 'edge') {
    const sets = (key: string): boolean => !!set && Object.hasOwn(set, key);
    let moved = false;
    // Reconnecting an end drops the port and the place it had there, which
    // belong to the old element, unless the update says where on the new
    // one to attach. A place belongs to its side: when the port changes,
    // the place goes too, unless the update gives one.
    for (const which of ENDS) {
      const { id: end, port, at } = END_FIELDS[which];
      if (next[end] !== old[end]) {
        moved = true;
        if (!sets(port)) delete next[port];
      }
      if (next[port] !== old[port] && !sets(at)) delete next[at];
    }
    // The bends belonged to the route to the old element.
    if (moved && !sets('waypoints')) delete next.waypoints;
  }
  syncRuns(next, set, unset);
  settleRuns(next, kind, [i, 'set'], s.copy);
  dropKeptLists(old, next, kind);
  check(
    s,
    kind,
    next,
    old,
    where([i, 'set'], set ?? {}, [], { list: unset, path: [i, 'unset'] })
  );
  put(s, kind, id, next);
}

function replace(s: State, raw: Rec, i: number): void {
  const kind = contentKind(raw, i);
  const path = [i, kind];
  const el = readElement(kind, raw[kind] as Rec, path, s.copy);
  if (typeof el.id !== 'string')
    refuse(
      [...path, 'id'],
      'invalid-op',
      'Give the id of the element to replace.'
    );
  const slot = find(s, el.id, [...path, 'id']);
  if (slot.kind !== kind)
    refuse(
      [...path, 'id'],
      'wrong-kind',
      `${JSON.stringify(el.id)} is ${ARTICLE[slot.kind]}.`
    );
  check(s, kind, el, slot.el, where(path, raw[kind] as Rec));
  put(s, kind, el.id, el);
}

function remove(s: State, kind: Kind, id: string): void {
  if (kind === 'node') removeNode(s, id);
  else if (kind === 'group') removeGroup(s, id);
  else removeAt(s, 'edge', s.lists.edge.indexOf((s.byId.get(id) as Slot).el));
}

/** Removes the edges that start or end at `id`, last first. */
function removeEdgesAt(s: State, id: string): void {
  for (let a = s.lists.edge.length - 1; a >= 0; a--) {
    const e = s.lists.edge[a] as Rec;
    if (e.from === id || e.to === id) removeAt(s, 'edge', a);
  }
}

/** Removes a node, the nodes pinned to it and every edge at any of them. */
function removeNode(
  s: State,
  id: string,
  removing: Set<unknown> = new Set()
): void {
  removing.add(id);
  for (const n of s.lists.node.filter(n => pinnedTo(n, id)))
    if (!removing.has(n.id) && s.byId.has(n.id as string))
      removeNode(s, n.id as string, removing);
  // A node pinned to one this cascade already removed (lifelines pinned to
  // each other in a loop) is unpinned before it goes, so the inverse can add
  // it back before the node it is pinned to, and pin it again after.
  for (const key of PIN_KEYS) {
    const el = (s.byId.get(id) as Slot).el;
    if (el[key] !== undefined && !s.byId.has(el[key] as string))
      put(s, 'node', id, without(el, key));
  }
  removeEdgesAt(s, id);
  removeAt(s, 'node', s.lists.node.indexOf((s.byId.get(id) as Slot).el));
}

/** Dissolves a group: members and nested groups go one level up. */
function removeGroup(s: State, id: string): void {
  const parent = (s.byId.get(id) as Slot).el.group;
  for (const kind of ['node', 'group'] as const) {
    for (let a = 0; a < s.lists[kind].length; a++) {
      const el = s.lists[kind][a] as Rec;
      if (el.group === id)
        put(
          s,
          kind,
          el.id as string,
          parent === undefined ? without(el, 'group') : { ...el, group: parent }
        );
    }
  }
  removeEdgesAt(s, id);
  removeAt(s, 'group', s.lists.group.indexOf((s.byId.get(id) as Slot).el));
}

function move(s: State, raw: Rec, i: number): void {
  const ids = readIds(raw.ids, [i, 'ids'], s);
  const by = raw.by;
  if (
    !isRec(by) ||
    typeof by.x !== 'number' ||
    typeof by.y !== 'number' ||
    !Number.isFinite(by.x) ||
    !Number.isFinite(by.y)
  )
    refuse(
      [i, 'by'],
      'invalid-op',
      'Expected an offset {x, y} of two numbers.'
    );
  const dx = by.x as number;
  const dy = by.y as number;
  const nodes = new Set<unknown>();
  const groups = new Set<unknown>();
  for (const [k, id] of ids.entries()) {
    const { kind, el } = find(s, id, [i, 'ids', k]);
    if (kind === 'edge')
      refuse(
        [i, 'ids', k],
        'wrong-kind',
        `${JSON.stringify(id)} is an edge; move its ends, or update its waypoints.`
      );
    if (kind === 'group') groups.add(id);
    else if (el.x === undefined)
      refuse(
        [i, 'ids', k],
        'not-placed',
        `${JSON.stringify(id)} has no position to move; update its x and y.`
      );
    else nodes.add(id);
  }
  // Nested groups, then their placed members, then what is pinned to a
  // moved node, until nothing more joins.
  let grew = groups.size > 0;
  while (grew) {
    grew = false;
    for (const g of s.lists.group)
      if (groups.has(g.group) && !groups.has(g.id)) {
        groups.add(g.id);
        grew = true;
      }
  }
  grew = true;
  while (grew) {
    grew = false;
    for (const n of s.lists.node)
      if (
        !nodes.has(n.id) &&
        n.x !== undefined &&
        (groups.has(n.group) ||
          (n.lifeline !== undefined && nodes.has(n.lifeline)))
      ) {
        nodes.add(n.id);
        grew = true;
      }
  }
  if (dx === 0 && dy === 0) return;
  const to = (v: unknown, d: number): number => {
    const r = (v as number) + d;
    if (!(Math.abs(r) <= LIMITS.coordinate))
      refuse(
        [i, 'by'],
        'out-of-range',
        `A coordinate would reach ${r}, past the limit of ${LIMITS.coordinate}.`
      );
    return r;
  };
  const changes: [Kind, Rec][] = [];
  for (const n of s.lists.node)
    if (nodes.has(n.id))
      changes.push(['node', { ...n, x: to(n.x, dx), y: to(n.y, dy) }]);
  for (const g of s.lists.group)
    if (groups.has(g.id) && g.x !== undefined)
      changes.push(['group', { ...g, x: to(g.x, dx), y: to(g.y, dy) }]);
  const moved = (id: unknown) => nodes.has(id) || groups.has(id);
  for (const e of s.lists.edge) {
    if (!moved(e.from) || !moved(e.to)) continue;
    if (e.waypoints === undefined && e.y === undefined) continue;
    const next: Rec = { ...e };
    if (Array.isArray(e.waypoints))
      next.waypoints = e.waypoints.map((p: Rec) => ({
        ...p,
        x: to(p.x, dx),
        y: to(p.y, dy),
      }));
    if (e.y !== undefined) next.y = to(e.y, dy);
    changes.push(['edge', next]);
  }
  for (const [kind, el] of changes) put(s, kind, el.id as string, el);
}

function group(s: State, raw: Rec, i: number): void {
  const ids = readIds(raw.ids, [i, 'ids'], s);
  const members = ids.map((id, k) => {
    const slot = find(s, id, [i, 'ids', k]);
    if (slot.kind === 'edge')
      refuse(
        [i, 'ids', k],
        'wrong-kind',
        `${JSON.stringify(id)} is an edge; only nodes and groups go in a group.`
      );
    return slot;
  });
  const content = raw.group ?? {};
  if (!isRec(content))
    refuse(
      [i, 'group'],
      'invalid-op',
      `Expected an object, got ${describe(content)}.`
    );
  const path = [i, 'group'];
  let el = newElement(s, 'group', content, path);
  if (el.group === undefined) {
    const where = members.map(m => m.el.group);
    if (where[0] !== undefined && where.every(w => w === where[0]))
      el = { ...el, group: where[0] };
  } else {
    const listed = new Set(ids);
    for (
      let p: unknown = el.group;
      p !== undefined;
      p = s.byId.get(p as string)?.el.group
    )
      if (listed.has(p as string))
        refuse(
          [...path, 'group'],
          'group-cycle',
          `${JSON.stringify(el.group)} is inside ${JSON.stringify(p)}, which would go in the new group: a loop.`
        );
  }
  check(s, 'group', el, undefined, where(path, content));
  const length = s.lists.group.length;
  const at = readIndex(raw.at, [i, 'at'], length, length);
  el = withId(s, 'group', el, path);
  insert(s, 'group', at, el);
  s.created.push({ op: i, id: el.id as string });
  for (const m of members)
    put(s, m.kind, m.el.id as string, { ...m.el, group: el.id });
}

function reorder(s: State, raw: Rec, i: number): void {
  const id = readId(raw.id, [i, 'id'], s);
  const { kind, el } = find(s, id, [i, 'id']);
  const list = s.lists[kind];
  const to = readIndex(raw.to, [i, 'to'], list.length - 1);
  const from = list.indexOf(el);
  if (from !== to) reorderTo(s, kind, from, to);
}

const FIXED = ['version', 'nodes', 'edges'];

function document(s: State, raw: Rec, i: number): void {
  logHead(s);
  if (raw.unset !== undefined)
    for (const [k, p] of readPaths(raw.unset, [i, 'unset'], true).entries()) {
      if (FIXED.includes(p))
        refuse([i, 'unset', k], 'invalid-op', `"${p}" cannot be cleared.`);
      if (p === 'groups') {
        if (s.lists.group.length > 0)
          refuse(
            [i, 'unset', k],
            'invalid-op',
            '"groups" can only be cleared when it is empty.'
          );
        s.lists.group = [];
        s.owned.group = true;
      }
      unsetPath(s.doc, p);
    }
  if (raw.set !== undefined) {
    if (!isRec(raw.set))
      refuse(
        [i, 'set'],
        'invalid-op',
        `Expected an object, got ${describe(raw.set)}.`
      );
    let set = raw.set;
    noDottedKeys(set, [i, 'set']);
    for (const key of FIXED)
      if (Object.hasOwn(set, key))
        refuse(
          [i, 'set', key],
          'invalid-op',
          `"${key}" cannot be set; use the element ops.`
        );
    if (Object.hasOwn(set, 'groups')) {
      const g = set.groups;
      if (!Array.isArray(g) || g.length > 0 || s.lists.group.length > 0)
        refuse(
          [i, 'set', 'groups'],
          'invalid-op',
          '"groups" can only be set to [] when the document has none; use the group ops.'
        );
      if (!Object.hasOwn(s.doc, 'groups')) {
        s.lists.group = [];
        s.owned.group = true;
        s.doc.groups = s.lists.group;
      }
      set = without(set, 'groups');
    }
    applySet('doc', s.doc, set, [i, 'set'], s.copy);
  }
  if (raw.order !== undefined) {
    const order = raw.order;
    if (!Array.isArray(order) || !order.every(k => typeof k === 'string'))
      refuse([i, 'order'], 'invalid-op', 'Expected a list of field names.');
    const doc: Rec = {};
    for (const key of order)
      if (Object.hasOwn(s.doc, key)) doc[key] = s.doc[key];
    for (const key of Object.keys(s.doc))
      if (!Object.hasOwn(doc, key)) doc[key] = s.doc[key];
    s.doc = doc;
  }
}

// --------------------------------------------------------------- inverse ---

const ARRAYS = ['nodes', 'edges', 'groups'];

/** A `document` op that puts the document's own fields back as in `old`. */
function documentInverse(old: Rec, cur: Rec): Op {
  const set: Rec = {};
  const unset: string[] = [];
  for (const key of Object.keys(cur))
    if (!Object.hasOwn(old, key)) unset.push(key);
  for (const key of Object.keys(old)) {
    if (ARRAYS.includes(key)) {
      if (key === 'groups' && !Object.hasOwn(cur, key)) set.groups = [];
      continue;
    }
    if (Object.hasOwn(cur, key) && cur[key] === old[key]) continue;
    // Cleared first, so a merged field (meta) comes back whole.
    if (Object.hasOwn(cur, key)) unset.push(key);
    set[key] = old[key];
  }
  const op: Rec = { op: 'document' };
  if (unset.length > 0) op.unset = unset;
  if (Object.keys(set).length > 0) op.set = set;
  op.order = Object.keys(old);
  return op as unknown as Op;
}

/** The ops that undo what the current op did. */
function inverseOf(s: State): Op[] {
  const out: Op[] = [];
  const inserted = new Set<string>();
  const before = new Map<string, Slot>();
  let head: Rec | undefined;
  for (const e of s.log)
    if (e.t === 'ins') inserted.add(e.id);
    else if (e.t === 'chg') {
      if (!before.has(e.id)) before.set(e.id, { kind: e.kind, el: e.old });
    } else if (e.t === 'head') head ??= e.old;
  for (let k = s.log.length - 1; k >= 0; k--) {
    const e = s.log[k] as Entry;
    if (e.t === 'ins') out.push({ op: 'remove', id: e.id });
    else if (e.t === 'del')
      out.push({ op: 'add', [e.kind]: e.el, at: e.at } as unknown as Op);
    else if (e.t === 'mov') out.push({ op: 'reorder', id: e.id, to: e.from });
  }
  if (head) out.push(documentInverse(head, s.doc));
  // Undoing a change to the message order cannot always restore the indices
  // that named a removed message, so every node that holds indices is put
  // back too, after the edges whose own restoring moves them again.
  if (s.indexed)
    for (const [id, el] of s.indexed)
      if (!before.has(id)) before.set(id, { kind: 'node', el });
  for (const kind of ['edge', 'group', 'node'] as const)
    for (const [id, slot] of before)
      if (slot.kind === kind && !inserted.has(id))
        out.push({ op: 'replace', [kind]: slot.el } as unknown as Op);
  return out;
}
