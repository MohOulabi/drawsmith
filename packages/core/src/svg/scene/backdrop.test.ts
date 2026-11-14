import { describe, expect, it } from 'vitest';
import type { Geometry } from '../../geometry/types';
import type { DiagramDoc, DiagramNode } from '../../model/types';
import { measure } from '../measure/measure';
import { renderSvg } from '../render/render-svg';
import { BACKDROP_DOC, BACKDROP_GEOMETRY, drawPlaced } from '../test-backdrops';
import { samples } from '../test-docs';
import { drawDoc, MEASURER, SHAPES } from '../test-setup';
import { buildScene, buildSceneItems } from './build';
import type { Scene, SceneItem, ScenePath } from './types';

function order(scene: Scene): string[] {
  return scene.items
    .filter(i => i.part !== 'background')
    .map(i => `${i.part}:${i.id}`);
}

function paths(item: SceneItem | undefined): ScenePath[] {
  return (item?.elements ?? []).filter(e => e.type === 'path');
}

describe('backdrops in the scene', () => {
  it('are painted with the frames, by depth, beneath every line', () => {
    expect(order(drawPlaced().scene)).toEqual([
      // Top-level backdrops beneath every frame, in node order.
      'node:sheet',
      'node:disc',
      'frame:outer',
      // A member backdrop on its frame's body, beneath the frame inside.
      'node:pad',
      'frame:inner',
      'edge:ab',
      'edge:cs',
      'edge:ca',
      'frame-title:outer',
      'frame-title:inner',
      'edge-label:ab',
      'node:a',
      'node:b',
      'node:c',
    ]);
  });

  it('keep their tags and count as nodes', () => {
    const { scene } = drawPlaced();
    const sheet = scene.items.find(i => i.id === 'sheet');
    expect(sheet).toMatchObject({ kind: 'node', id: 'sheet', part: 'node' });
    expect(scene.description).toBe('6 nodes and 3 connections');
  });

  it('two backdrops at one depth keep node order', () => {
    const swapped: DiagramDoc = {
      ...BACKDROP_DOC,
      nodes: [...BACKDROP_DOC.nodes].reverse(),
    };
    const items = order(drawPlaced(swapped).scene);
    expect(items.slice(0, 2)).toEqual(['node:disc', 'node:sheet']);
  });

  it('a line that ends on a backdrop is drawn above it', () => {
    const items = order(drawPlaced().scene);
    expect(items.indexOf('edge:cs')).toBeGreaterThan(
      items.indexOf('node:sheet')
    );
  });

  it('change nothing in a sequence diagram', () => {
    const seq = (backdrop: boolean): DiagramDoc => ({
      version: 1,
      kind: 'sequence',
      nodes: [
        { id: 'p', label: 'P', shape: 'lifeline', backdrop },
        { id: 'q', label: 'Q', shape: 'lifeline' },
        { id: 'n', label: 'Note', shape: 'note', lifeline: 'p', backdrop },
      ],
      edges: [{ id: 'm', from: 'p', to: 'q', variant: 'message', label: 'hi' }],
    });
    const a = drawDoc(seq(true), { sequence: true }).svg;
    const b = drawDoc(seq(false), { sequence: true }).svg;
    expect(a).toBe(b);
  });

  it('a document with no backdrop draws byte for byte as one without the field', () => {
    // The stored goldens, flat goldens, layout prints and hashes hold the
    // drawing without the field to what it was; this holds the field set
    // false to that drawing.
    for (const s of samples()) {
      const off: DiagramDoc = {
        ...s.doc,
        nodes: s.doc.nodes.map(n => ({ ...n, backdrop: false })),
      };
      const options = { sequence: s.sequence };
      expect(drawDoc(off, options).svg, s.name).toBe(
        drawDoc(s.doc, options).svg
      );
    }
  });

  it('a document without one draws as it did with the field false', () => {
    const off: DiagramDoc = {
      ...BACKDROP_DOC,
      nodes: BACKDROP_DOC.nodes.map(n => ({ ...n, backdrop: false })),
    };
    const items = order(drawPlaced(off).scene);
    expect(items.at(-1)).toBe('node:disc');
    expect(items[0]).toBe('frame:outer');
  });
});

