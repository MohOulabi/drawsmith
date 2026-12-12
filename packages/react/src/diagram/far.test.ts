import { type DiagramDoc, type Geometry, shapeRegistry } from '@drawsmith/core';
import { backdropIds } from '@drawsmith/core/document';
import {
  buildScene,
  measure,
  type Scene,
  type SceneItem,
} from '@drawsmith/core/svg';
import { createTableMeasurer } from '@drawsmith/core/text';
import { DEFAULT_FACES } from '@drawsmith/core/text/faces/default';
import { describe, expect, it } from 'vitest';
import {
  createFarBuilder,
  cutLine,
  FAR_BLOCK_PX,
  FAR_SLACK,
  FAR_TEXT_PX,
  type FarDrawing,
  type FarSizes,
  farLevel,
  farNear,
  farSizes,
  plainItem,
  shiftPath,
} from './far';

/** A node drawn as the scene draws one: a shape group and a label. */
function node(
  id: string,
  x: number,
  y: number,
  fill = 'var(--drawsmith-teal-soft)'
) {
  return {
    kind: 'node',
    id,
    part: 'node',
    elements: [
      {
        type: 'g',
        className: 'drawsmith-shape',
        'data-drawsmith-shape': 'rect',
        transform: `translate(${x} ${y})`,
        children: [
          {
            type: 'path',
            d: 'M6,0 L50,0 A6,6 0 0 1 56,6 L56,50 L0,50 L0,6 A6,6 0 0 1 6,0 Z',
            fill,
            stroke: 'var(--drawsmith-teal)',
            strokeWidth: 1.6,
            strokeLinejoin: 'round',
          },
        ],
      },
      {
        type: 'text',
        x: x + 28,
        y: y + 30,
        fill: 'var(--drawsmith-ink)',
        fontSize: 15,
        textAnchor: 'middle',
        text: id,
      },
    ],
  } satisfies SceneItem;
}

function edge(id: string, x0: number, y0: number, x1: number, y1: number) {
  return {
    kind: 'edge',
    id,
    part: 'edge',
    elements: [
      {
        type: 'path',
        d: `M${x0},${y0} L${x1},${y1}`,
        fill: 'none',
        stroke: 'var(--drawsmith-edge)',
        strokeWidth: 1.6,
        strokeLinejoin: 'round',
      },
      {
        type: 'path',
        d: `M${x1},${y1} L${x1 - 10},${y1 - 4} L${x1 - 10},${y1 + 4} Z`,
        fill: 'var(--drawsmith-edge)',
        stroke: 'none',
      },
    ],
  } satisfies SceneItem;
}

const FRAME = {
  kind: 'group',
  id: 'f',
  part: 'frame',
  elements: [
    {
      type: 'path',
      d: 'M0,0 H400 V200 H0 Z',
      fill: 'var(--drawsmith-slate-faint)',
      stroke: 'var(--drawsmith-slate)',
      strokeWidth: 1.6,
    },
  ],
} satisfies SceneItem;

const TITLE = {
  kind: 'group',
  id: 'f',
  part: 'frame-title',
  elements: [
    {
      type: 'path',
      d: 'M2,2 H40 V20 H2 Z',
      fill: 'var(--drawsmith-slate-faint)',
      stroke: 'none',
    },
    {
      type: 'text',
      x: 4,
      y: 16,
      fill: 'var(--drawsmith-slate)',
      fontSize: 13,
      textAnchor: 'start',
      text: 'Frame',
    },
  ],
} satisfies SceneItem;

function sceneOf(items: SceneItem[]): Scene {
  return {
    viewBox: { x: 0, y: 0, w: 3200, h: 1600 },
    title: 'Flowchart',
    description: '',
    items,
  };
}

const A = node('a', 10, 10);
const B = node('b', 100, 10);
const C = node('c', 300, 150, 'var(--drawsmith-blue-soft)');
const AB = edge('ab', 66, 35, 100, 35);
const SCENE = sceneOf([FRAME, AB, TITLE, A, B, C]);

/** The `d` of every merged path, by its fill. */
function pathsByFill(drawing: FarDrawing): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const e of drawing.entries)
    if (e.type === 'chunk')
      for (const p of e.chunk.paths) {
        out[p.fill] ??= [];
        out[p.fill]?.push(p.d);
      }
  return out;
}

