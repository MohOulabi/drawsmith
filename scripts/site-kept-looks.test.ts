/* The scene transform the docs give a reader to copy
   (`site/examples/kept-looks-transform.ts`), run through `renderDiagram`
   as a host's own: the node the document tags is faded in the string, and
   no other is. The example is imported as the page shows it. */

import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../packages/core/src/model/types';
import { renderDiagram } from '../packages/core/src/render/render';
import { fadeDrafts } from '../site/examples/kept-looks-transform';

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'plan', label: 'Plan', meta: { draft: true } },
    { id: 'build', label: 'Build' },
  ],
  edges: [{ id: 'pb', from: 'plan', to: 'build' }],
};

describe("the docs' scene transform", () => {
  it('fades the nodes tagged as drafts, in the SVG string', async () => {
    const drawn = await renderDiagram(DOC, { transformScene: fadeDrafts });
    if (drawn.status !== 'ok') throw new Error(drawn.status);
    expect(drawn.svg.match(/<g data-drawsmith-part="node"[^>]*>/g)).toEqual([
      '<g data-drawsmith-part="node" data-drawsmith-kind="node" data-drawsmith-id="plan" opacity="0.4">',
      '<g data-drawsmith-part="node" data-drawsmith-kind="node" data-drawsmith-id="build">',
    ]);
    const plain = await renderDiagram(DOC);
    if (plain.status !== 'ok') throw new Error(plain.status);
    expect(plain.svg).not.toContain('opacity=');
  });
});
