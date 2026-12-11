import { describe, expect, it } from 'vitest';

import type { DiagramDoc, DiagramEdge } from '../model/types';
import { DEFAULT_STROKE } from '../shapes/heads';
import { shapeRegistry } from '../shapes/registry';
import { FIXTURE_PLUG } from '../svg/test-shapes';
import { busesOf, busRuns } from './bus';
import { busKey, unlikeEnds } from './ends';
import { mergedPlaces } from './merged';
import { routeDoc } from './route-doc';

const shapes = shapeRegistry([FIXTURE_PLUG]);

const doc = (edges: DiagramEdge[] = [], extra: Partial<DiagramDoc> = {}) => ({
  version: 1 as const,
  nodes: [
    { id: 'a', label: 'a', x: 0, y: 0, w: 120, h: 50 },
    { id: 'b', label: 'b', x: 200, y: 0, w: 120, h: 50 },
    { id: 'd', label: 'd', x: 100, y: 300, w: 120, h: 50 },
  ],
  edges,
  ...extra,
});

const arrow = (id: string, from: string, more: Partial<DiagramEdge> = {}) => ({
  id,
  from,
  to: 'd',
  toPort: 'top' as const,
  toAt: 0.5,
  ...more,
});

describe('unlikeEnds', () => {
  const to = (edge: DiagramEdge) => ({ edge, end: 'to' as const });

  it('finds nothing between like ends, whatever their colour', () => {
    expect(
      unlikeEnds(
        doc(),
        to(arrow('x', 'a')),
        to(arrow('y', 'b', { style: { color: 'rose', opacity: 0.5 } }))
      )
    ).toBeNull();
  });

  it.each([
    ['an end label', { toLabel: '1' }, 'end-label'],
    ['another head', { toHead: 'open' as const }, 'mark'],
    ['no head', { toHead: 'none' as const }, 'mark'],
    ['a dash', { dash: true }, 'dash'],
    ['a wider stroke', { style: { strokeWidth: 3 } }, 'width'],
    ['curved routing', { routing: 'curved' as const }, 'routing'],
  ])('names %s', (_, more, code) => {
    expect(
      unlikeEnds(doc(), to(arrow('x', 'a')), to(arrow('y', 'b', more)))
    ).toBe(code);
  });

  it('names dots against dashes, and leaves dots on a solid line alone', () => {
    const dashed = arrow('x', 'a', { dash: true });
    const dotted = arrow('y', 'b', { dash: true, dashStyle: 'dotted' });
    expect(unlikeEnds(doc(), to(dashed), to(dotted))).toBe('dash');
    expect(
      unlikeEnds(
        doc(),
        to(dotted),
        to(arrow('z', 'b', { dash: true, dashStyle: 'dotted' }))
      )
    ).toBeNull();
    // Dots change nothing on a line that is not dashed.
    expect(
      unlikeEnds(
        doc(),
        to(arrow('x', 'a')),
        to(arrow('y', 'b', { dashStyle: 'dotted' }))
      )
    ).toBeNull();
  });

  it("tells an arrow's tail from the end of a line with no heads", () => {
    const tail = arrow('x', 'a', { toHead: 'none', fromHead: 'solid' });
    const plain = arrow('y', 'b', { toHead: 'none' });
    expect(unlikeEnds(doc(), to(tail), to(plain))).toBe('mark');
    expect(unlikeEnds(doc(), to(plain), to({ ...plain, id: 'z' }))).toBeNull();
  });

  it('gives the end label before any other difference', () => {
    expect(
      unlikeEnds(
        doc(),
        to(arrow('x', 'a', { toLabel: '1' })),
        to(arrow('y', 'b', { dash: true }))
      )
    ).toBe('end-label');
  });

  it('reads a line as the document routes it', () => {
    // In a mind map lines are curved unless they say otherwise.
    const mind = doc([], { kind: 'mindmap' });
    expect(
      unlikeEnds(
        mind,
        to(arrow('x', 'a')),
        to(arrow('y', 'b', { routing: 'orthogonal' }))
      )
    ).toBe('routing');
  });
});

