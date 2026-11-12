import { describe, expect, it } from 'vitest';

import type { Geometry, Rect, Sizes } from '../../geometry/types';
import { fromMermaid } from '../../mermaid/from-mermaid';
import type { DiagramDoc, Id } from '../../model/types';
import { here, listFiles, readText } from '../../schema/test-files';
import { defaultShapeRegistry } from '../../shapes/registry';
import { measure } from '../../svg/measure/measure';
import { DEFAULT_FACES } from '../../text/faces/default';
import { createTableMeasurer } from '../../text/measure';
import type { ElkInstance } from '../elk-types';
import { type LayoutOutcome, layoutDoc } from '../layout-doc';
import { geometryProblems, overlaps } from '../test-checks';
import { testSizes } from '../test-sizes';
import { curvePoints, radialProblems } from './test-checks';
import { mindMap, radialFixtures } from './test-maps';

/** An ELK that must never be asked: proves no engine is loaded. */
const NO_ELK: ElkInstance = {
  layout() {
    throw new Error('ELK was asked');
  },
};

const CORPUS = here('../../../../corpus');
const MEASURER = createTableMeasurer(DEFAULT_FACES);

async function laidOut(
  d: DiagramDoc,
  sizes: Sizes = testSizes(d)
): Promise<Geometry> {
  const out = await layoutDoc(d, sizes, { elk: NO_ELK });
  if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
  expect(out.method).toBe('radial');
  return out.geometry;
}

/** Lays `d` out and runs every check on it. */
async function checked(
  d: DiagramDoc,
  sizes: Sizes = testSizes(d)
): Promise<LayoutOutcome & { ok: true }> {
  const out = await layoutDoc(d, sizes, { elk: NO_ELK });
  if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
  expect(out.method).toBe('radial');
  expect(
    geometryProblems(d, out.geometry, defaultShapeRegistry, sizes)
  ).toEqual([]);
  expect(radialProblems(d, out.geometry, sizes)).toEqual([]);
  return out;
}

