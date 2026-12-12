// @vitest-environment happy-dom
import {
  type DiagramDoc,
  defineKind,
  type ShapeDefinition,
  shapeListProblems,
  shapeRegistry,
  withCorners,
} from '@drawsmith/core';
import { createDiagramStore, type DiagramStore } from '@drawsmith/core/edit';
import { createTheme } from '@drawsmith/core/theme';
import type { Viewport } from '@drawsmith/dom';
import type { ContextMenuRequest, EditorSession } from '@drawsmith/dom/edit';
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Canvas } from '../canvas';
import { EditorRoot } from '../parts';
import {
  type CanvasControlsValue,
  type ContextMenuValue,
  type NewNodeRequestValue,
  type PlaceValue,
  type ToolValue,
  useCanvasControls,
  useContextMenu,
  useEditorSession,
  useNewNodeRequest,
  usePlace,
  useTool,
} from './use-editor';
import { type ShapeOption, useShapes } from './use-shapes';
import { useViewport, type ViewportValue } from './use-viewport';

afterEach(cleanup);

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'Start', x: 0, y: 0 },
    { id: 'b', label: 'End', x: 240, y: 0 },
  ],
  edges: [],
};

/** What the hooks gave on the last render, for the test to read. */
const seen: {
  editor?: EditorSession | null;
  tool?: ToolValue;
  place?: PlaceValue;
  menu?: ContextMenuValue;
  ask?: NewNodeRequestValue;
  view?: ViewportValue;
  shapes?: readonly ShapeOption[];
  takeover?: CanvasControlsValue;
} = {};

function Editor_() {
  seen.editor = useEditorSession();
  return null;
}
function Tools() {
  seen.tool = useTool();
  return null;
}
function Place() {
  seen.place = usePlace();
  return null;
}
function Menu() {
  seen.menu = useContextMenu();
  return null;
}
function Ask() {
  seen.ask = useNewNodeRequest();
  return null;
}
function View() {
  seen.view = useViewport();
  return null;
}
function Shapes() {
  seen.shapes = useShapes();
  return null;
}

async function ready(container: HTMLElement, count = 1): Promise<void> {
  await waitFor(() =>
    expect(
      container.querySelectorAll('[data-drawsmith-kind="node"]').length
    ).toBe(2 * count)
  );
}

function setup(children: React.ReactNode, store?: DiagramStore) {
  const s = store ?? createDiagramStore({ doc: DOC });
  const out = render(<EditorRoot store={s}>{children}</EditorRoot>);
  return { store: s, ...out };
}

describe('useEditorSession', () => {
  it('is null until a canvas is in the page, then its session', async () => {
    const { rerender, store } = setup(<Editor_ />);
    expect(seen.editor).toBeNull();
    rerender(
      <EditorRoot store={store}>
        <Editor_ />
        <Canvas />
      </EditorRoot>
    );
    await waitFor(() => expect(seen.editor).not.toBeNull());
    expect(seen.editor?.store).toBe(store);
    rerender(
      <EditorRoot store={store}>
        <Editor_ />
      </EditorRoot>
    );
    expect(seen.editor).toBeNull();
  });

  it('is the session of the canvas that last had focus', async () => {
    const { container } = setup(
      <>
        <Editor_ />
        <Canvas className='one' />
        <Canvas className='two' />
      </>
    );
    await ready(container, 2);
    const [one, two] = [...container.querySelectorAll('svg')];
    const first = seen.editor;
    expect(first).not.toBeNull();
    act(() => two?.focus());
    expect(seen.editor).not.toBe(first);
    const second = seen.editor;
    act(() => one?.focus());
    expect(seen.editor).toBe(first);
    act(() => two?.focus());
    expect(seen.editor).toBe(second);
  });
});

describe('useTool', () => {
  it('reads and chooses the tool, and lists the tools by name', async () => {
    const { container } = setup(
      <>
        <Tools />
        <Canvas />
      </>
    );
    await ready(container);
    expect(seen.tool?.tool).toBe('select');
    expect(seen.tool?.tools.map(t => t.label)).toEqual([
      'Select',
      'Pan',
      'Text',
      'Connect',
      'Connect many',
    ]);
    // Each with the key that chooses it, the connect many tool having
    // none, and every one on in an editable flowchart.
    expect(seen.tool?.tools.map(t => t.shortcut?.keys)).toEqual([
      'V',
      'H',
      'T',
      'L',
      undefined,
    ]);
    expect(seen.tool?.tools.every(t => t.enabled)).toBe(true);
    act(() => seen.tool?.setTool('connect'));
    expect(seen.tool?.tool).toBe('connect');
  });
});

