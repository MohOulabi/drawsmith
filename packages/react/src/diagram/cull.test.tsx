// @vitest-environment happy-dom
import {
  type DiagramDoc,
  describeDoc,
  type Geometry,
  shapeRegistry,
} from '@drawsmith/core';
import { createDiagramIndex } from '@drawsmith/core/diagram-index';
import { buildScene, measure } from '@drawsmith/core/svg';
import { createTableMeasurer } from '@drawsmith/core/text';
import { DEFAULT_FACES } from '@drawsmith/core/text/faces/default';
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CULL_ABOVE, plan, prepare } from './cull';
import { Diagram, type DiagramHandle } from './diagram';
import { inputFingerprint } from './input-key';
import type { PreparedDiagram } from './use-diagram-scene';

afterEach(cleanup);

/** Gives every element an inner size (happy-dom lays nothing out), or
 *  takes it away again. */
function sized(width: number | undefined, height = 0): void {
  for (const [key, value] of [
    ['clientWidth', width],
    ['clientHeight', height],
    ['clientLeft', 0],
    ['clientTop', 0],
  ] as const)
    if (width === undefined)
      delete (Element.prototype as unknown as Record<string, unknown>)[key];
    else
      Object.defineProperty(Element.prototype, key, {
        configurable: true,
        get: () => value,
      });
}

const MEASURER = createTableMeasurer(DEFAULT_FACES);
const SHAPES = shapeRegistry();

/** A grid of `count` nodes, `columns` wide, each joined to the next one in
 *  its row, drawn without a layout engine. */
function grid(count: number, columns = 40) {
  const doc: DiagramDoc = {
    version: 1,
    kind: 'flowchart',
    nodes: Array.from({ length: count }, (_, i) => ({
      id: `n${i}`,
      label: `Node ${i}`,
    })),
    edges: [],
  };
  const geometry: Geometry = {
    nodes: [],
    groups: [],
    edges: [],
    bounds: { x: 0, y: 0, w: 0, h: 0 },
  };
  for (let i = 0; i < count; i++) {
    const x = (i % columns) * 200;
    const y = Math.floor(i / columns) * 120;
    geometry.nodes.push({ id: `n${i}`, x, y, w: 120, h: 60 });
    if ((i + 1) % columns !== 0 && i + 1 < count) {
      doc.edges.push({ id: `e${i}`, from: `n${i}`, to: `n${i + 1}` });
      geometry.edges.push({
        id: `e${i}`,
        points: [
          { x: x + 120, y: y + 30 },
          { x: x + 200, y: y + 30 },
        ],
      });
    }
  }
  geometry.bounds = {
    x: 0,
    y: 0,
    w: columns * 200 - 80,
    h: Math.ceil(count / columns) * 120 - 60,
  };
  const measured = measure(doc, { shapes: SHAPES, measurer: MEASURER });
  const scene = buildScene(doc, measured, geometry, { shapes: SHAPES });
  const prepared: PreparedDiagram = {
    status: 'ok',
    scene,
    doc,
    geometry,
    description: describeDoc(doc),
    warnings: [],
    key: inputFingerprint(undefined, doc),
  };
  return { doc, geometry, scene, prepared };
}

describe('plan', () => {
  const { doc, geometry, scene } = grid(1200);
  const p = prepare(
    scene,
    createDiagramIndex(doc, geometry, { shapes: SHAPES })
  );

  it('matches every item but the background to a part of the index', () => {
    expect(p.always.map(i => scene.items[i]?.part)).toEqual(['background']);
  });

  it('draws the items near a small view, in a box half a view larger', () => {
    const drawn = plan(p, null, { x: 0, y: 0, w: 800, h: 600 });
    if (drawn === null || drawn === 'keep') throw new Error('nothing planned');
    expect(drawn.box).toEqual({ x: -400, y: -400, w: 1600, h: 1400 });
    const ids = [...drawn.items].map(i => scene.items[i]?.id);
    // Columns are 200 apart and rows 120: the box reaches x 1200 and y 1000.
    expect(ids).toContain('n0');
    expect(ids).toContain('n5');
    expect(ids).not.toContain('n7');
    expect(ids).toContain('n320');
    expect(ids).not.toContain('n360');
    expect(drawn.items.size).toBeLessThan(scene.items.length / 10);
  });

  it('keeps what it drew while the view stays well inside it', () => {
    const drawn = plan(p, null, { x: 0, y: 0, w: 800, h: 600 });
    if (drawn === null || drawn === 'keep') throw new Error('nothing planned');
    expect(plan(p, drawn, { x: 150, y: 100, w: 800, h: 600 })).toBe('keep');
    // Within a quarter of a view of the edge: draw a new set.
    const moved = plan(p, drawn, { x: 250, y: 0, w: 800, h: 600 });
    expect(moved).not.toBe('keep');
    // Zoomed far in: the old set is too large to keep.
    expect(plan(p, drawn, { x: 100, y: 100, w: 50, h: 40 })).not.toBe('keep');
  });

  it('draws everything once the view takes in the whole diagram', () => {
    const drawn = plan(p, null, { x: 0, y: 0, w: 800, h: 600 });
    if (drawn === null || drawn === 'keep') throw new Error('nothing planned');
    const vb = scene.viewBox;
    const whole = { x: vb.x, y: vb.y, w: vb.w, h: vb.h };
    expect(plan(p, drawn, whole)).toBeNull();
    expect(plan(p, null, whole)).toBe('keep');
  });
});

