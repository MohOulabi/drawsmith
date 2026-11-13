import {
  type DiagramDoc,
  defaultShapeRegistry,
  type Geometry,
  type Id,
  type Rect,
  type Sizes,
} from '@drawsmith/core';
import {
  applyOps,
  autoLayout,
  autoLayoutSelection,
  contextFor,
} from '@drawsmith/core/edit';
import { layoutDoc } from '@drawsmith/core/layout';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { measure } from '@drawsmith/core/svg';
import { createTableMeasurer } from '@drawsmith/core/text';
import { DEFAULT_FACES } from '@drawsmith/core/text/faces/default';
import { beforeAll, describe, expect, it } from 'vitest';
import { corpusFile } from '../../diagram/test-files';
import { layOutAgain } from './auto-layout';

/* Auto layout over the two samples a person edits, disturbed as a person
   would disturb them, each case from a seed: whatever was done before it,
   a frame is never drawn over a frame that is neither inside it nor round
   it, never holds a node that is not its member, and locked nodes stay.
   For the whole diagram, the picture drawn again from the places written
   has every frame where the picture shown after the layout had it, so no
   frame changes once places are written; where locked nodes leave a frame
   no room but over something it does not hold, nothing changes and Auto
   layout says so.
   `AUTO_LAYOUT_CASES` sets how many seeds each case runs (12 by default);
   the long form is a few hundred. */

// The package compiles without Node's types, so the variable is read
// through the global object.
const ENV = (
  globalThis as { process?: { env: Record<string, string | undefined> } }
).process?.env;
const CASES = Number(ENV?.AUTO_LAYOUT_CASES ?? 12);
/** The long form takes about half a second a seed. */
const TIMEOUT = 120_000 + CASES * 2_000;

const measurer = createTableMeasurer(DEFAULT_FACES);
const shapes = defaultShapeRegistry;

function random(seed: number): () => number {
  let s = (seed % 2147483646) + 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

interface Drawn {
  doc: DiagramDoc;
  sizes: Sizes;
  geometry: Geometry;
}

async function draw(doc: DiagramDoc, sizes?: Sizes): Promise<Drawn> {
  const s = sizes ?? measure(doc, { shapes, measurer }).sizes;
  const out = await layoutDoc(doc, s, { shapes, worker: false });
  if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
  return { doc, sizes: s, geometry: out.geometry };
}

/** A sample laid out once and given whole-unit places, as on load. */
async function sample(file: string): Promise<Drawn> {
  const read = fromMermaid(corpusFile(file));
  if (read.status !== 'ok') throw new Error(`${file} did not import`);
  const first = await draw(read.doc);
  const at = new Map(first.geometry.nodes.map(b => [b.id, b]));
  const doc: DiagramDoc = {
    ...read.doc,
    nodes: read.doc.nodes.map(n => {
      const b = at.get(n.id);
      return b ? { ...n, x: Math.round(b.x), y: Math.round(b.y) } : n;
    }),
  };
  return draw(doc, first.sizes);
}

function meet(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.w - 0.5 &&
    b.x < a.x + a.w - 0.5 &&
    a.y < b.y + b.h - 0.5 &&
    b.y < a.y + a.h - 0.5
  );
}

/** Frames drawn over a frame neither inside nor round them, or over a
 *  node that is not their member. */
function frameProblems(d: { doc: DiagramDoc; geometry: Geometry }): string[] {
  const parent = new Map<Id, Id>();
  for (const g of d.doc.groups ?? []) if (g.parent) parent.set(g.id, g.parent);
  for (const n of d.doc.nodes) if (n.group) parent.set(n.id, n.group);
  const ups = (id: Id) => {
    const s = new Set<Id>();
    for (let p = parent.get(id); p && !s.has(p); p = parent.get(p)) s.add(p);
    return s;
  };
  const out: string[] = [];
  const frames = d.geometry.groups;
  for (const f of frames) {
    for (const g of frames)
      if (
        f.id < g.id &&
        !ups(f.id).has(g.id) &&
        !ups(g.id).has(f.id) &&
        meet(f, g)
      )
        out.push(`${f.id} over ${g.id}`);
    for (const n of d.geometry.nodes)
      if (!ups(n.id).has(f.id) && meet(f, n)) out.push(`${f.id} over ${n.id}`);
  }
  return out;
}

type Step = (doc: DiagramDoc, g: Geometry, rnd: () => number) => DiagramDoc;

const pick = <T>(rnd: () => number, list: readonly T[]): T =>
  list[Math.floor(rnd() * list.length)] as T;

