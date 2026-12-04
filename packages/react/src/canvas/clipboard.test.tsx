// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import { createDiagramStore, type DiagramStore } from '@drawsmith/core/edit';
import {
  attachClipboard,
  type ClipboardResult,
  type EditorExtension,
} from '@drawsmith/dom/edit';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { EditorRoot } from '../parts';
import { Canvas } from './canvas';

afterEach(cleanup);

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'Start', x: 0, y: 0 },
    { id: 'b', label: 'End', x: 240, y: 0 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

/** A copy event with a stand-in for `clipboardData`, which happy-dom's
 *  events do not carry, so the system clipboard is never touched. Says
 *  whether something took the copy. */
function copy(target: Element): boolean {
  const items = new Map<string, string>();
  const event = new Event('copy', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: {
      setData: (t: string, v: string) => items.set(t, v),
      getData: (t: string) => items.get(t) ?? '',
    },
  });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

/** A clipboard of the host's own, telling `told` what each copy did. */
function ownClipboard(told: string[]): EditorExtension {
  return (element, store, ctx) =>
    attachClipboard(element, store, {
      ...ctx.layoutContext(),
      toCanvas: ctx.toCanvas,
      visibleRect: ctx.visibleRect,
      onResult: r => told.push(`own ${r.operation}`),
    });
}

async function drawn(
  ui: ReactElement,
  store: DiagramStore
): Promise<SVGSVGElement> {
  const { container } = render(ui);
  await waitFor(() =>
    expect(
      container.querySelectorAll('[data-drawsmith-kind="node"]').length
    ).toBe(2)
  );
  act(() => store.select(['a']));
  return container.querySelector('svg') as SVGSVGElement;
}

describe('the clipboard switch', () => {
  it('is on by default', async () => {
    const store = createDiagramStore({ doc: DOC });
    const results: ClipboardResult[] = [];
    const svg = await drawn(
      <Canvas store={store} onClipboard={r => results.push(r)} />,
      store
    );
    let took = false;
    act(() => {
      took = copy(svg);
    });
    expect(took).toBe(true);
    expect(results.map(r => r.operation)).toEqual(['copy']);
  });

  it('turns the built-in clipboard off on a canvas, leaving a host its own', async () => {
    const store = createDiagramStore({ doc: DOC });
    const results: ClipboardResult[] = [];
    const told: string[] = [];
    const extensions = [ownClipboard(told)];
    const svg = await drawn(
      <Canvas
        store={store}
        clipboard={false}
        extensions={extensions}
        onClipboard={r => results.push(r)}
      />,
      store
    );
    act(() => {
      copy(svg);
    });
    expect(results).toEqual([]);
    expect(told).toEqual(['own copy']);
  });

  it("is given on an EditorRoot to the canvases inside, a canvas's own winning", async () => {
    const store = createDiagramStore({ doc: DOC });
    const results: ClipboardResult[] = [];
    const svg = await drawn(
      <EditorRoot store={store} clipboard={false}>
        <Canvas onClipboard={r => results.push(r)} />
      </EditorRoot>,
      store
    );
    let took = true;
    act(() => {
      took = copy(svg);
    });
    expect(took).toBe(false);
    expect(results).toEqual([]);
    cleanup();

    const again = createDiagramStore({ doc: DOC });
    const svg2 = await drawn(
      <EditorRoot store={again} clipboard={false}>
        <Canvas clipboard onClipboard={r => results.push(r)} />
      </EditorRoot>,
      again
    );
    act(() => {
      copy(svg2);
    });
    expect(results.map(r => r.operation)).toEqual(['copy']);
  });
});
