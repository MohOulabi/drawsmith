import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../../model/types';
import { shapeRegistry } from '../../shapes/registry';
import { createTheme, DEFAULT_THEME } from '../../theme/theme';
import { addPoint, elementExtent, emptyExtent, IDENTITY } from '../extent';
import { measure } from '../measure/measure';
import { hostShapes } from '../test-docs';
import { drawDoc, MEASURER } from '../test-setup';
import { TEST_SHAPE_SETS } from '../test-shapes';
import type { SceneItem } from './types';

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  groups: [
    { id: 'f', label: 'Frame', style: { shadow: 'high' } },
    {
      id: 'folded',
      label: 'Folded',
      collapsed: true,
      style: { shadow: 'low' },
    },
    { id: 'plain', label: 'Plain frame' },
  ],
  nodes: [
    { id: 'a', label: 'Alpha', style: { shadow: 'low' }, group: 'f' },
    { id: 'b', label: 'Beta', group: 'f' },
    { id: 'c', label: 'Gamma', style: { shadow: 'nowhere' }, group: 'plain' },
    { id: 'd', label: 'Delta', style: { shadow: 'nowhere' } },
    { id: 'in', label: 'Inside', group: 'folded', style: { shadow: 'high' } },
    {
      id: 'under',
      label: 'Area',
      backdrop: true,
      w: 300,
      style: { shadow: 'high' },
    },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b', label: 'next' }],
};

function shadowed(items: readonly SceneItem[]): [string, string, string][] {
  return items
    .filter(i => i.shadow)
    .map(i => [i.part, i.id ?? '', i.shadow?.name ?? '']);
}

describe("an element's shadow in the scene", () => {
  const { scene, svg, measured } = drawDoc(DOC);

  it('is on the item that draws its body, and on no other', () => {
    expect(shadowed(scene.items)).toEqual([
      ['node', 'under', 'high'],
      ['frame', 'f', 'high'],
      ['collapsed', 'folded', 'low'],
      ['node', 'a', 'low'],
    ]);
    for (const part of ['frame-title', 'edge', 'edge-label', 'background'])
      for (const item of scene.items.filter(i => i.part === part))
        expect(Object.hasOwn(item, 'shadow')).toBe(false);
    expect(
      Object.hasOwn(scene.items.find(i => i.id === 'b') ?? {}, 'shadow')
    ).toBe(false);
  });

  it("is the theme's record, with room measured from what the item draws", () => {
    const a = scene.items.find(i => i.id === 'a' && i.part === 'node');
    expect(a?.shadow).toMatchObject({
      name: 'low',
      x: 0,
      y: 1,
      blur: 4,
      color: 'var(--drawsmith-shadow-low,#19151438)',
    });
    for (const item of scene.items.filter(i => i.shadow)) {
      const [kx, ky] = item.shadow?.room ?? [];
      expect(Number.isInteger(kx) && Number.isInteger(ky)).toBe(true);
    }
  });

  it('draws none for a name the theme lacks, and says so once', () => {
    expect(
      Object.hasOwn(scene.items.find(i => i.id === 'c') ?? {}, 'shadow')
    ).toBe(false);
    expect(measured.notes).toEqual([
      {
        code: 'shadow-not-drawn',
        message:
          'The theme defines no shadow "nowhere" (c, d), so none is drawn.',
        id: 'c',
      },
    ]);
  });

  it('says what a theme that half defines a shadow is missing', () => {
    const shapes = shapeRegistry();
    const notes = (theme: typeof DEFAULT_THEME): string[] =>
      measure(DOC, { shapes, measurer: MEASURER, theme }).notes.map(
        n => n.message
      );
    expect(
      notes(createTheme({ shadows: { nowhere: { x: 0, y: 2, blur: 3 } } }))
    ).toEqual([
      'The theme gives the shadow "nowhere" no colour (c, d), so none is drawn.',
    ]);
    expect(
      notes(
        createTheme({
          shadows: { nowhere: { x: 0, y: 200, blur: 3 } },
          light: { shadows: { nowhere: '#000' } },
        })
      )
    ).toEqual([
      'The theme gives the shadow "nowhere" numbers that cannot be drawn (c, d), so none is drawn.',
    ]);
    // One colour, in either mode, is enough.
    expect(
      notes(
        createTheme({
          shadows: { nowhere: { x: 0, y: 2, blur: 3 } },
          dark: { shadows: { nowhere: '#000' } },
        })
      )
    ).toEqual([]);
    // A theme with no shadows at all names each one asked for, counting
    // only elements that are drawn: `in` is inside a folded group.
    expect(notes({ ...DEFAULT_THEME, shadows: undefined })).toEqual([
      'The theme defines no shadow "low" (a, folded), so none is drawn.',
      'The theme defines no shadow "nowhere" (c, d), so none is drawn.',
      'The theme defines no shadow "high" (under, f), so none is drawn.',
    ]);
  });

  it('writes each as its name and a filter that is there', () => {
    const used = [...svg.matchAll(/ filter="url\(#([^)"]+)\)"/g)].map(
      m => m[1]
    );
    const defined = [...svg.matchAll(/<filter id="([^"]+)"/g)].map(m => m[1]);
    expect(used).toHaveLength(4);
    for (const id of used) expect(defined).toContain(id);
    expect(svg.match(/data-drawsmith-shadow="(low|high)"/g)).toHaveLength(4);
    expect(svg).not.toContain('nowhere');
  });
});

