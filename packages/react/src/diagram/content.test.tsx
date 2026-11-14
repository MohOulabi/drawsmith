// @vitest-environment happy-dom
import {
  type DiagramDoc,
  type DiagramNode,
  describeDoc,
  type Geometry,
  shapeRegistry,
} from '@drawsmith/core';
import { buildScene, measure, type SceneItem } from '@drawsmith/core/svg';
import { createTableMeasurer } from '@drawsmith/core/text';
import { DEFAULT_FACES } from '@drawsmith/core/text/faces/default';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { createRef, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type ContentInput,
  type ContentMemory,
  type RenderNode,
  resolveContent,
  stripItem,
} from './content';
import { CULL_ABOVE } from './cull';
import { Diagram, type DiagramHandle } from './diagram';
import { drawDiagram } from './draw';
import { inputFingerprint } from './input-key';
import type { PreparedDiagram } from './use-diagram-scene';

afterEach(cleanup);

const MEASURER = createTableMeasurer(DEFAULT_FACES);
const SHAPES = shapeRegistry();

/** A row of `count` nodes, each joined to the next by an edge with a
 *  label, placed by hand and drawn without a layout engine. */
function row(count: number, columns = count) {
  const doc: DiagramDoc = {
    version: 1,
    kind: 'flowchart',
    nodes: Array.from({ length: count }, (_, i) => ({
      id: `n${i}`,
      label: `Node ${i}`,
      ...(i % 2 === 0 ? { meta: { card: true } } : {}),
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
      doc.edges.push({
        id: `e${i}`,
        from: `n${i}`,
        to: `n${i + 1}`,
        label: 'to',
      });
      geometry.edges.push({
        id: `e${i}`,
        points: [
          { x: x + 120, y: y + 30 },
          { x: x + 200, y: y + 30 },
        ],
        label: { x: x + 145, y: y + 20, w: 30, h: 20 },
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

const isCard = (n: DiagramNode): boolean =>
  (n.meta as { card?: boolean } | undefined)?.card === true;

describe('resolveContent', () => {
  const { doc, geometry, scene } = row(4);
  const input = (more: Partial<ContentInput> = {}): ContentInput => ({
    doc,
    geometry,
    scene,
    ...more,
  });

  it('asks for every node and places what it gives, leaving the rest', () => {
    const asked: string[] = [];
    const renderNode: RenderNode = n => {
      asked.push(n.id);
      return isCard(n) ? `card ${n.id}` : undefined;
    };
    const out = resolveContent({ current: null }, input({ renderNode }));
    expect(asked).toEqual(['n0', 'n1', 'n2', 'n3']);
    expect(out.placed.map(p => [p.id, p.content, p.x, p.w])).toEqual([
      ['n0', 'card n0', 0, 120],
      ['n2', 'card n2', 400, 120],
    ]);
    // Only cards lose their label.
    const items = scene.items.filter(i => i.part === 'node');
    const swapped = items.map(i => out.swap?.(i) ?? i);
    expect(swapped[0]).not.toBe(items[0]);
    expect(swapped[1]).toBe(items[1]);
    expect(out.labelShown('n0')).toBe(false);
    expect(out.labelShown('n1')).toBe(true);
  });

  it('never asks for a backdrop, which keeps its shape and label', () => {
    const asked: string[] = [];
    const out = resolveContent(
      { current: null },
      input({
        renderNode: n => {
          asked.push(n.id);
          return `card ${n.id}`;
        },
        backdrops: new Set(['n1']),
      })
    );
    expect(asked).toEqual(['n0', 'n2', 'n3']);
    expect(out.placed.map(p => p.id)).toEqual(['n0', 'n2', 'n3']);
    expect(out.labelShown('n1')).toBe(true);
  });

  it('draws nothing and swaps nothing when every answer is undefined, null or false', () => {
    const answers = [undefined, null, false];
    let i = 0;
    const out = resolveContent(
      { current: null },
      input({ renderNode: () => answers[i++ % 3] })
    );
    expect(out.placed).toEqual([]);
    expect(out.swap).toBeUndefined();
  });

  it('asks again only when a node, its size or its state changes', () => {
    const memory: ContentMemory = { current: null };
    const calls: string[] = [];
    const renderNode: RenderNode = n => {
      calls.push(n.id);
      return 'x';
    };
    const first = resolveContent(memory, input({ renderNode }));
    expect(calls).toHaveLength(4);
    calls.length = 0;
    // Nothing changed: the same output, no calls.
    expect(resolveContent(memory, input({ renderNode }))).toBe(first);
    expect(calls).toEqual([]);
    // One node moved: no calls, its piece moves.
    const moved: Geometry = {
      ...geometry,
      nodes: geometry.nodes.map(b => (b.id === 'n1' ? { ...b, x: 230 } : b)),
    };
    const movedDoc: DiagramDoc = {
      ...doc,
      nodes: doc.nodes.map(n => (n.id === 'n1' ? { ...n, x: 230, y: 0 } : n)),
    };
    const after = resolveContent(
      memory,
      input({ renderNode, geometry: moved, doc: movedDoc })
    );
    expect(calls).toEqual([]);
    expect(after.placed.find(p => p.id === 'n1')?.x).toBe(230);
    expect(after.placed[0]).toBe(first.placed[0]);
    // One node selected, another hovered: those two only.
    resolveContent(
      memory,
      input({
        renderNode,
        geometry: moved,
        doc: movedDoc,
        selection: ['n2'],
        hover: 'n3',
      })
    );
    expect(calls).toEqual(['n2', 'n3']);
    calls.length = 0;
    // One node relabelled: that one only.
    const relabeled: DiagramDoc = {
      ...movedDoc,
      nodes: movedDoc.nodes.map(n =>
        n.id === 'n0' ? { ...n, label: 'New' } : n
      ),
    };
    resolveContent(
      memory,
      input({
        renderNode,
        geometry: moved,
        doc: relabeled,
        selection: ['n2'],
        hover: 'n3',
      })
    );
    expect(calls).toEqual(['n0']);
  });

  it('tells a renderer the box, the state and the theme', () => {
    const seen: unknown[] = [];
    resolveContent(
      { current: null },
      input({
        renderNode: (n, state) => {
          if (n.id === 'n1') seen.push(state);
          return undefined;
        },
        selection: ['n1'],
        colorMode: 'dark',
      })
    );
    expect(seen).toEqual([
      {
        width: 120,
        height: 60,
        selected: true,
        hovered: false,
        colorMode: 'dark',
      },
    ]);
  });

  it('asks nothing for nodes out of sight', () => {
    const asked: string[] = [];
    const out = resolveContent(
      { current: null },
      input({
        renderNode: n => {
          asked.push(n.id);
          return 'x';
        },
        only: new Set(['n1', 'n2']),
      })
    );
    expect(asked).toEqual(['n1', 'n2']);
    expect(out.placed.map(p => p.id)).toEqual(['n1', 'n2']);
  });

  it('places edge labels on the box layout gave them, before the nodes', () => {
    const out = resolveContent(
      { current: null },
      input({
        renderNode: () => 'node',
        renderEdgeLabel: e => (e.id === 'e1' ? 'pill' : undefined),
      })
    );
    expect(out.placed[0]).toMatchObject({
      id: 'e1',
      part: 'edge-label',
      x: 345,
      y: 20,
      w: 30,
      h: 20,
    });
    expect(out.labelShown('e1')).toBe(false);
    expect(out.labelShown('e0')).toBe(true);
  });

  it('keeps the label shown, and editable, for content over everything', () => {
    const out = resolveContent(
      { current: null },
      input({ renderNode: () => ({ content: 'badge', under: 'all' }) })
    );
    expect(out.placed).toHaveLength(4);
    expect(out.labelShown('n0')).toBe(true);
    const item = scene.items.find(i => i.id === 'n0') as SceneItem;
    expect(out.swap?.(item)).toBe(item);
  });

  it('answers for a node it was never asked about by asking then', () => {
    const memory: ContentMemory = { current: null };
    const renderNode = vi.fn((n: DiagramNode) => (isCard(n) ? 'x' : undefined));
    const out = resolveContent(
      memory,
      input({ renderNode, only: new Set<string>() })
    );
    expect(renderNode).not.toHaveBeenCalled();
    expect(out.labelShown('n2')).toBe(false);
    expect(out.labelShown('n3')).toBe(true);
  });
});

describe('stripItem', () => {
  const { scene } = row(2);
  const node = scene.items.find(
    i => i.part === 'node' && i.id === 'n0'
  ) as SceneItem;
  const label = scene.items.find(i => i.part === 'edge-label') as SceneItem;

  it('takes a node’s text and keeps its shape', () => {
    const out = stripItem(node, 'shape');
    expect(JSON.stringify(node)).toContain('"type":"text"');
    expect(JSON.stringify(out)).not.toContain('"type":"text"');
    expect(out.elements.length).toBeGreaterThan(0);
    expect(JSON.stringify(out.elements)).toContain('"type":"path"');
    expect(stripItem(node, 'shape')).toBe(out);
  });

  it('leaves a bare node an outline that only takes presses', () => {
    const out = stripItem(node, 'nothing');
    const json = JSON.stringify(out);
    expect(json).not.toContain('"type":"text"');
    expect(json).toContain('"fill":"transparent"');
    expect(json).not.toMatch(/"stroke":"(?!none)/);
  });

  it('takes an edge label’s text, and with nothing its backing too', () => {
    expect(label.elements.map(e => e.type)).toEqual(['path', 'text']);
    expect(stripItem(label, 'shape').elements.map(e => e.type)).toEqual([
      'path',
    ]);
    expect(stripItem(label, 'nothing').elements).toEqual([]);
  });
});

/** A card that counts how often it is drawn. */
function Card(props: { id: string; counts: Map<string, number> }): ReactNode {
  props.counts.set(props.id, (props.counts.get(props.id) ?? 0) + 1);
  return <span data-card={props.id}>{props.id}</span>;
}

function counter() {
  const counts = new Map<string, number>();
  const renderNode: RenderNode = n =>
    isCard(n) ? <Card id={n.id} counts={counts} /> : undefined;
  return { counts, renderNode };
}

describe('Diagram with content', () => {
  it('draws the content once live, in place of the label, and leaves the rest', async () => {
    const { doc, prepared } = row(4);
    const { renderNode } = counter();
    const { container } = render(
      <Diagram doc={doc} prepared={prepared} renderNode={renderNode} />
    );
    await waitFor(() =>
      expect(container.querySelectorAll('[data-card]').length).toBe(2)
    );
    const layer = container.querySelector('.drawsmith-content') as HTMLElement;
    expect(layer.style.pointerEvents).toBe('none');
    expect(layer.textContent).toContain('n0');
    const card = container.querySelector(
      'svg [data-drawsmith-kind="node"][data-drawsmith-id="n0"]'
    );
    expect(card?.querySelector('path')).not.toBeNull();
    expect(card?.querySelector('text')).toBeNull();
    const plain = container.querySelector(
      'svg [data-drawsmith-kind="node"][data-drawsmith-id="n1"]'
    );
    expect(plain?.querySelector('text')?.textContent).toBe('Node 1');
    // The node keeps its name for a screen reader; the content says
    // nothing of its own.
    expect(card?.getAttribute('aria-label')).toMatch(/^Node 0\b/);
    expect(
      container
        .querySelector('.drawsmith-content [data-drawsmith-id="n0"]')
        ?.getAttribute('aria-hidden')
    ).toBe('true');
  });

  it('draws nothing but the content for a bare node', async () => {
    const { doc, prepared } = row(2);
    const { container } = render(
      <Diagram
        doc={doc}
        prepared={prepared}
        renderNode={n =>
          n.id === 'n0' ? { content: 'bare', under: 'nothing' } : undefined
        }
      />
    );
    await waitFor(() =>
      expect(
        container.querySelector('.drawsmith-content [data-drawsmith-id="n0"]')
          ?.textContent
      ).toBe('bare')
    );
    const g = container.querySelector(
      'svg [data-drawsmith-kind="node"][data-drawsmith-id="n0"]'
    );
    const paths = [...(g?.querySelectorAll('path') ?? [])];
    expect(paths.length).toBeGreaterThan(0);
    for (const p of paths) {
      expect(['transparent', 'none']).toContain(p.getAttribute('fill'));
      expect(p.getAttribute('stroke')).toBe('none');
    }
    expect(g?.querySelector('text')).toBeNull();
  });

  it('exposes marked elements to assistive technology', async () => {
    const { doc, prepared } = row(2);
    const { container } = render(
      <Diagram
        doc={doc}
        prepared={prepared}
        renderNode={n =>
          n.id === 'n0' ? (
            <button type='button' data-drawsmith-own-input>
              Go
            </button>
          ) : undefined
        }
      />
    );
    await waitFor(() =>
      expect(
        container.querySelector('.drawsmith-content button')
      ).not.toBeNull()
    );
    expect(
      container
        .querySelector('.drawsmith-content [data-drawsmith-id="n0"]')
        ?.hasAttribute('aria-hidden')
    ).toBe(false);
    expect(
      container.querySelector('.drawsmith-content style')?.textContent
    ).toContain('[data-drawsmith-own-input]{pointer-events:auto');
  });

  it('renders no content again while the view pans and zooms', async () => {
    const { doc, prepared } = row(4);
    const { counts, renderNode } = counter();
    const ref = createRef<DiagramHandle>();
    const { container } = render(
      <Diagram
        ref={ref}
        doc={doc}
        prepared={prepared}
        renderNode={renderNode}
        mode='full-page'
      />
    );
    await waitFor(() =>
      expect(container.querySelectorAll('[data-card]').length).toBe(2)
    );
    const before = new Map(counts);
    const layer = container.querySelector('.drawsmith-content') as HTMLElement;
    const transform = layer.style.transform;
    await act(async () => {
      ref.current?.zoomTo(2);
      await new Promise(r => setTimeout(r, 400));
    });
    expect(layer.style.transform).not.toBe(transform);
    expect(layer.style.transform).toMatch(/scale\(2\)$/);
    expect(counts).toEqual(before);
  });

  it('hides content with the labels from far away, its nodes drawn plain', async () => {
    const { doc, prepared } = row(4);
    const { renderNode } = counter();
    const ref = createRef<DiagramHandle>();
    const { container } = render(
      <Diagram
        ref={ref}
        doc={doc}
        prepared={prepared}
        renderNode={renderNode}
        mode='full-page'
      />
    );
    await waitFor(() =>
      expect(container.querySelectorAll('[data-card]').length).toBe(2)
    );
    const svg = container.querySelector('svg') as SVGSVGElement;
    const n0 = () =>
      container.querySelector(
        'svg [data-drawsmith-kind="node"][data-drawsmith-id="n0"]'
      );
    expect(n0()?.querySelector('text')).toBeNull();
    // At a zoom of 0.1 the labels are under 2 px on screen.
    await act(async () => {
      ref.current?.zoomTo(0.1);
      await new Promise(r => setTimeout(r, 400));
    });
    expect(svg.getAttribute('data-drawsmith-far')).toBe('1');
    expect(container.querySelectorAll('[data-card]').length).toBe(0);
    // Its shape with its label, which the stylesheet hides with the rest.
    expect(n0()?.querySelector('text')?.textContent).toBe('Node 0');
    await act(async () => {
      ref.current?.zoomTo(1);
      await new Promise(r => setTimeout(r, 400));
    });
    expect(svg.hasAttribute('data-drawsmith-far')).toBe(false);
    expect(container.querySelectorAll('[data-card]').length).toBe(2);
    expect(n0()?.querySelector('text')).toBeNull();
  });

  it('mounts no content for nodes culled out of a large scene', async () => {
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
    for (const [key, value] of [
      ['clientWidth', 800],
      ['clientHeight', 600],
    ] as const)
      Object.defineProperty(Element.prototype, key, {
        configurable: true,
        get: () => value,
      });
    try {
      const big = row(1200, 40);
      expect(big.scene.items.length).toBeGreaterThan(CULL_ABOVE);
      const ref = createRef<DiagramHandle>();
      const { container } = render(
        <Diagram
          ref={ref}
          doc={big.doc}
          prepared={big.prepared}
          mode='full-page'
          renderNode={() => 'x'}
        />
      );
      await act(async () => {
        ref.current?.zoomTo(1);
        await new Promise(r => setTimeout(r, 400));
      });
      // Fitted, the whole diagram is in sight; zoomed in, only what is
      // near the view keeps its content.
      await waitFor(() => {
        const mounted = container.querySelectorAll(
          '.drawsmith-content [data-drawsmith-part]'
        ).length;
        expect(mounted).toBeGreaterThan(0);
        expect(mounted).toBeLessThan(1200 / 4);
      });
    } finally {
      vi.restoreAllMocks();
      for (const key of ['clientWidth', 'clientHeight'])
        delete (Element.prototype as unknown as Record<string, unknown>)[key];
    }
  });

  it('lays nodes out at the size nodeSize gives', async () => {
    const source = 'flowchart LR\n  a[A] --> b[B]';
    const plain = await drawDiagram({ source }, { worker: false });
    const sized = await drawDiagram(
      { source },
      {
        worker: false,
        nodeSize: n => (n.id === 'a' ? { w: 240, h: 130 } : undefined),
      }
    );
    if (plain?.status !== 'ok' || sized?.status !== 'ok')
      throw new Error('not drawn');
    const a = sized.geometry.nodes.find(n => n.id === 'a');
    expect([a?.w, a?.h]).toEqual([240, 130]);
    expect(sized.geometry.nodes.find(n => n.id === 'b')).toMatchObject({
      w: plain.geometry.nodes.find(n => n.id === 'b')?.w,
      h: plain.geometry.nodes.find(n => n.id === 'b')?.h,
    });
  });

  it('passes nodeSize from the component to layout', async () => {
    const states: { w: number; h: number }[] = [];
    render(
      <Diagram
        source={'flowchart LR\n  a[A] --> b[B]'}
        worker={false}
        nodeSize={n => (n.id === 'a' ? { w: 222, h: 111 } : undefined)}
        onStateChange={s => {
          if (s.status === 'ok') {
            const a = s.geometry.nodes.find(n => n.id === 'a');
            if (a) states.push({ w: a.w, h: a.h });
          }
        }}
      />
    );
    await waitFor(() => expect(states.length).toBeGreaterThan(0));
    expect(states.at(-1)).toEqual({ w: 222, h: 111 });
  });
});