describe('Diagram on a large scene', () => {
  // happy-dom lays nothing out: give every element a size.
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      toJSON: () => ({}),
    } as DOMRect);
    sized(800, 600);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    sized(undefined);
  });

  const big = grid(1200);
  const count = (c: HTMLElement) =>
    c.querySelectorAll('svg g[data-drawsmith-kind]').length;

  it('is above the size it starts culling at', () => {
    expect(big.scene.items.length).toBeGreaterThan(CULL_ABOVE);
  });

  it('draws everything first, then only what is near the view', async () => {
    const ref = createRef<DiagramHandle>();
    const { container } = render(
      <Diagram
        ref={ref}
        doc={big.doc}
        prepared={big.prepared}
        viewportMode='full-page'
      />
    );
    // The first render is the server's picture: every item.
    expect(count(container)).toBe(big.scene.items.length);
    await act(async () => {
      ref.current?.zoomTo(1);
      await new Promise(r => setTimeout(r, 400));
    });
    await waitFor(() =>
      expect(count(container)).toBeLessThan(big.scene.items.length / 4)
    );
    // Paint order is kept: the background first, nodes after edges.
    const kinds = [
      ...container.querySelectorAll('svg g[data-drawsmith-kind]'),
    ].map(g => g.getAttribute('data-drawsmith-kind'));
    expect(kinds[0]).toBe('background');
    expect(kinds.lastIndexOf('edge')).toBeLessThan(kinds.indexOf('node'));
    await act(async () => {
      ref.current?.fit();
      await new Promise(r => setTimeout(r, 400));
    });
    await waitFor(() => expect(count(container)).toBe(big.scene.items.length));
  });

  it('draws and reveals a node that gets focus while out of view', async () => {
    const ref = createRef<DiagramHandle>();
    const { container } = render(
      <Diagram
        ref={ref}
        doc={big.doc}
        prepared={big.prepared}
        viewportMode='full-page'
      />
    );
    await act(async () => {
      ref.current?.zoomTo(1);
      await new Promise(r => setTimeout(r, 400));
    });
    await waitFor(() =>
      expect(count(container)).toBeLessThan(big.scene.items.length / 4)
    );
    // The first node in reading order stays drawn: it is the tab stop.
    expect(
      container.querySelector('[data-drawsmith-focus="n0"]')
    ).not.toBeNull();
    const far = 'n1199';
    expect(container.querySelector(`[data-drawsmith-id="${far}"]`)).toBeNull();
    let moved = false;
    act(() => {
      moved = ref.current?.focusNode(far) ?? false;
    });
    expect(moved).toBe(true);
    expect(document.activeElement?.getAttribute('data-drawsmith-focus')).toBe(
      far
    );
  });
});

describe('clicks', () => {
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      toJSON: () => ({}),
    } as DOMRect);
    sized(800, 600);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    sized(undefined);
  });

  it('lands on an edge a few pixels from where the pointer was', async () => {
    const small = grid(6, 3);
    const onEdgeClick = vi.fn();
    const ref = createRef<DiagramHandle>();
    const { container } = render(
      <Diagram
        ref={ref}
        doc={small.doc}
        prepared={small.prepared}
        viewportMode='full-page'
        onEdgeClick={onEdgeClick}
      />
    );
    await act(async () => {
      await new Promise(r => setTimeout(r, 100));
    });
    const svg = container.querySelector('svg') as SVGSVGElement;
    const v = ref.current?.getViewport();
    if (!v) throw new Error('no view');
    // 3 pixels below the middle of the first edge, on the background.
    const at = { x: 160, y: 30 };
    const background = container.querySelector(
      '[data-drawsmith-kind="background"] path'
    ) as Element;
    await waitFor(() => {
      fireEvent.click(background, {
        clientX: at.x * v.zoom + v.x,
        clientY: at.y * v.zoom + v.y + 3,
      });
      expect(onEdgeClick).toHaveBeenCalledTimes(1);
    });
    expect(onEdgeClick.mock.calls[0]?.[0]).toBe('e0');
    expect(svg).not.toBeNull();
  });
});
