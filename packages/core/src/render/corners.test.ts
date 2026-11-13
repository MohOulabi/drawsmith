import { describe, expect, it } from 'vitest';
import { createDiagramIndex } from '../geometry/diagram-index';
import type { DiagramDoc } from '../model/types';
import { distanceToOutline, flattenPath } from '../shapes/outline';
import { createShapeRegistry, defaultShapeRegistry } from '../shapes/registry';
import { withCorners } from '../shapes/with-corners';
import type { SceneElement, SceneItem } from '../svg/scene/types';
import { createTheme } from '../theme/theme';
import { prepareRender } from './render';

/* A corner on the theme's scale reaches every step that reads a shape's
   outline: the edge ends layout clips, the nodes the index hits, and the
   path the scene draws. One round node sends five edges down to a row
   below, so its ends are spread along its sides, the outer ones close to
   its corners, where a large radius moves the outline inside the box. */

const ROW = [0, 1, 2, 3, 4];

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'A', shape: 'round', x: 280, y: 0, w: 138, h: 56 },
    ...ROW.map(i => ({
      id: `b${i}`,
      label: 'B',
      x: i * 160,
      y: 200,
      w: 138,
      h: 56,
    })),
  ],
  edges: ROW.map(i => ({ id: `e${i}`, from: 'a', to: `b${i}` })),
};

const ROUND = createTheme({ node: { radii: { round: 28 } } });

function nodePath(items: SceneItem[], id: string): string {
  const item = items.find(i => i.kind === 'node' && i.id === id);
  const find = (els: readonly SceneElement[]): string | undefined => {
    for (const el of els) {
      if (el.type === 'g') {
        const inner = find(el.children as SceneElement[]);
        if (inner) return inner;
      } else if (el.type === 'path') return el.d;
    }
    return undefined;
  };
  const d = find(item?.elements ?? []);
  if (!d) throw new Error(`no path for ${id}`);
  return d;
}

async function drawn(theme?: typeof ROUND) {
  const r = await prepareRender(DOC, theme ? { theme } : {});
  if (r.status !== 'ok') throw new Error(r.status);
  return r;
}

describe('the corner scale reaches every outline', () => {
  it('moves edge ends, hits and the drawing together', async () => {
    const plain = await drawn();
    const round = await drawn(ROUND);
    const shapes = withCorners(defaultShapeRegistry, ROUND.node.radii);
    const outline = shapes
      .get('round')
      .outline(138, 56, { id: 'a', shape: 'round' });

    // The drawing: the scene draws the outline the registry gives.
    expect(nodePath(round.scene.items, 'a')).toBe(outline);
    expect(nodePath(plain.scene.items, 'a')).not.toBe(outline);

    // Edge ends: every one on the rounder outline, and those near a corner
    // moved from where the default corner put them.
    const placed = flattenPath(outline).map(poly =>
      poly.map(p => ({ x: p.x + 280, y: p.y }))
    );
    const ends = (r: typeof round) =>
      r.geometry.edges.map(e => e.points[0] ?? { x: NaN, y: NaN });
    const moved = ends(round).map((p, i) => {
      expect(distanceToOutline(placed, p)).toBeLessThan(0.5);
      const q = ends(plain)[i] ?? p;
      return Math.hypot(p.x - q.x, p.y - q.y);
    });
    expect(Math.max(...moved)).toBeGreaterThan(3);

    // Hits: just inside the box's corner, but outside the rounder outline,
    // the default corner still holds the point and the new one does not.
    const corner = { x: 283, y: 3 };
    const tight = { tolerance: 0 };
    const hitPlain = createDiagramIndex(DOC, plain.geometry, {
      shapes: defaultShapeRegistry,
    });
    const hitRound = createDiagramIndex(DOC, round.geometry, { shapes });
    expect(hitPlain.hitTest(corner, tight)?.id).toBe('a');
    expect(hitRound.hitTest(corner, tight)).toBeUndefined();
    expect(hitRound.hitTest({ x: 349, y: 28 }, tight)?.id).toBe('a');
  });

  it('leaves the default theme as it was', () => {
    expect(withCorners(defaultShapeRegistry, createTheme().node.radii)).toBe(
      defaultShapeRegistry
    );
  });

  it('gives the same registry for the same corners', () => {
    const a = withCorners(defaultShapeRegistry, { ...ROUND.node.radii });
    const b = withCorners(a, { ...ROUND.node.radii });
    expect(b).toBe(a);
    expect(withCorners(a, createTheme().node.radii)).not.toBe(a);
  });

  it('hands the scale to a host shape and keeps its node radius first', () => {
    const base = createShapeRegistry();
    const shapes = withCorners(base, ROUND.node.radii);
    const seen: unknown[] = [];
    shapes.register({
      name: 'custom:corners-probe',
      size: { w: 40, h: 20 },
      outline: (w, h, _n, c) => {
        seen.push(c?.round);
        return `M0 0 H${w} V${h} H0 Z`;
      },
    });
    expect(base.has('custom:corners-probe')).toBe(true);
    shapes
      .get('custom:corners-probe')
      .outline(40, 20, { id: 'n', shape: 'custom:corners-probe' });
    expect(seen.at(-1)).toBe(28);
    const own = shapes
      .get('round')
      .outline(138, 56, { id: 'n', shape: 'round', style: { radius: 3 } });
    expect(own).toBe(
      defaultShapeRegistry
        .get('rect')
        .outline(138, 56, { id: 'n', style: { radius: 3 } })
    );
  });
});
