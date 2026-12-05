import { describe, expect, it } from 'vitest';
import type { DiagramDoc, DiagramEdge, DiagramNode } from '../model/types';
import { shapeRegistry } from '../shapes/registry';
import { BACKDROP_DOC, drawPlaced } from '../svg/test-backdrops';
import { samples } from '../svg/test-docs';
import { drawDoc } from '../svg/test-setup';
import { DEFAULT_THEME } from '../theme/theme';
import type { BoxIndex } from './box-index';
import { createDiagramIndex, INDEX_THEME } from './diagram-index';
import type { Geometry } from './types';

const SHAPES = shapeRegistry();
const BACKDROPS = BACKDROP_DOC;

/*
 * A hand-placed diagram: a diamond and a rectangle joined by an orthogonal
 * edge with one corner and a label, both inside a titled frame, with a
 * hidden node on top of the rectangle and a node in a collapsed group.
 */
const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  groups: [
    { id: 'frame', label: 'Frame' },
    { id: 'folded', label: 'Folded', collapsed: true },
  ],
  nodes: [
    { id: 'd', label: 'Decide', shape: 'diamond', group: 'frame' },
    { id: 'r', label: 'Do', group: 'frame' },
    { id: 'ghost', label: 'Hidden', hidden: true },
    { id: 'inside', label: 'Folded away', group: 'folded' },
  ],
  edges: [{ id: 'e', from: 'd', to: 'r', label: 'yes' }],
};

const GEOMETRY: Geometry = {
  nodes: [
    { id: 'd', x: 100, y: 100, w: 100, h: 100 },
    { id: 'r', x: 300, y: 300, w: 120, h: 60 },
    { id: 'ghost', x: 300, y: 300, w: 120, h: 60 },
  ],
  groups: [
    { id: 'frame', x: 60, y: 40, w: 400, h: 360 },
    { id: 'folded', x: 600, y: 40, w: 160, h: 80 },
  ],
  edges: [
    {
      id: 'e',
      points: [
        { x: 150, y: 200 },
        { x: 150, y: 330 },
        { x: 300, y: 330 },
      ],
      label: { x: 200, y: 318, w: 30, h: 24 },
    },
  ],
  bounds: { x: 60, y: 40, w: 705, h: 365 },
};

const index = createDiagramIndex(DOC, GEOMETRY, {
  shapes: SHAPES,
  sizes: {
    nodes: [],
    groupTitles: [{ id: 'frame', w: 60, h: 20 }],
    edgeLabels: [],
  },
});

