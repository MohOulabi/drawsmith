import { describe, expect, it } from 'vitest';
import type { Geometry, Sizes } from '../geometry/types';
import { layoutDoc } from '../layout/layout-doc';
import type { DiagramDoc } from '../model/types';
import { createEditRouter } from '../routing/edit-router';
import { routeDoc } from '../routing/route-doc';
import { measure } from '../svg/measure/measure';
import { renderSvg } from '../svg/render/render-svg';
import { buildScene } from '../svg/scene/build';
import { FIXTURE_CARD, FIXTURE_PLUG } from '../svg/test-shapes';
import { createTableMeasurer } from '../text';
import { DEFAULT_FACES } from '../text/faces/default';
import { registryOf } from './given';
import { type ShapeRegistry, shapeRegistry } from './registry';
import type { ShapeDefinition } from './types';

/* The drawing steps take `shapes` as a registry or as a plain list of
   definitions, and draw the same either way. */

const measurer = createTableMeasurer(DEFAULT_FACES);
const LIST: readonly ShapeDefinition[] = [FIXTURE_CARD, FIXTURE_PLUG];

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'Card', shape: 'custom:fixture-card' },
    { id: 'b', label: 'Plug', shape: 'custom:fixture-plug' },
    { id: 'c', label: 'Plain' },
  ],
  edges: [
    { id: 'e1', from: 'a', to: 'b' },
    { id: 'e2', from: 'b', to: 'c' },
  ],
};

async function drawn(
  shapes: ShapeRegistry | readonly ShapeDefinition[]
): Promise<string> {
  const measured = measure(DOC, { shapes, measurer });
  const laid = await layoutDoc(DOC, measured.sizes, {
    shapes,
    worker: false,
  });
  if (!laid.ok) throw new Error(laid.reason);
  return renderSvg(buildScene(DOC, measured, laid.geometry, { shapes }));
}

const registry = shapeRegistry(LIST);

describe('shapes given as a list or as a registry', () => {
  it('draws the same picture either way', async () => {
    const fromList = await drawn(LIST);
    expect(fromList).toContain('data-drawsmith-shape="custom:fixture-card"');
    expect(fromList).toBe(await drawn(registry));
  });

  it('makes one registry per array, the one shapeRegistry gives', () => {
    expect(registryOf(LIST)).toBe(registry);
    expect(registryOf(registry)).toBe(registry);
    expect(registryOf(undefined)).toBe(shapeRegistry());
    expect(registryOf([])).toBe(shapeRegistry());
  });

  it('refuses a list that cannot be used, naming the problem', async () => {
    const bad = [{ ...FIXTURE_CARD, name: 'card' }] as ShapeDefinition[];
    expect(() => measure(DOC, { shapes: bad, measurer })).toThrow(
      /shapes\[0\]/
    );
    const sizes = measure(DOC, { shapes: LIST, measurer }).sizes;
    const laid = await layoutDoc(DOC, sizes, { shapes: bad, worker: false });
    expect(laid.ok).toBe(false);
    expect(JSON.stringify(laid)).toContain('shapes[0]');
  });
});

/** The document measured and laid out once, for the steps after layout. */
async function laidOut(): Promise<{ sizes: Sizes; geometry: Geometry }> {
  const { sizes } = measure(DOC, { shapes: LIST, measurer });
  const laid = await layoutDoc(DOC, sizes, { shapes: LIST, worker: false });
  if (!laid.ok) throw new Error(laid.reason);
  return { sizes, geometry: laid.geometry };
}

describe('routing takes shapes either way', () => {
  it('routes the same lines from a list as from a registry', async () => {
    const { sizes, geometry } = await laidOut();
    const fromList = routeDoc(DOC, geometry, sizes, { shapes: LIST });
    expect(fromList).toHaveLength(2);
    expect(fromList).toEqual(
      routeDoc(DOC, geometry, sizes, { shapes: registry })
    );
    const editList = createEditRouter(DOC, geometry, sizes, { shapes: LIST });
    const editRegistry = createEditRouter(DOC, geometry, sizes, {
      shapes: registry,
    });
    expect(editList.paths()).toEqual(editRegistry.paths());
    expect(editList.paths()).toEqual(fromList);
  });

  it('refuses a list that cannot be used, naming the problem', async () => {
    const { sizes, geometry } = await laidOut();
    const bad = [{ ...FIXTURE_CARD, name: 'card' }] as ShapeDefinition[];
    expect(() => routeDoc(DOC, geometry, sizes, { shapes: bad })).toThrow(
      /shapes\[0\]/
    );
    expect(() =>
      createEditRouter(DOC, geometry, sizes, { shapes: bad })
    ).toThrow(/shapes\[0\]/);
  });
});