describe('farLevel', () => {
  const sizes: FarSizes = { text: 15, node: 56 };
  const textAt = FAR_TEXT_PX / 15;
  const blockAt = FAR_BLOCK_PX / 56;

  it('draws everything while labels can be read', () => {
    expect(farLevel(sizes, 1, null)).toBe(0);
    expect(farLevel(sizes, textAt * 1.01, null)).toBe(0);
  });

  it('hides text below its threshold, and merges below the blocks one', () => {
    expect(farLevel(sizes, textAt * 0.99, null)).toBe(1);
    expect(farLevel(sizes, blockAt * 0.99, null)).toBe(2);
    expect(farLevel(sizes, 0.001, null)).toBe(2);
  });

  it('changes level only past a little slack either way', () => {
    const just = 1 - FAR_SLACK / 2;
    // Zooming out: still drawn whole just below the threshold.
    expect(farLevel(sizes, textAt * just, 0)).toBe(0);
    expect(farLevel(sizes, textAt * (1 - FAR_SLACK * 1.5), 0)).toBe(1);
    // Zooming back in: text stays hidden just above it.
    expect(farLevel(sizes, textAt * (2 - just), 1)).toBe(1);
    expect(farLevel(sizes, textAt * (1 + FAR_SLACK * 1.5), 1)).toBe(0);
    expect(farLevel(sizes, blockAt * just, 1)).toBe(1);
    expect(farLevel(sizes, blockAt * (2 - just), 2)).toBe(2);
    expect(farLevel(sizes, blockAt * (1 + FAR_SLACK * 1.5), 2)).toBe(1);
  });

  it('never hides what a diagram does not have', () => {
    expect(farLevel({ text: 0, node: 56 }, textAt * 0.9, null)).toBe(0);
    expect(farLevel({ text: 15, node: 0 }, blockAt * 0.5, null)).toBe(1);
    expect(farLevel(sizes, 0, 1)).toBe(1);
  });

  it('says when the merged drawing is near enough to make ahead', () => {
    expect(farNear(sizes, blockAt * 1.9)).toBe(true);
    expect(farNear(sizes, blockAt * 2.1)).toBe(false);
    expect(farNear({ text: 15, node: 0 }, 0.001)).toBe(false);
  });

  it('keeps an ordinary diagram whole at every zoom a reader reaches with readable text', () => {
    // The lowest zoom for a diagram that fits is 0.1: labels of 15 units
    // are then 1.5 pixels, unreadable, and nodes 5.6 pixels, not merged.
    expect(farLevel(sizes, 0.1, null)).toBe(1);
    expect(farLevel(sizes, 0.25, null)).toBe(0);
  });
});

describe('farSizes', () => {
  it('reads the usual label size and node side', () => {
    const geometry: Geometry = {
      nodes: [
        { id: 'a', x: 10, y: 10, w: 56, h: 50 },
        { id: 'b', x: 100, y: 10, w: 200, h: 56 },
        { id: 'c', x: 300, y: 150, w: 40, h: 90 },
      ],
      groups: [],
      edges: [],
      bounds: { x: 0, y: 0, w: 400, h: 200 },
    };
    expect(farSizes(SCENE, geometry)).toEqual({ text: 15, node: 50 });
    expect(farSizes(sceneOf([]), { ...geometry, nodes: [] })).toEqual({
      text: 0,
      node: 0,
    });
  });
});

describe('shiftPath', () => {
  it('moves absolute points and leaves arc radii and flags alone', () => {
    expect(shiftPath('M6,0 L50,0 A6,6 0 0 1 56,6 Z', 10, 20).d).toBe(
      'M16 20 L60 20 A6 6 0 0 1 66 26 Z'
    );
    expect(shiftPath('M0,0 H10 V5 Q1 2 3 4 C1 1 2 2 3 3', 1, 2).d).toBe(
      'M1 2 H11 V7 Q2 4 4 6 C2 3 3 4 4 5 '
    );
  });

  it('keeps relative commands and makes a leading relative move absolute', () => {
    const s = shiftPath('m5 5 10 0 l0 10 h-10z', 100, 0);
    expect(s.d).toBe('M105,5l10 0 l0 10 h-10 Z');
    expect([s.x, s.y]).toEqual([105, 5]);
  });

  it('reads repeated pairs and numbers written without separators', () => {
    expect(shiftPath('M0 0L1-1-2.5.5', 1, 1).d).toBe('M1 1 L2 0 -1.5 1.5 ');
  });
});

