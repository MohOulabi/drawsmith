import { describe, expect, it } from 'vitest';
import type { Geometry } from '../../geometry/types';
import { layoutDoc } from '../../layout/layout-doc';
import {
  asPlaced,
  MEASURE_OPTIONS,
  seatedCorpus,
  sizesOf,
} from '../../layout/test-regions';
import { asRegion } from '../../model/as-region';
import { isBackdrop, isSequenceDoc } from '../../model/backdrop';
import { routingOf } from '../../model/routing-of';
import type { DiagramDoc } from '../../model/types';
import { renderSvg } from '../render/render-svg';
import { buildScene, buildSceneItems } from './build';
import type { Scene, SceneElement, SceneItem, ScenePath } from './types';

/* A region is drawn by its own rule's look wherever it stands: a mind map
   or a sequence diagram made into a region draws the same picture as the
   whole document, moved by the region's origin, and free nodes beside a
   region are drawn as plain nodes. */

const SEATED = seatedCorpus();

async function drawn(doc: DiagramDoc, geometry?: (g: Geometry) => Geometry) {
  const measured = sizesOf(doc);
  const out = await layoutDoc(doc, measured.sizes, { worker: false });
  if (!out.ok) throw new Error(JSON.stringify(out.notes));
  const g = geometry ? geometry(out.geometry) : out.geometry;
  const scene = buildScene(doc, measured, g, {
    shapes: MEASURE_OPTIONS.shapes,
  });
  return { geometry: out.geometry, scene };
}

/** `scene` with the view, background and title of `like`, which are the
 *  picture's own and not what it draws. */
function framedAs(scene: Scene, like: Scene): Scene {
  return {
    ...scene,
    viewBox: like.viewBox,
    title: like.title,
    items: [
      like.items[0] as SceneItem,
      ...scene.items.filter(i => i.kind !== 'background'),
    ],
  };
}

function flat(elements: readonly SceneElement[]): SceneElement[] {
  return elements.flatMap(e =>
    e.type === 'g' ? [e, ...flat(e.children)] : [e]
  );
}

function item(scene: Scene, id: string, part: string): SceneItem | undefined {
  return scene.items.find(i => i.id === id && i.part === part);
}

