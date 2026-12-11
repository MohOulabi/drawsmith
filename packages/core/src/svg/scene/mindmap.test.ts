import { describe, expect, it } from 'vitest';
import { layoutDoc } from '../../layout/layout-doc';
import type { DiagramDoc } from '../../model/types';
import { createTheme, type Theme } from '../../theme/theme';
import { measure } from '../measure/measure';
import { MEASURER, SHAPES } from '../test-setup';
import { visibility } from '../visibility';
import { buildScene } from './build';
import type { SceneElement, SceneItem, ScenePath, SceneText } from './types';

/* A mind map's look: branches that thin towards the leaves, leaves on a
   line, first-level branches as pills, the root bolder; folding; and the
   one-sided layout. */

const MAP: DiagramDoc = {
  version: 1,
  kind: 'mindmap',
  nodes: [
    { id: 'root', label: 'Launch' },
    { id: 'a', label: 'Product' },
    { id: 'a1', label: 'Docs' },
    { id: 'a1x', label: 'API' },
    { id: 'b', label: 'Marketing' },
    { id: 'b1', label: 'Post' },
    { id: 'c', label: 'Risks', shape: 'hexagon' },
  ],
  edges: [
    { id: 'ra', from: 'root', to: 'a', toHead: 'none' },
    { id: 'aa1', from: 'a', to: 'a1', toHead: 'none' },
    { id: 'a1x', from: 'a1', to: 'a1x', toHead: 'none' },
    { id: 'rb', from: 'root', to: 'b', toHead: 'none' },
    { id: 'bb1', from: 'b', to: 'b1', toHead: 'none' },
    { id: 'rc', from: 'root', to: 'c', toHead: 'none' },
  ],
};

async function draw(doc: DiagramDoc, theme?: Theme) {
  const measured = measure(doc, { shapes: SHAPES, measurer: MEASURER, theme });
  const laid = await layoutDoc(doc, measured.sizes, { shapes: SHAPES });
  if (!laid.ok) throw new Error(laid.reason);
  const scene = buildScene(doc, measured, laid.geometry, {
    shapes: SHAPES,
    theme,
  });
  return { measured, geometry: laid.geometry, scene };
}

function item(items: SceneItem[], part: string, id: string): SceneItem {
  const found = items.find(i => i.part === part && i.id === id);
  if (!found) throw new Error(`no ${part} ${id}`);
  return found;
}

function flat(elements: SceneElement[]): SceneElement[] {
  return elements.flatMap(e =>
    e.type === 'g' ? [e, ...flat(e.children)] : [e]
  );
}

function shapeOf(i: SceneItem): ScenePath {
  const g = i.elements.find(e => e.type === 'g');
  if (g?.type !== 'g') throw new Error('no shape');
  return g.children[0] as ScenePath;
}

