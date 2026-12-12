import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../../model/types';
import { shapeRegistry } from '../../shapes/registry';
import { createTheme, DEFAULT_THEME } from '../../theme/theme';
import { measure } from '../measure/measure';
import { hostShapes } from '../test-docs';
import { drawDoc, MEASURER } from '../test-setup';
import { TEST_SHAPE_SETS } from '../test-shapes';
import { isShadowCopies } from './copies';
import type { SceneElement, SceneItem } from './types';

/** The path data of every path in `elements`, through groups, outside
 *  icons and the copies; with `outline`, only those tagged so. */
function pathsOf(
  elements: readonly SceneElement[],
  outline: boolean
): string[] {
  const out: string[] = [];
  for (const el of elements)
    if (el.type === 'path') {
      if (!outline || el['data-drawsmith-piece']?.includes('outline'))
        out.push(el.d);
    } else if (
      el.type === 'g' &&
      el.className !== 'drawsmith-icon' &&
      !isShadowCopies(el)
    )
      out.push(...pathsOf(el.children, outline));
  return out;
}

/** The path data of every filled path in `elements`, outside icons and
 *  the copies. */
function filledOf(elements: readonly SceneElement[]): string[] {
  const out: string[] = [];
  for (const el of elements)
    if (el.type === 'path') {
      if (el.fill !== 'none') out.push(el.d);
    } else if (
      el.type === 'g' &&
      el.className !== 'drawsmith-icon' &&
      !isShadowCopies(el)
    )
      out.push(...filledOf(el.children));
  return out;
}

/** The path data the copies of `item` draw. */
function copiedOf(item: SceneItem): string[] {
  const first = item.elements[0];
  return first && isShadowCopies(first) && first.type === 'g'
    ? pathsOf(first.children, false)
    : [];
}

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

  it("is the theme's record, drawn first in its item as copies of the outline", () => {
    const a = scene.items.find(i => i.id === 'a' && i.part === 'node');
    expect(a?.shadow).toEqual({
      name: 'low',
      x: 0,
      y: 1,
      blur: 4,
      color: 'var(--drawsmith-shadow-low,#19151438)',
    });
    for (const item of scene.items) {
      const copies = item.elements.filter(isShadowCopies);
      expect(copies.length, item.id).toBe(item.shadow ? 1 : 0);
      if (item.shadow) expect(isShadowCopies(item.elements[0])).toBe(true);
    }
  });

  it('draws none for a name the theme lacks, and says so once', () => {
    expect(
      Object.hasOwn(scene.items.find(i => i.id === 'c') ?? {}, 'shadow')
    ).toBe(false);
    expect(measured.notes).toEqual([
      {
        code: 'shadow-not-drawn',
        severity: 'warning',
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

  it('writes each as its name and a group of copies, with no filter', () => {
    expect(svg).not.toContain('filter');
    expect(svg.match(/data-drawsmith-shadow="(low|high)"/g)).toHaveLength(4);
    expect(
      svg.match(/data-drawsmith-shadow-copies="(low|high)"/g)
    ).toHaveLength(4);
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

describe('the outline a built item casts from', () => {
  it('is the outline of every built-in shape that draws one, and nothing else', () => {
    const shapes = shapeRegistry();
    const names = shapes
      .names()
      .filter(n => n !== 'lifeline' && n !== 'fragment');
    expect(names.length).toBeGreaterThan(20);
    const doc: DiagramDoc = {
      version: 1,
      nodes: names.map((shape, i) => ({
        id: `n${i}`,
        label: 'Label',
        shape,
        icon: shape === 'icon' ? 'none-given' : undefined,
        x: i * 700,
        y: 0,
        w: 120,
        h: 60,
        style: { shadow: 'high' },
      })) as DiagramDoc['nodes'],
      edges: [],
    };
    const { scene } = drawDoc(doc);
    const bare: string[] = [];
    for (const item of scene.items.filter(i => i.part === 'node')) {
      const tagged = pathsOf(item.elements, true);
      const outline = tagged.length > 0 ? tagged : filledOf(item.elements);
      if (outline.length === 0) {
        // Words alone: nothing to cast from.
        expect(item.shadow, item.id).toBeUndefined();
        bare.push(names[Number(item.id?.slice(1))] as string);
        continue;
      }
      expect(item.shadow?.name, item.id).toBe('high');
      const copied = copiedOf(item);
      expect(new Set(copied), item.id).toEqual(new Set(outline));
      // One fill and seven strokes for each filled piece of the outline,
      // eight strokes for one that is not filled.
      expect(copied.length).toBe(8 * outline.length);
    }
    expect(bare).toEqual(['text']);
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
      // Cast from what the shape drew as its outline, whatever it is.
      for (const item of cast)
        expect(copiedOf(item).length, item.id).toBeGreaterThan(0);
      expect(svg).not.toContain('filter');
    }
  });
});
