// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import {
  createDiagramStore,
  relabel,
  setGrid,
  setGridSize,
} from '@drawsmith/core/edit';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { createRef, StrictMode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { useHistory } from '../hooks';
import { EditorRoot } from '../parts';
import { Canvas, type CanvasHandle } from './canvas';

afterEach(cleanup);

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'Start', x: 0, y: 0 },
    { id: 'b', label: 'End', x: 240, y: 0 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

/** A host's own control, outside the canvas. */
function Undo() {
  const { canUndo, undo } = useHistory();
  return (
    <button type='button' disabled={!canUndo} onClick={undo}>
      Undo
    </button>
  );
}

describe('Canvas', () => {
  it('says that the places it writes when it opens a document are its own', async () => {
    const changes: string[] = [];
    const ops: string[] = [];
    let saved: DiagramDoc | undefined;
    let saves = 0;
    const open: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'a', label: 'Start' },
        { id: 'b', label: 'End' },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    };
    const ref = createRef<CanvasHandle>();
    const { container } = render(
      <EditorRoot
        defaultDoc={open}
        onChange={(doc, { source }) => {
          changes.push(source);
          // The documented way to save: everything but the canvas's own
          // placing.
          if (source === 'layout') return;
          saves++;
          saved = doc;
        }}
        onOps={event => ops.push(event.source)}
      >
        <Canvas ref={ref} />
      </EditorRoot>
    );
    await waitFor(() =>
      expect(
        container.querySelectorAll('[data-drawsmith-kind="node"]').length
      ).toBe(2)
    );
    const store = ref.current?.getSession()?.store;
    await waitFor(() =>
      expect(store?.getState().doc.nodes.every(n => n.x !== undefined)).toBe(
        true
      )
    );
    // The first layout is written with its own source, and nothing is
    // saved.
    expect(ops).toEqual(['layout']);
    expect(changes).toEqual(['layout']);
    expect(saves).toBe(0);
    expect(store?.getState().canUndo).toBe(false);
    // A person's change is, and it carries the places.
    act(() => {
      store?.run(relabel, { id: 'a', label: 'Begin' });
    });
    expect(changes).toEqual(['layout', 'user']);
    expect(saves).toBe(1);
    expect(saved?.nodes.every(n => n.x !== undefined)).toBe(true);
  });

  it('draws the store, in StrictMode too, and says what is selected', async () => {
    const store = createDiagramStore({ doc: DOC });
    const ref = createRef<CanvasHandle>();
    const { container } = render(
      <StrictMode>
        <Canvas store={store} ref={ref} title='Plan' />
      </StrictMode>
    );
    await waitFor(() =>
      expect(
        container.querySelectorAll('[data-drawsmith-kind="node"]').length
      ).toBe(2)
    );
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('aria-label')).toBe('Plan');
    expect(svg?.getAttribute('tabindex')).toBe('0');
    expect(ref.current?.getSession()?.getStatus()).toBe('ok');
    act(() => store.select(['a', 'b']));
    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      '2 nodes selected'
    );
    // One outline for each selected node, still drawn beside the box of
    // handles round both.
    expect(
      container.querySelectorAll(
        '.drawsmith-overlay rect:not([data-drawsmith-handle]):not(.drawsmith-resize-box)'
      ).length
    ).toBe(2);
    expect(container.querySelectorAll('.drawsmith-resize-box').length).toBe(1);
    expect(
      container.querySelectorAll('.drawsmith-overlay [data-drawsmith-handle]')
        .length
    ).toBe(8);
  });

  it('draws a linked node with nothing to follow', async () => {
    const store = createDiagramStore({
      doc: {
        ...DOC,
        nodes: [
          { id: 'a', label: 'Start', x: 0, y: 0, link: 'https://example.com' },
          { id: 'b', label: 'End', x: 240, y: 0 },
        ],
      },
    });
    const ref = createRef<CanvasHandle>();
    const { container } = render(<Canvas store={store} ref={ref} />);
    await waitFor(() =>
      expect(
        container.querySelectorAll('[data-drawsmith-kind="node"]').length
      ).toBe(2)
    );
    const scene = ref.current?.getSession()?.getScene();
    expect(scene?.items.find(i => i.id === 'a')?.href).toBe(
      'https://example.com'
    );
    expect(container.querySelector('a')).toBeNull();
    expect(container.querySelector('[data-drawsmith-id="a"] text')).not.toBe(
      null
    );
  });

  it('takes its store from the EditorRoot it is inside', async () => {
    const ref = createRef<CanvasHandle>();
    const { container, getByText } = render(
      <EditorRoot defaultDoc={DOC}>
        <Undo />
        <Canvas ref={ref} />
      </EditorRoot>
    );
    await waitFor(() =>
      expect(
        container.querySelectorAll('[data-drawsmith-kind="node"]').length
      ).toBe(2)
    );
    const store = ref.current?.getSession()?.store;
    expect(getByText('Undo')).toHaveProperty('disabled', true);
    act(() => {
      store?.apply([{ op: 'remove', id: 'b' }], { source: 'user' });
    });
    await waitFor(() =>
      expect(
        container.querySelectorAll('[data-drawsmith-kind="node"]').length
      ).toBe(1)
    );
    // The button outside the canvas reads the same store.
    expect(getByText('Undo')).toHaveProperty('disabled', false);
    act(() => getByText('Undo').click());
    await waitFor(() =>
      expect(
        container.querySelectorAll('[data-drawsmith-kind="node"]').length
      ).toBe(2)
    );
  });

  it('says what it needs when it has no store', () => {
    expect(() => render(<Canvas />)).toThrow(/inside <EditorRoot>/);
  });

  it('lets go of its session when it leaves the page', async () => {
    const store = createDiagramStore({ doc: DOC });
    const ref = createRef<CanvasHandle>();
    const { unmount } = render(<Canvas store={store} ref={ref} />);
    await waitFor(() => expect(ref.current?.getSession()).not.toBeNull());
    const editor = ref.current?.getSession();
    unmount();
    expect(editor?.getScene()).toBeNull();
  });
});

