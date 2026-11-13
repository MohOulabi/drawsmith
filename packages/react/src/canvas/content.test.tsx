// @vitest-environment happy-dom
import type { DiagramDoc, DiagramNode, Point } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { createRef, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RenderNode } from '../diagram/content';
import type { EditorSession } from '../editor/session';
import { Canvas, type CanvasHandle } from './canvas';

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'Orders', x: 0, y: 0, meta: { card: true } },
    { id: 'b', label: 'Payments', x: 300, y: 0, meta: { card: true } },
    { id: 'c', label: 'Plain', x: 600, y: 0 },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b', label: 'pays' },
    { id: 'bc', from: 'b', to: 'c' },
  ],
};

const isCard = (n: DiagramNode): boolean =>
  (n.meta as { card?: boolean } | undefined)?.card === true;

/** Cards that count how often each is drawn, one with a button. */
function Card(props: {
  id: string;
  selected: boolean;
  counts: Map<string, number>;
}): ReactNode {
  const { counts } = props;
  counts.set(props.id, (counts.get(props.id) ?? 0) + 1);
  return (
    <div data-card={props.id} data-selected={props.selected}>
      {props.id}
      {props.id === 'b' ? (
        <button type='button' data-drawsmith-interactive>
          Count
        </button>
      ) : null}
    </div>
  );
}

function cards() {
  const counts = new Map<string, number>();
  const renderNode: RenderNode = (n, state) =>
    isCard(n) ? (
      <Card id={n.id} selected={state.selected} counts={counts} />
    ) : undefined;
  return { counts, renderNode };
}

const SIZES = [
  ['clientWidth', 1000],
  ['clientHeight', 800],
  ['clientLeft', 0],
  ['clientTop', 0],
] as const;

beforeEach(() => {
  // happy-dom lays nothing out: give the canvas a size, so points on
  // screen map to the canvas.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: 1000,
    bottom: 800,
    width: 1000,
    height: 800,
    toJSON: () => ({}),
  } as DOMRect);
  for (const [key, value] of SIZES)
    Object.defineProperty(Element.prototype, key, {
      configurable: true,
      get: () => value,
    });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  for (const [key] of SIZES)
    delete (Element.prototype as unknown as Record<string, unknown>)[key];
});

async function open(renderNode: RenderNode, doc: DiagramDoc = DOC) {
  const store = createDiagramStore({ doc });
  const ref = createRef<CanvasHandle>();
  const view = render(
    <Canvas
      store={store}
      ref={ref}
      renderNode={renderNode}
      renderEdgeLabel={e =>
        e.label ? <span data-pill={e.id}>{e.label}</span> : undefined
      }
    />
  );
  await waitFor(() =>
    expect(view.container.querySelectorAll('[data-card]').length).toBe(2)
  );
  const editor = ref.current?.getSession() as EditorSession;
  return { ...view, store, editor };
}

function center(editor: EditorSession, id: string): Point {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return editor.viewport.toClient(b.x + b.w / 2, b.y + b.h / 2);
}

function pointer(target: EventTarget, type: string, at: Point): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: at.x,
      clientY: at.y,
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
    })
  );
}

