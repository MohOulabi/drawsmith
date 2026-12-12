import { describe, expect, it } from 'vitest';

import { coerceDoc } from '../coerce/coerce';
import { covers } from '../coerce/lift';
import type { Rand } from '../coerce/test-docs';
import { mulberry32, pick, validDoc } from '../coerce/test-docs';
import type { Reader } from '../coerce/test-reader';
import { asReader, closedList } from '../coerce/test-reader';
import type { DiagramDoc } from '../model/types';
import { here, listFiles, readText } from '../schema/test-files';
import { validateDoc } from '../schema/validate';
import { createDiagramStore } from '../store/store';
import { applyOps } from './apply';
import { randomOp } from './test-ops';
import type { Op } from './types';

/* Documents travelling between releases. A newer release writes a document
   with fields an older one does not know; the older one reads it, edits it
   with its own ops and saves it; the newer one reads it again. What the
   older one did not touch comes back exactly; what it edited is right, and
   holds nothing it should not; nothing it deleted leaves anything behind.

   The newer release is this one with three item fields more; the older one
   is this one with some fields and values taken away (see test-reader.ts). */

type Obj = Record<string, unknown>;

const NEWER: Reader = {
  learn: {
    'point.weight': (v, f) =>
      typeof v === 'number' ? v : f.keep(f.rel, v, f.path),
    'point.bend': closedList(['sharp', 'round']),
    'branch.note': (v, f) =>
      typeof v === 'string' ? v : f.keep(f.rel, v, f.path),
  },
};

const OLDER: Reader = {
  forget: [
    'node.stereotype',
    'node.icon',
    'node.link',
    'node.compartments',
    'node.style.iconColor',
    'node.room',
    'node.drop',
    'edge.fromLabel',
    'edge.dash',
    'edge.fromAt',
    'edge.labelAt',
    'edge.labelOffset',
    'edge.room',
    'edge.style.fontWeight',
    'group.collapsed',
    'group.style.radius',
    'doc.background',
  ],
  forgetValues: {
    'node.shape': ['cylinder', 'hexagon'],
    'node.style.fill': ['rose'],
    'edge.toHead': ['diamond'],
    'edge.routing': ['curved'],
  },
};

/** An older release that does not know a list field at all either: it
 *  keeps the list whole under meta, and the newer one lifts it back. */
const OLDER_LISTS: Reader = {
  ...OLDER,
  forget: [...(OLDER.forget ?? []), 'edge.waypoints'],
};

/** `doc` with the newer release's additions sprinkled over it. */
function enrich(rand: Rand, input: unknown): Obj {
  const doc = structuredClone(input) as Obj;
  const chance = (p: number) => rand() < p;
  if (chance(0.5)) doc.background = 'rose';
  for (const n of doc.nodes as Obj[]) {
    if (chance(0.2) && n.shape !== 'lifeline')
      n.shape = pick(rand, ['cylinder', 'hexagon']);
    if (chance(0.2)) n.stereotype = 'service';
    if (chance(0.1)) n.icon = 'server';
    if (chance(0.1)) n.compartments = [['+id'], []];
    if (chance(0.2)) n.style = { ...(n.style as Obj), fill: 'rose' };
    if (chance(0.1)) n.style = { ...(n.style as Obj), iconColor: 'teal' };
    for (const b of (n.branches as Obj[] | undefined) ?? [])
      if (chance(0.5)) b.note = 'why';
    if (chance(0.1)) n.room = 30;
    if (chance(0.1)) n.drop = -12;
  }
  for (const e of doc.edges as Obj[]) {
    if (chance(0.2)) e.fromLabel = '1';
    if (chance(0.2)) e.dash = true;
    if (chance(0.1)) e.room = -8;
    if (chance(0.2) && e.fromPort === undefined) {
      e.fromPort = 'bottom';
      e.fromAt = 0.25;
    }
    if (chance(0.1)) {
      e.labelAt = 0.4;
      e.labelOffset = -6;
    }
    if (chance(0.2)) e.toHead = 'diamond';
    if (chance(0.1)) e.routing = 'curved';
    if (chance(0.1)) e.style = { ...(e.style as Obj), fontWeight: 700 };
    if (chance(0.3) && !e.waypoints)
      e.waypoints = [
        { x: 10, y: 20 },
        { x: 30, y: 20 },
      ];
    for (const w of (e.waypoints as Obj[] | undefined) ?? []) {
      if (chance(0.4)) w.weight = 2;
      if (chance(0.3)) w.bend = 'round';
    }
  }
  for (const g of (doc.groups as Obj[] | undefined) ?? []) {
    if (chance(0.3)) g.collapsed = true;
    if (chance(0.2)) g.style = { ...(g.style as Obj), radius: 4 };
  }
  return doc;
}