describe('the grid', () => {
  it('is drawn behind the diagram while the document shows one, and moves with the view', async () => {
    const store = createDiagramStore({ doc: DOC });
    const ref = createRef<CanvasHandle>();
    const { container } = render(<Canvas store={store} ref={ref} />);
    await waitFor(() =>
      expect(
        container.querySelectorAll('[data-drawsmith-kind="node"]').length
      ).toBe(2)
    );
    expect(container.querySelector('.drawsmith-grid')).toBeNull();
    act(() => {
      store.run(setGrid, { grid: 'lines' });
      store.run(setGridSize, { size: 25 });
    });
    const svg = container.querySelector('svg') as SVGSVGElement;
    const grid = container.querySelector('.drawsmith-grid');
    // Before the drawing, so the drawing is over it.
    expect(svg.firstElementChild?.tagName.toLowerCase()).toBe('style');
    expect(
      grid?.nextElementSibling?.querySelector('[data-drawsmith-kind]')
    ).not.toBeNull();
    expect(svg.getAttribute('data-drawsmith-grid')).toBe('lines');
    const pattern = grid?.querySelector('pattern');
    expect(pattern?.getAttribute('width')).toBe('25');
    act(() =>
      ref.current?.getSession()?.viewport.set({ x: 10, y: 20, zoom: 2 })
    );
    await waitFor(() =>
      expect(pattern?.getAttribute('patternTransform')).toBe(
        'translate(10 20) scale(2) translate(-12.5 -12.5)'
      )
    );
    expect(grid?.querySelector('path')?.getAttribute('stroke-width')).toBe(
      '0.5'
    );
    expect(grid?.querySelector('rect')?.getAttribute('opacity')).toBe('1');
    // Cells of two pixels on screen are not drawn.
    act(() =>
      ref.current?.getSession()?.viewport.set({ x: 0, y: 0, zoom: 0.1 })
    );
    await waitFor(() =>
      expect(grid?.querySelector('rect')?.getAttribute('opacity')).toBe('0')
    );
    // The editor's own drawing: not part of the scene a host exports.
    const scene = JSON.stringify(ref.current?.getSession()?.getScene());
    expect(scene).not.toContain('pattern');
    act(() => {
      store.run(setGrid, { grid: 'none' });
    });
    expect(container.querySelector('.drawsmith-grid')).toBeNull();
    expect(svg.hasAttribute('data-drawsmith-grid')).toBe(false);
  });
});