/** Ways a person changes the picture before laying it out again. */
const STEPS: Record<string, Step> = {
  // A node dragged out of its frame to open canvas.
  out: (doc, g, rnd) => {
    const inside = doc.nodes.filter(n => n.group);
    if (inside.length === 0) return doc;
    const n = pick(rnd, inside);
    const right = Math.max(...g.groups.map(f => f.x + f.w), 0);
    return {
      ...doc,
      nodes: doc.nodes.map(x => {
        if (x.id !== n.id) return x;
        const { group: _g, ...rest } = x;
        return { ...rest, x: Math.round(right + 40 + rnd() * 200), y: x.y };
      }),
    };
  },
  // A node dragged into another frame, dropped inside its box.
  into: (doc, g, rnd) => {
    const f = pick(rnd, g.groups);
    const n = pick(rnd, doc.nodes);
    if (!f || !n || n.group === f.id) return doc;
    return {
      ...doc,
      nodes: doc.nodes.map(x =>
        x.id === n.id
          ? {
              ...x,
              group: f.id,
              x: Math.round(f.x + rnd() * f.w * 0.8),
              y: Math.round(f.y + 40 + rnd() * f.h * 0.6),
            }
          : x
      ),
    };
  },
  // A frame resized by its handles: it now has bounds of its own.
  resize: (doc, g, rnd) => {
    const f = pick(rnd, g.groups);
    if (!f) return doc;
    const k = 0.6 + rnd() * 0.9;
    return {
      ...doc,
      groups: (doc.groups ?? []).map(x =>
        x.id === f.id
          ? {
              ...x,
              x: Math.round(f.x),
              y: Math.round(f.y),
              w: Math.round(f.w * k),
              h: Math.round(f.h * (0.6 + rnd() * 0.9)),
            }
          : x
      ),
    };
  },
  // Nodes nudged and shoved about.
  shove: (doc, _g, rnd) => ({
    ...doc,
    nodes: doc.nodes.map(x =>
      rnd() < 0.3 && x.x !== undefined && x.y !== undefined
        ? {
            ...x,
            x: Math.round(x.x + (rnd() * 2 - 1) * 200),
            y: Math.round(x.y + (rnd() * 2 - 1) * 200),
          }
        : x
    ),
  }),
  // A node locked where it is.
  lock: (doc, _g, rnd) => {
    const n = pick(rnd, doc.nodes);
    return {
      ...doc,
      nodes: doc.nodes.map(x => (x.id === n?.id ? { ...x, locked: true } : x)),
    };
  },
};

async function disturbed(base: Drawn, seed: number) {
  const rnd = random(seed);
  let doc = base.doc;
  let g = base.geometry;
  const steps: string[] = [];
  const names = Object.keys(STEPS);
  for (let k = 0; k < 1 + Math.floor(rnd() * 3); k++) {
    const name = pick(rnd, names);
    doc = (STEPS[name] as Step)(doc, g, rnd);
    steps.push(name);
    g = (await draw(doc, base.sizes)).geometry;
  }
  return { doc, geometry: g, steps };
}

/** Frames drawn in `after` that are not where `shown` drew them, to
 *  within a unit, and frames only one of the two draws. */
function framesMoved(shown: Geometry, after: Geometry): string[] {
  const was = new Map(shown.groups.map(f => [f.id, f]));
  const out: string[] = [];
  for (const f of after.groups) {
    const w = was.get(f.id);
    was.delete(f.id);
    if (!w) out.push(`${f.id} drawn only from the document`);
    else if (
      Math.abs(f.x - w.x) > 1 ||
      Math.abs(f.y - w.y) > 1 ||
      Math.abs(f.w - w.w) > 1 ||
      Math.abs(f.h - w.h) > 1
    )
      out.push(
        `${f.id} moved from ${w.x},${w.y} ${w.w}x${w.h} to ${f.x},${f.y} ${f.w}x${f.h}`
      );
  }
  for (const id of was.keys()) out.push(`${id} drawn only in the picture`);
  return out;
}

/** Auto layout as the session runs it: laid out, then the places
 *  written by the command, with the picture the session shows at once
 *  for the whole diagram. */
const NO_ROOM = 'no room';

async function autoLaidOut(
  d: { doc: DiagramDoc; geometry: Geometry },
  sizes: Sizes,
  selection: readonly Id[]
): Promise<{ doc: DiagramDoc; shown?: Geometry; refused?: true }> {
  const whole = selection.length === 0;
  const laid = await layOutAgain(d.doc, selection, null, whole, {}, sizes, {
    shapes,
    worker: false,
    signal: new AbortController().signal,
    routeLimit: 300,
    box: id => d.geometry.nodes.find(b => b.id === id),
    drawn: d.geometry,
    noRoom: NO_ROOM,
  });
  if (laid === null) return { doc: d.doc };
  if (laid === NO_ROOM) return { doc: d.doc, refused: true };
  if (typeof laid === 'string') throw new Error(laid);
  const ctx = contextFor(d.doc, { selection });
  const ops = (whole ? autoLayout : autoLayoutSelection)(ctx, {
    places: laid.places,
  }).ops;
  const out = applyOps(d.doc, ops);
  if (!out.ok) throw new Error(JSON.stringify(out.issue));
  return { doc: out.doc, ...(laid.geometry ? { shown: laid.geometry } : {}) };
}

