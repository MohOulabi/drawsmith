import { LIMITS } from '../model/constants';
import type { DiagramDoc, DiagramNode, Id } from '../model/types';
import { formatPath } from '../schema/issues';
import type { Field, Rec, Spec } from './fields';
import {
  cut,
  DOC,
  DOC_ALIASES,
  EDGE,
  EDGE_ALIASES,
  EDGE_STYLE,
  fields,
  GROUP,
  GROUP_ALIASES,
  GROUP_STYLE,
  isRec,
  NODE,
  NODE_ALIASES,
  NODE_STYLE,
  normalize,
  own,
} from './fields';
import type { JsonCopy } from './json';
import { jsonCopy, toJson } from './json';
import { lift } from './lift';
import type { CoerceNote, Notes } from './notes';
import { addNotes, describe, finishNotes, note } from './notes';
import { fitRuns } from './runs';

/**
 * The key under each element's `meta` where `coerceDoc` keeps what this
 * release could not read: fields it does not know, values it does not know
 * in a closed list, and a whole list when one of its items holds either.
 * Its value mirrors the element (`{ "shape": "blob", "style": { "bevel":
 * true }, "waypoints": [...] }`), so a later release that knows them lifts
 * them back out. The document's own also holds, under `edges`, each edge
 * left out because an end names an edge, with its place in the list. Hosts
 * keep their own data under other keys.
 */
export const COERCE_META_KEY = '$drawsmith' as const;

/** The result of `coerceDoc`. */
export interface CoerceResult {
  /** A valid version 1 document: `validateDoc` accepts it. */
  doc: DiagramDoc;
  /** What was changed to get there, in the order it was found. Empty when the
   *  input was already a valid document. */
  notes: CoerceNote[];
}

type Kind = 'node' | 'group' | 'edge';

interface Item {
  kind: Kind;
  out: Rec;
  path: PropertyKey[];
  /** The id as authored, or taken from the key of an object of elements. */
  raw: string | undefined;
  /** The id it ends up with. */
  id?: string;
  /** For an edge kept under the document's meta and read again: its kept
   *  record, and the notes reading it gave, which count only if it is put
   *  back. */
  kept?: { entry: unknown; notes: Notes };
}

const KINDS: Record<
  Kind,
  { spec: Spec; aliases: Record<string, string>; style: Spec; prefix: string }
> = {
  node: { spec: NODE, aliases: NODE_ALIASES, style: NODE_STYLE, prefix: 'n' },
  group: {
    spec: GROUP,
    aliases: GROUP_ALIASES,
    style: GROUP_STYLE,
    prefix: 'g',
  },
  edge: { spec: EDGE, aliases: EDGE_ALIASES, style: EDGE_STYLE, prefix: 'e' },
};

const ARTICLE: Record<Kind, string> = {
  node: 'a node',
  group: 'a group',
  edge: 'an edge',
};

/**
 * Turns any input into a valid version 1 document, keeping everything that
 * is already valid exactly as given and repairing the rest, and says what it
 * changed. This is the front door for documents from models, API callers and
 * newer or older releases; `validateDoc` is the strict check.
 *
 * - It never throws, and its `doc` always passes `validateDoc`.
 * - A valid document comes back deep-equal: defaults are never added,
 *   explicit ones are kept, and nothing is reordered.
 * - The same input gives the same output, byte for byte, everywhere.
 * - Fields and closed-list values this release does not know are kept under
 *   `meta[COERCE_META_KEY]` instead of being dropped; a list holding an item
 *   with either is kept there whole, beside the parts this release reads;
 *   and an edge left out because an end names an edge is kept under the
 *   document's. A value of the wrong type is still dropped.
 * - What an older release kept there and this release reads is put back
 *   (`lifted-kept-value`), and what has gone stale is dropped
 *   (`dropped-kept-value`); see `lift.ts`. This is the one change made to a
 *   document that is otherwise valid. What this release cannot read either
 *   stays as it is, so `coerceDoc(coerceDoc(x).doc).doc` is
 *   `coerceDoc(x).doc`, byte for byte.
 * - Ids share one namespace and are assigned in document order: nodes, then
 *   groups, then edges. An authored id (a non-empty string of at most 256
 *   characters, or a number written as one) is kept verbatim by its first
 *   holder; a later holder gets the first free `<id>-2`, `<id>-3`, ...
 *   Elements without a usable id get `n1`, `g1`, `e1`, ... by kind, skipping
 *   every string the input uses as an id or a reference. The prefix is only
 *   for people reading the document; nothing reads meaning from an id.
 * - A reference means the first holder of its id among the kinds it may
 *   name: a node's or a group's `group` the first group, a node's
 *   `lifeline` and `lifelineTo` the first node (which must be a lifeline),
 *   an edge end the
 *   first node, else the first group. One that names nothing suitable is
 *   left out, and so is an edge with such an end.
 *
 * The returned document shares nothing with the input.
 */