describe('like ends on one point', () => {
  const key = (e: DiagramEdge, d: DiagramDoc = doc([e])) =>
    busKey(e, 'to', d, shapes);

  it('keep dotted lines off the bus of dashed ones', () => {
    const dashed = key(arrow('x', 'a', { dash: true }));
    const dotted = key(arrow('y', 'b', { dash: true, dashStyle: 'dotted' }));
    expect(dashed).toBeDefined();
    expect(dotted).toBeDefined();
    expect(dotted).not.toBe(dashed);
    expect(key(arrow('z', 'b', { dash: true, dashStyle: 'dashed' }))).toBe(
      dashed
    );
    expect(key(arrow('w', 'b', { dashStyle: 'dotted' }))).toBe(
      key(arrow('v', 'a'))
    );
  });

  it('name a bus for an arrowhead at a place on a side', () => {
    expect(key(arrow('x', 'a'))).toBeDefined();
    expect(key(arrow('x', 'a'))).toBe(key(arrow('y', 'b')));
    for (const head of ['open', 'bar', 'oneOrMany'] as const)
      expect(key(arrow('x', 'a', { toHead: head }))).toBeDefined();
    // A line with no heads at all merges too, as its own kind.
    const plain = arrow('x', 'a', { toHead: 'none' });
    expect(key(plain)).toBeDefined();
    expect(key(plain)).not.toBe(key(arrow('y', 'b')));
  });

  it('name none for an arrowhead at a side with no place', () => {
    expect(key(arrow('x', 'a', { toAt: undefined }))).toBeUndefined();
    expect(
      key(arrow('x', 'a', { toAt: undefined, toPort: undefined }))
    ).toBeUndefined();
  });

  it('name a bus at a named port of the shape', () => {
    const d = doc();
    d.nodes = d.nodes.map(n =>
      n.id === 'd' ? { ...n, shape: 'custom:fixture-plug' } : n
    );
    const x = arrow('x', 'a', { toPort: 'plug', toAt: undefined });
    const y = arrow('y', 'b', { toPort: 'plug', toAt: undefined });
    d.edges = [x, y];
    expect(key(x, d)).toBeDefined();
    expect(key(x, d)).toBe(key(y, d));
    expect(busesOf(d, shapes).get('x')?.to).toBe(key(x, d));
    // Given a shape that lacks the port, the ends merge no more.
    const plain = {
      ...d,
      nodes: d.nodes.map(n =>
        n.id === 'd' ? { ...n, shape: 'rect' as const } : n
      ),
    };
    expect(key(x, plain)).toBeUndefined();
    expect(busesOf(plain, shapes).size).toBe(0);
  });

  it('keep the names of the ends that merged before', () => {
    const tail = {
      id: 'x',
      from: 'd',
      to: 'a',
      fromPort: 'top' as const,
    };
    const name = busKey(tail, 'from', doc([tail]), shapes);
    expect(name).toBe(`d\ntop\ntail\nline\n${DEFAULT_STROKE}\northogonal`);
    const placed = { ...tail, fromAt: 0.5 };
    expect(busKey(placed, 'from', doc([placed]), shapes)).toBe(
      `d\ntop@0.5\ntail\nline\n${DEFAULT_STROKE}\northogonal`
    );
  });

  it.each([
    ['an end label there', { toLabel: '1' }],
    ['a hidden line', { hidden: true }],
    ['a message', { variant: 'message' as const }],
  ])('leave out a line with %s', (_, more) => {
    expect(key(arrow('x', 'a', more as Partial<DiagramEdge>))).toBeUndefined();
  });

  it('leave out a self loop, a hidden node, a group, a bar and a fold', () => {
    expect(key(arrow('x', 'd'))).toBeUndefined();
    const hidden = doc();
    hidden.nodes = hidden.nodes.map(n =>
      n.id === 'd' ? { ...n, hidden: true } : n
    );
    expect(key(arrow('x', 'a'), hidden)).toBeUndefined();
    const group = { ...doc(), groups: [{ id: 'g', label: 'G' }] };
    expect(key(arrow('x', 'a', { to: 'g' }), group)).toBeUndefined();
    const bar = doc();
    bar.nodes = bar.nodes.map(n =>
      n.id === 'd' ? { ...n, shape: 'bar', w: 120, h: 8 } : n
    );
    expect(key(arrow('x', 'a'), bar)).toBeUndefined();
    const folded = doc([arrow('x', 'a'), arrow('y', 'b')], {
      groups: [{ id: 'g', label: 'G', collapsed: true }],
    });
    folded.nodes = folded.nodes.map(n =>
      n.id === 'd' ? { ...n, group: 'g' } : n
    );
    expect(busesOf(folded, shapes).size).toBe(0);
  });

  it('merge two or more, and none of two lines to one far node', () => {
    const two = busesOf(doc([arrow('x', 'a'), arrow('y', 'b')]), shapes);
    expect(two.get('x')?.to).toBeDefined();
    expect(two.get('x')?.to).toBe(two.get('y')?.to);
    expect(two.get('x')?.from).toBeUndefined();
    // A second line from a: neither line from a merges, and b is alone.
    const pair = busesOf(
      doc([arrow('x', 'a'), arrow('w', 'a'), arrow('y', 'b')]),
      shapes
    );
    expect(pair.size).toBe(0);
  });

  it('merge only lines alike, and keep two places two', () => {
    const d = doc([
      arrow('x', 'a'),
      arrow('y', 'b', { dash: true }),
      arrow('z', 'a', { from: 'b', toAt: 0.25 }),
    ]);
    expect(busesOf(d, shapes).size).toBe(0);
  });
});