describe('Auto layout keeps frames to their members', () => {
  const samples: Record<string, Drawn> = {};
  beforeAll(async () => {
    samples.k8s = await sample('mermaid/flowchart/k8s-cluster.mmd');
    samples.architecture = await sample('mermaid/flowchart/architecture.mmd');
  }, 60_000); // two samples laid out with the real text tables

  it.each(['TB', 'BT', 'LR', 'RL'] as const)(
    'k8s with Prometheus dragged out of its frame, laid out %s',
    async direction => {
      const base = samples.k8s as Drawn;
      const right = Math.max(...base.geometry.groups.map(f => f.x + f.w));
      const d = await draw(
        {
          ...base.doc,
          nodes: base.doc.nodes.map(n => {
            if (n.id !== 'prom') return n;
            const { group: _g, ...rest } = n;
            return { ...rest, x: Math.round(right + 80) };
          }),
        },
        base.sizes
      );
      const laid = await layOutAgain(
        d.doc,
        [],
        null,
        true,
        { direction },
        base.sizes,
        {
          shapes,
          worker: false,
          signal: new AbortController().signal,
          routeLimit: 300,
          box: id => d.geometry.nodes.find(b => b.id === id),
          drawn: d.geometry,
        }
      );
      if (laid === null || typeof laid === 'string' || !laid.geometry)
        throw new Error(`not laid out: ${laid}`);
      const ops = autoLayout(contextFor(d.doc), {
        direction,
        places: laid.places,
      }).ops;
      const out = applyOps(d.doc, ops);
      if (!out.ok) throw new Error(JSON.stringify(out.issue));
      const after = await draw(out.doc, base.sizes);
      expect([
        ...frameProblems(after),
        ...framesMoved(laid.geometry, after.geometry),
      ]).toEqual([]);
    },
    60_000 // the sample laid out four times
  );

  it.each(['k8s', 'architecture'])(
    '%s, the whole diagram, after nodes and frames are moved about',
    async name => {
      const base = samples[name] as Drawn;
      const failures: string[] = [];
      for (let seed = 1; seed <= CASES; seed++) {
        const d = await disturbed(base, seed * 101 + name.length);
        const { doc, shown, refused } = await autoLaidOut(d, base.sizes, []);
        // A refusal changes nothing, and only locked nodes may cause it.
        if (refused) {
          if (doc !== d.doc || !d.doc.nodes.some(n => n.locked))
            failures.push(`seed ${seed}: refused with nothing locked`);
          continue;
        }
        const after = await draw(doc, base.sizes);
        const problems = frameProblems(after);
        if (shown) problems.push(...framesMoved(shown, after.geometry));
        for (const n of d.doc.nodes.filter(x => x.locked)) {
          const was = d.geometry.nodes.find(b => b.id === n.id);
          const now = after.geometry.nodes.find(b => b.id === n.id);
          if (was?.x !== now?.x || was?.y !== now?.y)
            problems.push(`locked ${n.id} moved`);
        }
        if (problems.length > 0)
          failures.push(
            `seed ${seed} [${d.steps.join(', ')}]: ${problems.join('; ')}`
          );
      }
      expect(failures).toEqual([]);
    },
    TIMEOUT // each case laid out a few times
  );

  it('says there is no room when locked nodes far apart leave a frame none', async () => {
    // Nested groups with nodes shoved about and worker and dns locked:
    // the frame round worker could only grow over dns.
    const base = samples.k8s as Drawn;
    const d = await disturbed(base, 183 * 101 + 'k8s'.length);
    expect(
      d.doc.nodes
        .filter(n => n.locked)
        .map(n => n.id)
        .sort()
    ).toEqual(['dns', 'worker']);
    expect(await autoLaidOut(d, base.sizes, [])).toEqual({
      doc: d.doc,
      refused: true,
    });
  }, 30_000); // the sample disturbed and laid out a few times

  it.each(['k8s', 'architecture'])(
    '%s, a selection, after nodes and frames are moved about',
    async name => {
      const base = samples[name] as Drawn;
      const failures: string[] = [];
      for (let seed = 1; seed <= CASES; seed++) {
        const d = await disturbed(base, seed * 37 + name.length);
        const rnd = random(seed + 999);
        const frames = d.doc.groups ?? [];
        const selection =
          rnd() < 0.5 && frames.length > 0
            ? [pick(rnd, frames).id]
            : d.doc.nodes.filter(() => rnd() < 0.4).map(n => n.id);
        const { doc } = await autoLaidOut(d, base.sizes, selection);
        const after = await draw(doc, base.sizes);
        const problems = frameProblems(after).filter(
          p => !frameProblems(d).includes(p)
        );
        if (problems.length > 0)
          failures.push(
            `seed ${seed} [${d.steps.join(', ')}; selected ${selection.join(' ')}]: ${problems.join('; ')}`
          );
      }
      expect(failures).toEqual([]);
    },
    TIMEOUT // each case laid out a few times
  );
});