describe('a region drawn in its own look', () => {
  it.each(SEATED)(
    '%s draws as the whole document, moved by its origin',
    async (_, doc) => {
      const region = asRegion(doc);
      const parts = await drawn(region);
      const origin = parts.geometry.regions?.[0]?.origin;
      expect(origin).toBeDefined();
      if (!origin) return;
      const whole = await drawn(doc, g => asPlaced(doc, g, origin));
      // The picture is named as the diagram it holds, even where the
      // whole document names no kind.
      if (doc.kind) expect(parts.scene.title).toBe(whole.scene.title);
      else expect(parts.scene.title).not.toBe('Diagram');
      expect(renderSvg(framedAs(parts.scene, whole.scene))).toBe(
        renderSvg(whole.scene)
      );
    },
    30_000
  );

  it('draws a mind map region beside free flowchart nodes', async () => {
    const map = asRegion({
      version: 1,
      kind: 'mindmap',
      nodes: [
        { id: 'root', label: 'Launch' },
        { id: 'a', label: 'Design' },
        { id: 'b', label: 'Build' },
        { id: 'c', label: 'Docs' },
      ],
      edges: [
        // A mind map's lines have no heads, as Mermaid's are read.
        { id: 'e1', from: 'root', to: 'a', toHead: 'none' },
        { id: 'e2', from: 'root', to: 'b', toHead: 'none' },
        { id: 'e3', from: 'b', to: 'c', toHead: 'none' },
      ],
    });
    const doc: DiagramDoc = {
      ...map,
      nodes: [
        ...map.nodes,
        { id: 'start', label: 'Start', x: -400, y: -40 },
        { id: 'check', label: 'Check', shape: 'diamond', x: -400, y: 80 },
      ],
      edges: [
        ...map.edges,
        { id: 'f1', from: 'start', to: 'check' },
        { id: 'f2', from: 'check', to: 'a' },
      ],
    };
    const { scene } = await drawn(doc);
    // Routing, the scene and the index draw a line by its region's rule.
    const line = (id: string) => doc.edges.find(e => e.id === id) as never;
    expect(routingOf(doc, line('e1'))).toBe('curved');
    expect(routingOf(doc, line('f1'))).toBe('orthogonal');
    expect(routingOf(doc, line('f2'))).toBe('orthogonal');
    // The map's branches are filled shapes thinning from the root, in a
    // branch's colour; the flowchart's line is a stroked path with a head.
    const branch = item(scene, 'e1', 'edge');
    const flow = item(scene, 'f1', 'edge');
    const cross = item(scene, 'f2', 'edge');
    // A tapered branch has no stroked line.
    const filled = (i: SceneItem | undefined) =>
      !flat(i?.elements ?? []).some(
        e => e.type === 'path' && e['data-drawsmith-piece'] === 'line'
      );
    expect(filled(branch)).toBe(true);
    expect(filled(flow)).toBe(false);
    expect(filled(cross)).toBe(false);
    // A line from a free node into the map is not drawn in a branch's
    // colour.
    const stroke = (i: SceneItem | undefined) =>
      flat(i?.elements ?? [])
        .filter((e): e is ScenePath => e.type === 'path')
        .find(e => e['data-drawsmith-piece'] === 'line')?.stroke;
    expect(stroke(cross)).toBe(stroke(flow));
    // A free node keeps the theme's colour; a first-level topic takes its
    // branch's.
    const fill = (id: string) =>
      flat(item(scene, id, 'node')?.elements ?? []).find(e => e.type === 'path')
        ?.fill;
    expect(fill('start')).toBe(fill('check'));
    expect(fill('a')).not.toBe(fill('start'));
  });

  it('asks whether a document is a sequence diagram of the canvas alone', () => {
    const talk = asRegion({
      version: 1,
      kind: 'sequence',
      nodes: [
        { id: 'p', shape: 'lifeline', label: 'P' },
        { id: 'q', shape: 'lifeline', label: 'Q' },
        { id: 'back', backdrop: true, x: 0, y: 0, w: 10, h: 10 },
      ],
      edges: [{ id: 'm', from: 'p', to: 'q', variant: 'message' }],
    });
    const doc: DiagramDoc = {
      ...talk,
      nodes: [
        ...talk.nodes,
        { id: 'free', backdrop: true, x: 300, y: 0, w: 50, h: 50 },
      ],
    };
    expect(isSequenceDoc(doc)).toBe(false);
    // A backdrop in a sequence region is an ordinary member, as in a
    // sequence diagram; one on the canvas is a backdrop.
    expect(isBackdrop(doc, 'back')).toBe(false);
    expect(isBackdrop(doc, 'free')).toBe(true);
  });
});

describe('items drawn alone beside regions', () => {
  it('are the items the whole scene draws, for a free node and a topic', async () => {
    const [, map] = SEATED.find(([, d]) => d.kind === 'mindmap') ?? [];
    if (!map) throw new Error('no mind map in the corpus');
    const region = asRegion(map);
    const doc: DiagramDoc = {
      ...region,
      nodes: [...region.nodes, { id: 'free', label: 'Free', x: -400, y: 0 }],
      edges: [
        ...region.edges,
        { id: 'free-line', from: 'free', to: region.nodes[0]?.id ?? '' },
      ],
    };
    const measured = sizesOf(doc);
    const out = await layoutDoc(doc, measured.sizes, { worker: false });
    if (!out.ok) throw new Error(JSON.stringify(out.notes));
    const options = { shapes: MEASURE_OPTIONS.shapes };
    const whole = buildScene(doc, measured, out.geometry, options);
    for (const ids of [['free'], ['free-line'], [region.nodes[1]?.id ?? '']]) {
      const alone = buildSceneItems(
        doc,
        measured,
        out.geometry,
        new Set(ids),
        options
      );
      expect(alone).toEqual(
        whole.items.filter(i => i.id !== undefined && ids.includes(i.id))
      );
    }
  });
});