function box(g: Geometry, id: Id): Rect {
  const b = g.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no ${id}`);
  return b;
}

const cx = (r: Rect) => r.x + r.w / 2;
const cy = (r: Rect) => r.y + r.h / 2;

function measured(d: DiagramDoc): Sizes {
  return measure(d, { shapes: defaultShapeRegistry, measurer: MEASURER }).sizes;
}

const JSON_MAPS = listFiles(`${CORPUS}/json/mindmap`, '.json').map(
  f =>
    [f.slice(CORPUS.length + 1), JSON.parse(readText(f))] as [
      string,
      DiagramDoc,
    ]
);
const MERMAID_MAPS = listFiles(`${CORPUS}/mermaid/mindmap`, '.mmd').map(
  f => [f.slice(CORPUS.length + 1), readText(f)] as [string, string]
);

describe('the corpus mind maps', () => {
  it('has mind maps to check', () => {
    expect(JSON_MAPS.length).toBeGreaterThan(0);
    expect(MERMAID_MAPS.length).toBeGreaterThanOrEqual(3);
  });

  it.each(JSON_MAPS)('%s lays out round its root', async (_, d) => {
    expect((await checked(d)).notes).toEqual([]);
    expect((await checked(d, measured(d))).notes).toEqual([]);
  });

  it.each(MERMAID_MAPS)(
    '%s lays out round its root, measured, both ways',
    async (_, text) => {
      const read = fromMermaid(text);
      if (read.status !== 'ok') throw new Error('not imported');
      for (const direction of [undefined, 'RL'] as const) {
        const d = direction ? { ...read.doc, direction } : read.doc;
        expect((await checked(d, measured(d))).notes).toEqual([]);
      }
    }
  );
});

describe('radial layout', () => {
  it.each(radialFixtures())('lays out "%s" cleanly', async (_, d) => {
    await checked(d);
    await checked({ ...d, direction: 'RL' });
  });

  it.each([7, 11, 23])(
    'lays out a 300-node map with seed %i cleanly',
    async seed => {
      await checked(mindMap(300, seed));
    }
  );

  it('puts the root in the middle and balances the sides', async () => {
    const d = mindMap(60);
    const g = await laidOut(d);
    const root = box(g, 'n0');
    const kids = d.edges.filter(e => e.from === 'n0').map(e => e.to);
    const right = kids.filter(k => cx(box(g, k)) > cx(root));
    const left = kids.filter(k => cx(box(g, k)) < cx(root));
    expect(right.length).toBeGreaterThan(0);
    expect(left.length).toBeGreaterThan(0);
    // The first branches go down the right, the rest up the left.
    expect([...right, ...left]).toEqual(kids);
    // Both sides are centred on the root.
    for (const side of [right, left]) {
      const top = Math.min(...side.map(k => box(g, k).y));
      expect(top).toBeLessThan(cy(root));
    }
  });

  it('starts on the left for right to left documents', async () => {
    const d = mindMap(40);
    const ltr = await laidOut(d);
    const rtl = await laidOut({ ...d, direction: 'RL' });
    const first = d.edges[0]?.to as Id;
    expect(cx(box(ltr, first))).toBeGreaterThan(cx(box(ltr, 'n0')));
    expect(cx(box(rtl, first))).toBeLessThan(cx(box(rtl, 'n0')));
    // A mirror image: every box the same distance from the root.
    for (const n of ltr.nodes) {
      const m = box(rtl, n.id);
      expect(cx(m) - cx(box(rtl, 'n0'))).toBeCloseTo(
        cx(box(ltr, 'n0')) - cx(n),
        1
      );
      expect(cy(m) - cy(box(rtl, 'n0'))).toBeCloseTo(
        cy(n) - cy(box(ltr, 'n0')),
        1
      );
    }
  });

  it('pulls branches far above and below the root in towards it', async () => {
    const g = await laidOut(mindMap(40));
    const root = box(g, 'n0');
    const kids = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'].map(k => box(g, k));
    const right = kids.filter(k => cx(k) > cx(root));
    const nearest = right.reduce((a, b) =>
      Math.abs(cy(a) - cy(root)) < Math.abs(cy(b) - cy(root)) ? a : b
    );
    const furthest = right.reduce((a, b) =>
      Math.abs(cy(a) - cy(root)) > Math.abs(cy(b) - cy(root)) ? a : b
    );
    expect(furthest.x).toBeLessThan(nearest.x);
    // Never past the line through the root's centre.
    for (const k of right) expect(k.x).toBeGreaterThan(cx(root));
  });

  it('reads a graph that is not a tree, with a note', async () => {
    const [, d] = radialFixtures().find(([name]) => name === 'not a tree') as [
      string,
      DiagramDoc,
    ];
    const out = await checked(d);
    expect(out.notes.map(n => n.code)).toEqual(['radial-not-a-tree']);
    expect(out.notes[0]?.message).toContain('4 edges');
    // Every edge is drawn, the extra ones too.
    expect(out.geometry.edges.map(e => e.id)).toEqual(d.edges.map(e => e.id));
    // The cycle with no way in is a tree of its own, beside the first.
    const g = out.geometry;
    expect(cy(box(g, 'x'))).toBeCloseTo(cy(box(g, 'root')), 1);
    expect(box(g, 'x').x).toBeGreaterThan(box(g, 'c').x);
  });

  it('places the trees of a forest side by side in document order', async () => {
    const [, d] = radialFixtures().find(([name]) => name === 'forest') as [
      string,
      DiagramDoc,
    ];
    const g = (await checked(d)).geometry;
    expect(box(g, 'r1').x).toBeLessThan(box(g, 'r2').x);
    expect(box(g, 'r2').x).toBeLessThan(box(g, 'alone').x);
    const rtl = (await checked({ ...d, direction: 'RL' })).geometry;
    expect(box(rtl, 'r1').x).toBeGreaterThan(box(rtl, 'r2').x);
  });

  it('frames a group that holds a branch, and says when one does not', async () => {
    const [, d] = radialFixtures().find(
      ([name]) => name === 'groups and labels'
    ) as [string, DiagramDoc];
    const out = await checked(d);
    expect(out.notes).toEqual([
      expect.objectContaining({ code: 'radial-group-not-subtree', id: 'odd' }),
    ]);
    const g = out.geometry;
    const frame = g.groups.find(x => x.id === 'build') as Rect;
    const members = new Set(['a', 'a1', 'a2', 'a21']);
    for (const n of g.nodes)
      if (!members.has(n.id)) expect(overlaps(frame, n), n.id).toBe(false);
    // Each label sits on its edge's line, before the child.
    for (const e of g.edges) {
      if (!e.label) continue;
      const to = d.edges.find(x => x.id === e.id)?.to as Id;
      const line = curvePoints(e.points);
      const l = e.label;
      expect(
        line.some(
          p => p.x >= l.x && p.x <= l.x + l.w && p.y >= l.y && p.y <= l.y + l.h
        ),
        e.id
      ).toBe(true);
      expect(Math.abs(cy(l) - cy(box(g, to)))).toBeLessThan(0.5);
    }
  });

  it('lets hidden edges shape the tree without drawing them', async () => {
    const d: DiagramDoc = {
      version: 1,
      kind: 'mindmap',
      nodes: [{ id: 'r' }, { id: 'a' }, { id: 'b' }, { id: 'h', hidden: true }],
      edges: [
        { id: 'ra', from: 'r', to: 'a' },
        { id: 'ab', from: 'a', to: 'b', hidden: true },
        { id: 'rh', from: 'r', to: 'h' },
      ],
    };
    const g = (await checked(d)).geometry;
    expect(g.edges.map(e => e.id)).toEqual(['ra']);
    expect(g.nodes.map(n => n.id)).toEqual(['r', 'a', 'b']);
    expect(box(g, 'b').x).toBeGreaterThan(box(g, 'a').x + box(g, 'a').w);
  });

  it('lays out empty and one-node documents', async () => {
    // With nothing to place, every node has a position, so none is laid out.
    const empty = await layoutDoc(
      { version: 1, kind: 'mindmap', nodes: [], edges: [] },
      { nodes: [], groupTitles: [], edgeLabels: [] }
    );
    expect(empty).toMatchObject({
      ok: true,
      geometry: { nodes: [], bounds: { x: 0, y: 0, w: 0, h: 0 } },
    });
    const one = await laidOut({
      version: 1,
      kind: 'mindmap',
      nodes: [{ id: 'only', w: 100, h: 40 }],
      edges: [],
    });
    expect(one.nodes).toEqual([{ id: 'only', x: 0, y: -20, w: 100, h: 40 }]);
  });

  it('lays out other kinds the same way when they ask for it', async () => {
    const d = mindMap(30);
    const asMap = await laidOut(d);
    const asFlow = await laidOut({ ...d, kind: 'flowchart', layout: 'radial' });
    expect(asFlow).toEqual(asMap);
  });

  it('never changes its input', async () => {
    const d = radialFixtures()[3]?.[1] as DiagramDoc;
    const before = JSON.stringify(d);
    await laidOut(d);
    expect(JSON.stringify(d)).toBe(before);
  });

  it('gives the same bytes on every run', async () => {
    const d = mindMap(200);
    const sizes = testSizes(d);
    const a = JSON.stringify(await layoutDoc(d, sizes));
    const b = JSON.stringify(await layoutDoc(d, sizes));
    expect(a).toBe(b);
  });
});

describe('radial layout time', () => {
  const clock = (globalThis as unknown as { performance: { now(): number } })
    .performance;

  it('lays out a 500-node map in a few milliseconds', async () => {
    const d = mindMap(500);
    const sizes = testSizes(d);
    await checked(d, sizes);
    const times: number[] = [];
    for (let i = 0; i < 5; i++) {
      const t = clock.now();
      await layoutDoc(d, sizes);
      times.push(clock.now() - t);
    }
    // Typically 3 to 5 ms on a laptop; the bound catches a change in kind.
    expect(times.sort((a, b) => a - b)[2]).toBeLessThan(40);
  });
});