export function coerceDoc(input: unknown): CoerceResult {
  const notes: Notes = { list: [], more: 0 };
  let doc: DiagramDoc;
  try {
    doc = build(input, notes);
  } catch (error) {
    notes.list = [];
    notes.more = 0;
    note(
      notes,
      [],
      'invalid-input',
      `The input could not be read (${error instanceof Error ? error.message : 'unknown error'}); returned an empty document.`
    );
    doc = { version: 1, nodes: [], edges: [] };
  }
  return { doc, notes: finishNotes(notes) };
}

/** True when layout has to place `node`: it has no position. */
export function needsLayout(node: DiagramNode): boolean {
  return node.x === undefined || node.y === undefined;
}

/** The ids of the nodes layout has to place, in document order. */
export function nodesNeedingLayout(doc: DiagramDoc): Id[] {
  return doc.nodes.filter(needsLayout).map(n => n.id);
}

/** A field context whose unknowns are kept in `overlay`. Exported for use
 *  inside core only (ops read element content through it); the package's
 *  entry points do not export it. */
export function root(copy: JsonCopy, path: PropertyKey[], overlay: Rec): Field {
  return {
    copy,
    path,
    rel: [],
    keep(rel, value, at) {
      const v = toJson(value, rel.length + 1, [...at], copy);
      if (v === undefined) return;
      let into = overlay;
      for (const key of rel.slice(0, -1)) {
        let next = own(into, key);
        if (!isRec(next)) {
          next = {};
          into[key] = next;
        }
        into = next as Rec;
      }
      into[rel[rel.length - 1] as string] = v;
    },
  };
}

function merge(into: Rec, from: Rec): void {
  for (const key of Object.keys(from)) {
    const a = own(into, key);
    const b = from[key];
    if (isRec(a) && isRec(b)) merge(a, b);
    else into[key] = b;
  }
}

/** Leaves out the reserved key once it is empty, and `meta` once that is.
 *  Called only after values were lifted out of it. */
function prune(out: Rec): void {
  const meta = out.meta as Rec;
  if (Object.keys(own(meta, COERCE_META_KEY) as Rec).length === 0)
    delete meta[COERCE_META_KEY];
  if (Object.keys(meta).length === 0) delete out.meta;
}

/** The record kept under `el`'s reserved meta key, when there is one. */
function keptOf(el: Rec): Rec | undefined {
  const kept = isRec(el.meta) ? own(el.meta, COERCE_META_KEY) : undefined;
  return isRec(kept) ? kept : undefined;
}

/** Lifts what an older release kept on `out`, which is the caller's own,
 *  meta included. */
function liftKept(out: Rec, spec: Spec, f: Field): void {
  const kept = keptOf(out);
  if (!kept) return;
  const before = Object.keys(kept).length;
  lift(out, kept, spec, f, [...f.path, 'meta', COERCE_META_KEY]);
  if (Object.keys(kept).length < before) prune(out);
}

/** Puts what was kept into the element's `meta`, writing into `out.meta`
 *  and the reserved key's object in place, so they must be the caller's own.
 *  Exported for use inside core only, like `root`. */
export function keepIn(out: Rec, overlay: Rec, f: Field): void {
  if (Object.keys(overlay).length === 0) return;
  const meta = out.meta as Rec | undefined;
  if (!meta) {
    out.meta = { [COERCE_META_KEY]: overlay };
    return;
  }
  const prev = own(meta, COERCE_META_KEY);
  if (prev === undefined) meta[COERCE_META_KEY] = overlay;
  else if (isRec(prev)) merge(prev, overlay);
  else
    note(
      f.copy.notes,
      [...f.path, 'meta', COERCE_META_KEY],
      'dropped-value',
      `meta.${COERCE_META_KEY} is reserved for values this release cannot read, but holds ${describe(prev)}; those values could not be kept.`
    );
}