function elements(doc: DiagramDoc): Obj[] {
  return [
    ...doc.nodes,
    ...(doc.groups ?? []),
    ...doc.edges,
  ] as unknown as Obj[];
}

function byId(doc: DiagramDoc): Map<string, Obj> {
  return new Map(elements(doc).map(e => [e.id as string, e]));
}

/** JSON with keys sorted, so that a field put back at the end of its
 *  element compares equal to one written in the middle. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))
        )
      : v
  );
}

/** The document's own fields, without its elements. */
function own(doc: DiagramDoc): Obj {
  const { nodes, edges, groups, ...rest } = doc as unknown as Obj;
  return rest;
}

/** Edits an older editor makes: a move, a new label, a new shape, a
 *  deletion and a reorder, each kept only when it applies. */
function edits(rand: Rand, doc: DiagramDoc, older: Reader): Op[] {
  const all = elements(doc);
  const placed = doc.nodes.filter(n => n.x !== undefined);
  const wanted: unknown[] = [];
  const bends = !older.forget?.includes('edge.waypoints');
  // A release that does not know bends cannot carry them along a move.
  if (placed.length && bends) {
    const n = pick(rand, placed);
    wanted.push({ op: 'move', ids: [n.id], by: { x: 10, y: -5 } });
  }
  if (all.length)
    wanted.push({
      op: 'update',
      id: pick(rand, all).id,
      set: { label: 'edited' },
    });
  // A shape the older release does not know, replaced by one it does.
  const odd = doc.nodes.filter(n => n.meta?.$drawsmith);
  if (odd.length)
    wanted.push({
      op: 'update',
      id: pick(rand, odd).id,
      set: { shape: 'rect' },
    });
  // Bends taken off a line, by a release that knows them.
  const bent = doc.edges.filter(e => e.waypoints);
  if (bent.length && bends)
    wanted.push({
      op: 'update',
      id: pick(rand, bent).id,
      unset: ['waypoints'],
    });
  if (all.length) wanted.push({ op: 'remove', id: pick(rand, all).id });
  const list: readonly { id: string }[] = rand() < 0.5 ? doc.nodes : doc.edges;
  if (list.length > 1)
    wanted.push({ op: 'reorder', id: pick(rand, list).id, to: 0 });
  const done: Op[] = [];
  let cur = doc;
  for (const op of wanted) {
    const r = applyOps(cur, [op]);
    if (r.ok) {
      done.push(op as Op);
      cur = r.doc;
    }
  }
  return done;
}

function apply(doc: DiagramDoc, ops: Op[]): DiagramDoc {
  const r = applyOps(doc, ops);
  if (!r.ok) throw new Error(`refused: ${JSON.stringify(r.issue)}`);
  return r.doc;
}

/** The round trip for one document written by the newer release. */
/** How often each kind of note came up on the way back, to show that the
 *  cases this file is about were met. */
const SEEN = new Map<string, number>();