describe('usePlace', () => {
  it('arms, lets go and adds without a pointer', async () => {
    const { container, store } = setup(
      <>
        <Place />
        <Canvas />
      </>
    );
    await ready(container);
    const spec = { shape: 'ellipse', label: 'New' } as const;
    act(() => seen.place?.arm(spec));
    expect(seen.place?.placing).toBe(spec);
    act(() => seen.place?.cancel());
    expect(seen.place?.placing).toBeNull();
    let id: string | null = null;
    act(() => {
      id = seen.place?.add(spec) ?? null;
    });
    expect(id).not.toBeNull();
    expect(store.getState().selection).toEqual([id]);
  });
});

/** A resize knob of the host's own, outside the canvas. */
function Knob() {
  const editor = useCanvasControls();
  seen.takeover = editor;
  return (
    <button
      type='button'
      data-testid='knob'
      onPointerDown={e => editor.begin('resize', { handle: 'se' }, e)}
    />
  );
}

describe('useCanvasControls', () => {
  it("starts the canvas's resize from a host's element", async () => {
    const { container, getByTestId, store } = setup(
      <>
        <Editor_ />
        <Knob />
        <Canvas />
      </>
    );
    await ready(container);
    // happy-dom lays nothing out: give the canvas a size.
    const svg = container.querySelector('svg') as SVGSVGElement;
    svg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, x: 0, y: 0, width: 1000, height: 800 }) as DOMRect;
    for (const [k, v] of Object.entries({
      clientWidth: 1000,
      clientHeight: 800,
      clientLeft: 0,
      clientTop: 0,
    }))
      Object.defineProperty(svg, k, { value: v, configurable: true });
    act(() => store.select(['a']));
    const w = () => store.getState().doc.nodes.find(n => n.id === 'a')?.w;
    const before = await waitFor(() => {
      const box = seen.editor?.getGeometry()?.nodes.find(n => n.id === 'a');
      expect(box).toBeTruthy();
      return box?.w ?? 0;
    });
    const at = (x: number) => ({
      clientX: x,
      clientY: 300,
      pointerId: 1,
      button: 0,
      pointerType: 'mouse',
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      getByTestId('knob').dispatchEvent(
        new PointerEvent('pointerdown', at(500))
      );
    });
    for (const x of [510, 520, 530, 540]) {
      window.dispatchEvent(new PointerEvent('pointermove', at(x)));
      // A frame between moves, as a browser gives.
      await act(() => new Promise(done => requestAnimationFrame(done)));
    }
    window.dispatchEvent(new PointerEvent('pointerup', at(540)));
    await waitFor(() => expect(w()).toBe(before + 40));
    store.undo();
    expect(w()).toBe(undefined);
  });

  it('runs a command live as one undo step', async () => {
    const { container, store } = setup(
      <>
        <Editor_ />
        <Knob />
        <Canvas />
      </>
    );
    await ready(container);
    await waitFor(() => expect(seen.editor?.getGeometry()).toBeTruthy());
    const live = seen.takeover?.live('resize');
    expect(live).toBeTruthy();
    act(() => {
      live?.update({ id: 'a', box: { x: 0, y: 0, w: 150, h: 50 } });
      live?.update({ id: 'a', box: { x: 0, y: 0, w: 180, h: 50 } });
      live?.commit();
    });
    expect(store.getState().doc.nodes[0]).toMatchObject({ w: 180, h: 50 });
    act(() => store.undo());
    expect(store.getState().doc).toEqual(DOC);
  });
});