const ARROW = /\s*(?:-+>|→)\s*/;

/** An edge written as `"a -> b"` or as a pair `["a", "b"]`. */
function edgeShorthand(raw: unknown, f: Field): unknown {
  if (typeof raw === 'string' && raw.length <= 1024) {
    const ends = raw.trim().split(ARROW);
    if (ends.length === 2 && ends[0] && ends[1]) {
      note(
        f.copy.notes,
        f.path,
        'converted',
        `Read ${describe(raw)} as an edge.`
      );
      return { from: ends[0], to: ends[1] };
    }
  }
  if (
    Array.isArray(raw) &&
    raw.length === 2 &&
    raw.every(e => typeof e === 'string' || typeof e === 'number')
  ) {
    note(
      f.copy.notes,
      f.path,
      'converted',
      'Read the pair as an edge [from, to].'
    );
    return { from: raw[0], to: raw[1] };
  }
  return raw;
}

/** A group written with `stack` (`{ axis, gap }`), as a stack was once
 *  written, read as the stack rule `layout: { name: 'stack', axis, gap }`,
 *  with a note. Beside a `layout` of its own, `stack` is left to be kept
 *  as a field this release does not know. */
function stackAsLayout(raw: Rec, path: PropertyKey[], copy: JsonCopy): Rec {
  if (!Object.hasOwn(raw, 'stack') || raw.layout !== undefined) return raw;
  const { stack, ...rest } = raw;
  const { name: _n, ...way } = isRec(stack) ? stack : {};
  note(
    copy.notes,
    [...path, 'stack'],
    'converted',
    'Read "stack" as the stack rule, "layout": { "name": "stack" }.'
  );
  return { ...rest, layout: { name: 'stack', ...way } };
}

/** Reads one node, group or edge. */
function element(
  kind: Kind,
  value: unknown,
  path: PropertyKey[],
  keyId: string | undefined,
  copy: JsonCopy
): Item | undefined {
  const overlay: Rec = {};
  const f = root(copy, path, overlay);
  let raw = value;
  if (kind === 'edge') raw = edgeShorthand(raw, f);
  else if (keyId !== undefined && typeof raw === 'string') raw = { label: raw };
  if (!isRec(raw)) {
    note(
      copy.notes,
      path,
      'dropped-element',
      `Expected ${kind === 'edge' ? 'an edge: an object, "from -> to" or [from, to]' : ARTICLE[kind]}, got ${describe(raw)}. Left out.`
    );
    return undefined;
  }
  if (kind === 'group') raw = stackAsLayout(raw, path, copy);
  const { spec, aliases, style } = KINDS[kind];
  const out = fields(normalize(raw as Rec, f, aliases, style), spec, f);
  if (kind === 'node' && (out.x === undefined) !== (out.y === undefined)) {
    note(
      copy.notes,
      [...path, out.x === undefined ? 'y' : 'x'],
      'dropped-position',
      'x and y come together; with only one, both are left out and layout places the node.'
    );
    delete out.x;
    delete out.y;
  }
  if (kind === 'group') {
    const bounds = ['x', 'y', 'w', 'h'].filter(k => out[k] !== undefined);
    if (bounds.length > 0 && bounds.length < 4) {
      note(
        copy.notes,
        path,
        'dropped-bounds',
        `Bounds need x, y, w and h together; only ${bounds.join(', ')} given, so the frame fits its members.`
      );
      for (const k of bounds) delete out[k];
    }
  }
  liftKept(out, spec, f);
  const kept = keptOf(out);
  fitRuns(
    out,
    kind,
    copy.notes,
    path,
    key =>
      Object.hasOwn(overlay, key) ||
      (kept !== undefined && Object.hasOwn(kept, key))
  );
  keepIn(out, overlay, f);
  const id = out.id as string | undefined;
  return { kind, out, path, raw: id ?? keyId };
}

