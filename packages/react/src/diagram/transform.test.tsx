// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import { renderDiagram } from '@drawsmith/core/render';
import {
  renderSvg,
  type Scene,
  type SceneElement,
  type SceneItem,
  type SceneTransform,
} from '@drawsmith/core/svg';
import { cleanup, render, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { Canvas, type CanvasHandle } from '../canvas/canvas';
import { prepareDiagram, ServerDiagram } from '../server/server';
import { defaultExportFormats } from '../ui/export';
import { DEFAULT_UI_LABELS } from '../ui/labels';
import { Diagram } from './diagram';
import type { DiagramSceneState } from './use-diagram-scene';

afterEach(cleanup);

/* One transform for every output: each teal node gets a second, thinner
   outline over its own, and each frame title an underline. Both marks go
   inside the item they belong to, decided from that item and the
   document alone. */
const OUTLINED: SceneTransform = (scene, { doc }) => {
  const teal = new Set(
    doc.nodes.filter(n => n.style?.color === 'teal').map(n => n.id)
  );
  return {
    ...scene,
    items: scene.items.map((item): SceneItem => {
      const shape = item.elements[0];
      if (
        item.part === 'node' &&
        item.id &&
        teal.has(item.id) &&
        shape?.type === 'g'
      ) {
        const outline = shape.children.find(c => c.type === 'path');
        if (outline?.type !== 'path') return item;
        const second: SceneElement = {
          ...outline,
          fill: 'none',
          strokeWidth: 0.8,
        };
        return {
          ...item,
          elements: [
            { ...shape, children: [...shape.children, second] },
            ...item.elements.slice(1),
          ],
        };
      }
      const text = item.elements.find(e => e.type === 'text');
      if (item.part === 'frame-title' && text?.type === 'text')
        return {
          ...item,
          elements: [
            ...item.elements,
            {
              type: 'line',
              x1: text.x,
              y1: text.y + 3,
              x2: text.x + 40,
              y2: text.y + 3,
              stroke: text.fill,
              strokeWidth: 1,
            },
          ],
        };
      return item;
    }),
  };
};

// Every node placed, so the editor draws it where the others do.
const DOC: DiagramDoc = {
  version: 1,
  groups: [{ id: 'g', label: 'Team' }],
  nodes: [
    {
      id: 'a',
      label: 'Teal',
      group: 'g',
      x: 0,
      y: 0,
      style: { color: 'teal' },
    },
    { id: 'b', label: 'Rose', x: 260, y: 0, style: { color: 'rose' } },
    { id: 'c', label: 'Teal too', x: 260, y: 160, style: { color: 'teal' } },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b', label: 'go' },
    { id: 'bc', from: 'b', to: 'c' },
  ],
};

/** The scene as one SVG string, the same options for each output. */
function svgOf(scene: Scene): string {
  return renderSvg(scene, { colors: 'light' });
}

function marks(svg: string): number {
  return svg.match(/stroke-width="0.8"/g)?.length ?? 0;
}

describe('one scene transform, every output', () => {
  it('gives the same picture in the viewer, the editor, on a server, in renderDiagram and in the kit export', async () => {
    const one = await renderDiagram(DOC, {
      transformScene: OUTLINED,
      colors: 'light',
    });
    if (one.status !== 'ok') throw new Error('not drawn');
    const plain = await renderDiagram(DOC, { colors: 'light' });
    if (plain.status !== 'ok') throw new Error('not drawn');
    expect(marks(one.svg)).toBe(2);
    expect(one.svg.match(/<line /g)?.length).toBe(
      (plain.svg.match(/<line /g)?.length ?? 0) + 1
    );

    // On a server.
    const prepared = await prepareDiagram(
      { doc: DOC },
      { transformScene: OUTLINED }
    );
    if (prepared.status !== 'ok') throw new Error('not prepared');
    const server = await ServerDiagram({
      doc: DOC,
      transformScene: OUTLINED,
    });
    const sent = (server.props as { prepared: typeof prepared }).prepared;
    expect(sent.status === 'ok' && svgOf(sent.scene)).toBe(
      svgOf(prepared.scene)
    );
    // The function itself is not sent to the browser.
    expect(server.props).not.toHaveProperty('transformScene');

    // In the viewer.
    let seen: DiagramSceneState | undefined;
    const viewer = render(
      <Diagram
        doc={DOC}
        worker={false}
        transformScene={OUTLINED}
        onStateChange={s => {
          seen = s;
        }}
      />
    );
    await waitFor(() => expect(seen?.status).toBe('ok'));
    if (seen?.status !== 'ok') throw new Error('not drawn');
    expect(marks(viewer.container.innerHTML)).toBe(2);

    // In the editor, and the kit's SVG export of what it shows.
    const ref = createRef<CanvasHandle>();
    const canvas = render(
      <Canvas
        store={createDiagramStore({ doc: DOC })}
        ref={ref}
        transformScene={OUTLINED}
      />
    );
    await waitFor(() =>
      expect(ref.current?.getSession()?.getStatus()).toBe('ok')
    );
    const session = ref.current?.getSession() ?? null;
    const edited = session?.getScene();
    if (!edited) throw new Error('nothing in the editor');
    expect(marks(canvas.container.innerHTML)).toBe(2);
    const svgFormat = defaultExportFormats(DEFAULT_UI_LABELS).find(
      f => f.id === 'svg'
    );
    const exported = await svgFormat?.create({
      doc: DOC,
      session,
      colorMode: 'light',
    });

    const expected = svgOf(prepared.scene);
    expect(svgOf(seen.scene)).toBe(expected);
    expect(svgOf(edited)).toBe(expected);
    expect(exported).toBe(`${expected}\n`);
    expect(
      renderSvg(seen.scene, {
        colors: 'light',
        description: seen.description.text,
      })
    ).toBe(one.svg);
  });

  it('draws again for another function, and not for the same one', async () => {
    const calls: string[] = [];
    const tagged =
      (name: string): SceneTransform =>
      scene => {
        calls.push(name);
        return scene;
      };
    const first = tagged('first');
    const second = tagged('second');
    const view = render(
      <Diagram doc={DOC} worker={false} transformScene={first} />
    );
    await waitFor(() => expect(calls).toEqual(['first']));
    view.rerender(<Diagram doc={DOC} worker={false} transformScene={first} />);
    view.rerender(
      <Diagram doc={{ ...DOC }} worker={false} transformScene={first} />
    );
    view.rerender(<Diagram doc={DOC} worker={false} transformScene={second} />);
    await waitFor(() => expect(calls).toEqual(['first', 'second']));
  });

  it('draws the editor again for another function, keeping the session', async () => {
    const ref = createRef<CanvasHandle>();
    const store = createDiagramStore({ doc: DOC });
    const view = render(<Canvas store={store} ref={ref} />);
    await waitFor(() =>
      expect(ref.current?.getSession()?.getStatus()).toBe('ok')
    );
    const session = ref.current?.getSession();
    store.select(['a']);
    view.rerender(<Canvas store={store} ref={ref} transformScene={OUTLINED} />);
    await waitFor(() => expect(marks(view.container.innerHTML)).toBe(2));
    expect(ref.current?.getSession()).toBe(session);
    expect(store.getState().selection).toEqual(['a']);
  });
});