describe('useShapes', () => {
  it('lists the shapes a palette offers, with a picture of each', async () => {
    const { container } = setup(
      <>
        <Shapes />
        <Canvas />
      </>
    );
    await ready(container);
    const names = seen.shapes?.map(s => s.name) ?? [];
    expect(names.slice(0, 3)).toEqual(['rect', 'round', 'stadium']);
    expect(names).not.toContain('lifeline');
    const diamond = seen.shapes?.find(s => s.name === 'diamond');
    expect(diamond?.label).toBe('Diamond');
    expect(diamond?.outline(20, 10)).toMatch(/^M/);
  });

  it('gives each its palette category and whether a radius rounds it', () => {
    const box = (w: number, h: number) => `M0 0H${w}V${h}H0Z`;
    const shapes: ShapeDefinition[] = [
      { name: 'custom:plain', size: { w: 80, h: 40 }, outline: box },
      {
        name: 'custom:soft',
        size: { w: 80, h: 40 },
        outline: box,
        radius: true,
        category: 'flowchart',
      },
    ];
    const store = createDiagramStore({ doc: DOC });
    render(
      <EditorRoot store={store} shapes={shapes}>
        <Shapes />
      </EditorRoot>
    );
    const by = new Map(seen.shapes?.map(s => [s.name as string, s]));
    expect(by.get('rect')).toMatchObject({
      category: 'basic',
      hasRadius: true,
    });
    expect(by.get('diamond')).toMatchObject({
      category: 'basic',
      hasRadius: false,
    });
    expect(by.get('delay')?.category).toBe('flowchart');
    expect(by.get('custom:plain')).toMatchObject({
      category: 'custom',
      hasRadius: false,
    });
    expect(by.get('custom:soft')).toMatchObject({
      category: 'flowchart',
      hasRadius: true,
    });
    expect(
      shapeListProblems([
        {
          name: 'custom:bad',
          size: { w: 80, h: 40 },
          outline: box,
          category: 3 as unknown as string,
        },
      ])
    ).toEqual(['shapes[0]: category must be a string']);
  });

  it("offers the shapes a kind brings, after the host's", () => {
    const box = (w: number, h: number) => `M0 0H${w}V${h}H0Z`;
    const kind = defineKind({
      name: 'custom:cards',
      shapes: [{ name: 'custom:card', size: { w: 80, h: 40 }, outline: box }],
    });
    const store = createDiagramStore({ doc: DOC });
    render(
      <EditorRoot
        store={store}
        kinds={[kind]}
        shapes={[{ name: 'custom:own', size: { w: 80, h: 40 }, outline: box }]}
      >
        <Shapes />
      </EditorRoot>
    );
    const names = seen.shapes?.map(s => s.name) ?? [];
    expect(names.slice(-2)).toEqual(['custom:own', 'custom:card']);
  });

  it('gives each a preview drawn as the node it adds, in the theme', async () => {
    const theme = createTheme({ node: { radii: { rect: 6, round: 12 } } });
    const store = createDiagramStore({ doc: DOC });
    const { container } = render(
      <EditorRoot store={store} theme={theme}>
        <Shapes />
        <Editor_ />
        <Canvas />
      </EditorRoot>
    );
    await ready(container);
    const rect = seen.shapes?.find(s => s.name === 'rect');
    const outline = withCorners(shapeRegistry(), theme.node.radii)
      .get('rect')
      .outline(138, 56, { id: '', shape: 'rect' });
    expect(rect?.preview.viewBox).toBe('0 0 138 56');
    expect(rect?.preview.outline).toBe(outline);
    expect(rect?.preview.outline).not.toBe(
      shapeRegistry().get('rect').outline(138, 56, { id: '' })
    );
    // The session routes and hits on the outline the preview shows.
    expect(
      seen.editor?.shapes
        .get('rect')
        .outline(138, 56, { id: '', shape: 'rect' })
    ).toBe(outline);
    const component = seen.shapes?.find(s => s.name === 'component');
    expect(component?.preview.elements.length).toBe(3);
  });
});

describe('context menu', () => {
  it('suppresses the browser menu only while someone listens', async () => {
    const { container, rerender, store } = setup(<Canvas />);
    await ready(container);
    const svg = container.querySelector('svg') as SVGSVGElement;
    expect(fireEvent.contextMenu(svg)).toBe(true);
    rerender(
      <EditorRoot store={store}>
        <Canvas />
        <Menu />
      </EditorRoot>
    );
    expect(container.querySelector('svg')).toBe(svg);
    expect(seen.menu?.request).toBeNull();
    expect(fireEvent.contextMenu(svg)).toBe(false);
    expect(seen.menu?.request?.input).toBe('pointer');
    act(() => seen.menu?.close());
    expect(seen.menu?.request).toBeNull();
  });

  it('tells a Canvas onContextMenu', async () => {
    const heard: ContextMenuRequest[] = [];
    const { container } = setup(<Canvas onContextMenu={r => heard.push(r)} />);
    await ready(container);
    const svg = container.querySelector('svg') as SVGSVGElement;
    expect(fireEvent.contextMenu(svg)).toBe(false);
    expect(heard).toHaveLength(1);
  });
});