/** Reads `nodes`, `edges` or `groups`: a list, or an object keyed by id. */
function collect(
  doc: Rec,
  key: 'nodes' | 'edges' | 'groups',
  kind: Kind,
  copy: JsonCopy
): Item[] | undefined {
  const value = doc[key];
  const required = key !== 'groups';
  if (value === undefined) {
    if (required)
      note(copy.notes, [key], 'added-field', `Missing "${key}"; wrote [].`);
    return undefined;
  }
  const entries: [PropertyKey, string | undefined][] = [];
  if (Array.isArray(value))
    for (let i = 0; i < value.length; i++) entries.push([i, undefined]);
  else if (isRec(value)) {
    note(
      copy.notes,
      [key],
      'converted',
      `Read "${key}" as a list keyed by id.`
    );
    for (const k of Object.keys(value))
      if (k === '__proto__')
        note(copy.notes, [key, k], 'dropped-forbidden-key', 'Left out.');
      else entries.push([k, k]);
  } else {
    note(
      copy.notes,
      [key],
      'dropped-value',
      `Expected a list, got ${describe(value)}. ${required ? 'Wrote [].' : 'Left out.'}`
    );
    return undefined;
  }
  const items: Item[] = [];
  for (const [at, keyId] of entries) {
    const path = [key, at];
    try {
      const item = element(
        kind,
        (value as Record<PropertyKey, unknown>)[at],
        path,
        keyId,
        copy
      );
      if (item) items.push(item);
    } catch {
      copy.onPath.clear();
      note(
        copy.notes,
        path,
        'dropped-element',
        'It could not be read. Left out.'
      );
    }
  }
  return items;
}

/** The state of id assignment for one document. */
interface Ids {
  /** Every string the input uses as an id or a reference. */
  taken: Set<string>;
  /** Ids given out so far, and to what. */
  used: Map<string, Item>;
  /** Next suffix to try for an id. */
  next: Map<string, number>;
  counters: Record<Kind, number>;
  /** For each authored id, its first holder of each kind. */
  holders: Map<string, Partial<Record<Kind, Item>>>;
  notes: Notes;
}

const REFS = ['from', 'to', 'group', 'lifeline', 'lifelineTo'];

function newIds(items: Item[], notes: Notes): Ids {
  const taken = new Set<string>();
  for (const item of items) {
    if (item.raw !== undefined) taken.add(item.raw);
    for (const key of REFS) {
      const r = item.out[key];
      if (typeof r === 'string') taken.add(r);
    }
  }
  return {
    taken,
    used: new Map(),
    next: new Map(),
    counters: { node: 0, group: 0, edge: 0 },
    holders: new Map(),
    notes,
  };
}

function give(ids: Ids, item: Item, id: string): void {
  item.id = id;
  ids.used.set(id, item);
}

/** Keeps an authored id, or suffixes it when it is already given out. */
function claim(ids: Ids, item: Item): void {
  const raw = item.raw;
  if (!raw || raw.length > LIMITS.idLength) return;
  const first = ids.used.get(raw);
  let id = raw;
  if (first) {
    let k = ids.next.get(raw) ?? 2;
    do {
      const suffix = `-${k++}`;
      id = cut(raw, LIMITS.idLength - suffix.length) + suffix;
    } while (ids.used.has(id) || ids.taken.has(id));
    ids.next.set(raw, k);
    note(
      ids.notes,
      [...item.path, 'id'],
      'renamed-id',
      `Id "${raw}" is already used by ${ARTICLE[first.kind]} at ${formatPath(first.path)}; renamed "${id}". References to "${raw}" still mean the first holder of the kind they name.`
    );
  }
  give(ids, item, id);
}

/** Mints an id for an element that has none it can keep. */
function mint(ids: Ids, item: Item): void {
  if (item.id !== undefined) return;
  let id: string;
  do id = KINDS[item.kind].prefix + ++ids.counters[item.kind];
  while (ids.used.has(id) || ids.taken.has(id));
  note(
    ids.notes,
    [...item.path, 'id'],
    'minted-id',
    !item.raw
      ? `No usable id; minted "${id}".`
      : `The id is longer than ${LIMITS.idLength} characters; minted "${id}", and references to the old id follow it.`
  );
  give(ids, item, id);
}

/** Records `item` as a holder of its authored id. */
function hold(ids: Ids, item: Item): void {
  if (!item.raw) return;
  const h = ids.holders.get(item.raw) ?? {};
  h[item.kind] ??= item;
  ids.holders.set(item.raw, h);
}

