// @vitest-environment happy-dom
/* A kind's handles in a canvas: drawn by their own overlay, pressed
   whatever a host draws for them, and gone with the overlay removed. */

import type { DiagramDoc, Point } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import type { EditorSession } from '@drawsmith/dom/edit';
import { drawOverlays } from '@drawsmith/dom/overlay/draw';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { createRef, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EDITED_TIMELINE,
  timelineDoc,
} from '../../../core/src/kinds/test-timeline';
import { Canvas, type CanvasHandle } from './canvas';

const KINDS = [EDITED_TIMELINE];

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

/** A timeline whose second event is a milestone. */
function withMilestone(): DiagramDoc {
  const doc = timelineDoc();
  return {
    ...doc,
    nodes: doc.nodes.map(n =>
      n.id === 'launch' ? { ...n, shape: 'diamond' as const } : n
    ),
  };
}

async function open(children?: ReactNode, doc: DiagramDoc = timelineDoc()) {
  const store = createDiagramStore({ doc });
  store.setLayouts({ kinds: KINDS });
  const ref = createRef<CanvasHandle>();
  const view = render(
    <Canvas store={store} ref={ref} kinds={KINDS}>
      {children}
    </Canvas>
  );
  await waitFor(() =>
    expect(
      view.container.querySelectorAll('[data-drawsmith-kind="node"]').length
    ).toBe(3)
  );
  const editor = ref.current?.getSession() as EditorSession;
  const svg = view.container.querySelector(
    'svg.drawsmith-diagram'
  ) as SVGSVGElement;
  return { ...view, store, editor, svg };
}

function handles(root: Element): Element[] {
  return [...root.querySelectorAll('[data-drawsmith-overlay="kindHandles"]')];
}

async function shown(root: Element, count: number): Promise<Element[]> {
  await waitFor(() => expect(handles(root).length).toBe(count));
  return handles(root);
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

/** Press and let go on the handle named `name`. */
function press(editor: EditorSession, svg: Element, name: string): void {
  const mark = editor.getOverlay().kindHandles.find(h => h.name === name);
  if (!mark) throw new Error(`no handle ${name}`);
  const at = editor.viewport.toClient(mark.x, mark.y);
  act(() => {
    pointer(svg, 'pointerdown', at);
    pointer(window, 'pointerup', at);
  });
}

describe('Canvas.KindHandles', () => {
  it('draws nothing for a document whose kind brings no handle', async () => {
    const { store, container } = await open();
    act(() => store.select(['launch']));
    await waitFor(() =>
      expect(
        container.querySelectorAll('[data-drawsmith-overlay="selection"]')
          .length
      ).toBe(1)
    );
    expect(handles(container)).toEqual([]);
    expect(container.querySelector('.drawsmith-kind-handles')).toBeNull();
  });

  it('draws each handle where the kind puts it, named and typed', async () => {
    const { store, container, editor } = await open();
    act(() => store.select(['today']));
    const [plus] = await shown(container, 1);
    const mark = editor.getOverlay().kindHandles[0];
    expect(plus?.getAttribute('data-drawsmith-handle')).toBe('addEvent');
    expect(plus?.getAttribute('data-drawsmith-state')).toBe('run');
    const disc = plus?.querySelector('circle');
    expect(disc?.getAttribute('cx')).toBe(String(mark?.x));
    expect(disc?.getAttribute('cy')).toBe(String(mark?.y));
    expect(plus?.classList.contains('drawsmith-kind-handle')).toBe(true);
    expect(plus?.parentElement?.getAttribute('class')).toBe(
      'drawsmith-kind-handles'
    );
  });

  it('is drawn as the overlay drawn with no framework draws it', async () => {
    const { store, container, editor } = await open(undefined, withMilestone());
    act(() => store.select(['launch']));
    const [grip] = await shown(container, 1);
    expect(grip?.getAttribute('data-drawsmith-state')).toBe('grip');
    const plain = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const stop = drawOverlays(editor, plain);
    expect(plain.querySelector('.drawsmith-kind-handles')?.outerHTML).toBe(
      container.querySelector('.drawsmith-kind-handles')?.outerHTML
    );
    stop();
  });

  it('adds an event when its plus is pressed', async () => {
    const { store, container, editor, svg } = await open();
    act(() => store.select(['today']));
    await shown(container, 1);
    press(editor, svg, 'addEvent');
    expect(store.getState().doc.nodes).toHaveLength(4);
    act(() => store.undo());
    expect(store.getState().doc).toEqual(timelineDoc());
  });

  it('is pressed the same with a host’s look in place of its own', async () => {
    const { store, container, editor, svg } = await open(
      <Canvas.KindHandles className='mine'>
        {handle =>
          handle.name === 'addEvent' ? (
            <rect data-own={handle.id} x={-8} y={-8} width={16} height={16} />
          ) : (
            handle.default
          )
        }
      </Canvas.KindHandles>
    );
    act(() => store.select(['today']));
    const [plus] = await shown(container, 1);
    expect(plus?.classList.contains('mine')).toBe(true);
    expect(plus?.getAttribute('data-drawsmith-handle')).toBe('addEvent');
    expect(plus?.querySelector('[data-own="today"]')).not.toBeNull();
    expect(plus?.querySelector('circle')).toBeNull();
    expect(plus?.getAttribute('transform')).toMatch(/^translate\(/);
    press(editor, svg, 'addEvent');
    expect(store.getState().doc.nodes).toHaveLength(4);
  });

  it('takes no press once it is removed', async () => {
    const { store, container, editor, svg } = await open(
      <Canvas.KindHandles show={false} />
    );
    act(() => store.select(['today']));
    await waitFor(() =>
      expect(
        container.querySelectorAll('[data-drawsmith-overlay="selection"]')
          .length
      ).toBe(1)
    );
    expect(handles(container)).toEqual([]);
    expect(editor.getOverlay().kindHandles).toEqual([]);
    // Where the plus would be, a press finds the empty canvas.
    const box = editor.getGeometry()?.nodes.find(n => n.id === 'today');
    if (!box) throw new Error('no box');
    const at = editor.viewport.toClient(box.x + box.w + 18, box.y + box.h / 2);
    act(() => {
      pointer(svg, 'pointerdown', at);
      pointer(window, 'pointerup', at);
    });
    expect(store.getState().doc.nodes).toHaveLength(3);
  });
});
