import { describe, expect, it } from 'vitest';
import { BUILTIN_SHAPES } from '../../model/constants';
import type { DiagramDoc } from '../../model/types';
import { createTheme } from '../../theme/theme';
import { drawDoc } from '../test-setup';
import { TEST_SHAPE_SETS } from '../test-shapes';
import type { SceneElement, SceneItem } from './types';

/** Every path and line of an item, with its piece and its dash. */
function strokes(item: SceneItem | undefined): [string, string | undefined][] {
  const out: [string, string | undefined][] = [];
  const walk = (el: SceneElement): void => {
    if (el.type === 'g') {
      if (!el['data-drawsmith-shadow-copies']) el.children.forEach(walk);
      return;
    }
    if (el.type === 'path' || el.type === 'line')
      out.push([el['data-drawsmith-piece'] ?? '', el.strokeDasharray]);
  };
  item?.elements.forEach(walk);
  return out;
}

const LINE_DASH = '4 4';

/** What is dashed of shapes whose outline is not one filled body: a
 *  fragment's frame, which the scene draws itself, outlines painted in
 *  the line's colour, and shapes whose body is drawn by their parts. */
const DASHED: Record<string, [string, string][]> = {
  fragment: [['', LINE_DASH]],
  bar: [['line solid', LINE_DASH]],
  initial: [['line solid', LINE_DASH]],
  final: [['line', LINE_DASH]],
  multiDoc: [
    ['outline', LINE_DASH],
    ['outline', LINE_DASH],
    ['outline', LINE_DASH],
  ],
  socket: [['outline', LINE_DASH]],
  component: [
    ['outline', LINE_DASH],
    ['outline', LINE_DASH],
    ['outline', LINE_DASH],
  ],
};

describe('a dashed node', () => {
  const shapes = BUILTIN_SHAPES.filter(s => s !== 'text' && s !== 'icon');
  const doc: DiagramDoc = {
    version: 1,
    nodes: shapes.map(shape => ({
      id: shape,
      label: shape,
      shape,
      style: { dash: true },
    })),
    edges: [],
  };
  const { scene } = drawDoc(doc);

  it.each(shapes)("has its outline in the theme's dash: %s", shape => {
    const drawn = strokes(
      scene.items.find(i => i.id === shape && i.part === 'node')
    );
    // the outline alone is dashed: the lines inside the shape stay solid
    expect(drawn.filter(([, d]) => d !== undefined)).toEqual(
      DASHED[shape] ?? [['outline', LINE_DASH]]
    );
  });

  it('is solid without it, and with false', () => {
    const plain = drawDoc({
      version: 1,
      nodes: [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B', style: { dash: false } },
      ],
      edges: [],
    });
    expect(plain.svg).not.toContain('stroke-dasharray');
  });

  it("draws a host shape's outline dashed and its parts solid", () => {
    const { scene: host } = drawDoc(
      {
        version: 1,
        nodes: [
          {
            id: 'card',
            label: 'Card',
            shape: 'custom:fixture-card',
            style: { dash: true },
          },
        ],
        edges: [],
      },
      { shapes: TEST_SHAPE_SETS.card }
    );
    const drawn = strokes(host.items.find(i => i.id === 'card'));
    expect(drawn.filter(([, d]) => d !== undefined)).toEqual([
      ['outline', LINE_DASH],
    ]);
    expect(drawn.length).toBeGreaterThan(1);
  });

  it("follows the theme's dash for lines", () => {
    const theme = createTheme({ edge: { dash: '1 3' } });
    const { svg } = drawDoc(
      {
        version: 1,
        nodes: [{ id: 'a', label: 'A', style: { dash: true } }],
        edges: [],
      },
      { theme }
    );
    expect(svg).toContain('stroke-dasharray="1 3"');
  });
});

describe('a dashed frame', () => {
  const doc = (dash: boolean | undefined): DiagramDoc => ({
    version: 1,
    nodes: [{ id: 'a', label: 'A', group: 'g' }],
    edges: [],
    groups: [
      {
        id: 'g',
        label: 'Frame',
        ...(dash === undefined ? {} : { style: { dash } }),
      },
      {
        id: 'f',
        label: 'Folded',
        collapsed: true,
        ...(dash === undefined ? {} : { style: { dash } }),
      },
    ],
  });

  it("takes the theme's dash for lines where the theme draws frames solid", () => {
    const { scene } = drawDoc(doc(true));
    expect(strokes(scene.items.find(i => i.part === 'frame'))).toEqual([
      ['', LINE_DASH],
    ]);
    expect(strokes(scene.items.find(i => i.part === 'collapsed'))).toEqual([
      ['', LINE_DASH],
      ['', LINE_DASH],
    ]);
  });

  it("takes the theme's frame dash, and false draws it solid", () => {
    const theme = createTheme({ frame: { dash: '2 2' } });
    const dashed = drawDoc(doc(undefined), { theme }).scene;
    expect(strokes(dashed.items.find(i => i.part === 'frame'))).toEqual([
      ['', '2 2'],
    ]);
    const own = drawDoc(doc(true), { theme }).scene;
    expect(strokes(own.items.find(i => i.part === 'frame'))).toEqual([
      ['', '2 2'],
    ]);
    const solid = drawDoc(doc(false), { theme }).svg;
    expect(solid).not.toContain('stroke-dasharray');
  });
});