describe('what lies over a backdrop', () => {
  it('a label backing and its text take the backdrop fill', () => {
    const { scene } = drawPlaced();
    const label = scene.items.find(
      i => i.id === 'ab' && i.part === 'edge-label'
    );
    expect(paths(label)[0]?.fill).toBe('var(--drawsmith-indigo)');
    const text = label?.elements.find(e => e.type === 'text');
    expect(text && 'fill' in text ? text.fill : '').toBe(
      'var(--drawsmith-indigo-on)'
    );
  });

  it('a hollow head takes the side of the outline it is drawn on', () => {
    const { scene } = drawPlaced();
    const edge = scene.items.find(i => i.id === 'cs' && i.part === 'edge');
    const head = paths(edge)[1];
    expect(head?.fill).toBe('var(--drawsmith-indigo)');
  });

  it('a partial build reads backdrops it was not asked for', () => {
    const { measured } = drawPlaced();
    const items = buildSceneItems(
      BACKDROP_DOC,
      measured,
      BACKDROP_GEOMETRY,
      new Set(['ab']),
      { shapes: SHAPES }
    );
    expect(items.map(i => `${i.part}:${i.id}`)).toEqual([
      'edge:ab',
      'edge-label:ab',
    ]);
    expect(paths(items[1])[0]?.fill).toBe('var(--drawsmith-indigo)');
  });
});

/** The backing of a label centred at (cx, cy) over one backdrop of
 *  `shape` and `style` at 0,0 sized 200 by 200, inside a frame. */
function backingOver(
  node: Partial<DiagramNode>,
  cx: number,
  cy: number
): string | undefined {
  const doc: DiagramDoc = {
    version: 1,
    groups: [{ id: 'f', label: '' }],
    nodes: [
      { id: 'u', x: -100, y: 500 },
      { id: 'v', x: 400, y: 500 },
      {
        id: 'back',
        x: 0,
        y: 0,
        w: 200,
        h: 200,
        backdrop: true,
        group: 'f',
        ...node,
      },
    ],
    edges: [{ id: 'e', from: 'u', to: 'v', label: 'x' }],
  };
  const geometry: Geometry = {
    nodes: [
      { id: 'u', x: -100, y: 500, w: 40, h: 40 },
      { id: 'v', x: 400, y: 500, w: 40, h: 40 },
      { id: 'back', x: 0, y: 0, w: 200, h: 200 },
    ],
    groups: [{ id: 'f', x: -20, y: -20, w: 240, h: 240 }],
    edges: [
      {
        id: 'e',
        points: [
          { x: -60, y: 520 },
          { x: 400, y: 520 },
        ],
        label: { x: cx - 10, y: cy - 10, w: 20, h: 20 },
      },
    ],
    bounds: { x: -100, y: -20, w: 540, h: 560 },
  };
  const measured = measure(doc, { shapes: SHAPES, measurer: MEASURER });
  const scene = buildScene(doc, measured, geometry, { shapes: SHAPES });
  renderSvg(scene);
  const label = scene.items.find(i => i.part === 'edge-label');
  return paths(label)[0]?.fill;
}

describe('backings by outline', () => {
  const FRAME = 'var(--drawsmith-slate-faint)';
  const CORNER = { x: 8, y: 8 };
  const MIDDLE = { x: 100, y: 100 };

  for (const shape of ['rect', 'circle', 'diamond'] as const) {
    it(`a ${shape}: solid fill inside its outline, the frame outside it`, () => {
      const solid = { shape, style: { fill: 'rose' as const } };
      expect(backingOver(solid, MIDDLE.x, MIDDLE.y)).toBe(
        'var(--drawsmith-rose)'
      );
      const corner = backingOver(solid, CORNER.x, CORNER.y);
      expect(corner).toBe(shape === 'rect' ? 'var(--drawsmith-rose)' : FRAME);
    });

    it(`a ${shape}: its default fill is its soft tint`, () => {
      expect(backingOver({ shape }, MIDDLE.x, MIDDLE.y)).toBe(
        'var(--drawsmith-slate-soft)'
      );
    });

    it(`a ${shape}: a translucent fill mixed over what is beneath`, () => {
      const glass = { shape, style: { fill: '#3366ff40' as const } };
      expect(backingOver(glass, MIDDLE.x, MIDDLE.y)).toBe(
        `color-mix(in srgb, #3366ff 25.1%, ${FRAME})`
      );
    });
  }

  it('a shape that fills nothing lets what is beneath show through', () => {
    expect(backingOver({ shape: 'final' }, MIDDLE.x, MIDDLE.y)).toBe(FRAME);
  });

  it('a fully transparent fill hides nothing', () => {
    expect(
      backingOver({ style: { fill: '#ff000000' } }, MIDDLE.x, MIDDLE.y)
    ).toBe(FRAME);
  });
});