function travel(rand: Rand, written: Obj, older: Reader = OLDER): void {
  const fresh = asReader(NEWER, () => coerceDoc(written));
  expect(fresh.notes).toEqual([]);

  // The older release reads it, and reading again changes nothing.
  const read = asReader(older, () => coerceDoc(written));
  expect(validateDoc(read.doc).ok).toBe(true);
  const reread = asReader(older, () => coerceDoc(read.doc));
  expect(reread.notes).toEqual([]);
  expect(JSON.stringify(reread.doc)).toBe(JSON.stringify(read.doc));

  // It edits and saves.
  const ops = asReader(older, () => edits(rand, read.doc, older));
  const edited = asReader(older, () => apply(read.doc, ops));
  const saved: unknown = JSON.parse(JSON.stringify(edited));

  // The newer release reads it, and again changes nothing.
  const result = asReader(NEWER, () => coerceDoc(saved));
  const back = result.doc;
  for (const n of result.notes) {
    const list = /\.(waypoints|branches|compartments)$/.test(n.path);
    const key = `${n.code}${list ? ' list' : ''}`;
    SEEN.set(key, (SEEN.get(key) ?? 0) + 1);
  }
  const again = asReader(NEWER, () => coerceDoc(back));
  expect(again.notes).toEqual([]);
  expect(JSON.stringify(again.doc)).toBe(JSON.stringify(back));

  // What the newer release would have made of the same edits.
  const expected = asReader(NEWER, () => apply(fresh.doc, ops));
  expect(elements(back).map(e => e.id)).toEqual(
    elements(expected).map(e => e.id)
  );
  expect(canonical(own(back))).toBe(canonical(own(expected)));
  const before = byId(read.doc);
  const after = byId(edited);
  const want = byId(expected);
  for (const el of elements(back)) {
    const id = el.id as string;
    const exp = want.get(id);
    // Everything it holds is what the newer release would hold: nothing
    // stale, nothing kept that the newer release reads.
    if (!covers(exp, el)) expect({ id, el }).toEqual({ id, el: exp });
    // What the older editor left alone came back exactly.
    if (canonical(before.get(id)) === canonical(after.get(id)))
      expect(canonical(el)).toBe(canonical(exp));
  }
  for (const el of [back, ...elements(back)] as Obj[])
    expect((el.meta as Obj | undefined)?.$drawsmith).toBeUndefined();
}

const CORPUS = here('../../../../corpus/json');
const FILES = listFiles(CORPUS, '.json').map(
  f => [f.slice(CORPUS.length + 1), f] as [string, string]
);

describe('a document written by a newer release', { timeout: 60_000 }, () => {
  it.each(FILES)('survives an older one: %s', (_, file) => {
    const rand = mulberry32(file.length);
    for (let i = 0; i < 4; i++)
      travel(rand, enrich(rand, JSON.parse(readText(file))));
  });

  it('survives an older one: generated documents', () => {
    const rand = mulberry32(20261113);
    for (let i = 0; i < 600; i++) {
      const doc = validDoc(rand) as unknown as Obj;
      // Kept values the generator writes stay kept in both releases; they
      // are not the newer release's additions.
      // An empty meta left is dropped too: a newer release lifting
      // everything out of a meta cannot tell it from one an older release
      // made to keep things in.
      for (const el of [doc, ...elements(doc as unknown as DiagramDoc)]) {
        const meta = el.meta as Obj | undefined;
        if (!meta) continue;
        delete meta.$drawsmith;
        if (Object.keys(meta).length === 0) delete el.meta;
      }
      travel(rand, enrich(rand, doc), i % 2 ? OLDER_LISTS : OLDER);
    }
    // Fields, values and lists came back, and lists edited since went.
    for (const key of [
      'lifted-kept-value',
      'lifted-kept-value list',
      'dropped-kept-value',
      'dropped-kept-value list',
    ])
      expect(SEEN.get(key) ?? 0, key).toBeGreaterThan(0);
  });
});

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** What `kept` holds that `op` does not write again on element `id`, which
 *  was `was` and is `now`. An update that sets a field this release does
 *  not know, or a value it does not know, keeps the new one in the place of
 *  the old: the newest write wins, as it does for a field the release
 *  knows. A style field may be given on the element itself, so a key of
 *  `set` reaches `style` too. A list the update removed takes the copy kept
 *  beside it. */
