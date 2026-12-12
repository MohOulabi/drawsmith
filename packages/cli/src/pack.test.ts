/* `--pack <module>`: a host's shapes, layouts, rules and icons given to
   the command line as a module, for each of the four commands. */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseCommandLine } from './args';
import type { CliIo } from './files';
import { run } from './index';

const HEX_PATH = 'M10,0 H110 L120,30 L110,60 H10 L0,30 Z';

/** A pack as a module with no imports: a shape with a tinted band, a
 *  layout, a rule and one icon. */
const PARTS = `const hex = {
  name: 'custom:hex',
  size: { w: 120, h: 60 },
  standIn: 'hexagon',
  outline: (w, h) =>
    \`M10,0 H\${w - 10} L\${w},\${h / 2} L\${w - 10},\${h} H10 L0,\${h / 2} Z\`,
  parts: w => [
    { type: 'path', d: \`M10,0 H\${w - 10} V12 H10 Z\`, paint: 'solid', opacity: 0.25 },
  ],
};
const column = {
  name: 'custom:column',
  run: async d => ({
    doc: { ...d, nodes: d.nodes.map((n, i) => ({ ...n, x: 0, y: i * 150 })) },
  }),
};
const owner = {
  name: 'custom:owner',
  check: doc =>
    doc.nodes.flatMap((n, i) =>
      n.shape === 'custom:hex' && !(n.meta && n.meta.owner)
        ? [{ path: \`nodes[\${i}]\`, code: 'no-owner', message: \`\${n.id} has no owner.\` }]
        : []
    ),
};
const icons = {
  has: name => name === 'acme',
  get: name =>
    name === 'acme'
      ? { viewBox: [0, 0, 24, 24], paths: [{ d: 'M3 3h18v18H3z', paint: 'stroke' }] }
      : undefined,
};
`;