describe('cutLine', () => {
  it('starts a run wherever a stretch starts in another cell', () => {
    const runs = cutLine('M10,10 L150,10 Q158,10 158,18 L158,250', 100);
    expect(runs).toEqual([
      { d: 'M10,10L150 10', x: 10, y: 10 },
      { d: 'M150,10Q158 10 158 18L158 250', x: 150, y: 10 },
    ]);
  });

  it('keeps a line within one cell, and relative or closed data, whole', () => {
    expect(cutLine('M10,10 L50,10', 100)).toEqual([
      { d: 'M10,10 L50,10', x: 10, y: 10 },
    ]);
    expect(cutLine('M10,10 l200,0', 100)).toHaveLength(1);
    expect(cutLine('M10,10 L200,10 L200,200 Z', 100)).toHaveLength(1);
  });

  it('reads pairs after a move as lines', () => {
    expect(cutLine('M10,10 50,10 150,10', 100)).toEqual([
      { d: 'M10,10 50,10 150,10', x: 10, y: 10 },
    ]);
    expect(cutLine('M10,10 150,10 150,150', 100)).toEqual([
      { d: 'M10,10L150 10', x: 10, y: 10 },
      { d: 'M150,10L150 150', x: 150, y: 10 },
    ]);
  });
});

describe('plainItem', () => {
  it('leaves out text and icons, and gives the same object again', () => {
    const icon = {
      ...A,
      elements: [
        ...A.elements,
        {
          type: 'g',
          className: 'drawsmith-icon',
          children: [
            { type: 'path', d: 'M0,0 L1,1', fill: 'none', stroke: 'red' },
          ],
        },
      ],
    } satisfies SceneItem;
    const plain = plainItem(icon);
    expect(JSON.stringify(plain)).not.toContain('"text"');
    expect(JSON.stringify(plain)).not.toContain('drawsmith-icon');
    expect(plainItem(icon)).toBe(plain);
  });
});