describe('createDiagramIndex', () => {
  it('lists the drawn parts in paint order, leaving out hidden ones', () => {
    expect(index.items.map(i => `${i.part}:${i.id}`)).toEqual([
      'frame:frame',
      'collapsed:folded',
      'edge:e',
      'frame-title:frame',
      'edge-label:e',
      'node:d',
      'node:r',
    ]);
  });

  it('hits a node by its outline, not its box', () => {
    expect(index.hitTest({ x: 150, y: 150 })).toEqual({
      kind: 'node',
      id: 'd',
      part: 'node',
    });
    // The empty corner of the diamond's box is the frame's inside.
    expect(index.hitTest({ x: 108, y: 108 })).toBeUndefined();
  });

  it('counts a miss within the tolerance, in screen pixels', () => {
    // 3 units right of the rectangle: within 4 pixels at zoom 1.
    expect(index.hitTest({ x: 423, y: 330 })?.id).toBe('r');
    expect(index.hitTest({ x: 423, y: 330 }, { tolerance: 1 })).toBeUndefined();
    // 8 units away is 4 pixels when zoomed out to a half.
    expect(index.hitTest({ x: 428, y: 330 })).toBeUndefined();
    expect(index.hitTest({ x: 428, y: 330 }, { zoom: 0.5 })?.id).toBe('r');
  });

  it('takes what the point is on over what is drawn above it nearby', () => {
    // Two small nodes side by side, the second drawn above the first. Seen
    // from far away the tolerance reaches across both; the one the point
    // is on is taken, and with neither under it, the nearer.
    const doc: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B' },
      ],
      edges: [],
    };
    const g: Geometry = {
      nodes: [
        { id: 'a', x: 0, y: 0, w: 56, h: 56 },
        { id: 'b', x: 70, y: 0, w: 56, h: 56 },
      ],
      groups: [],
      edges: [],
      bounds: { x: 0, y: 0, w: 126, h: 56 },
    };
    const two = createDiagramIndex(doc, g, { shapes: SHAPES });
    const far = { zoom: 0.05, tolerance: 5 };
    expect(two.hitTest({ x: 28, y: 28 }, far)?.id).toBe('a');
    expect(two.hitTest({ x: 98, y: 28 }, far)?.id).toBe('b');
    expect(two.hitTest({ x: 60, y: 28 }, far)?.id).toBe('a');
    expect(two.hitTest({ x: 66, y: 28 }, far)?.id).toBe('b');
    // Everything under the point, topmost first, as before.
    expect(two.hitTestAll({ x: 28, y: 28 }, far).map(h => h.id)).toEqual([
      'b',
      'a',
    ]);
  });

  it('hits an edge along its line as drawn, rounded corner included', () => {
    expect(index.hitTest({ x: 152, y: 260 })).toEqual({
      kind: 'edge',
      id: 'e',
      part: 'edge',
    });
    // The corner is rounded with a radius of 8: the sharp corner point is
    // about 2.8 units off the curve, its midpoint on it.
    const tight = { tolerance: 1 };
    expect(index.hitTest({ x: 150, y: 330 }, tight)).toBeUndefined();
    expect(index.hitTest({ x: 152, y: 328 }, tight)?.id).toBe('e');
    expect(index.hitTest({ x: 152, y: 328 }, tight)?.part).toBe('edge');
  });

  it("hits an edge's label above its line", () => {
    expect(index.hitTest({ x: 215, y: 330 })).toEqual({
      kind: 'edge',
      id: 'e',
      part: 'edge-label',
    });
    expect(index.hitTestAll({ x: 215, y: 330 }).map(h => h.part)).toEqual([
      'edge-label',
      'edge',
    ]);
  });

  it('hits a frame on its border and title, not on its inside', () => {
    expect(index.hitTest({ x: 61, y: 250 })?.part).toBe('frame');
    expect(index.hitTest({ x: 250, y: 380 })).toBeUndefined();
    expect(index.hitTest({ x: 90, y: 60 })?.part).toBe('frame-title');
    expect(index.hitTest({ x: 300, y: 60 })).toBeUndefined();
    expect(index.hitTest({ x: 680, y: 80 })?.part).toBe('collapsed');
  });

  it('never hits what is not drawn', () => {
    const hits = index.hitTestAll({ x: 360, y: 330 });
    expect(hits.map(h => h.id)).toEqual(['r']);
  });

  it('finds what touches a rectangle, or lies inside it', () => {
    const r = { x: 140, y: 250, w: 20, h: 20 };
    expect(index.inRect(r)).toEqual([{ kind: 'edge', id: 'e' }]);
    const big = { x: 90, y: 90, w: 340, h: 280 };
    expect(index.inRect(big, { mode: 'inside' })).toEqual([
      { kind: 'edge', id: 'e' },
      { kind: 'node', id: 'd' },
      { kind: 'node', id: 'r' },
    ]);
    // Inside the frame without reaching its border: the frame is not in.
    expect(index.inRect(big).map(e => e.id)).toEqual(['e', 'd', 'r']);
    // A rectangle inside the diamond touches it.
    expect(index.inRect({ x: 145, y: 145, w: 10, h: 10 })).toEqual([
      { kind: 'node', id: 'd' },
    ]);
  });

  it('gives the parts in view in paint order', () => {
    const view = index.inView({ x: 280, y: 280, w: 50, h: 50 });
    expect(view.map(i => index.items[i]?.id)).toEqual(['frame', 'e', 'r']);
    expect(index.inView({ x: 280, y: 280, w: 50, h: 50 }, 200)).toEqual([
      0, 2, 4, 5, 6,
    ]);
  });

  it('answers the same way every time, whatever the box index', () => {
    // An index that reports what it finds in reverse order.
    const reversed = (boxes: readonly { x: number }[]): BoxIndex => ({
      size: boxes.length,
      search: () => boxes.map((_, i) => i).reverse(),
    });
    const other = createDiagramIndex(DOC, GEOMETRY, {
      shapes: SHAPES,
      index: reversed,
    });
    for (const p of [
      { x: 215, y: 330 },
      { x: 150, y: 150 },
      { x: 61, y: 250 },
    ])
      expect(other.hitTestAll(p)).toEqual(index.hitTestAll(p));
    const all = { x: 0, y: 0, w: 1000, h: 1000 };
    expect(other.inRect(all)).toEqual(index.inRect(all));
  });

  it('handles an empty diagram', () => {
    const empty = createDiagramIndex(
      { version: 1, nodes: [], edges: [] },
      { nodes: [], groups: [], edges: [], bounds: { x: 0, y: 0, w: 0, h: 0 } },
      { shapes: SHAPES }
    );
    expect(empty.items).toEqual([]);
    expect(empty.hitTest({ x: 0, y: 0 })).toBeUndefined();
    expect(empty.inView({ x: 0, y: 0, w: 10, h: 10 })).toEqual([]);
  });

  it('uses the default theme', () => {
    const t = DEFAULT_THEME;
    expect(INDEX_THEME).toEqual({
      edgeStrokeWidth: t.edge.strokeWidth,
      edgeCornerRadius: t.edge.cornerRadius,
      nodeStrokeWidth: t.node.strokeWidth,
      frameStrokeWidth: t.frame.strokeWidth,
      frameRadius: t.frame.radius,
      frameTitleInset: t.frame.titleInset,
      stemWidth: t.sequence.stemWidth,
      destroySize: t.sequence.destroySize,
      arrowScale: t.edge.arrowScale,
    });
  });
});

