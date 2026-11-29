import { describe, expect, it } from 'vitest';
import type { Geometry } from '../geometry/types';
import { layoutDoc } from '../layout';
import { fromMermaid } from '../mermaid';
import type { DiagramDoc } from '../model/types';
import { shapeRegistry } from '../shapes';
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
  const shapes = shapeRegistry();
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

/** A drawing of `doc` as given, with every node placed. */
async function placed(
  doc: DiagramDoc
): Promise<{ scene: Scene; geometry: Geometry }> {
  const shapes = shapeRegistry();
  const measured = measure(doc, { shapes, measurer });
  const out = await layoutDoc(doc, measured.sizes, { shapes, worker: false });
  if (!out.ok) throw new Error('no layout');
  return {
    geometry: out.geometry,
    scene: buildScene(doc, measured, out.geometry, { shapes }),
  };
}

describe('selectionScene', () => {
  it('frames a turned node by the box it is drawn in, with or without the geometry', async () => {
    // 200 by 40 turned a quarter about (200, 120): drawn from x 180 to
    // 220 and y 20 to 220.
    const doc: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'a', label: 'A', x: 100, y: 100, w: 200, h: 40, angle: 90 },
      ],
      edges: [],
    };
    const { scene, geometry } = await placed(doc);
    for (const options of [{ geometry }, {}])
      expect(
        selectionScene(scene, doc, ['a'], { ...options, margin: 0 })?.viewBox
      ).toEqual({
        x: 180,
        y: 20,
        w: 40,
        h: 200,
      });
  });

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

  it('gives a record of a type it does not know no room', async () => {
    const { doc, scene, geometry } = await drawn(FLOW);
    const image = { type: 'image', href: 'a.png' } as unknown as never;
    const grown: Scene = {
      ...scene,
      items: scene.items.map(i =>
        i.id === 'A' ? { ...i, elements: [...i.elements, image] } : i
      ),
    };
    const plain = selectionScene(scene, doc, ['A']);
    const part = selectionScene(grown, doc, ['A']);
    expect(part?.viewBox).toEqual(plain?.viewBox);
    expect(Object.values(part?.viewBox ?? {}).every(Number.isFinite)).toBe(
      true
    );
    void geometry;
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

  it("takes in a shadow's reach on the sides it falls", async () => {
    const { doc, scene, geometry } = await drawn(FLOW);
    const high = { name: 'high', x: 0, y: 6, blur: 16, color: '#0003' };
    const cast: Scene = {
      ...scene,
      items: scene.items.map(i =>
        i.id === 'A' && i.part === 'node' ? { ...i, shadow: high } : i
      ),
    };
    for (const options of [{ geometry }, {}]) {
      const plain = selectionScene(scene, doc, ['A'], options)?.viewBox;
      const grown = selectionScene(cast, doc, ['A'], options)?.viewBox;
      if (!plain || !grown) throw new Error('nothing drawn');
      // One and a half blur radii each way, moved 6 down: 24 to the
      // left and right, 18 up and 30 down.
      expect(plain.x - grown.x).toBe(24);
      expect(plain.y - grown.y).toBe(18);
      expect(grown.w - plain.w).toBe(48);
      expect(grown.h - plain.h).toBe(48);
    }
    // A shadow that falls wholly to one side grows nothing on the other.
    const aside = { ...high, x: 30, y: -40, blur: 4 };
    const one: Scene = {
      ...scene,
      items: scene.items.map(i =>
        i.id === 'A' && i.part === 'node' ? { ...i, shadow: aside } : i
      ),
    };
    const plain = selectionScene(scene, doc, ['A'], { geometry })?.viewBox;
    const grown = selectionScene(one, doc, ['A'], { geometry })?.viewBox;
    expect(grown?.x).toBe(plain?.x);
    expect((plain?.y ?? 0) - (grown?.y ?? 0)).toBe(46);
    expect((grown?.w ?? 0) - (plain?.w ?? 0)).toBe(36);
    expect(grown?.h).toBe((plain?.h ?? 0) + 46);
  });
});