/** Points a reference at its target's final id, or leaves it out. */
function resolve(
  item: Item,
  key: 'group' | 'lifeline' | 'lifelineTo',
  ids: Ids,
  notes: Notes
): void {
  const r = item.out[key];
  if (typeof r !== 'string') return;
  const pins = key === 'lifeline' || key === 'lifelineTo';
  const target = ids.holders.get(r)?.[pins ? 'node' : 'group'];
  if (target && (!pins || target.out.shape === 'lifeline')) {
    item.out[key] = target.id;
    return;
  }
  delete item.out[key];
  note(
    notes,
    [...item.path, key],
    'dropped-reference',
    pins
      ? `No lifeline node has the id "${r}". Left out.`
      : `No group has the id "${r}". Left out.`
  );
}

/** Breaks every loop in group nesting by leaving out the `group` of the
 *  loop's member that comes last in `groups`. */
function breakCycles(groups: Item[], notes: Notes): void {
  const index = new Map<string, number>();
  for (const [i, g] of groups.entries()) index.set(g.id as string, i);
  const parent = groups.map(g =>
    typeof g.out.group === 'string' ? (index.get(g.out.group) ?? -1) : -1
  );
  const state = new Uint8Array(groups.length);
  for (let i = 0; i < groups.length; i++) {
    const path: number[] = [];
    let j = i;
    while (j !== -1 && state[j] === 0) {
      state[j] = 1;
      path.push(j);
      j = parent[j] as number;
    }
    if (j !== -1 && state[j] === 1) {
      const loop = path.slice(path.indexOf(j));
      const last = Math.max(...loop);
      const g = groups[last] as Item;
      note(
        notes,
        [...g.path, 'group'],
        'broke-group-cycle',
        `Groups nest in a loop (${[...loop, j].map(k => JSON.stringify(groups[k]?.id)).join(' -> ')}); left out the group "${g.id}" nests in.`
      );
      delete g.out.group;
    }
    for (const k of path) state[k] = 2;
  }
}