describe('createFarBuilder', () => {
  it('merges each look into one path, without text or arrowheads', () => {
    const drawing = createFarBuilder().build(SCENE);
    const fills = pathsByFill(drawing);
    // Both teal nodes are near each other: one path for the two.
    expect(fills['var(--drawsmith-teal-soft)']).toEqual([
      'M16 10 L60 10 A6 6 0 0 1 66 16 L66 60 L10 60 L10 16 A6 6 0 0 1 16 10 Z' +
        'M106 10 L150 10 A6 6 0 0 1 156 16 L156 60 L100 60 L100 16 A6 6 0 0 1 106 10 Z',
    ]);
    expect(fills['var(--drawsmith-blue-soft)']).toHaveLength(1);
    // The edge's line, but no head.
    expect(fills.none).toEqual(['M66,35 L100,35']);
    expect(fills['var(--drawsmith-edge)']).toBeUndefined();
    expect(JSON.stringify(drawing)).not.toContain('"text"');
  });

  it('paints parts in the scene order, frames and titles drawn alone', () => {
    const drawing = createFarBuilder().build(SCENE);
    const order = drawing.entries.map(e =>
      e.type === 'chunk' ? e.chunk.key.split(':')[1] : e.key.split('\u0000')[0]
    );
    expect(order).toEqual(['frame', 'edge', 'frame-title', 'node', 'node']);
    const title = drawing.entries.find(
      e => e.type === 'item' && e.item.part === 'frame-title'
    );
    expect(title?.type === 'item' && title.item.elements).toHaveLength(1);
  });

  it('keeps every chunk of a scene that did not change', () => {
    const b = createFarBuilder();
    const one = b.build(SCENE);
    const two = b.build(sceneOf([...SCENE.items]));
    const chunks = (d: FarDrawing) =>
      d.entries.flatMap(e => (e.type === 'chunk' ? [e.chunk] : []));
    expect(chunks(two)).toEqual(chunks(one));
    chunks(two).forEach((c, i) => {
      expect(c).toBe(chunks(one)[i]);
    });
  });

  it('draws a changed item alone, and merges it again once settled', () => {
    const b = createFarBuilder();
    const one = b.build(SCENE);
    const teal = (d: FarDrawing) =>
      d.entries.flatMap(e =>
        e.type === 'chunk' &&
        e.chunk.paths.some(p => p.fill === 'var(--drawsmith-teal-soft)')
          ? [e.chunk]
          : []
      )[0];
    const moved = node('a', 20, 10);
    const two = b.build(sceneOf([FRAME, AB, TITLE, moved, B, C]));
    // Taken out of its chunk once, and drawn alone.
    expect(teal(two)).not.toBe(teal(one));
    expect(
      two.entries.some(e => e.type === 'item' && e.key.endsWith('\u0000a'))
    ).toBe(true);
    // Moving on, its chunk is not built again.
    const three = b.build(sceneOf([FRAME, AB, TITLE, node('a', 30, 10), B, C]));
    expect(teal(three)).toBe(teal(two));
    expect(b.settle()).toBe(true);
    const four = b.build(sceneOf([FRAME, AB, TITLE, node('a', 30, 10), B, C]));
    expect(
      four.entries.some(e => e.type === 'item' && e.key.endsWith('\u0000a'))
    ).toBe(false);
    expect(pathsByFill(four)['var(--drawsmith-teal-soft)']?.[0]).toContain(
      'M36 10'
    );
    expect(b.settle()).toBe(false);
  });

  it('draws items moved by one transform in one group', () => {
    const b = createFarBuilder();
    b.build(SCENE);
    const shift = (item: SceneItem): SceneItem => ({
      ...item,
      elements: [
        { type: 'g', transform: 'translate(5 5)', children: item.elements },
      ],
    });
    const drawing = b.build(
      sceneOf([FRAME, shift(AB), TITLE, shift(A), shift(B), C])
    );
    const moved = drawing.entries.filter(e => e.type === 'moved');
    expect(moved.map(e => e.type === 'moved' && e.items.length)).toEqual([
      1, 2,
    ]);
    const again = b.build(
      sceneOf([FRAME, shift(AB), TITLE, shift(A), shift(B), C])
    );
    const nodes = again.entries.find(
      e => e.type === 'moved' && e.items.length === 2
    );
    // What a group moves stays the same objects; only the transform is new.
    const before = moved.find(e => e.type === 'moved' && e.items.length === 2);
    expect(nodes?.type === 'moved' && nodes.items[0]?.elements).toBe(
      before?.type === 'moved' && before.items[0]?.elements
    );
  });

  it('cuts a long line into the chunks of the places it passes', () => {
    const long = edge('long', 10, 10, 3000, 10);
    const drawing = createFarBuilder().build(sceneOf([long]));
    const keys = drawing.entries.flatMap(e =>
      e.type === 'chunk' ? [e.chunk.key] : []
    );
    // Cells of 200 units: the line starts in the first and runs to the
    // fifteenth, but a straight line is one stretch, in the cell it starts.
    expect(keys).toEqual(['6:edge:0:0']);
    const bent = {
      ...long,
      elements: [
        {
          type: 'path',
          d: 'M10,10 L1000,10 L1000,1000 L3000,1000',
          fill: 'none',
          stroke: 'var(--drawsmith-edge)',
          strokeWidth: 1.6,
        },
      ],
    } satisfies SceneItem;
    const cut = createFarBuilder()
      .build(sceneOf([bent]))
      .entries.flatMap(e => (e.type === 'chunk' ? [e.chunk.key] : []));
    expect(cut).toEqual(['6:edge:0:0', '6:edge:5:0', '6:edge:5:5']);
  });

  it('divides another diagram of another size afresh', () => {
    const b = createFarBuilder();
    b.build(SCENE);
    // A diagram a hundred times larger, with a node in each corner.
    const large: Scene = {
      ...sceneOf([node('p', 0, 0), node('q', 159000, 79000)]),
      viewBox: { x: 0, y: 0, w: 160000, h: 80000 },
    };
    const chunks = b
      .build(large)
      .entries.filter(e => e.type === 'chunk')
      .map(e => (e.type === 'chunk' ? e.chunk.key : ''));
    expect(chunks).toEqual(['9:node:0:0', '9:node:15:7']);
  });

  it('leaves out what is gone', () => {
    const b = createFarBuilder();
    b.build(SCENE);
    const drawing = b.build(sceneOf([FRAME, TITLE, A, B]));
    expect(pathsByFill(drawing).none).toBeUndefined();
    expect(pathsByFill(drawing)['var(--drawsmith-blue-soft)']).toBeUndefined();
  });

  it('works out pieces a slice at a time', () => {
    const b = createFarBuilder();
    // Items not seen before: pieces are kept for each item object.
    const fresh = sceneOf([
      node('x', 0, 0),
      node('y', 90, 0),
      node('z', 0, 90),
    ]);
    expect(b.prepare(fresh, 2)).toBe(false);
    expect(b.prepare(fresh, 2)).toBe(true);
    expect(b.prepare(fresh, 2)).toBe(true);
  });
});