describe('Canvas with content', () => {
  it('draws content in place of labels, with the overlay above it', async () => {
    const { container, store } = await open(cards().renderNode);
    const main = container.querySelector(
      'svg.drawsmith-diagram'
    ) as SVGSVGElement;
    const a = main.querySelector(
      '[data-drawsmith-kind="node"][data-drawsmith-id="a"]'
    );
    expect(a?.querySelector('path')).not.toBeNull();
    expect(a?.querySelector('text')).toBeNull();
    expect(
      main.querySelector(
        '[data-drawsmith-kind="node"][data-drawsmith-id="c"] text'
      )?.textContent
    ).toBe('Plain');
    expect(container.querySelector('[data-pill="ab"]')?.textContent).toBe(
      'pays'
    );
    act(() => store.select(['a']));
    // Selection outlines are drawn in a layer over the content, not in the
    // drawing beneath it.
    expect(main.querySelector('.drawsmith-overlay')).toBeNull();
    const over = container.querySelector('.drawsmith-content + svg');
    expect(over?.getAttribute('aria-hidden')).toBe('true');
    expect(over?.querySelector('.drawsmith-overlay rect')).not.toBeNull();
  });

  it('renders only the card whose state or node changed', async () => {
    const { counts, renderNode } = cards();
    const { store } = await open(renderNode);
    const before = new Map(counts);
    act(() => store.select(['a']));
    expect(counts.get('a')).toBe((before.get('a') ?? 0) + 1);
    expect(counts.get('b')).toBe(before.get('b'));
    const selected = new Map(counts);
    // Moving a node renders no card: its place changes, not its content.
    act(() => {
      store.apply([{ op: 'update', id: 'a', set: { x: 40, y: 20 } }], {
        source: 'user',
      });
    });
    await waitFor(() =>
      expect(
        (
          document.querySelector(
            '.drawsmith-content [data-drawsmith-id="a"]'
          ) as HTMLElement | null
        )?.style.translate
      ).toBe('40px 20px')
    );
    expect(counts).toEqual(selected);
    // Relabelling one renders that one.
    act(() => {
      store.apply([{ op: 'update', id: 'b', set: { label: 'Paid' } }], {
        source: 'user',
      });
    });
    await waitFor(() =>
      expect(counts.get('b')).toBe((selected.get('b') ?? 0) + 1)
    );
    expect(counts.get('a')).toBe(selected.get('a'));
  });

  it('renders no card while the view pans and zooms', async () => {
    const { counts, renderNode } = cards();
    const { editor, container } = await open(renderNode);
    const before = new Map(counts);
    const layer = container.querySelector('.drawsmith-content') as HTMLElement;
    act(() => {
      editor.viewport.panBy(40, 10);
      editor.viewport.zoomTo(2);
    });
    await waitFor(() => expect(layer.style.transform).toMatch(/scale\(2\)$/));
    expect(counts).toEqual(before);
  });

  it('selects a node pressed through its content, never one pressed on a marked element', async () => {
    const { container, store, editor } = await open(cards().renderNode);
    // A press on content that is not marked reaches the drawing beneath
    // (the layer takes no pointer), which selects the node.
    const layer = container.querySelector('.drawsmith-content') as HTMLElement;
    expect(layer.style.pointerEvents).toBe('none');
    const svg = container.querySelector(
      'svg.drawsmith-diagram'
    ) as SVGSVGElement;
    pointer(svg, 'pointerdown', center(editor, 'a'));
    pointer(window, 'pointerup', center(editor, 'a'));
    expect(store.getState().selection).toEqual(['a']);
    act(() => store.select([]));
    // A marked element takes its own events: the canvas never hears them.
    const button = container.querySelector(
      '[data-card="b"] button'
    ) as HTMLButtonElement;
    const heard = vi.fn();
    svg.addEventListener('pointerdown', heard);
    svg.addEventListener('keydown', heard);
    pointer(button, 'pointerdown', center(editor, 'b'));
    pointer(button, 'pointerup', center(editor, 'b'));
    button.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })
    );
    expect(heard).not.toHaveBeenCalled();
    expect(store.getState().selection).toEqual([]);
    expect(store.getState().doc.nodes).toHaveLength(3);
  });

  it('opens no text field over content that replaces a label', async () => {
    const { container, store, editor } = await open(cards().renderNode);
    const svg = container.querySelector(
      'svg.drawsmith-diagram'
    ) as SVGSVGElement;
    const key = (k: string) =>
      svg.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: k,
          bubbles: true,
          cancelable: true,
        })
      );
    act(() => store.select(['a']));
    act(() => {
      key('F2');
    });
    expect(editor.getOverlay().field).toBeNull();
    act(() => {
      key('q');
    });
    expect(editor.getOverlay().field).toBeNull();
    act(() => {
      svg.dispatchEvent(
        new MouseEvent('dblclick', {
          bubbles: true,
          clientX: center(editor, 'a').x,
          clientY: center(editor, 'a').y,
        })
      );
    });
    expect(editor.getOverlay().field).toBeNull();
    // The edge whose label is the host's own is not edited in place either.
    act(() => store.select(['ab']));
    act(() => {
      key('F2');
    });
    expect(editor.getOverlay().field).toBeNull();
    // A plain node still is.
    act(() => store.select(['c']));
    act(() => {
      key('F2');
    });
    expect(editor.getOverlay().field).not.toBeNull();
  });

  it('keeps the label drawn and editable for content over everything', async () => {
    const { container, store, editor } = await open(n =>
      isCard(n) ? { content: <i data-card={n.id} />, under: 'all' } : undefined
    );
    const svg = container.querySelector(
      'svg.drawsmith-diagram'
    ) as SVGSVGElement;
    expect(
      svg.querySelector(
        '[data-drawsmith-kind="node"][data-drawsmith-id="a"] text'
      )?.textContent
    ).toBe('Orders');
    act(() => store.select(['a']));
    act(() => {
      svg.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'F2', bubbles: true })
      );
    });
    expect(editor.getOverlay().field).not.toBeNull();
  });

  it('measures nodes at the size nodeSize gives', async () => {
    const store = createDiagramStore({
      doc: {
        version: 1,
        nodes: [
          { id: 'a', label: 'A', x: 0, y: 0 },
          { id: 'b', label: 'B', x: 300, y: 0 },
        ],
        edges: [],
      },
    });
    const ref = createRef<CanvasHandle>();
    render(
      <Canvas
        store={store}
        ref={ref}
        nodeSize={n => (n.id === 'a' ? { w: 210, h: 105 } : undefined)}
      />
    );
    await waitFor(() =>
      expect(ref.current?.getSession()?.getGeometry()).toBeTruthy()
    );
    const nodes = ref.current?.getSession()?.getGeometry()?.nodes ?? [];
    expect(nodes.find(n => n.id === 'a')).toMatchObject({ w: 210, h: 105 });
    expect(nodes.find(n => n.id === 'b')?.w).not.toBe(210);
  });

  it('draws exactly as before without renderers', async () => {
    const store = createDiagramStore({ doc: DOC });
    const { container } = render(<Canvas store={store} />);
    await waitFor(() =>
      expect(
        container.querySelectorAll('[data-drawsmith-kind="node"]').length
      ).toBe(3)
    );
    expect(container.querySelector('.drawsmith-content')).toBeNull();
    expect(container.querySelectorAll('svg')).toHaveLength(1);
    expect(
      container.querySelector(
        '[data-drawsmith-kind="node"][data-drawsmith-id="a"] text'
      )?.textContent
    ).toBe('Orders');
  });
  it('glides each card with its node when the diagram is tidied', async () => {
    // The glide runs only where motion is allowed and elements animate.
    vi.stubGlobal(
      'matchMedia',
      (query: string) =>
        ({
          matches: false,
          media: query,
          addEventListener() {},
          removeEventListener() {},
        }) as unknown as MediaQueryList
    );
    const started: { el: Element; frames: Keyframe[] }[] = [];
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      value(this: Element, frames: Keyframe[]) {
        started.push({ el: this, frames });
        return { cancel() {}, playState: 'running' } as unknown as Animation;
      },
    });
    try {
      const { container, editor } = await open(cards().renderNode);
      const before = editor.getGeometry()?.nodes.find(n => n.id === 'a');
      act(() => {
        editor.perform({
          type: 'command',
          name: 'autoLayout',
          args: { direction: 'TB' },
        });
      });
      await waitFor(() => expect(editor.isBusy()).toBe(false));
      await waitFor(() => expect(editor.getGlide()).not.toBeNull());
      const after = editor.getGeometry()?.nodes.find(n => n.id === 'a');
      expect(after?.x !== before?.x || after?.y !== before?.y).toBe(true);
      const glide = (id: string, selector: string): string | undefined => {
        const el = container.querySelector(
          `${selector}[data-drawsmith-id="${id}"]`
        );
        const run = started.find(s => s.el === el);
        return run ? JSON.stringify(run.frames) : undefined;
      };
      for (const id of ['a', 'b']) {
        const node = glide(id, 'svg [data-drawsmith-kind="node"]');
        expect(node).toBeDefined();
        // The card starts from where its node starts, at the same moment.
        expect(
          glide(id, '.drawsmith-content > [data-drawsmith-part="node"]')
        ).toBe(node);
      }
    } finally {
      delete (Element.prototype as unknown as Record<string, unknown>).animate;
      vi.unstubAllGlobals();
    }
  });
});