describe('the index and the scene', () => {
  it('has a part for every item the scene draws, in the same order', () => {
    for (const s of samples()) {
      const drawn = drawDoc(s.doc, { sequence: s.sequence });
      const idx = createDiagramIndex(s.doc, drawn.geometry, {
        shapes: SHAPES,
        sizes: drawn.measured.sizes,
      });
      const scene = drawn.scene.items
        .filter(i => i.part !== 'background')
        .map(i => `${i.part}:${i.kind}:${i.id}`);
      const parts = idx.items.map(i => `${i.part}:${i.kind}:${i.id}`);
      expect(parts, s.name).toEqual(scene);
    }
  });

  it('holds the same order on a document with backdrops', () => {
    const drawn = drawPlaced();
    const idx = createDiagramIndex(BACKDROPS, drawn.geometry, {
      shapes: SHAPES,
      sizes: drawn.measured.sizes,
    });
    const scene = drawn.scene.items
      .filter(i => i.part !== 'background')
      .map(i => `${i.part}:${i.kind}:${i.id}`);
    expect(idx.items.map(i => `${i.part}:${i.kind}:${i.id}`)).toEqual(scene);
  });
});

describe('a backdrop', () => {
  const drawn = drawPlaced();
  const idx = createDiagramIndex(BACKDROPS, drawn.geometry, {
    shapes: SHAPES,
    sizes: drawn.measured.sizes,
  });

  it('is hit inside its body where nothing else is', () => {
    expect(idx.hitTest({ x: 50, y: 500 })).toEqual({
      kind: 'node',
      id: 'sheet',
      part: 'node',
    });
  });

  it('gives way to a line over it, on it or only near it', () => {
    expect(idx.hitTest({ x: 300, y: 125 })?.id).toBe('ab');
    expect(idx.hitTest({ x: 330, y: 127 }, { tolerance: 4 })?.id).toBe('ab');
    expect(idx.hitTest({ x: 150, y: 200 }, { tolerance: 4 })?.id).toBe('ca');
  });

  it('lies beneath the nodes on it', () => {
    expect(idx.hitTest({ x: 150, y: 125 })?.id).toBe('a');
    expect(idx.hitTestAll({ x: 150, y: 125 }).map(h => h.id)).toEqual([
      'a',
      'sheet',
    ]);
  });
});

/** A grid of `count` nodes of mixed shapes, each joined to its right and
 *  lower neighbours by an orthogonal edge with one corner, in ten frames. */
