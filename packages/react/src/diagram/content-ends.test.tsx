// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import type { SceneItem } from '@drawsmith/core/svg';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Canvas } from '../canvas/canvas';
import {
  type ContentMemory,
  type ContentPart,
  type RenderEndLabel,
  type RenderFrameTitle,
  resolveContent,
} from './content';
import { Diagram } from './diagram';
import { drawDiagram } from './draw';

afterEach(cleanup);

const DOC: DiagramDoc = {
  version: 1,
  kind: 'er',
  groups: [{ id: 'shop', label: 'Shop' }],
  nodes: [
    { id: 'a', label: 'Customer', group: 'shop', x: 0, y: 0 },
    { id: 'b', label: 'Order', group: 'shop', x: 320, y: 0 },
  ],
  edges: [
    {
      id: 'ab',
      from: 'a',
      to: 'b',
      label: 'places',
      fromLabel: '1',
      toLabel: 'many',
    },
  ],
};

async function drawn() {
  const r = await drawDiagram({ doc: DOC }, { worker: false });
  if (r?.status !== 'ok') throw new Error('not drawn');
  return r;
}

function texts(item: SceneItem | undefined): string[] {
  return (item?.elements ?? []).flatMap(e =>
    e.type === 'text' ? [e.text] : []
  );
}

describe('content on end labels and frame titles', () => {
  it('places end labels on their boxes, told which end, and strips only their text', async () => {
    const { doc, geometry, scene } = await drawn();
    const told: string[] = [];
    const ends: RenderEndLabel = (edge, end) => {
      told.push(`${edge.id}:${end}`);
      return <b>{end}</b>;
    };
    const memory: ContentMemory = { current: null };
    const out = resolveContent(memory, {
      renderEndLabel: ends,
      doc,
      geometry,
      scene,
    });
    expect(told).toEqual(['ab:from', 'ab:to']);
    const path = geometry.edges.find(e => e.id === 'ab');
    const parts = out.placed.map(p => [p.part, p.x, p.y]);
    expect(parts).toEqual([
      ['edge-from', path?.fromLabel?.x, path?.fromLabel?.y],
      ['edge-to', path?.toLabel?.x, path?.toLabel?.y],
    ]);
    const labels = scene.items.find(i => i.part === 'edge-label');
    if (!labels || !out.swap) throw new Error('nothing to swap');
    expect(texts(labels)).toEqual(['places', '1', 'many']);
    const swapped = out.swap(labels);
    // The middle label stays; each end keeps its backing, not its text.
    expect(texts(swapped)).toEqual(['places']);
    expect(swapped.elements.filter(e => e.type === 'path')).toHaveLength(3);
  });

  it('never hands an end to a renderer of middle labels', async () => {
    const { doc, geometry, scene } = await drawn();
    const asked: string[] = [];
    const out = resolveContent(
      { current: null },
      {
        renderEdgeLabel: edge => {
          asked.push(edge.id);
          return { content: <i>mid</i>, under: 'nothing' };
        },
        doc,
        geometry,
        scene,
      }
    );
    expect(asked).toEqual(['ab']);
    const labels = scene.items.find(i => i.part === 'edge-label');
    if (!labels || !out.swap) throw new Error('nothing to swap');
    expect(texts(out.swap(labels))).toEqual(['1', 'many']);
  });

  it('places a frame title on its backing and hands over its text', async () => {
    const { doc, geometry, scene } = await drawn();
    const title: RenderFrameTitle = group => <em>{group.label}!</em>;
    const memory: ContentMemory = { current: null };
    const out = resolveContent(memory, {
      renderFrameTitle: title,
      doc,
      geometry,
      scene,
    });
    const placed = out.placed[0];
    expect(placed?.part).toBe('frame-title' satisfies ContentPart);
    const frame = geometry.groups.find(g => g.id === 'shop');
    if (!placed || !frame) throw new Error('not placed');
    // The backing sits inside the frame, near its top left corner.
    expect(placed.x).toBeGreaterThan(frame.x);
    expect(placed.y).toBeGreaterThan(frame.y);
    expect(placed.w).toBeGreaterThan(20);
    expect(placed.h).toBeGreaterThan(10);
    const item = scene.items.find(i => i.part === 'frame-title');
    if (!item || !out.swap) throw new Error('nothing to swap');
    expect(texts(item)).toEqual(['Shop']);
    expect(texts(out.swap(item))).toEqual([]);
    expect(out.swap(item).elements).toHaveLength(1);
    expect(out.labelShown('shop')).toBe(false);
    expect(out.labelShown('a')).toBe(true);
  });

  it('answers for a node it has not been given yet, from the document in force', async () => {
    const { doc, geometry, scene } = await drawn();
    const memory: ContentMemory = { current: null };
    const out = resolveContent(memory, {
      renderNode: node => (node.id === 'c' ? <b>card</b> : undefined),
      doc,
      geometry,
      scene,
    });
    // A node just added: in the session's document, not yet in the layer's.
    const now = {
      doc: { ...doc, nodes: [...doc.nodes, { id: 'c', x: 0, y: 200 }] },
      geometry: {
        ...geometry,
        nodes: [...geometry.nodes, { id: 'c', x: 0, y: 200, w: 100, h: 40 }],
      },
    };
    expect(out.labelShown('c')).toBe(true);
    expect(out.labelShown('c', now)).toBe(false);
    expect(out.labelShown('a', now)).toBe(true);
  });

  it('draws them in a live viewer', async () => {
    const view = render(
      <Diagram
        doc={DOC}
        worker={false}
        renderEndLabel={(_, end) => (
          <span data-testid={`end-${end}`}>{end}</span>
        )}
        renderFrameTitle={group => (
          <span data-testid='title'>{group.label}</span>
        )}
      />
    );
    await waitFor(() => expect(view.queryByTestId('title')).not.toBeNull());
    expect(view.getByTestId('end-from').textContent).toBe('from');
    expect(view.getByTestId('end-to').textContent).toBe('to');
    const svg = view.container.querySelector('svg.drawsmith-diagram');
    const title = svg?.querySelector('[data-drawsmith-part=frame-title]');
    expect(title?.querySelector('text')).toBeNull();
    const labels = svg?.querySelector('[data-drawsmith-part=edge-label]');
    expect(
      [...(labels?.querySelectorAll('text') ?? [])].map(t => t.textContent)
    ).toEqual(['places']);
  });

  it('draws them in the editor, where a replaced title is not edited in place', async () => {
    const view = render(
      <Canvas
        store={createDiagramStore({ doc: DOC })}
        renderEndLabel={(_, end) => <span data-testid={`end-${end}`} />}
        renderFrameTitle={() => <span data-testid='title' />}
      />
    );
    await waitFor(() => expect(view.queryByTestId('title')).not.toBeNull());
    expect(view.queryByTestId('end-from')).not.toBeNull();
    expect(view.queryByTestId('end-to')).not.toBeNull();
    expect(
      view.container.querySelector('[data-drawsmith-part=frame-title] text')
    ).toBeNull();
  });
});