describe('merged arrows routed through a crowded picture', () => {
  const sizes = { edgeLabels: [], groupTitles: [] };
  const box = (id: string, x: number, y: number) => ({
    id,
    label: id,
    x,
    y,
    w: 120,
    h: 50,
  });
  const d: DiagramDoc = {
    version: 1,
    nodes: [
      box('s1', 0, 0),
      box('s2', 200, 0),
      box('s3', 400, 0),
      box('s4', 600, 0),
      box('w1', 150, 180),
      box('w2', 450, 180),
      box('t', 300, 400),
    ],
    edges: ['s1', 's2', 's3', 's4'].map((from, i) => ({
      id: `e${i}`,
      from,
      to: 't',
      toPort: 'top' as const,
      toAt: 0.5,
    })),
  };
  const boxes = {
    nodes: d.nodes.map(n => ({
      id: n.id,
      x: n.x ?? 0,
      y: n.y ?? 0,
      w: n.w ?? 0,
      h: n.h ?? 0,
    })),
    groups: [],
  };

  it('share one point and one straight stretch into it', () => {
    const paths = routeDoc(d, boxes, sizes);
    expect(paths).toHaveLength(4);
    const runs = busRuns(d, { edges: paths }, shapes);
    for (const p of paths) {
      const [corner, end] = p.points.slice(-2);
      expect(end).toEqual({ x: 360, y: 400 });
      // Straight down into the point, at least a solid head's run: a
      // corner, the head and air.
      expect(corner?.x).toBe(360);
      expect(400 - (corner?.y ?? 400)).toBeGreaterThanOrEqual(22);
      // And every line runs with another the whole way down.
      expect(runs.get(p.id)?.[0]?.points[1]).toEqual(corner);
    }
  });
});

describe('mergedPlaces', () => {
  it('gives the ends merged at a place, as busesOf names them', () => {
    const d = doc([
      arrow('x', 'a'),
      arrow('y', 'b'),
      { id: 't', from: 'd', to: 'a', fromPort: 'left' },
      { id: 'u', from: 'd', to: 'b', fromPort: 'left' },
    ]);
    const placed = mergedPlaces(d);
    expect([...placed.keys()]).toEqual(['x', 'y']);
    expect(placed.get('x')).toEqual(busesOf(d, shapes).get('x'));
    // The tails at a side with no place merge, and are not a place.
    expect(busesOf(d, shapes).get('t')?.from).toBeDefined();
  });

  it('leaves out ends at a named port', () => {
    const d = doc([
      arrow('x', 'a', { toPort: 'plug', toAt: undefined }),
      arrow('y', 'b', { toPort: 'plug', toAt: undefined }),
    ]);
    d.nodes = d.nodes.map(n =>
      n.id === 'd' ? { ...n, shape: 'custom:fixture-plug' } : n
    );
    expect(busesOf(d, shapes).size).toBe(2);
    expect(mergedPlaces(d).size).toBe(0);
  });
});