function grid(count: number): { doc: DiagramDoc; geometry: Geometry } {
  const kinds = ['rect', 'diamond', 'circle', 'hexagon', 'cylinder'] as const;
  const columns = 100;
  const nodes: DiagramNode[] = [];
  const edges: DiagramEdge[] = [];
  const geometry: Geometry = {
    nodes: [],
    groups: [],
    edges: [],
    bounds: { x: 0, y: 0, w: 0, h: 0 },
  };
  const rows = Math.ceil(count / columns);
  for (let i = 0; i < count; i++) {
    const c = i % columns;
    const r = Math.floor(i / columns);
    nodes.push({
      id: `n${i}`,
      label: `Node ${i}`,
      shape: kinds[i % kinds.length],
      group: `g${Math.floor(r / Math.ceil(rows / 10))}`,
    });
    geometry.nodes.push({ id: `n${i}`, x: c * 200, y: r * 150, w: 120, h: 70 });
    const below = i + columns;
    if (c + 1 < columns && i + 1 < count) {
      edges.push({ id: `a${i}`, from: `n${i}`, to: `n${i + 1}` });
      geometry.edges.push({
        id: `a${i}`,
        points: [
          { x: c * 200 + 120, y: r * 150 + 35 },
          { x: c * 200 + 200, y: r * 150 + 35 },
        ],
      });
    }
    if (below < count) {
      edges.push({ id: `b${i}`, from: `n${i}`, to: `n${below}` });
      geometry.edges.push({
        id: `b${i}`,
        points: [
          { x: c * 200 + 60, y: r * 150 + 70 },
          { x: c * 200 + 60, y: r * 150 + 110 },
          { x: c * 200 + 260, y: r * 150 + 110 },
          { x: c * 200 + 260, y: r * 150 + 150 },
        ],
      });
    }
  }
  // Long edges, as large layouts have: 1,000 lines that run across the
  // whole width and down a tenth of the height, round other nodes.
  for (let k = 0; k < 1000; k++) {
    const from = (k * 37) % count;
    const r = Math.floor(from / columns);
    const y = r * 150 + 140 - (k % 7);
    const down = Math.min(rows - 1, r + Math.ceil(rows / 10)) * 150 + 145;
    edges.push({ id: `l${k}`, from: `n${from}`, to: `n${from}` });
    geometry.edges.push({
      id: `l${k}`,
      points: [
        { x: 0, y },
        { x: columns * 200 - 10, y },
        { x: columns * 200 - 10, y: down },
        { x: 5 + (k % 50) * 4, y: down },
      ],
    });
  }
  const band = Math.ceil(rows / 10);
  for (let g = 0; g < 10; g++)
    geometry.groups.push({
      id: `g${g}`,
      x: -20,
      y: g * band * 150 - 20,
      w: columns * 200,
      h: band * 150,
    });
  geometry.bounds = { x: -20, y: -20, w: columns * 200 + 20, h: rows * 150 };
  return {
    doc: {
      version: 1,
      kind: 'flowchart',
      nodes,
      edges,
      groups: geometry.groups.map(g => ({ id: g.id, label: g.id })),
    },
    geometry,
  };
}

/** The same sequence of points every run. */
function points(
  count: number,
  w: number,
  h: number
): { x: number; y: number }[] {
  let seed = 7;
  const next = () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
  return Array.from({ length: count }, () => ({
    x: next() * w,
    y: next() * h,
  }));
}

describe('speed', () => {
  it('answers a point query on 5,000 nodes in under 0.1 ms', () => {
    const { doc, geometry } = grid(5000);
    let start = performance.now();
    const idx = createDiagramIndex(doc, geometry, { shapes: SHAPES });
    const build = performance.now() - start;
    const queries = points(20_000, geometry.bounds.w, geometry.bounds.h);
    // The first pass also flattens the outlines it comes near.
    start = performance.now();
    let hits = 0;
    for (const p of queries) if (idx.hitTest(p)) hits++;
    const cold = (performance.now() - start) / queries.length;
    start = performance.now();
    for (const p of queries) idx.hitTest(p);
    const warm = (performance.now() - start) / queries.length;
    start = performance.now();
    const view = { x: 4000, y: 2000, w: 1600, h: 1000 };
    const rounds = 1000;
    let drawn = 0;
    for (let i = 0; i < rounds; i++) drawn = idx.inView(view, 400).length;
    const inView = (performance.now() - start) / rounds;
    console.log(
      `5,000 nodes, ${idx.items.length} parts: built in ${build.toFixed(1)} ms; ` +
        `point query ${(cold * 1000).toFixed(2)} µs cold, ${(warm * 1000).toFixed(2)} µs warm ` +
        `(${hits} of ${queries.length} hit); in view ${(inView * 1000).toFixed(1)} µs for ${drawn} parts`
    );
    expect(hits).toBeGreaterThan(0);
    expect(cold).toBeLessThan(0.1);
    expect(warm).toBeLessThan(0.1);
    // Every frame of a pan asks this; a frame has 16 ms.
    expect(inView).toBeLessThan(1);
  });
});

