// @vitest-environment node
import type { DiagramDoc } from '@drawsmith/core';
import { renderSvg } from '@drawsmith/core/svg';
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  prepareDiagram,
  StaticDiagram,
  type StaticDiagramProps,
} from '../server/server';
import type { RenderEdgeLabel, RenderNode } from './content';
import { Diagram } from './diagram';

// No DOM here: a host's content runs only in a browser, so on a server and
// in every export a node is drawn as if no renderer were given.

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'Orders', meta: { card: true } },
    { id: 'b', label: 'Payments' },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b', label: 'pays' }],
};

const renderNode: RenderNode = () => {
  throw new Error('a renderer must not run on a server');
};
const renderEdgeLabel: RenderEdgeLabel = () => {
  throw new Error('a renderer must not run on a server');
};
const nodeSize = (n: { id: string }) =>
  n.id === 'a' ? { w: 220, h: 110 } : undefined;

describe('content on a server', () => {
  it('renders a client Diagram given renderers with the same bytes as without', async () => {
    const prepared = await prepareDiagram({ doc: DOC }, { nodeSize });
    const plain = renderToString(<Diagram doc={DOC} prepared={prepared} />);
    const given = renderToString(
      <Diagram
        doc={DOC}
        prepared={prepared}
        renderNode={renderNode}
        renderEdgeLabel={renderEdgeLabel}
        nodeSize={nodeSize}
      />
    );
    expect(given).toBe(plain);
    expect(given).toContain('>Orders</text>');
    expect(given).not.toContain('drawsmith-content');
  });

  it('draws the shape and label at the size nodeSize gives', async () => {
    const p = await prepareDiagram({ doc: DOC }, { nodeSize });
    if (p.status !== 'ok') throw new Error('not drawn');
    expect(p.geometry.nodes.find(n => n.id === 'a')).toMatchObject({
      w: 220,
      h: 110,
    });
    const without = await prepareDiagram({ doc: DOC });
    if (without.status !== 'ok') throw new Error('not drawn');
    expect(p.geometry.nodes.find(n => n.id === 'a')?.w).not.toBe(
      without.geometry.nodes.find(n => n.id === 'a')?.w
    );
  });

  it('gives the same static markup with renderers passed in', async () => {
    const given = {
      renderNode,
      renderEdgeLabel,
    } as Partial<StaticDiagramProps>;
    const p = await prepareDiagram({ doc: DOC });
    if (p.status !== 'ok') throw new Error('not drawn');
    expect(renderSvg(p.scene)).toContain('>Orders</text>');
    const plain = renderToStaticMarkup(await StaticDiagram({ doc: DOC }));
    const passed = renderToStaticMarkup(
      await StaticDiagram({ doc: DOC, ...given })
    );
    // Each static diagram scopes its description with an id of its own.
    const same = (html: string) =>
      html.replace(/drawsmith-[a-z0-9]+/g, 'drawsmith-id');
    expect(same(passed)).toBe(same(plain));
  });

  it('gives the same SVG string as before for a nodeSize that answers nothing', async () => {
    const a = await prepareDiagram({ doc: DOC });
    const b = await prepareDiagram({ doc: DOC }, { nodeSize: () => undefined });
    if (a.status !== 'ok' || b.status !== 'ok') throw new Error('not drawn');
    expect(renderSvg(b.scene, { colors: 'page' })).toBe(
      renderSvg(a.scene, { colors: 'page' })
    );
  });
});