function unwritten(
  kept: unknown,
  op: Obj,
  id: string,
  was: Obj,
  now: Obj
): unknown {
  if (op.op !== 'update' || op.id !== id || !isObj(kept)) return kept;
  const set = (op.set ?? {}) as Obj;
  const style = (set.style ?? {}) as Obj;
  const out: Obj = { ...kept };
  for (const key of Object.keys(set)) delete out[key];
  for (const key of Object.keys(out))
    if (Array.isArray(was[key]) && now[key] === undefined) delete out[key];
  if (isObj(out.style)) {
    const left: Obj = { ...out.style };
    for (const key of [...Object.keys(style), ...Object.keys(set)])
      delete left[key];
    out.style = left;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

describe('an older store', () => {
  it('replaces a kept value an update writes again', () => {
    // The smallest case the property below met: a shape the older release
    // does not know, set again to another it does not know.
    const written = {
      version: 1,
      nodes: [{ id: 'a', shape: 'hexagon' }],
      edges: [],
    };
    const doc = asReader(OLDER, () => coerceDoc(written)).doc;
    expect(doc.nodes[0]?.meta).toEqual({ $drawsmith: { shape: 'hexagon' } });
    const store = createDiagramStore({ doc });
    asReader(OLDER, () =>
      store.apply([{ op: 'update', id: 'a', set: { shape: 'cylinder' } }])
    );
    const saved = JSON.parse(JSON.stringify(store.getState().doc));
    expect(saved.nodes[0].meta).toEqual({ $drawsmith: { shape: 'cylinder' } });
    const back = asReader(NEWER, () => coerceDoc(saved)).doc;
    expect(back.nodes[0]).toEqual({ id: 'a', shape: 'cylinder' });
  });

  it('never loses what was kept, whatever its ops do', () => {
    const rand = mulberry32(7);
    for (let i = 0; i < 300; i++) {
      const written = enrich(rand, validDoc(rand));
      const doc = asReader(OLDER, () => coerceDoc(written)).doc;
      const store = createDiagramStore({ doc });
      for (let k = 0; k < 6; k++) {
        const op = randomOp(rand, store.getState().doc) as Obj | null;
        // A host's own meta and whole replacements are the host's say.
        if (!op || op.op === 'replace' || JSON.stringify(op).includes('meta'))
          continue;
        const before = byId(store.getState().doc);
        const docBefore = store.getState().doc.meta;
        asReader(OLDER, () => store.apply([op as unknown as Op]));
        const now = store.getState().doc;
        for (const [id, el] of byId(now)) {
          const was = before.get(id);
          if (!was || el.id !== was.id) continue;
          const kept = (m: unknown) => (m as Obj | undefined)?.$drawsmith;
          const had = unwritten(kept(was.meta), op, id, was, el);
          if (had !== undefined) expect(covers(kept(el.meta), had)).toBe(true);
        }
        const had = (docBefore as Obj | undefined)?.$drawsmith;
        if (had !== undefined)
          expect(covers((now.meta as Obj | undefined)?.$drawsmith, had)).toBe(
            true
          );
      }
    }
  });

  it('leaves no kept edge naming what it deleted', () => {
    const rand = mulberry32(11);
    for (let i = 0; i < 300; i++) {
      const doc = validDoc(rand) as unknown as Obj;
      const edges = doc.edges as Obj[];
      // Edges that end on other edges, which this release keeps.
      for (let k = 0; k < 3 && edges.length > 0; k++)
        edges.splice(Math.floor(rand() * edges.length), 0, {
          id: `on-${k}`,
          from: pick(rand, edges).id,
          to: pick(rand, [...edges, ...(doc.nodes as Obj[])]).id,
        });
      const read = coerceDoc(doc).doc;
      const store = createDiagramStore({ doc: read });
      for (let k = 0; k < 4; k++) {
        const all = elements(store.getState().doc);
        if (all.length)
          store.apply([{ op: 'remove', id: pick(rand, all).id as string }]);
      }
      const back = coerceDoc(JSON.parse(JSON.stringify(store.getState().doc)));
      const ids = new Set(elements(back.doc).map(e => e.id));
      const kept = (
        (back.doc.meta as Obj | undefined)?.$drawsmith as Obj | undefined
      )?.edges as { edge: Obj }[] | undefined;
      const keptIds = new Set((kept ?? []).map(e => e.edge.id));
      for (const { edge } of kept ?? [])
        for (const end of [edge.from, edge.to])
          expect(ids.has(end as string) || keptIds.has(end)).toBe(true);
    }
  });
});