describe('a sequence fragment', () => {
  it('is hit on its tab, its condition and its sections’ words', () => {
    for (const s of samples()) {
      if (!s.sequence) continue;
      const drawn = drawDoc(s.doc, { sequence: true });
      const idx = createDiagramIndex(s.doc, drawn.geometry, {
        shapes: SHAPES,
        sizes: drawn.measured.sizes,
      });
      for (const item of drawn.scene.items) {
        const n = s.doc.nodes.find(d => d.id === item.id);
        if (item.kind !== 'node' || n?.shape !== 'fragment') continue;
        const words = item.elements.flatMap(e =>
          e.type === 'text' && e.text ? [e] : []
        );
        for (const w of words) {
          const left =
            (w.textAnchor === 'end') !== (w.direction === 'rtl') &&
            w.textAnchor !== 'middle';
          const dx = w.textAnchor === 'middle' ? 0 : left ? -10 : 10;
          const p = { x: Number(w.x) + dx, y: Number(w.y) - 4 };
          expect(idx.hitTest(p)?.id, `${s.name} ${w.text}`).toBe(n.id);
        }
        if (n.label?.trim()) expect(words.length, s.name).toBeGreaterThan(0);
      }
    }
  });
});

describe('a named part of a host shape', () => {
  /** A name box on top of a line down the middle: the outline is the box
   *  alone, and the line is a part named `stem`. */
  const PIN = {
    name: 'custom:pin',
    size: { w: 100, h: 40 },
    outline: (w: number) => `M0 0H${w}V40H0Z`,
    parts: (w: number, h: number) => [
      {
        type: 'line' as const,
        x1: w / 2,
        y1: 40,
        x2: w / 2,
        y2: h,
        name: 'stem',
      },
      { type: 'line' as const, x1: 0, y1: 20, x2: w, y2: 20 },
    ],
  };
  const doc: DiagramDoc = {
    version: 1,
    nodes: [
      { id: 'p', label: 'Pin', shape: 'custom:pin' },
      { id: 'q', label: 'Plain' },
    ],
    edges: [],
  };
  const g: Geometry = {
    nodes: [
      { id: 'p', x: 0, y: 0, w: 100, h: 200 },
      { id: 'q', x: 300, y: 0, w: 100, h: 40 },
    ],
    groups: [],
    edges: [],
    bounds: { x: 0, y: 0, w: 400, h: 200 },
  };
  const named = createDiagramIndex(doc, g, {
    shapes: shapeRegistry([PIN]),
  });

  it('is hit outside the outline, reported by its name', () => {
    expect(named.hitTest({ x: 50, y: 150 })).toEqual({
      kind: 'node',
      id: 'p',
      part: 'node',
      shapePart: 'stem',
    });
    // Within the slack of the line, and not beside it.
    expect(named.hitTest({ x: 53, y: 150 })?.shapePart).toBe('stem');
    expect(named.hitTest({ x: 70, y: 150 })).toBeUndefined();
  });

  it('leaves the body and an unnamed part as the node', () => {
    expect(named.hitTest({ x: 20, y: 10 })).toEqual({
      kind: 'node',
      id: 'p',
      part: 'node',
    });
    expect(named.hitTest({ x: 20, y: 20 })?.shapePart).toBeUndefined();
    expect(named.hitTest({ x: 350, y: 20 })).toEqual({
      kind: 'node',
      id: 'q',
      part: 'node',
    });
  });

  it('is found by a rectangle and by every hit under a point', () => {
    expect(named.inRect({ x: 40, y: 120, w: 20, h: 20 })).toEqual([
      { kind: 'node', id: 'p' },
    ]);
    expect(named.hitTestAll({ x: 50, y: 150 })).toEqual([
      { kind: 'node', id: 'p', part: 'node', shapePart: 'stem' },
    ]);
  });
});