describe('opacity from far away', () => {
  /** Each merged path's opacity, by its fill. */
  function opacities(
    drawing: FarDrawing
  ): Record<string, (number | undefined)[]> {
    const out: Record<string, (number | undefined)[]> = {};
    for (const e of drawing.entries)
      if (e.type === 'chunk')
        for (const p of e.chunk.paths) {
          out[p.fill] ??= [];
          out[p.fill]?.push(p.opacity);
        }
    return out;
  }

  it('keeps a faded item out of the path of its opaque neighbours', () => {
    const drawing = createFarBuilder().build(
      sceneOf([FRAME, AB, TITLE, { ...A, opacity: 0.4 }, B, C])
    );
    expect(opacities(drawing)['var(--drawsmith-teal-soft)']).toEqual([
      0.4,
      undefined,
    ]);
  });

  it('reads the opacity from the item, not from the elements two items share', () => {
    const drawing = createFarBuilder().build(
      sceneOf([
        { ...A, opacity: 0.4 },
        { ...A, id: 'a2' },
      ])
    );
    expect(opacities(drawing)['var(--drawsmith-teal-soft)']).toEqual([
      0.4,
      undefined,
    ]);
  });

  it("multiplies the opacity of nested records with the item's", () => {
    const shape = A.elements[0];
    const item: SceneItem = {
      ...A,
      opacity: 0.5,
      elements: [
        {
          type: 'g',
          opacity: 0.5,
          children: [{ ...shape, opacity: 0.8 }],
        },
      ],
    };
    const drawing = createFarBuilder().build(sceneOf([item]));
    expect(opacities(drawing)['var(--drawsmith-teal-soft)']).toEqual([0.2]);
  });

  it('carries it on an item drawn alone and on one a transform moves', () => {
    const b = createFarBuilder();
    b.build(SCENE);
    const faded: SceneItem = { ...A, opacity: 0.4 };
    const moved: SceneItem = {
      ...faded,
      elements: [
        { type: 'g', transform: 'translate(5 5)', children: A.elements },
      ],
    };
    const drawing = b.build(
      sceneOf([{ ...FRAME, opacity: 0.3 }, AB, TITLE, moved, B, C])
    );
    const frame = drawing.entries.find(e => e.type === 'item');
    expect(frame?.type === 'item' && frame.item.opacity).toBe(0.3);
    const group = drawing.entries.find(e => e.type === 'moved');
    expect(group?.type === 'moved' && group.items[0]).toMatchObject({
      kind: 'node',
      part: 'node',
      opacity: 0.4,
    });
  });
});

describe('a record of a type not known here', () => {
  it('is left out of the merged drawing and stops nothing', () => {
    const image = {
      type: 'image',
      href: 'a.png',
    } as unknown as SceneItem['elements'][number];
    const item: SceneItem = { ...A, elements: [image, ...A.elements] };
    const drawing = createFarBuilder().build(sceneOf([item, B]));
    expect(pathsByFill(drawing)['var(--drawsmith-teal-soft)']).toHaveLength(1);
    expect(JSON.stringify(drawing)).not.toContain('image');
  });
});

