// @vitest-environment happy-dom
/* The choice about snapping a canvas is first given goes to the session it
   starts, so nothing snaps even before the first change. */

import type { DiagramDoc } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import type { EditorOptions } from '@drawsmith/dom/edit';
import { cleanup, render, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditorRoot } from '../parts';
import { Canvas, type CanvasHandle } from './canvas';

const started: EditorOptions[] = [];

vi.mock('@drawsmith/dom/edit', async original => {
  const real = await original<typeof import('@drawsmith/dom/edit')>();
  return {
    ...real,
    createEditor: (element: SVGSVGElement, options: EditorOptions) => {
      started.push(options);
      return real.createEditor(element, options);
    },
  };
});

afterEach(() => {
  cleanup();
  started.length = 0;
});

const DOC: DiagramDoc = {
  version: 1,
  nodes: [{ id: 'a', label: 'Start', x: 0, y: 0 }],
  edges: [],
};

describe('the snapping a canvas starts with', () => {
  it('is its own', async () => {
    const ref = createRef<CanvasHandle>();
    const store = createDiagramStore({ doc: DOC });
    render(<Canvas store={store} ref={ref} snapping={{ distance: 3 }} />);
    await waitFor(() =>
      expect(ref.current?.getSession()?.getStatus()).toBe('ok')
    );
    expect(started.at(-1)?.snapping).toEqual({ distance: 3 });
  });

  it("is the root's when it has none, off included", async () => {
    const ref = createRef<CanvasHandle>();
    render(
      <EditorRoot defaultDoc={DOC} snapping={false}>
        <Canvas ref={ref} />
      </EditorRoot>
    );
    await waitFor(() =>
      expect(ref.current?.getSession()?.getStatus()).toBe('ok')
    );
    expect(started.at(-1)?.snapping).toBe(false);
  });
});
