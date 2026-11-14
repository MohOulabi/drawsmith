/* A host's own shape, layout and rules given to `run` from code: `render`
   draws with them, `layout` lays out with them, `check` runs the rules and
   reports what they find among its problems, and lists that cannot be
   used are a usage mistake. */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LayoutEngine, Rule, ShapeDefinition } from '@drawsmith/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CliIo } from './files';
import { run } from './index';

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

/** Every hexagon needs an owner. */
const OWNER: Rule = {
  name: 'custom:owner',
  check: doc =>
    doc.nodes.flatMap((n, i) =>
      n.shape === 'custom:hex' && !n.meta?.owner
        ? [
            {
              path: `nodes[${i}]`,
              code: 'no-owner',
              message: `${n.id} has no owner.`,
            },
          ]
        : []
    ),
};

const DOC = `{
  "version": 1,
  "layout": "custom:column",
  "nodes": [
    { "id": "a", "shape": "custom:hex", "label": "A" },
    { "id": "b", "label": "B" }
  ],
  "edges": [{ "id": "ab", "from": "a", "to": "b" }]
}
`;

function world(dir: string): CliIo & { out: () => string; err: () => string } {
  let out = '';
  let err = '';
  return {
    cwd: dir,
    githubActions: false,
    windows: false,
    readStdin: async () => '',
    stdout: chunk => {
      out +=
        typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk);
    },
    stderr: text => {
      err += text;
    },
    out: () => out,
    err: () => err,
  };
}

describe("a host's definitions given to run", () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'drawsmith-parts-'));
    writeFileSync(join(dir, 'col.json'), DOC);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('are drawn by render', async () => {
    const io = world(dir);
    expect(
      await run(['render', 'col.json', '--out', 'drawn'], io, {
        shapes: [HEX],
        layouts: [COLUMN],
      })
    ).toBe(0);
    const svg = readFileSync(join(dir, 'drawn', 'col.svg'), 'utf8');
    expect(svg).toContain(HEX_PATH);
    expect(svg).toContain('transform="translate(0 150)"');
    expect(io.err()).toBe('');
  });

  it('lay out with layout, which says no places are written', async () => {
    const io = world(dir);
    expect(
      await run(['layout', 'col.json', '--out', 'laid', '--json'], io, {
        shapes: [HEX],
        layouts: [COLUMN],
      })
    ).toBe(0);
    const report = JSON.parse(io.out());
    expect(report.files[0].problems).toEqual([
      expect.objectContaining({
        severity: 'info',
        code: 'not-positioned',
      }),
    ]);
    expect(report.files[0].problems[0].message).toContain('custom:column');
  });

  it('are checked by check, with the rules found as errors in place', async () => {
    const io = world(dir);
    expect(await run(['check', 'col.json'], io, { rules: [OWNER] })).toBe(1);
    expect(io.err()).toBe(
      'col.json:5:5: error: nodes[0]: a has no owner. (custom:owner) [no-owner]\n'
    );
    // Without the rules the same file is valid.
    expect(await run(['check', 'col.json'], world(dir))).toBe(0);
  });

  it('give convert each host shape its stand-in, with what Mermaid loses', async () => {
    const io = world(dir);
    expect(
      await run(['convert', 'col.json', '--to', 'mermaid'], io, {
        shapes: [{ ...HEX, standIn: 'hexagon' }],
      })
    ).toBe(0);
    expect(io.out()).toContain('  a{{A}}\n');
    expect(io.out()).toContain('  class a drawsmith-custom-hex\n');
    expect(io.err()).toContain('[stand-in]');
    // Without the shapes, the same shape stands in as a rectangle.
    const plain = world(dir);
    expect(await run(['convert', 'col.json', '--to', 'mermaid'], plain)).toBe(
      0
    );
    expect(plain.out()).toContain('  a[A]\n');
  });

  it('are a usage mistake, named problem by problem, when a list cannot be used', async () => {
    const io = world(dir);
    expect(
      await run(['render', 'col.json'], io, {
        shapes: [HEX, HEX],
        rules: [{ ...OWNER, name: 'owner' }],
      })
    ).toBe(2);
    expect(io.err()).toContain('shapes[1]: custom:hex appears twice');
    expect(io.err()).toContain('rules[0]: the name "owner" is not custom:');
  });
});