describe('backdrops from far away', () => {
  const sheet = node('sheet', 0, 0, 'var(--drawsmith-rose-soft)');
  const scene = sceneOf([sheet, FRAME, AB, TITLE, A, B, C]);

  it('are merged as nodes when nothing says they are backdrops', () => {
    const drawing = createFarBuilder().build(scene);
    expect(
      drawing.entries.some(e => e.type === 'item' && e.item.id === 'sheet')
    ).toBe(false);
  });

  it('are drawn alone with the frames, beneath the merged lines, in scene order', () => {
    const drawing = createFarBuilder().build(scene, new Set(['sheet']));
    const order = drawing.entries.map(e =>
      e.type === 'chunk'
        ? e.chunk.key.split(':')[1]
        : e.type === 'item'
          ? `${e.item.part}:${e.item.id}`
          : 'moved'
    );
    expect(order).toEqual([
      'node:sheet',
      'frame:f',
      'edge',
      'frame-title:f',
      'node',
      'node',
    ]);
  });

  it('follow the function, not their place: one moved to the end of the scene stays beneath', () => {
    const late = sceneOf([FRAME, AB, TITLE, A, B, C, sheet]);
    const drawing = createFarBuilder().build(late, new Set(['sheet']));
    const first = drawing.entries.findIndex(
      e => e.type === 'item' && e.item.id === 'sheet'
    );
    const lines = drawing.entries.findIndex(
      e => e.type === 'chunk' && e.chunk.part === 'edge'
    );
    expect(first).toBeGreaterThanOrEqual(0);
    expect(first).toBeLessThan(lines);
  });
});

describe('the far level and the scene', () => {
  it('draw a document with backdrops in the same order', () => {
    const doc: DiagramDoc = {
      version: 1,
      groups: [{ id: 'outer', label: 'Outer' }],
      nodes: [
        { id: 'a', label: 'A' },
        { id: 'sheet', backdrop: true },
        { id: 'b', label: 'B', group: 'outer' },
        { id: 'pad', backdrop: true, group: 'outer', shape: 'circle' },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b', label: 'x' }],
    };
    const geometry: Geometry = {
      nodes: [
        { id: 'a', x: 0, y: 0, w: 80, h: 40 },
        { id: 'sheet', x: -50, y: -50, w: 700, h: 400 },
        { id: 'b', x: 300, y: 0, w: 80, h: 40 },
        { id: 'pad', x: 280, y: -20, w: 200, h: 200 },
      ],
      groups: [{ id: 'outer', x: 260, y: -40, w: 240, h: 240 }],
      edges: [
        {
          id: 'ab',
          points: [
            { x: 80, y: 20 },
            { x: 300, y: 20 },
          ],
        },
      ],
      bounds: { x: -50, y: -50, w: 700, h: 400 },
    };
    const shapes = shapeRegistry();
    const measured = measure(doc, {
      shapes,
      measurer: createTableMeasurer(DEFAULT_FACES),
    });
    const scene = buildScene(doc, measured, geometry, { shapes });
    const drawing = createFarBuilder().build(scene, backdropIds(doc));
    const alone = (id: string | undefined, part: string) =>
      part === 'frame' || (id !== undefined && backdropIds(doc).has(id));
    const fromScene = scene.items
      .filter(i => alone(i.id, i.part))
      .map(i => `${i.part}:${i.id}`);
    expect(fromScene).toEqual(['node:sheet', 'frame:outer', 'node:pad']);
    const fromFar = drawing.entries
      .filter(e => e.type === 'item' && alone(e.item.id, e.item.part))
      .map(e => (e.type === 'item' ? `${e.item.part}:${e.item.id}` : ''));
    expect(fromFar).toEqual(fromScene);
    const lastBeneath = drawing.entries.findIndex(
      e => e.type === 'item' && e.item.id === 'pad'
    );
    const firstLine = drawing.entries.findIndex(
      e => e.type === 'chunk' && e.chunk.part === 'edge'
    );
    expect(lastBeneath).toBeLessThan(firstLine);
  });
});
