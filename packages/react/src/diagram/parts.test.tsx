// @vitest-environment happy-dom
/* A host's own shape and layout, drawn by the viewer: `drawDiagram`,
   `useDiagramScene` and `Diagram`. */

import type { LayoutEngine, ShapeDefinition } from '@drawsmith/core';
import { cleanup, render, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { COLUMN, COLUMN_PLACES, HEX, HEX_PATH, PARTS_DOC } from '../test-parts';
import { Diagram } from './diagram';
import { drawDiagram } from './draw';
import { useDiagramScene } from './use-diagram-scene';

afterEach(cleanup);

const SHAPES: readonly ShapeDefinition[] = [HEX];
const LAYOUTS: readonly LayoutEngine[] = [COLUMN];

describe("a host's shape and layout in the viewer", () => {
  it('are drawn by drawDiagram', async () => {
    const r = await drawDiagram(
      { doc: PARTS_DOC },
      { worker: false, shapes: SHAPES, layouts: LAYOUTS }
    );
    expect(r?.status).toBe('ok');
    if (r?.status !== 'ok') return;
    expect(r.geometry.nodes.map(n => [n.id, n.x, n.y])).toEqual(COLUMN_PLACES);
    expect(JSON.stringify(r.scene)).toContain(HEX_PATH);
    expect(r.warnings).toEqual([]);
  });

  it('fail drawDiagram, naming the problem, with a list it cannot use', async () => {
    const r = await drawDiagram(
      { doc: PARTS_DOC },
      { worker: false, shapes: [HEX, HEX] }
    );
    expect(r).toMatchObject({ status: 'error' });
    if (r?.status !== 'error') return;
    expect(r.message).toContain('shapes[1]: custom:hex appears twice');
  });

  it('are drawn by useDiagramScene, and another list draws again', async () => {
    const { result, rerender } = renderHook(
      (p: { layouts: typeof LAYOUTS | undefined }) =>
        useDiagramScene({
          doc: PARTS_DOC,
          worker: false,
          shapes: SHAPES,
          layouts: p.layouts,
        }),
      { initialProps: { layouts: LAYOUTS as typeof LAYOUTS | undefined } }
    );
    await waitFor(() => expect(result.current.status).toBe('ok'));
    const first = result.current;
    if (first.status !== 'ok') return;
    expect(first.geometry.nodes.map(n => [n.id, n.x, n.y])).toEqual(
      COLUMN_PLACES
    );
    rerender({ layouts: undefined });
    await waitFor(() =>
      expect(
        result.current.warnings
          .map(w => w.code)
          .includes('custom-layout-missing')
      ).toBe(true)
    );
  });

  it('are drawn by Diagram', async () => {
    const { container } = render(
      <Diagram doc={PARTS_DOC} shapes={SHAPES} layouts={LAYOUTS} />
    );
    await waitFor(() =>
      expect(
        container.querySelector('[data-drawsmith-shape="custom:hex"] path')
      ).not.toBeNull()
    );
    const hex = container.querySelector(
      '[data-drawsmith-shape="custom:hex"] path'
    );
    expect(hex?.getAttribute('d')).toBe(HEX_PATH);
    const b = container.querySelector(
      '[data-drawsmith-id="b"] [data-drawsmith-shape]'
    );
    expect(b?.getAttribute('transform')).toBe('translate(0 150)');
  });
});