function build(source: unknown, notes: Notes): DiagramDoc {
  if (!isRec(source)) {
    note(
      notes,
      [],
      'invalid-input',
      `Expected a document object, got ${describe(source)}; returned an empty document.`
    );
    return { version: 1, nodes: [], edges: [] };
  }
  const copy = jsonCopy(notes);
  const overlay: Rec = {};
  const f = root(copy, [], overlay);
  let doc = fields(normalize(source, f, DOC_ALIASES), DOC, f);

  const version = doc.version;
  if (version === undefined)
    note(
      notes,
      ['version'],
      'added-version',
      'No version: read as a version 1 document and wrote version 1.'
    );
  else if (version === '1')
    note(notes, ['version'], 'converted', 'Read the string "1" as version 1.');
  else if (version !== 1) {
    f.keep(['version'], version, ['version']);
    note(
      notes,
      ['version'],
      'unsupported-version',
      `Version ${describe(version)} is not one this release reads. Read it as version 1 as far as it goes; the original value is kept under meta.`
    );
  }
  if (version === undefined) doc = { version: 1, ...doc };
  else doc.version = 1;
  liftKept(doc, DOC, f);

  const nodes = collect(doc, 'nodes', 'node', copy) ?? [];
  const groups = collect(doc, 'groups', 'group', copy);
  const allGroups = groups ?? [];
  const edges = collect(doc, 'edges', 'edge', copy) ?? [];
  // Edges kept by an earlier read go back into the list where they were, to
  // be read with the rest; those still not drawable are kept again as they
  // were, along with malformed records.
  const kept = keptOf(doc);
  const entries = kept && own(kept, 'edges');
  const later: unknown[] = [];
  if (Array.isArray(entries)) {
    const back: [number, Item][] = [];
    for (const [i, entry] of entries.entries()) {
      const at = isRec(entry) ? entry.at : undefined;
      const quiet: Notes = { list: [], more: 0 };
      const item =
        Number.isInteger(at) && (at as number) >= 0
          ? element(
              'edge',
              (entry as Rec).edge,
              ['meta', COERCE_META_KEY, 'edges', i],
              undefined,
              jsonCopy(quiet)
            )
          : undefined;
      if (item) {
        item.kept = { entry, notes: quiet };
        back.push([at as number, item]);
      } else later.push(entry);
    }
    back.sort((a, b) => a[0] - b[0]);
    for (const [at, item] of back) edges.splice(at, 0, item);
  }

  const placed = [...nodes, ...allGroups];
  const ids = newIds([...placed, ...edges], notes);
  for (const item of placed) claim(ids, item);
  for (const item of placed) mint(ids, item);
  for (const item of placed) hold(ids, item);

  const ends = edges.map(edge =>
    (['from', 'to'] as const).map(end => {
      const r = edge.out[end];
      const h = typeof r === 'string' ? ids.holders.get(r) : undefined;
      return h?.node ?? h?.group;
    })
  );
  // An edge whose end names an edge is kept for a release that can draw it,
  // as long as that edge is drawn, or kept under an id it keeps.
  const onEdge = edges.map(() => true);
  for (let changed = true; changed; ) {
    changed = false;
    const alive = new Set<unknown>();
    for (const [i, e] of edges.entries())
      if (
        onEdge[i] &&
        e.raw &&
        ((ends[i]?.[0] && ends[i]?.[1]) || e.raw.length <= LIMITS.idLength)
      )
        alive.add(e.raw);
    for (const [i, edge] of edges.entries())
      if (
        onEdge[i] &&
        !ends[i]?.every((t, k) => t || alive.has(edge.out[k ? 'to' : 'from']))
      ) {
        onEdge[i] = false;
        changed = true;
      }
  }
  let keptChanged = false;
  const dropped: [number, Rec][] = [];
  const drawn = edges.filter((edge, i) => {
    const targets = ends[i] as (Item | undefined)[];
    if (targets[0] && targets[1]) {
      edge.out.from = targets[0].id;
      edge.out.to = targets[1].id;
      if (edge.kept) {
        keptChanged = true;
        addNotes(notes, edge.kept.notes);
        note(
          notes,
          edge.path,
          'lifted-kept-value',
          'This release reads the edge kept under meta; put it back.'
        );
      }
      return true;
    }
    if (edge.kept) {
      if (onEdge[i]) later.push(edge.kept.entry);
      else {
        keptChanged = true;
        note(
          notes,
          edge.path,
          'dropped-kept-value',
          'An end of the edge kept under meta names nothing in the document now; dropped it.'
        );
      }
      return false;
    }
    for (const [k, end] of (['from', 'to'] as const).entries()) {
      const r = edge.out[end];
      if (!targets[k])
        note(
          notes,
          [...edge.path, end],
          'dropped-edge',
          r === undefined
            ? `The edge has no usable "${end}". Left out the edge.`
            : `No node or group has the id "${r}". Left out the edge${onEdge[i] ? ', and kept it under meta' : ''}.`
        );
    }
    if (onEdge[i]) {
      keptChanged = true;
      const entry: Rec = { at: i };
      later.push(entry);
      dropped.push([i, entry]);
    }
    return false;
  });
  for (const item of drawn) claim(ids, item);
  for (const item of drawn) mint(ids, item);
  if (keptChanged) {
    // Ends of edges kept now name what they mean in the document written:
    // a node's or group's final id, or the first drawn edge's.
    const firstDrawn = new Map<unknown, unknown>();
    for (const d of drawn)
      if (d.raw && !firstDrawn.has(d.raw)) firstDrawn.set(d.raw, d.id);
    for (const [i, entry] of dropped) {
      const { out, raw } = edges[i] as Item;
      for (const [k, end] of (['from', 'to'] as const).entries())
        out[end] = ends[i]?.[k]?.id ?? firstDrawn.get(out[end]) ?? out[end];
      entry.edge =
        raw === undefined || Object.hasOwn(out, 'id')
          ? out
          : { id: raw, ...out };
    }
    if (later.length > 0) f.keep(['edges'], later, ['edges']);
    else if (kept) {
      delete kept.edges;
      prune(doc);
    }
  }

  for (const item of nodes) {
    resolve(item, 'group', ids, notes);
    resolve(item, 'lifeline', ids, notes);
    resolve(item, 'lifelineTo', ids, notes);
  }
  for (const item of allGroups) resolve(item, 'group', ids, notes);
  breakCycles(allGroups, notes);

  doc.nodes = nodes.map(finish);
  doc.edges = drawn.map(finish);
  if (groups) doc.groups = groups.map(finish);
  else delete doc.groups;
  keepIn(doc, overlay, f);
  return doc as unknown as DiagramDoc;
}

/** The element with its final id, in the id's place. */
function finish(item: Item): Rec {
  if (Object.hasOwn(item.out, 'id')) {
    item.out.id = item.id;
    return item.out;
  }
  return { id: item.id, ...item.out };
}