describe('the room a drawing leaves for its shadows', () => {
  const at = (shadow?: string): DiagramDoc => ({
    version: 1,
    nodes: [
      {
        id: 'a',
        label: 'A',
        x: 0,
        y: 0,
        w: 100,
        h: 40,
        ...(shadow && { style: { shadow } }),
      },
    ],
    edges: [],
  });
  const view = (doc: DiagramDoc, theme = DEFAULT_THEME) => {
    const { scene } = drawDoc(doc, { theme });
    return scene.viewBox;
  };

  it("takes in each shadow's reach on the sides it falls", () => {
    const plain = view(at());
    const high = view(at('high'));
    // 24 each way, moved 6 down: 24 left and right, 18 up, 30 down.
    expect(plain.x - high.x).toBe(24);
    expect(plain.y - high.y).toBe(18);
    expect(high.w - plain.w).toBe(48);
    expect(high.h - plain.h).toBe(48);
    const low = view(at('low'));
    expect([plain.x - low.x, plain.y - low.y]).toEqual([6, 5]);
    expect([low.w - plain.w, low.h - plain.h]).toEqual([12, 12]);
  });

  it('is unchanged by a name the theme lacks, and on a side nothing falls', () => {
    expect(view(at('nowhere'))).toEqual(view(at()));
    const aside = createTheme({
      shadows: { aside: { x: 30, y: -40, blur: 4 } },
      light: { shadows: { aside: '#000' } },
    });
    const plain = view(at(), aside);
    const cast = view(at('aside'), aside);
    expect(cast.x).toBe(plain.x);
    expect(plain.y - cast.y).toBe(46);
    expect(cast.w - plain.w).toBe(36);
    expect(cast.h - plain.h).toBe(46);
  });
});

describe('the room a built item is given', () => {
  it('never takes the item for larger than what it certainly covers, for any built-in shape', () => {
    const shapes = shapeRegistry();
    const names = shapes
      .names()
      .filter(n => n !== 'lifeline' && n !== 'fragment');
    expect(names.length).toBeGreaterThan(20);
    const high = { x: 0, y: 6, blur: 16 };
    for (const [w, h] of [
      [40, 14],
      [120, 60],
      [600, 400],
    ] as const) {
      const doc: DiagramDoc = {
        version: 1,
        nodes: names.map((shape, i) => ({
          id: `n${i}`,
          label: 'Label',
          shape,
          icon: shape === 'icon' ? 'none-given' : undefined,
          x: i * 700,
          y: 0,
          w,
          h,
          style: { shadow: 'high' },
        })) as DiagramDoc['nodes'],
        edges: [],
      };
      const { scene } = drawDoc(doc);
      for (const item of scene.items.filter(i => i.part === 'node')) {
        const room = item.shadow?.room;
        // Every built-in shape draws something with a width and a height.
        if (!room) throw new Error(`${item.id} has no shadow at ${w}x${h}`);
        const e = emptyExtent();
        // What the item certainly covers: its paths, and of each line of
        // words the half of its size above the baseline, at its anchor.
        for (const el of item.elements)
          elementExtent(e, el, IDENTITY, t => {
            const line = emptyExtent();
            if (t.text.trim()) {
              addPoint(line, t.x, t.y - t.fontSize / 2);
              addPoint(line, t.x, t.y);
            }
            return line;
          });
        const own = emptyExtent();
        addPoint(own, e.x0, e.y0);
        addPoint(own, e.x1, e.y1);
        const stroke = 1.4;
        // The filter's region reaches, past the paths' box on each side,
        // at least as far as the shadow's ink and the outline do.
        const need = [
          Math.abs(high.x) + 1.5 * high.blur + stroke / 2,
          Math.abs(high.y) + 1.5 * high.blur + stroke / 2,
        ];
        const paths = [own.x1 - own.x0, own.y1 - own.y0];
        for (const axis of [0, 1] as const) {
          const side = paths[axis] as number;
          if (!(side > 0)) continue;
          expect((room[axis] as number) <= 6).toBe(true);
          expect(side * 2 ** (room[axis] as number)).toBeGreaterThanOrEqual(
            need[axis] as number
          );
        }
      }
    }
  });
});

describe("a host's shape with a shadow", () => {
  const sample = hostShapes();
  const doc: DiagramDoc = {
    ...sample.doc,
    nodes: sample.doc.nodes.map(n => ({
      ...n,
      style: { ...n.style, shadow: 'low' },
    })),
  };

  it('casts it with its definition and, as a rectangle, without', () => {
    for (const shapes of [TEST_SHAPE_SETS.card, undefined]) {
      const { scene, svg } = drawDoc(doc, { shapes });
      const cast = scene.items.filter(i => i.shadow);
      expect(cast.map(i => [i.id, i.shadow?.name])).toEqual([
        ['card', 'low'],
        ['faint', 'low'],
        ['stray', 'low'],
      ]);
      // Measured from what the shape drew, whatever it is: 150 across
      // holds 7.7 in a sixteenth, and 72 or 56 down holds 8.7 in a
      // quarter of itself or an eighth.
      expect(cast.map(i => i.shadow?.room)).toEqual([
        [-4, -3],
        [-4, -3],
        [-4, -2],
      ]);
      const used = [...svg.matchAll(/ filter="url\(#([^)"]+)\)"/g)].map(
        m => m[1]
      );
      const defined = [...svg.matchAll(/<filter id="([^"]+)"/g)].map(m => m[1]);
      expect(used).toHaveLength(3);
      for (const id of used) expect(defined).toContain(id);
    }
  });
});
