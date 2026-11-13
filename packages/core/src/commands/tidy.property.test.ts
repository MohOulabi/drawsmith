import { beforeAll, describe, expect, it } from 'vitest';

import type { Geometry, Rect, Sizes } from '../geometry/types';
import { layoutDoc } from '../layout/layout-doc';
import { fromMermaid } from '../mermaid/from-mermaid';
import type { DiagramDoc, Id } from '../model/types';
import { applyOps } from '../ops/apply';
import { here, listFiles, readText } from '../schema/test-files';
import { defaultShapeRegistry } from '../shapes/registry';
import { measure } from '../svg/measure/measure';
import { DEFAULT_FACES } from '../text/faces/default';
import { createTableMeasurer } from '../text/measure';
import { contextFor } from './model';
import { straighten } from './straighten';
import {
  checkTidy,
  disturb,
  emptyTotals,
  fixturePicture,
  generatedPicture,
  type Picture,
  random,
  runCase,
  selectSome,
  settled,
  spread,
} from './test-tidy';
import { tidy } from './tidy';

/* Tidy up's contract over many pictures, each disturbed at random as a
   person might disturb it. Every case comes from a seed: a failure names
   it, and `bun scripts/tidy/run.ts --seed <n>` replays it. The long run of
   thousands of cases is that script; this is a fixed, fast part of it. */

/** A picture tidied once: the state a person tidied before disturbing. */
function tidied(p: Picture): Picture {
  const after = straighten(p.boxes);
  return { name: p.name, boxes: settled(p.boxes, after) };
}