const DOC = `{
  "version": 1,
  "layout": "custom:column",
  "nodes": [
    { "id": "a", "shape": "custom:hex", "label": "A", "icon": "acme" },
    { "id": "b", "label": "B", "icon": "server" }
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

describe('--pack', () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'drawsmith-pack-'));
    writeFileSync(join(dir, 'col.json'), DOC);
    writeFileSync(
      join(dir, 'parts.mjs'),
      `${PARTS}export default { shapes: [hex], layouts: [column], rules: [owner], icons };\n`
    );
    writeFileSync(
      join(dir, 'named.mjs'),
      `${PARTS}export const pack = { shapes: [hex], layouts: [column], rules: [owner], icons };\n`
    );
    writeFileSync(
      join(dir, 'shapes.mjs'),
      `${PARTS}export default { shapes: [hex] };\n`
    );
    writeFileSync(
      join(dir, 'rest.mjs'),
      `${PARTS}export default { layouts: [column], rules: [owner], icons };\n`
    );
    writeFileSync(join(dir, 'other.mjs'), 'export const size = 3;\n');
    writeFileSync(join(dir, 'empty.mjs'), 'export default {};\n');
    writeFileSync(
      join(dir, 'list.mjs'),
      'export default { shapes: "custom:hex" };\n'
    );
    writeFileSync(
      join(dir, 'broken.mjs'),
      'export default { shapes: [{ name: "hex" }] };\n'
    );
    writeFileSync(
      join(dir, 'stand-in.mjs'),
      PARTS.replace("standIn: 'hexagon'", "standIn: 'hexgon'") +
        'export default { shapes: [hex] };\n'
    );
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('is read for each of the four commands, and may repeat', () => {
    for (const args of [
      ['render', 'a.mmd'],
      ['layout', 'a.json'],
      ['check', 'a.json'],
      ['convert', 'a.json', '--to', 'mermaid'],
    ]) {
      expect(parseCommandLine(args)).toMatchObject({ packs: [] });
      expect(
        parseCommandLine([...args, '--pack', 'one.mjs', '--pack', 'two.mjs'])
      ).toMatchObject({ packs: ['one.mjs', 'two.mjs'] });
    }
  });

  it('draws the shapes, layouts and icons of a pack with render', async () => {
    for (const module of ['parts.mjs', 'named.mjs']) {
      const io = world(dir);
      const out = join(dir, `drawn-${module}`);
      expect(
        await run(
          ['render', 'col.json', '--out', out, '--pack', module, '--json'],
          io
        )
      ).toBe(0);
      expect(io.err()).toBe('');
      // Nothing is left to say: the shape, the pack's icon and the
      // built-in `server` are all drawn.
      expect(JSON.parse(io.out()).files[0].problems).toEqual([]);
      const svg = readFileSync(join(out, 'col.svg'), 'utf8');
      expect(svg).toContain('data-drawsmith-shape="custom:hex"');
      expect(svg).toContain('opacity="0.25"');
      expect(svg).toContain('transform="translate(0 150)"');
      expect(svg.split('class="drawsmith-icon"').length - 1).toBe(2);
    }
    // Without the pack the same file is drawn as rectangles, and says so.
    const bare = world(dir);
    expect(
      await run(
        ['render', 'col.json', '--out', join(dir, 'bare'), '--json'],
        bare
      )
    ).toBe(0);
    expect(
      JSON.parse(bare.out()).files[0].problems.map(
        (p: { code: string }) => p.code
      )
    ).toEqual(['icon-not-drawn', 'shape-not-drawn', 'custom-layout-missing']);
  });

  it('combines the packs of a repeated flag, in the order given', async () => {
    const io = world(dir);
    const out = join(dir, 'two');
    expect(
      await run(
        [
          'render',
          'col.json',
          '--out',
          out,
          '--json',
          '--pack',
          'shapes.mjs',
          '--pack',
          'rest.mjs',
        ],
        io
      )
    ).toBe(0);
    expect(JSON.parse(io.out()).files[0].problems).toEqual([]);
    expect(readFileSync(join(out, 'col.svg'), 'utf8')).toBe(
      readFileSync(join(dir, 'drawn-parts.mjs', 'col.svg'), 'utf8')
    );
  });

  it('lays out with a pack, runs its rules in check and writes its stand-ins', async () => {
    const laid = world(dir);
    expect(
      await run(
        [
          'layout',
          'col.json',
          '--out',
          'laid',
          '--json',
          '--pack',
          'parts.mjs',
        ],
        laid
      )
    ).toBe(0);
    expect(JSON.parse(laid.out()).files[0].problems).toEqual([
      expect.objectContaining({ severity: 'info', code: 'not-positioned' }),
    ]);

    const checked = world(dir);
    expect(
      await run(['check', 'col.json', '--pack', 'parts.mjs'], checked)
    ).toBe(1);
    expect(checked.err()).toBe(
      'col.json:5:5: error: nodes[0]: a has no owner. (custom:owner) [no-owner]\n'
    );
    expect(await run(['check', 'col.json'], world(dir))).toBe(0);

    const written = world(dir);
    expect(
      await run(
        ['convert', 'col.json', '--to', 'mermaid', '--pack', 'parts.mjs'],
        written
      )
    ).toBe(0);
    expect(written.out()).toContain('  a{{A}}\n');
    expect(written.out()).toContain('  class a drawsmith-custom-hex\n');
    expect(written.err()).toContain('[stand-in]');
  });

  it('joins a pack to what run is given from code', async () => {
    const io = world(dir);
    const out = join(dir, 'joined');
    expect(
      await run(
        ['render', 'col.json', '--out', out, '--json', '--pack', 'rest.mjs'],
        io,
        {
          shapes: [
            {
              name: 'custom:hex',
              size: { w: 120, h: 60 },
              outline: () => HEX_PATH,
            },
          ],
        }
      )
    ).toBe(0);
    expect(JSON.parse(io.out()).files[0].problems).toEqual([]);
    expect(readFileSync(join(out, 'col.svg'), 'utf8')).toContain(HEX_PATH);
  });

  it('is a usage mistake when a module cannot be loaded or exports no pack', async () => {
    for (const module of ['other.mjs', 'empty.mjs', 'list.mjs']) {
      const io = world(dir);
      expect(await run(['render', 'col.json', '--pack', module], io)).toBe(2);
      expect(io.err()).toBe(
        `drawsmith: The module ${module} exports no pack: export an object with any of shapes, layouts, kinds, rules, commands and icons, as its default or as pack.\n`
      );
      expect(io.out()).toBe('');
    }
    for (const command of ['render', 'layout', 'check', 'convert']) {
      const io = world(dir);
      expect(
        await run(
          [
            command,
            'col.json',
            '--pack',
            'nowhere.mjs',
            ...(command === 'convert' ? ['--to', 'mermaid'] : []),
          ],
          io
        )
      ).toBe(2);
      expect(io.err()).toMatch(
        /^drawsmith: Cannot load the pack nowhere\.mjs: /
      );
    }
    const none = world(dir);
    expect(await run(['check', 'col.json', '--pack', ''], none)).toBe(2);
    expect(none.err()).toBe('drawsmith: --pack needs a module.\n');
  });

  it('is a usage mistake when the definitions cannot be used', async () => {
    const twice = world(dir);
    expect(
      await run(
        ['render', 'col.json', '--pack', 'parts.mjs', '--pack', 'shapes.mjs'],
        twice
      )
    ).toBe(2);
    expect(twice.err()).toContain(
      'shapes[1]: custom:hex appears twice (packs[1] and packs[2])'
    );
    const broken = world(dir);
    expect(
      await run(['check', 'col.json', '--pack', 'broken.mjs'], broken)
    ).toBe(2);
    expect(broken.err()).toContain('shapes[0]: the name "hex" is not custom:');
    const standIn = world(dir);
    expect(
      await run(['render', 'col.json', '--pack', 'stand-in.mjs'], standIn)
    ).toBe(2);
    expect(standIn.err()).toContain(
      'shapes[0]: standIn "hexgon" is not a built-in shape; the nearest is "hexagon"'
    );
  });
});
