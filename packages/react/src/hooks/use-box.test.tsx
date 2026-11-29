// @vitest-environment happy-dom
import type { Rect } from '@drawsmith/core';
import { createDiagramStore, moveBy, rotate } from '@drawsmith/core/edit';
import type { EditorSession } from '@drawsmith/dom/edit';
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Canvas } from '../canvas';
import { EditorRoot } from '../parts/root';
import { doc } from './test-root';
import { useBox, useBoxes } from './use-box';
import { useEditorSession } from './use-editor';

afterEach(cleanup);

const D = doc({
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 60 },
    { id: 'b', label: 'B', x: 240, y: 0, w: 120, h: 60 },
    { id: 'c', label: 'C', x: 480, y: 0, w: 120, h: 60 },
  ],
  edges: [{ id: 'e', from: 'a', to: 'b' }],
});

const seen: {
  editor: EditorSession | null;
  box: Rect | null;
  boxes: Readonly<Record<string, Rect>>;
  renders: number;
  many: number;
} = { editor: null, box: null, boxes: {}, renders: 0, many: 0 };

function BoxView(props: { id: string }) {
  seen.box = useBox(props.id);
  seen.editor = useEditorSession();
  seen.renders++;
  return null;
}

const PAIR = ['a', 'b'];

function BoxesView() {
  seen.boxes = useBoxes(PAIR);
  seen.many++;
  return null;
}

async function setup() {
  const store = createDiagramStore({ doc: D });
  const view = render(
    <EditorRoot store={store}>
      <BoxView id='a' />
      <BoxesView />
      <Canvas />
    </EditorRoot>
  );
  await waitFor(() => expect(seen.box).not.toBeNull());
  await waitFor(() => expect(Object.keys(seen.boxes)).toHaveLength(2));
  seen.renders = 0;
  seen.many = 0;
  return { store, view };
}

describe('useBox', () => {
  it('gives the box the canvas drew, and null without one', async () => {
    await setup();
    expect(seen.box).toEqual({ x: 0, y: 0, w: 120, h: 60 });
    expect(seen.boxes).toEqual({
      a: { x: 0, y: 0, w: 120, h: 60 },
      b: { x: 240, y: 0, w: 120, h: 60 },
    });
    cleanup();
    seen.box = { x: 1, y: 1, w: 1, h: 1 };
    render(
      <EditorRoot store={createDiagramStore({ doc: D })}>
        <BoxView id='a' />
      </EditorRoot>
    );
    expect(seen.box).toBeNull();
  });

  it('does not render on hover, a tool or a selection, only when its box changes', async () => {
    const { store, view } = await setup();
    const svg = view.container.querySelector('svg') as SVGSVGElement;
    const editor = seen.editor as EditorSession;
    let told = 0;
    const off = editor.subscribe(() => told++);
    // A hover, a change of tool and a selection all tell the session's
    // listeners; none of them moves a box.
    act(() => {
      fireEvent.pointerMove(svg, { clientX: 20, clientY: 20 });
      fireEvent.pointerMove(svg, { clientX: 300, clientY: 20 });
      editor.setTool('connect');
      store.select(['b']);
    });
    off();
    expect(told).toBeGreaterThan(0);
    expect(seen.renders).toBe(0);
    expect(seen.many).toBe(0);
    // Moving another node leaves this one alone.
    act(() => {
      store.run(moveBy, { ids: ['c'], by: { x: 10, y: 0 } });
    });
    await waitFor(() =>
      expect(editor.getGeometry()?.nodes.find(n => n.id === 'c')?.x).toBe(490)
    );
    expect(seen.renders).toBe(0);
    expect(seen.many).toBe(0);
    const pair = seen.boxes;
    act(() => {
      store.run(moveBy, { ids: ['a'], by: { x: 20, y: 0 } });
    });
    await waitFor(() => expect(seen.box?.x).toBe(20));
    expect(seen.renders).toBeGreaterThan(0);
    // The boxes of the pair are a new object, with b's box kept.
    expect(seen.boxes).not.toBe(pair);
    expect(seen.boxes.b).toBe(pair.b);
    expect(seen.boxes.a?.x).toBe(20);
  });

  it('gives a turned node the box it is drawn in, and its own box to the commands', async () => {
    const { store } = await setup();
    act(() => {
      store.run(rotate, { ids: ['a'], angle: 90 });
    });
    // A quarter turn about (60, 30): 60 wide and 120 tall.
    await waitFor(() =>
      expect(seen.box).toEqual({ x: 30, y: -30, w: 60, h: 120 })
    );
    expect(seen.boxes.a).toEqual({ x: 0, y: 0, w: 120, h: 60, angle: 90 });
  });
});