describe('the rules over disturbed pictures', () => {
  it('keeps order, membership and locks, parts everything and is settled after one run', () => {
    const pictures = [
      tidied(fixturePicture('architecture')),
      tidied(fixturePicture('k8s-cluster')),
      tidied(fixturePicture('erd-300')),
      ...[1, 2, 3, 4, 5, 6].map(s => tidied(generatedPicture(s))),
    ];
    const t = emptyTotals();
    for (let seed = 1; seed <= 360; seed++) {
      const p = pictures[seed % pictures.length] as Picture;
      runCase(t, disturb(p, seed), `${p.name}, seed ${seed}`);
    }
    expect(t.failures).toEqual([]);
    expect([
      t.flips,
      t.overlaps,
      t.frames,
      t.locked,
      t.secondRun,
      t.repeat,
    ]).toEqual([0, 0, 0, 0, 0, 0]);
    // Boxes nearer than the gap are left only where locked boxes leave no
    // room.
    expect(t.close).toBeLessThan(t.cases / 20);
  });

  it('moves only the selection, keeping it off what is not selected', () => {
    const pictures = [
      tidied(fixturePicture('architecture')),
      tidied(fixturePicture('k8s-cluster')),
      ...[11, 12, 13].map(s => tidied(generatedPicture(s))),
    ];
    const t = emptyTotals();
    for (let seed = 1; seed <= 150; seed++) {
      const p = pictures[seed % pictures.length] as Picture;
      runCase(
        t,
        selectSome(disturb(p, seed), seed),
        `${p.name}, selection, seed ${seed}`
      );
    }
    // Unselected boxes never move; what was on them and has no room to
    // leave (a frame that is not selected may not grow) is left so.
    expect(t.failures).toEqual([]);
    expect([
      t.flips,
      t.overlaps,
      t.frames,
      t.locked,
      t.secondRun,
      t.repeat,
    ]).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('holds on a grid, with every moved box on it', () => {
    const t = emptyTotals();
    const p = tidied(fixturePicture('architecture'));
    for (let seed = 1; seed <= 60; seed++) {
      const d = disturb(seed % 2 ? p : tidied(generatedPicture(seed)), seed);
      runCase(t, d, `grid, seed ${seed}`, 10);
      const after = straighten(d.boxes, 10);
      const off = (v: number) => Math.abs(v % 10) > 1e-9;
      // Nodes at the top land on the grid unless a locked box or a frame
      // in their line holds it elsewhere. (What a frame holds moves with
      // it by whole cells when it can, but two frames in one line cannot
      // both keep what they hold on the grid.)
      const anchored = (i: number, x: boolean) =>
        d.boxes.some(
          (c, j) =>
            (c.fixed || c.frame) &&
            j !== i &&
            c.parent === -1 &&
            (x
              ? (after[j] as Rect).x === (after[i] as Rect).x
              : (after[j] as Rect).y === (after[i] as Rect).y)
        );
      d.boxes.forEach((b, i) => {
        const r = after[i] as Rect;
        if (b.frame || b.parent >= 0 || (r.x === b.at.x && r.y === b.at.y))
          return;
        expect({
          id: b.id,
          x: off(r.x) && !anchored(i, true),
          y: off(r.y) && !anchored(i, false),
        }).toEqual({ id: b.id, x: false, y: false });
      });
    }
    expect(t.failures).toEqual([]);
  });

  it('moves only what a small nudge put out of line', () => {
    const t = emptyTotals();
    const p = tidied(fixturePicture('k8s-cluster'));
    for (let seed = 1; seed <= 60; seed++)
      runCase(t, disturb(p, seed, ['nudge']), `nudge, seed ${seed}`);
    expect(t.failures).toEqual([]);
    // A nudge inside the tolerance comes back into line. Where a line has
    // only two boxes, the other may be the one that moves to it: the line
    // goes to the lower of the two, as nothing says which one moved.
    expect(t.movedUntouched).toBeLessThan(t.moved.length);
    expect(spread(t.moved).worst).toBeLessThan(15);
  });

  it('runs a 2,000-node picture', () => {
    const t = emptyTotals();
    const p = tidied(fixturePicture('services-2000'));
    for (const seed of [1, 2])
      runCase(t, disturb(p, seed), `services-2000, seed ${seed}`);
    expect(t.failures).toEqual([]);
  }, 30_000); // two runs and their checks at 2,000 nodes, each a few seconds on a slow machine

  it('makes a laid-out picture settled after one run, moving little', () => {
    for (const name of ['architecture', 'k8s-cluster', 'erd-300']) {
      const p = fixturePicture(name);
      const after = straighten(p.boxes);
      const f = checkTidy(p.boxes, after);
      expect([f.flips, f.overlaps, f.frames]).toEqual([[], [], []]);
      expect(straighten(settled(p.boxes, after))).toEqual(after);
      // The layout engine leaves rows and columns a few units out of
      // line; see the report in scripts/tidy/run.ts.
      expect(spread([...f.moved.values()]).worst).toBeLessThan(45);
    }
    // The nested frames sample is straight already.
    const k8s = fixturePicture('k8s-cluster');
    expect(straighten(k8s.boxes)).toEqual(k8s.boxes.map(b => b.at));
  });

  it('gives the same answer every time, whatever the seed', () => {
    const rnd = random(99);
    for (let i = 0; i < 20; i++) {
      const d = disturb(
        tidied(generatedPicture(i + 40)),
        Math.floor(rnd() * 1e6)
      );
      expect(straighten(d.boxes)).toEqual(straighten(d.boxes));
    }
  });
});

/* Through the command, on the two samples a person edits, laid out by the
   real chain: what is written, drawn again by layout, must keep the rules. */

const MEASURER = createTableMeasurer(DEFAULT_FACES);
const CORPUS = here('../../../../corpus');

interface Drawn {
  doc: DiagramDoc;
  sizes: Sizes;
  geometry: Geometry;
}

async function draw(doc: DiagramDoc, sizes?: Sizes): Promise<Drawn> {
  const s =
    sizes ??
    measure(doc, { shapes: defaultShapeRegistry, measurer: MEASURER }).sizes;
  const out = await layoutDoc(doc, s, { routes: 'router' });
  if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
  return { doc, sizes: s, geometry: out.geometry };
}

/** A Mermaid file laid out and given whole-unit places, as the editor
 *  writes them on load. */
async function sample(file: string): Promise<Drawn> {
  const read = fromMermaid(readText(`${CORPUS}/${file}`));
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

function argsOf(d: Drawn) {
  const boxes: Record<Id, Rect> = {};
  for (const b of [...d.geometry.nodes, ...d.geometry.groups])
    boxes[b.id] = { x: b.x, y: b.y, w: b.w, h: b.h };
  const titles: Record<Id, { w: number; h: number }> = {};
  for (const t of d.sizes.groupTitles) titles[t.id] = { w: t.w, h: t.h };
  return { boxes, titles };
}

function apply(
  doc: DiagramDoc,
  ops: Parameters<typeof applyOps>[1]
): DiagramDoc {
  const r = applyOps(doc, ops);
  if (!r.ok) throw new Error(JSON.stringify(r.issue));
  return r.doc;
}

function parentOf(doc: DiagramDoc, id: Id): Id | undefined {
  return (
    doc.nodes.find(n => n.id === id)?.group ??
    doc.groups?.find(g => g.id === id)?.parent
  );
}

/** What is wrong with a drawn picture after a tidy: order flips between
 *  siblings against `before`, overlaps between siblings, and frames over
 *  what is not theirs. */
function drawnProblems(before: Drawn, after: Drawn): string[] {
  const out: string[] = [];
  const was = new Map(
    [...before.geometry.nodes, ...before.geometry.groups].map(b => [b.id, b])
  );
  const all = [...after.geometry.nodes, ...after.geometry.groups];
  const ups = (id: Id) => {
    const s = new Set<Id>();
    for (
      let p = parentOf(after.doc, id);
      p !== undefined && !s.has(p);
      p = parentOf(after.doc, p)
    )
      s.add(p);
    return s;
  };
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i] as Rect & { id: Id };
      const b = all[j] as Rect & { id: Id };
      const meet =
        a.x < b.x + b.w - 1e-6 &&
        b.x < a.x + a.w - 1e-6 &&
        a.y < b.y + b.h - 1e-6 &&
        b.y < a.y + a.h - 1e-6;
      if (parentOf(after.doc, a.id) === parentOf(after.doc, b.id)) {
        const A = was.get(a.id);
        const B = was.get(b.id);
        if (A && B) {
          if (A.x + A.w <= B.x && a.x + a.w > b.x + 1e-6)
            out.push(`${a.id} no longer left of ${b.id}`);
          if (B.x + B.w <= A.x && b.x + b.w > a.x + 1e-6)
            out.push(`${b.id} no longer left of ${a.id}`);
          if (A.y + A.h <= B.y && a.y + a.h > b.y + 1e-6)
            out.push(`${a.id} no longer above ${b.id}`);
          if (B.y + B.h <= A.y && b.y + b.h > a.y + 1e-6)
            out.push(`${b.id} no longer above ${a.id}`);
        }
        if (meet) out.push(`${a.id} and ${b.id} overlap`);
      } else if (meet && !ups(a.id).has(b.id) && !ups(b.id).has(a.id)) {
        out.push(`${a.id} and ${b.id} overlap across frames`);
      }
    }
  return out;
}

describe('Tidy up on the samples, drawn again by layout', () => {
  const drawn: Record<string, Drawn> = {};
  beforeAll(async () => {
    drawn.architecture = await sample('mermaid/flowchart/architecture.mmd');
    drawn.k8s = await sample('mermaid/flowchart/k8s-cluster.mmd');
  }, 60_000); // two layouts with the real text tables

  it.each(['architecture', 'k8s'])(
    '%s: a node dragged out of its group, tidied, keeps every untouched pair in order',
    async name => {
      const base = drawn[name] as Drawn;
      const rnd = random(name.length);
      for (let k = 0; k < 4; k++) {
        const members = base.doc.nodes.filter(n => n.group !== undefined);
        const n = members[
          Math.floor(rnd() * members.length)
        ] as DiagramDoc['nodes'][number];
        const b = base.geometry.nodes.find(x => x.id === n.id) as Rect;
        const right = Math.max(...base.geometry.groups.map(g => g.x + g.w));
        // Dragged out to open canvas, on the right of everything.
        const moved: DiagramDoc = {
          ...base.doc,
          nodes: base.doc.nodes.map(x =>
            x.id === n.id
              ? {
                  ...x,
                  group: undefined,
                  x: Math.round(right + 40),
                  y: Math.round(b.y),
                }
              : x
          ),
        };
        delete (moved.nodes.find(x => x.id === n.id) as { group?: Id }).group;
        const before = await draw(moved, base.sizes);
        const ops = tidy(contextFor(before.doc), argsOf(before)).ops;
        const doc = apply(before.doc, ops);
        const after = await draw(doc, base.sizes);
        expect(drawnProblems(before, after)).toEqual([]);
        // Nothing changed hands.
        for (const x of doc.nodes)
          expect(x.group).toBe(
            before.doc.nodes.find(y => y.id === x.id)?.group
          );
        // Tidying again writes nothing.
        expect(tidy(contextFor(after.doc), argsOf(after)).ops).toEqual([]);
        // Few nodes move: the dragged one, and what straightening needs
        // (the layout engine leaves a few out of line to begin with).
        const movedIds = new Set(
          ops
            .filter(
              o => o.op === 'update' && 'set' in o && o.set && 'x' in o.set
            )
            .map(o => (o as { id: Id }).id)
        );
        expect(movedIds.size).toBeLessThanOrEqual(
          Math.ceil(base.doc.nodes.length / 3)
        );
      }
    },
    60_000 // each case lays the sample out twice
  );

  it.each(['architecture', 'k8s'])(
    '%s: nodes nudged crooked come back in line, frames clear of each other',
    async name => {
      const base = drawn[name] as Drawn;
      for (let seed = 1; seed <= 4; seed++) {
        const rnd = random(seed * 31 + name.length);
        const doc: DiagramDoc = {
          ...base.doc,
          nodes: base.doc.nodes.map(n =>
            rnd() < 0.4 && n.x !== undefined && n.y !== undefined
              ? {
                  ...n,
                  x: n.x + Math.round((rnd() * 2 - 1) * 6),
                  y: n.y + Math.round((rnd() * 2 - 1) * 6),
                }
              : n
          ),
        };
        const before = await draw(doc, base.sizes);
        const out = apply(doc, tidy(contextFor(doc), argsOf(before)).ops);
        const after = await draw(out, base.sizes);
        expect(drawnProblems(before, after)).toEqual([]);
        expect(tidy(contextFor(after.doc), argsOf(after)).ops).toEqual([]);
      }
    },
    60_000 // each case lays the sample out twice
  );
});

describe('the flowchart corpus, laid out', () => {
  const FILES = listFiles(`${CORPUS}/mermaid/flowchart`, '.mmd').map(f =>
    f.slice(CORPUS.length + 1)
  );

  it('is settled after one tidy, with nothing out of order', async () => {
    let movedNodes = 0;
    let nodes = 0;
    for (const file of FILES) {
      const d = await sample(file);
      const out = apply(d.doc, tidy(contextFor(d.doc), argsOf(d)).ops);
      const after = await draw(out, d.sizes);
      expect({ file, problems: drawnProblems(d, after) }).toEqual({
        file,
        problems: [],
      });
      expect({
        file,
        again: tidy(contextFor(after.doc), argsOf(after)).ops,
      }).toEqual({ file, again: [] });
      nodes += d.doc.nodes.length;
      movedNodes += out.nodes.filter(
        (n, i) => n.x !== d.doc.nodes[i]?.x || n.y !== d.doc.nodes[i]?.y
      ).length;
    }
    expect(nodes).toBeGreaterThan(100);
    void movedNodes;
  }, 120_000); // every flowchart in the corpus laid out three times
});