describe("a mind map's look", () => {
  it('draws the branches of the tree as filled shapes that thin outwards', async () => {
    const { scene } = await draw(MAP);
    const widths = (id: string) => {
      const line = item(scene.items, 'edge', id).elements[0] as ScenePath;
      expect(line).toMatchObject({ fill: expect.any(String), stroke: 'none' });
      expect(line['data-drawsmith-piece']).toBe('solid');
      return line.d;
    };
    // A closed shape, and in the branch's colour.
    expect(widths('ra')).toMatch(/Z$/);
    const ra = item(scene.items, 'edge', 'ra').elements[0] as ScenePath;
    const aa1 = item(scene.items, 'edge', 'aa1').elements[0] as ScenePath;
    expect(ra.fill).toBe(aa1.fill);
  });

  it('draws a leaf as its text on a line, the line as wide as its branch ends', async () => {
    const { scene, measured, geometry } = await draw(MAP);
    expect(measured.sizes.nodes.find(n => n.id === 'b1')?.underline).toBe(true);
    const leaf = item(scene.items, 'node', 'b1');
    expect(shapeOf(leaf)).toMatchObject({ fill: 'none', stroke: 'none' });
    const line = leaf.elements.find(
      e => e.type === 'path' && e['data-drawsmith-piece'] === 'stroke'
    ) as ScenePath;
    const box = geometry.nodes.find(n => n.id === 'b1');
    expect(line.d).toBe(
      `M${box?.x},${(box?.y ?? 0) + (box?.h ?? 0)} L${(box?.x ?? 0) + (box?.w ?? 0)},${(box?.y ?? 0) + (box?.h ?? 0)}`
    );
    // The branch into it arrives at the line's near end.
    const path = geometry.edges.find(e => e.id === 'bb1');
    const end = path?.points[path.points.length - 1];
    expect(end?.y).toBe((box?.y ?? 0) + (box?.h ?? 0));
    expect([box?.x, (box?.x ?? 0) + (box?.w ?? 0)]).toContain(end?.x);
    // Text on the canvas is a caption, in the ink.
    const text = leaf.elements.find(e => e.type === 'text') as SceneText;
    expect(text.fill).toBe('var(--drawsmith-ink)');
  });

  it('draws a first-level branch as a filled pill with its on-form text', async () => {
    const { scene } = await draw(MAP);
    const pill = item(scene.items, 'node', 'a');
    const g = pill.elements.find(e => e.type === 'g');
    expect(g?.type === 'g' && g['data-drawsmith-shape']).toBe('stadium');
    const outline = shapeOf(pill);
    expect(outline.fill).toBe(outline.stroke);
    const text = pill.elements.find(e => e.type === 'text') as SceneText;
    expect(text.fill).toMatch(/^var\(--drawsmith-[a-z]+-on\)$/);
    // A branch that names a shape keeps it, in its tint.
    const named = item(scene.items, 'node', 'c');
    const ng = named.elements.find(e => e.type === 'g');
    expect(ng?.type === 'g' && ng['data-drawsmith-shape']).toBe('hexagon');
    expect(shapeOf(named).fill).toMatch(/-soft\)$/);
  });

  it('keeps the other branches’ colours when one is coloured by hand', async () => {
    const fills = (scene: Awaited<ReturnType<typeof draw>>['scene']) =>
      ['b', 'b1', 'c'].map(id => shapeOf(item(scene.items, 'node', id)).fill);
    const plain = await draw(MAP);
    const coloured = await draw({
      ...MAP,
      nodes: MAP.nodes.map(n =>
        n.id === 'a' ? { ...n, style: { color: 'teal' } } : n
      ),
    });
    expect(shapeOf(item(coloured.scene.items, 'node', 'a')).fill).toContain(
      'teal'
    );
    expect(fills(coloured.scene)).toEqual(fills(plain.scene));
  });

  it('draws the root bolder, and an inner topic as a rounded box', async () => {
    const { scene } = await draw(MAP);
    const root = item(scene.items, 'node', 'root');
    expect(shapeOf(root).strokeWidth).toBe(2.2);
    const text = root.elements.find(e => e.type === 'text') as SceneText;
    expect(text).toMatchObject({ fontWeight: 700, fontSize: 17 });
    const inner = item(scene.items, 'node', 'a1');
    const g = inner.elements.find(e => e.type === 'g');
    expect(g?.type === 'g' && g['data-drawsmith-shape']).toBe('round');
  });

  it('draws a text element in a mind map as a text element, not on a line', async () => {
    const doc: DiagramDoc = {
      ...MAP,
      nodes: MAP.nodes.map(n =>
        n.id === 'b1' ? { ...n, shape: 'text' as const } : n
      ),
    };
    const { scene, measured } = await draw(doc);
    expect(measured.nodes.find(n => n.id === 'b1')?.underline).toBeUndefined();
    const leaf = item(scene.items, 'node', 'b1');
    const g = leaf.elements.find(e => e.type === 'g');
    expect(g?.type === 'g' && g['data-drawsmith-shape']).toBe('text');
    expect(
      leaf.elements.some(
        e => e.type === 'path' && e['data-drawsmith-piece'] === 'stroke'
      )
    ).toBe(false);
  });

  it('turns each part off from the theme', async () => {
    const theme = createTheme({
      mindmap: { taper: false, underline: false, pills: false },
    });
    const { scene, measured } = await draw(MAP, theme);
    const line = item(scene.items, 'edge', 'ra').elements[0] as ScenePath;
    expect(line.fill).toBe('none');
    expect(measured.sizes.nodes.some(n => n.underline)).toBe(false);
    const pill = item(scene.items, 'node', 'a');
    const g = pill.elements.find(e => e.type === 'g');
    expect(g?.type === 'g' && g['data-drawsmith-shape']).toBe('round');
  });

  it('leaves every other kind of diagram as it was', async () => {
    const flow = { ...MAP, kind: 'flowchart' as const };
    const measured = measure(flow, { shapes: SHAPES, measurer: MEASURER });
    expect(measured.nodes.some(n => n.look || n.underline)).toBe(false);
    expect(measured.sizes.nodes.some(n => n.underline)).toBe(false);
  });
});

describe('a folded branch', () => {
  const folded: DiagramDoc = {
    ...MAP,
    nodes: MAP.nodes.map(n => (n.id === 'a' ? { ...n, collapsed: true } : n)),
    // A line from outside the branch to a node it hides.
    edges: [...MAP.edges, { id: 'x', from: 'c', to: 'a1x' }],
  };

  it('hides what is under it and ends lines to it on the folded node', async () => {
    const vis = visibility(folded);
    expect(vis.nodes.has('a1')).toBe(false);
    expect(vis.nodes.has('a1x')).toBe(false);
    expect(vis.nodes.has('a')).toBe(true);
    expect(vis.edges.has('aa1')).toBe(false);
    expect(vis.edges.has('x')).toBe(true);
    const { geometry } = await draw(folded);
    expect(geometry.nodes.map(n => n.id)).not.toContain('a1');
    const x = geometry.edges.find(e => e.id === 'x');
    const a = geometry.nodes.find(n => n.id === 'a');
    const end = x?.points[x.points.length - 1];
    expect(end && a && end.x >= a.x - 1 && end.x <= a.x + a.w + 1).toBeTruthy();
  });

  it('shows the count of what it hides beside it', async () => {
    const { scene, measured } = await draw(folded);
    expect(measured.nodes.find(n => n.id === 'a')?.count?.lines).toEqual(['2']);
    const texts = flat(item(scene.items, 'node', 'a').elements)
      .filter((e): e is SceneText => e.type === 'text')
      .map(t => t.text);
    expect(texts).toEqual(['Product', '2']);
  });

  it('means nothing outside a tree document', () => {
    const flow = { ...folded, kind: 'flowchart' as const };
    expect(visibility(flow).nodes.has('a1')).toBe(true);
  });
});

describe('the one-sided layout', () => {
  it('grows every branch to the right, or the left right to left', async () => {
    const right = await draw({ ...MAP, oneSided: true });
    const root = right.geometry.nodes.find(n => n.id === 'root');
    for (const n of right.geometry.nodes)
      if (n.id !== 'root') expect(n.x).toBeGreaterThan(root?.x ?? 0);
    const left = await draw({ ...MAP, oneSided: true, direction: 'RL' });
    const lroot = left.geometry.nodes.find(n => n.id === 'root');
    for (const n of left.geometry.nodes)
      if (n.id !== 'root') expect(n.x).toBeLessThan(lroot?.x ?? 0);
  });
});
