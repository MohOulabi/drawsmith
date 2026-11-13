/* A host's own shape and layout drawn by the Markdown plugins, and the
   cache key that tells such drawings apart. */

import type { LayoutEngine, ShapeDefinition } from '@drawsmith/core';
import rehypeStringify from 'rehype-stringify';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';
import { describe, expect, it } from 'vitest';
import type { DrawsmithMarkdownOptions } from './draw';
import { rehypeDrawsmith } from './rehype';
import { remarkDrawsmith } from './remark';

const HEX: ShapeDefinition = {
  name: 'custom:hex',
  size: { w: 120, h: 60 },
  outline: (w, h) =>
    `M10,0 H${w - 10} L${w},${h / 2} L${w - 10},${h} H10 L0,${h / 2} Z`,
};
const HEX_PATH = 'M10,0 H110 L120,30 L110,60 H10 L0,30 Z';

/** Every node in one column, 150 apart. */
const COLUMN: LayoutEngine = {
  name: 'custom:column',
  run: async d => ({
    doc: { ...d, nodes: d.nodes.map((n, i) => ({ ...n, x: 0, y: i * 150 })) },
  }),
};

const BLOCK = `\`\`\`drawsmith
{"version": 1, "layout": "custom:column",
 "nodes": [{"id": "a", "shape": "custom:hex", "label": "A"}, {"id": "b", "label": "B"}],
 "edges": [{"id": "ab", "from": "a", "to": "b"}]}
\`\`\`
`;

async function html(
  plugin: 'remark' | 'rehype',
  options: DrawsmithMarkdownOptions
): Promise<string> {
  const base = unified().use(remarkParse);
  const file = await (plugin === 'remark'
    ? base.use(remarkDrawsmith, options).use(remarkRehype)
    : base.use(remarkRehype).use(rehypeDrawsmith, options)
  )
    .use(rehypeStringify)
    .process(BLOCK);
  return String(file);
}

describe("a host's shape and layout in Markdown", () => {
  it.each(['remark', 'rehype'] as const)(
    'are drawn by the %s plugin',
    async plugin => {
      const out = await html(plugin, { shapes: [HEX], layouts: [COLUMN] });
      expect(out).toContain(HEX_PATH);
      expect(out).toContain('transform="translate(0 150)"');
    }
  );

  it('are told apart in memory, so the same block without them is drawn again', async () => {
    const withParts = await html('remark', {
      shapes: [HEX],
      layouts: [COLUMN],
    });
    const without = await html('remark', {});
    expect(without).not.toContain(HEX_PATH);
    expect(withParts).toContain(HEX_PATH);
  });

  it('join the ids by cacheKey, and only then', async () => {
    const id = (s: string) => /<svg[^>]* id="([^"]+)"/.exec(s)?.[1];
    const plain = await html('remark', { shapes: [HEX], layouts: [COLUMN] });
    const keyed = await html('remark', {
      shapes: [HEX],
      layouts: [COLUMN],
      cacheKey: 'hex-1',
    });
    expect(id(plain)).toBeDefined();
    expect(id(keyed)).not.toBe(id(plain));
  });
});
