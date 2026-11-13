import { describe, expect, it } from 'vitest';
import type { Geometry } from '../geometry/types';
import { layoutDoc } from '../layout';
import { fromMermaid } from '../mermaid';
import type { DiagramDoc } from '../model/types';
import { defaultShapeRegistry } from '../shapes';
import { createTableMeasurer } from '../text';
import { DEFAULT_FACES } from '../text/faces/default';
import { measure } from './measure/measure';
import { renderSvg } from './render/render-svg';
import { buildScene } from './scene/build';
import type { Scene } from './scene/types';
import { selectionScene } from './selection';

const measurer = createTableMeasurer(DEFAULT_FACES);

async function drawn(
  text: string
): Promise<{ doc: DiagramDoc; scene: Scene; geometry: Geometry }> {
  const read = fromMermaid(text);
  if (read.status !== 'ok') throw new Error('not a diagram');
  const doc = read.doc;
  const shapes = defaultShapeRegistry;
  const measured = measure(doc, { shapes, measurer });
  const out = await layoutDoc(doc, measured.sizes, { shapes, worker: false });
  if (!out.ok) throw new Error('no layout');
  return {
    doc,
    geometry: out.geometry,
    scene: buildScene(doc, measured, out.geometry, { shapes }),
  };
}

const FLOW = `flowchart LR
  A[Alpha] --> B[Beta]
  B --> C[Gamma]
  A --> C
  subgraph S [Group]
    D[Delta] --> E[Epsilon]
  end
  C --> D`;

function ids(scene: Scene | null): string[] {
  return [
    ...new Set((scene?.items ?? []).flatMap(i => (i.id ? [i.id] : []))),
  ].sort();
}

describe('selectionScene', () => {
  it('keeps the selected nodes and the edges between them', async () => {
    const { doc, scene, geometry } = await drawn(FLOW);
    const part = selectionScene(scene, doc, ['A', 'B'], { geometry });
    const edgeAB = doc.edges.find(e => e.from === 'A' && e.to === 'B')?.id;
    expect(ids(part)).toEqual(['A', 'B', edgeAB].sort());
    expect(part?.items[0]?.part).toBe('background');
  });

  it('frames the selection with the margin, in whole units', async () => {
    const { doc, scene, geometry } = await drawn(FLOW);
    const part = selectionScene(scene, doc, ['A'], { geometry, margin: 10 });
    const a = geometry.nodes.find(n => n.id === 'A');
    if (!part || !a) throw new Error('nothing drawn');
    const vb = part.viewBox;
    expect(Number.isInteger(vb.x) && Number.isInteger(vb.w)).toBe(true);
    expect(vb.x).toBeLessThanOrEqual(a.x - 10);
    expect(vb.x).toBeGreaterThan(a.x - 10 - 3);
    expect(vb.y).toBeLessThanOrEqual(a.y - 10);
    expect(vb.x + vb.w).toBeGreaterThanOrEqual(a.x + a.w + 10);
    expect(vb.x + vb.w).toBeLessThan(a.x + a.w + 10 + 3);
    expect(vb.y + vb.h).toBeGreaterThanOrEqual(a.y + a.h + 10);
  });

  it('draws a selected edge alone when its ends are not selected', async () => {
    const { doc, scene, geometry } = await drawn(FLOW);
    const edge = doc.edges.find(e => e.from === 'A' && e.to === 'C');
    if (!edge) throw new Error('no edge');
    const part = selectionScene(scene, doc, [edge.id], { geometry });
    expect(ids(part)).toEqual([edge.id]);
    const path = geometry.edges.find(p => p.id === edge.id);
    for (const p of path?.points ?? []) {
      expect(p.x).toBeGreaterThanOrEqual(part?.viewBox.x ?? Infinity);
      expect(p.x).toBeLessThanOrEqual(
        (part?.viewBox.x ?? 0) + (part?.viewBox.w ?? 0)
      );
    }
  });

  it('brings everything inside a selected frame', async () => {
    const { doc, scene, geometry } = await drawn(FLOW);
    const part = selectionScene(scene, doc, ['S'], { geometry });
    const inner = doc.edges.find(e => e.from === 'D' && e.to === 'E')?.id;
    expect(ids(part)).toEqual(['D', 'E', 'S', inner].sort());
  });

  it('gives null when nothing selected is drawn', async () => {
    const { doc, scene } = await drawn(FLOW);
    expect(selectionScene(scene, doc, [])).toBeNull();
    expect(selectionScene(scene, doc, ['nowhere'])).toBeNull();
  });

  it('finds much the same box without the geometry', async () => {
    const { doc, scene, geometry } = await drawn(FLOW);
    const exact = selectionScene(scene, doc, ['A', 'B', 'C'], { geometry });
    const rough = selectionScene(scene, doc, ['A', 'B', 'C']);
    if (!exact || !rough) throw new Error('nothing drawn');
    for (const k of ['x', 'y', 'w', 'h'] as const)
      expect(Math.abs(exact.viewBox[k] - rough.viewBox[k])).toBeLessThan(4);
  });

  it('frames everything as the whole diagram is framed', async () => {
    const { doc, scene, geometry } = await drawn(FLOW);
    const all = [
      ...doc.nodes.map(n => n.id),
      ...(doc.groups ?? []).map(g => g.id),
    ];
    const part = selectionScene(scene, doc, all, { geometry });
    if (!part) throw new Error('nothing drawn');
    for (const k of ['x', 'y', 'w', 'h'] as const)
      expect(Math.abs(part.viewBox[k] - scene.viewBox[k])).toBeLessThanOrEqual(
        2
      );
    expect(ids(part)).toEqual(ids(scene));
  });

  it('is drawn by renderSvg with its own view box', async () => {
    const { doc, scene, geometry } = await drawn(FLOW);
    const part = selectionScene(scene, doc, ['B', 'C'], { geometry });
    if (!part) throw new Error('nothing drawn');
    const svg = renderSvg(part);
    const { x, y, w, h } = part.viewBox;
    expect(svg).toContain(`viewBox="${x} ${y} ${w} ${h}"`);
    expect(svg).toContain('data-drawsmith-id="B"');
    expect(svg).not.toContain('data-drawsmith-id="A"');
  });
});
