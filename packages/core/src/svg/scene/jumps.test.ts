import { describe, expect, it } from 'vitest';
import type { EdgePath, Geometry } from '../../geometry/types';
import type { DiagramDoc, DiagramEdge, DiagramNode } from '../../model/types';
import { shapeRegistry } from '../../shapes/registry';
import { createTheme, DEFAULT_THEME } from '../../theme/theme';
import { lineJumps as jumpsSample } from '../test-docs';
import { drawDoc } from '../test-setup';
import { buildScene, buildSceneItems, sceneJumps } from './build';
import { lineJumps } from './jumps';
import type { Scene } from './types';

/** The `d` of each line drawn, by its edge. */
function lines(scene: Scene): Record<string, string> {
  const out: Record<string, string> = {};
  for (const item of scene.items)
    if (item.part === 'edge' && item.id) {
      const first = item.elements[0] as { d?: string };
      out[item.id] = first.d ?? '';
    }
  return out;
}

const box = (id: string, x: number, y: number): DiagramNode => ({
  id,
  label: id,
  x,
  y,
  w: 80,
  h: 40,
});

/** A line across from `w` to `e` and one down from `n` to `s` crossing it
 *  at (190, 120), the second painted later. */
function cross(down: Partial<DiagramEdge> = {}): DiagramDoc {
  return {
    version: 1,
    kind: 'flowchart',
    nodes: [
      box('w', 0, 100),
      box('e', 300, 100),
      box('n', 150, 0),
      box('s', 150, 240),
    ],
    edges: [
      { id: 'h', from: 'w', to: 'e' },
      { id: 'v', from: 'n', to: 's', ...down },
    ],
  };
}

const ON = createTheme({ edge: { jumps: 'arc' } });

describe('line jumps', () => {
  it('change nothing for a document and theme that ask for none', () => {
    const doc = cross();
    const plain = lines(drawDoc(doc).scene);
    expect(plain.v).toBe('M190,40 L190,232.8');
    expect(
      sceneJumps(doc, drawDoc(doc).geometry, { shapes: shapeRegistry() })
    ).toBeUndefined();
  });

  it('draw an arc over the line painted before, on the later line', () => {
    const drawn = lines(drawDoc(cross(), { theme: ON }).scene);
    expect(drawn.v).toBe('M190,40 L190,115 A5,5 0 0 0 190,125 L190,232.8');
    expect(drawn.h).toBe('M80,120 L292.8,120');
  });

  it('take the line’s own word over the theme’s', () => {
    expect(
      lines(drawDoc(cross({ style: { jumps: 'none' } }), { theme: ON }).scene).v
    ).toBe('M190,40 L190,232.8');
    expect(lines(drawDoc(cross({ style: { jumps: 'gap' } })).scene).v).toBe(
      'M190,40 L190,115 M190,125 L190,232.8'
    );
  });

  it('size the jump by the theme', () => {
    const theme = createTheme({ edge: { jumps: 'arc', jumpSize: 16 } });
    expect(lines(drawDoc(cross(), { theme }).scene).v).toBe(
      'M190,40 L190,112 A8,8 0 0 0 190,128 L190,232.8'
    );
  });

  it('keep the route: only the drawing changes', () => {
    const doc = cross();
    const a = drawDoc(doc).geometry;
    const b = drawDoc(doc, { theme: ON }).geometry;
    expect(b).toEqual(a);
  });

  it('are not made near a corner, an end or a label', () => {
    const path = (id: string, points: [number, number][]): EdgePath => ({
      id,
      points: points.map(([x, y]) => ({ x, y })),
    });
    const doc: DiagramDoc = {
      version: 1,
      nodes: [],
      edges: [
        { id: 'a', from: 'x', to: 'y' },
        { id: 'b', from: 'x', to: 'y' },
      ],
    };
    const jumps = (
      b: EdgePath,
      a = path('a', [
        [0, 100],
        [400, 100],
      ])
    ) =>
      lineJumps(
        doc,
        doc.edges,
        new Map([
          ['a', a],
          ['b', b],
        ]),
        ON
      ).get('b');
    // Across the middle: a jump.
    expect(
      jumps(
        path('b', [
          [200, 0],
          [200, 300],
        ])
      )
    ).toEqual([' L200,95 A5,5 0 0 0 200,105']);
    // Its end just past the line, where its head is.
    expect(
      jumps(
        path('b', [
          [200, 0],
          [200, 110],
        ])
      )
    ).toBeUndefined();
    // A corner just past the line.
    expect(
      jumps(
        path('b', [
          [200, 0],
          [200, 108],
          [300, 108],
        ])
      )
    ).toBeUndefined();
    // Near the other line's end.
    expect(
      jumps(
        path('b', [
          [6, 0],
          [6, 300],
        ])
      )
    ).toBeUndefined();
    // Under a label of either line.
    expect(
      jumps({
        ...path('b', [
          [200, 0],
          [200, 300],
        ]),
        label: { x: 180, y: 90, w: 40, h: 20 },
      })
    ).toBeUndefined();
    // Along the line, not across it.
    expect(
      jumps(
        path('b', [
          [100, 100],
          [300, 100],
        ])
      )
    ).toBeUndefined();
  });

  it('are not made by curved lines or messages', () => {
    for (const down of [
      { routing: 'curved' as const },
      { routing: 'curved' as const, style: { jumps: 'arc' as const } },
    ])
      expect(lines(drawDoc(cross(down), { theme: ON }).scene).v).not.toMatch(
        / A/
      );
    const doc = cross();
    const g: Geometry = drawDoc(doc).geometry;
    const messages: DiagramDoc = {
      ...doc,
      edges: doc.edges.map(e => ({ ...e, variant: 'message' as const })),
    };
    expect(
      lineJumps(
        messages,
        messages.edges,
        new Map(g.edges.map(p => [p.id, p])),
        ON
      ).size
    ).toBe(0);
  });

  it('draw two crossings closer than a jump as one', () => {
    const drawn = lines(drawDoc(jumpsSample().doc).scene);
    expect(drawn.m3).toBe(
      'M1030,40 L1030,95 A12.5,5 0 0 0 1030,120 L1030,232.8'
    );
    expect(drawn.f2).toBe('M1450,40 L1450,232.8');
  });

  it('are the same in a scene built for some items as in the whole', () => {
    const doc = jumpsSample().doc;
    const { measured, geometry, scene } = drawDoc(doc, { theme: ON });
    const options = { shapes: shapeRegistry(), theme: ON };
    const whole = lines(buildScene(doc, measured, geometry, options));
    expect(whole).toEqual(lines(scene));
    for (const id of Object.keys(whole)) {
      const some = buildSceneItems(
        doc,
        measured,
        geometry,
        new Set([id]),
        options
      );
      expect(lines({ ...scene, items: some })[id]).toBe(whole[id]);
    }
    expect(sceneJumps(doc, geometry, options)?.get('f2')).toHaveLength(1);
    expect(DEFAULT_THEME.edge.jumps).toBe('none');
  });
});