describe('useNewNodeRequest', () => {
  /** Draws a line from node a's right point to empty canvas. */
  async function dropLine(
    svg: SVGSVGElement,
    editor: EditorSession
  ): Promise<void> {
    const frame = () =>
      act(() => new Promise<void>(r => requestAnimationFrame(() => r())));
    const b = editor.getGeometry()?.nodes.find(n => n.id === 'a');
    if (!b) throw new Error('a is not drawn');
    const z = editor.viewport.get().zoom;
    const on = (x: number, y: number) => editor.viewport.toClient(x, y);
    const fire = (t: EventTarget, type: string, p: { x: number; y: number }) =>
      act(() => {
        t.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            clientX: p.x,
            clientY: p.y,
            pointerId: 1,
            pointerType: 'mouse',
            button: 0,
          })
        );
      });
    const mid = on(b.x + b.w / 2, b.y + b.h / 2);
    const point = on(b.x + b.w + 20 / z, b.y + b.h / 2);
    const empty = on(b.x + b.w / 2, b.y + 600);
    fire(svg, 'pointermove', mid);
    await frame();
    fire(svg, 'pointermove', point);
    await frame();
    fire(svg, 'pointerdown', point);
    fire(window, 'pointermove', { x: point.x + 40, y: point.y + 40 });
    await frame();
    fire(window, 'pointermove', empty);
    await frame();
    fire(window, 'pointerup', empty);
  }

  it('asks only while a component listens, and makes or lets go of the node', async () => {
    const store = createDiagramStore({ doc: DOC });
    const { container, rerender } = setup(
      <>
        <Editor_ />
        <Canvas />
      </>,
      store
    );
    await ready(container);
    const svg = container.querySelector('svg') as SVGSVGElement;
    svg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, x: 0, y: 0, width: 1000, height: 800 }) as DOMRect;
    for (const [k, v] of Object.entries({
      clientWidth: 1000,
      clientHeight: 800,
      clientLeft: 0,
      clientTop: 0,
    }))
      Object.defineProperty(svg, k, { value: v, configurable: true });
    const editor = seen.editor as EditorSession;
    await waitFor(() => expect(editor.getGeometry()).not.toBeNull());
    await dropLine(svg, editor);
    expect(editor.getNewNodeRequest()).toBeNull();
    rerender(
      <EditorRoot store={store}>
        <Editor_ />
        <Canvas />
        <Ask />
      </EditorRoot>
    );
    await dropLine(svg, editor);
    await waitFor(() => expect(seen.ask?.request?.from.id).toBe('a'));
    act(() => seen.ask?.cancel());
    expect(seen.ask?.request).toBeNull();
    expect(store.getState().doc.nodes).toHaveLength(2);
    await dropLine(svg, editor);
    await waitFor(() => expect(seen.ask?.request).not.toBeNull());
    let made = false;
    act(() => {
      made = seen.ask?.complete({ shape: 'diamond' }) ?? false;
    });
    expect(made).toBe(true);
    expect(seen.ask?.request).toBeNull();
    expect(store.getState().doc.nodes.at(-1)?.shape).toBe('diamond');
    expect(store.getState().doc.edges).toMatchObject([
      { from: 'a', fromPort: 'right' },
    ]);
  });
});

describe('useViewport', () => {
  it('zooms, and tells a minimap and onViewportChange of every view', async () => {
    const views: Viewport[] = [];
    const { container } = setup(
      <>
        <View />
        <Canvas onViewportChange={v => views.push(v)} />
      </>
    );
    await ready(container);
    await waitFor(() => expect(seen.view?.get()).not.toBeNull());
    const listener = vi.fn();
    const off = seen.view?.subscribe(listener);
    const before = seen.view?.zoom ?? 1;
    expect(seen.view?.canZoomIn).toBe(true);
    act(() => seen.view?.zoomTo(2));
    await waitFor(() => expect(seen.view?.zoom).toBe(2));
    expect(before).not.toBe(2);
    expect(listener).toHaveBeenCalled();
    expect(views.at(-1)?.zoom).toBe(2);
    const snap = seen.view?.get();
    expect(snap?.view.zoom).toBe(2);
    expect(snap?.bounds).not.toBeNull();
    off?.();
  });

  it('puts a canvas point in the middle of the view, and pans by pixels', async () => {
    const { container } = setup(
      <>
        <View />
        <Canvas />
      </>
    );
    await ready(container);
    await waitFor(() => expect(seen.view?.get()).not.toBeNull());
    const middle = () => {
      const r = seen.view?.get()?.visible;
      return r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : null;
    };
    act(() => seen.view?.panTo(300, -40));
    const at = middle();
    expect(at?.x).toBeCloseTo(300, 5);
    expect(at?.y).toBeCloseTo(-40, 5);
    const zoom = seen.view?.get()?.view.zoom ?? 1;
    act(() => seen.view?.panBy(50, 0));
    expect(middle()?.x).toBeCloseTo(300 - 50 / zoom, 5);
  });
});
