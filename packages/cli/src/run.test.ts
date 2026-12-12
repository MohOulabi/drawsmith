import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type DiagramDoc, shapeRegistry } from '@drawsmith/core';
import { layoutDoc } from '@drawsmith/core/layout';
import { measure } from '@drawsmith/core/svg';
import { createTableMeasurer } from '@drawsmith/core/text';
import { DEFAULT_FACES } from '@drawsmith/core/text/faces/default';
import { bundledFontDir } from '@drawsmith/export/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CliIo } from './files';
import { run } from './index';

/** A world for one run: files in `dir`, streams caught as text. */
function world(
  dir: string,
  options: { stdin?: string; githubActions?: boolean } = {}
): CliIo & { out: () => string; err: () => string } {
  let out = '';
  let err = '';
  return {
    cwd: dir,
    githubActions: options.githubActions ?? false,
    windows: false,
    readStdin: async () => options.stdin ?? '',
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

const FLOW = 'flowchart LR\n  a[Start] --> b[End]\n';
const VALID =
  '{\n  "version": 1,\n  "nodes": [{ "id": "a" }, { "id": "b" }],\n  "edges": [{ "id": "e", "from": "a", "to": "b" }]\n}\n';
const INVALID =
  '{\n  "version": 1,\n  "nodes": [{ "id": "a", "shape": "blob" }],\n  "edges": []\n}\n';

describe('run', () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'drawsmith-run-'));
    writeFileSync(join(dir, 'flow.mmd'), FLOW);
    writeFileSync(join(dir, 'pie.mmd'), 'pie\n  "a": 1\n');
    writeFileSync(join(dir, 'valid.drawsmith.json'), VALID);
    writeFileSync(join(dir, 'invalid.json'), INVALID);
    writeFileSync(join(dir, 'broken.json'), '{\n  "version": 1,\n');
    writeFileSync(join(dir, 'notes.txt'), 'hello');
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('exits with 0 when every file is valid', async () => {
    const io = world(dir);
    expect(await run(['check', 'flow.mmd', 'valid.drawsmith.json'], io)).toBe(
      0
    );
    expect(io.err()).toBe('');
    expect(io.out()).toBe('check: 2 files, 2 valid, 0 failed.\n');
  });

  it('exits with 1 and lists every problem with its place', async () => {
    const io = world(dir);
    expect(await run(['check', 'invalid.json', 'broken.json'], io)).toBe(1);
    expect(io.err()).toBe(
      'broken.json:3:1: error: This is not valid JSON: Expected a property name in double quotes, found the end of the text. [invalid-json]\n' +
        'invalid.json:3:26: error: nodes[0].shape: Expected a built-in shape or custom:<name>. [invalid-shape]\n'
    );
  });

  it('exits with 2 for a mistake in the command line, and says so in JSON', async () => {
    const io = world(dir);
    expect(await run(['check', 'flow.mmd', '--bogus', '--json'], io)).toBe(2);
    expect(io.err()).toBe(
      'drawsmith: Unknown option --bogus. See drawsmith check --help.\n'
    );
    expect(JSON.parse(io.out())).toMatchObject({
      reportVersion: 1,
      command: 'check',
      exitCode: 2,
      error: 'Unknown option --bogus. See drawsmith check --help.',
    });
  });

  it('treats a Mermaid type not drawn yet as a warning, or a failure when strict', async () => {
    const io = world(dir);
    expect(await run(['check', 'pie.mmd'], io)).toBe(0);
    expect(io.err()).toBe(
      'pie.mmd:1:1: warning: Drawsmith does not draw pie diagrams yet, so this file was skipped. [unsupported-diagram]\n'
    );
    expect(await run(['check', 'pie.mmd', '--strict', '-q'], world(dir))).toBe(
      1
    );
  });

  it('fails a file of an unknown kind, a missing file and a pattern with no match', async () => {
    const io = world(dir);
    expect(
      await run(
        ['check', 'notes.txt', 'missing.mmd', 'none/**/*.mmd', '-q'],
        io
      )
    ).toBe(1);
    expect(io.err().split('\n').filter(Boolean)).toEqual([
      'none/**/*.mmd: error: No files match this pattern. [no-match]',
      'missing.mmd: error: The file does not exist. [unreadable]',
      'notes.txt: error: Drawsmith reads Mermaid (.mmd, .mermaid), documents (.json, .drawsmith.json), files of pages (.drawsmith), draw.io files (.drawio, .drawio.xml, .xml) and PlantUML (.puml, .plantuml, .pu). This name is none of them. [unknown-kind]',
    ]);
  });

  it('adds GitHub annotations when GITHUB_ACTIONS is set', async () => {
    const io = world(dir, { githubActions: true });
    expect(await run(['check', 'invalid.json', '-q'], io)).toBe(1);
    expect(io.out()).toBe(
      '::error file=invalid.json,line=3,col=26,title=drawsmith invalid-shape::nodes[0].shape: Expected a built-in shape or custom:<name>.\n'
    );
  });

  it('prints one JSON object with --json and nothing else on standard output', async () => {
    const io = world(dir);
    expect(await run(['check', 'invalid.json', 'flow.mmd', '--json'], io)).toBe(
      1
    );
    expect(io.err()).toBe('');
    const report = JSON.parse(io.out());
    expect(report.files.map((f: { file: string }) => f.file)).toEqual([
      'flow.mmd',
      'invalid.json',
    ]);
    expect(report.files[1].problems[0]).toEqual({
      severity: 'error',
      code: 'invalid-shape',
      message: 'Expected a built-in shape or custom:<name>.',
      line: 3,
      column: 26,
      path: 'nodes[0].shape',
    });
  });

  it('renders standard input to standard output and nothing else there', async () => {
    const io = world(dir, { stdin: FLOW });
    expect(await run(['render', '-', '--colors', 'light'], io)).toBe(0);
    expect(io.out()).toMatch(/^<svg [\s\S]*<\/svg>$/);
    expect(io.err()).toBe('render: 1 file, 1 written, 0 failed.\n');
  });

  it('warns of a font no face measured', async () => {
    writeFileSync(
      join(dir, 'typed.json'),
      '{\n  "version": 1,\n  "nodes": [{ "id": "a", "label": "Typed", "style": { "font": "Courier New" } }],\n  "edges": []\n}\n'
    );
    for (const command of ['render', 'layout']) {
      const io = world(dir);
      const code = await run(
        [command, 'typed.json', '--out', join(dir, 'out'), '--json'],
        io
      );
      expect(io.err()).toBe('');
      expect(code).toBe(0);
      const problems = JSON.parse(io.out()).files[0].problems;
      expect(problems).toEqual([
        expect.objectContaining({
          severity: 'warning',
          code: 'font-not-measured',
          id: 'a',
        }),
      ]);
    }
  });

  it('draws the built-in icons and warns of an icon no set has', async () => {
    writeFileSync(
      join(dir, 'icons.json'),
      '{\n  "version": 1,\n  "nodes": [{ "id": "a", "label": "A", "icon": "server" }, { "id": "b", "label": "B", "icon": "sever" }],\n  "edges": []\n}\n'
    );
    for (const command of ['render', 'layout']) {
      const io = world(dir);
      const code = await run(
        [command, 'icons.json', '--out', join(dir, 'icons-out'), '--json'],
        io
      );
      expect(io.err()).toBe('');
      expect(code).toBe(0);
      // Nothing is said of `server`, which the built-in set draws.
      expect(JSON.parse(io.out()).files[0].problems).toEqual([
        expect.objectContaining({
          severity: 'warning',
          code: 'icon-not-drawn',
          id: 'b',
        }),
      ]);
    }
  });

  it('warns of a custom shape no definition draws', async () => {
    writeFileSync(
      join(dir, 'shapes.json'),
      '{\n  "version": 1,\n  "nodes": [{ "id": "a", "label": "A" }, { "id": "b", "label": "B", "shape": "custom:card" }],\n  "edges": []\n}\n'
    );
    for (const command of ['render', 'layout']) {
      const io = world(dir);
      const code = await run(
        [command, 'shapes.json', '--out', join(dir, 'shapes-out'), '--json'],
        io
      );
      expect(io.err()).toBe('');
      expect(code).toBe(0);
      expect(JSON.parse(io.out()).files[0].problems).toEqual([
        expect.objectContaining({
          severity: 'warning',
          code: 'shape-not-drawn',
          id: 'b',
        }),
      ]);
    }
  });

  it('draws with the icons given from code in place of the built-in ones', async () => {
    const io = world(dir);
    const code = await run(
      ['render', 'icons.json', '--out', join(dir, 'own-out'), '--json'],
      io,
      {
        icons: {
          has: name => name === 'sever',
          get: name =>
            name === 'sever'
              ? {
                  viewBox: [0, 0, 24, 24],
                  paths: [{ d: 'M1 2h3', paint: 'stroke' }],
                }
              : undefined,
        },
      }
    );
    expect(code).toBe(0);
    expect(JSON.parse(io.out()).files[0].problems).toEqual([
      expect.objectContaining({ code: 'icon-not-drawn', id: 'a' }),
    ]);
  });

  it('refuses what standard output cannot hold', async () => {
    expect(
      await run(['render', '-', '--colors', 'light,dark'], world(dir))
    ).toBe(2);
    expect(
      await run(['convert', 'flow.mmd', 'pie.mmd', '--to', 'json'], world(dir))
    ).toBe(2);
    expect(
      await run(['convert', 'flow.mmd', '--to', 'json', '--json'], world(dir))
    ).toBe(2);
  });

  it('writes PNGs through the export package, one per colour mode', async () => {
    const io = world(dir);
    expect(
      await run(
        [
          'render',
          'flow.mmd',
          '--to',
          'png',
          '--scale',
          '2',
          '--colors',
          'light,dark',
        ],
        io
      )
    ).toBe(0);
    const magic = [0x89, 0x50, 0x4e, 0x47];
    const light = readFileSync(join(dir, 'flow.light.png'));
    const dark = readFileSync(join(dir, 'flow.dark.png'));
    expect([...light.subarray(0, 4)]).toEqual(magic);
    expect([...dark.subarray(0, 4)]).toEqual(magic);
    // The two colour modes are different pictures of the same size.
    expect(light.readUInt32BE(16)).toBe(dark.readUInt32BE(16));
    expect(light.equals(dark)).toBe(false);
  });

  it('writes a PDF through the export package, on the paper asked for', async () => {
    const io = world(dir);
    expect(
      await run(['render', 'flow.mmd', '--to', 'pdf', '--paper', 'a4'], io)
    ).toBe(0);
    const pdf = readFileSync(join(dir, 'flow.pdf'));
    expect(pdf.subarray(0, 8).toString('latin1')).toBe('%PDF-1.7');
    expect(pdf.toString('latin1')).toMatch(
      /\/MediaBox \[0 0 (841\.89 595\.28|595\.28 841\.89)\]/
    );
  });

  it('draws a PNG with a font given, and stops at one it cannot use', async () => {
    const font = join(bundledFontDir(), 'InterArabicFallback-Bold.ttf');
    const io = world(dir);
    expect(
      await run(
        ['render', 'flow.mmd', '--to', 'png', '--fallback-font', font],
        io
      )
    ).toBe(0);
    expect([...readFileSync(join(dir, 'flow.png')).subarray(0, 4)]).toEqual([
      0x89, 0x50, 0x4e, 0x47,
    ]);
    writeFileSync(join(dir, 'notes.ttf'), 'not a font');
    for (const [given, said] of [
      ['nowhere.ttf', 'drawsmith: Cannot read the font nowhere.ttf.\n'],
      [
        'notes.ttf',
        'drawsmith: notes.ttf is not a TrueType, OpenType or WOFF font.\n',
      ],
    ] as const) {
      const bad = world(dir);
      expect(
        await run(
          ['render', 'flow.mmd', '--to', 'png', '--fallback-font', given],
          bad
        )
      ).toBe(2);
      expect(bad.err()).toBe(said);
      expect(bad.out()).toBe('');
    }
  });

  it('takes a font set from a module, and stops at one it cannot use', async () => {
    writeFileSync(
      join(dir, 'set.mjs'),
      'export default { families: [], keys: {}, id: "none" };\n'
    );
    writeFileSync(
      join(dir, 'named.mjs'),
      'export const fontSet = { families: [], keys: {}, id: "none" };\n'
    );
    writeFileSync(join(dir, 'other.mjs'), 'export const size = 3;\n');
    for (const module of ['set.mjs', 'named.mjs']) {
      const io = world(dir, { stdin: FLOW });
      expect(
        await run(
          ['render', '-', '--colors', 'light', '--font-set', module],
          io
        )
      ).toBe(0);
      expect(io.out()).toContain('<svg');
    }
    const io = world(dir);
    expect(await run(['layout', 'flow.mmd', '--font-set', 'set.mjs'], io)).toBe(
      0
    );
    const none = world(dir);
    expect(
      await run(['render', 'flow.mmd', '--font-set', 'other.mjs'], none)
    ).toBe(2);
    expect(none.err()).toBe(
      'drawsmith: The module other.mjs exports no font set: export one made with createFontSet from @drawsmith/core/font-set, as its default or as fontSet.\n'
    );
    const missing = world(dir);
    expect(
      await run(['render', 'flow.mmd', '--font-set', 'nowhere.mjs'], missing)
    ).toBe(2);
    expect(missing.err()).toMatch(
      /^drawsmith: Cannot load the font set nowhere\.mjs: /
    );
  });

  it('draws mono labels in the monospace set given as a module', async () => {
    writeFileSync(
      join(dir, 'mono.mjs'),
      "export { MONO_FONT_SET as default } from '@drawsmith/core/font-set/mono';\n"
    );
    writeFileSync(
      join(dir, 'mono.drawsmith.json'),
      JSON.stringify({
        version: 1,
        nodes: [
          {
            id: 'a',
            label: 'total = 42',
            style: { font: 'mono' },
          },
          { id: 'b', label: 'مجموع', style: { font: 'mono', fontWeight: 700 } },
        ],
        edges: [],
      })
    );
    for (const to of ['png', 'pdf']) {
      const io = world(dir);
      expect(
        await run(
          [
            'render',
            'mono.drawsmith.json',
            '--to',
            to,
            '--font-set',
            'mono.mjs',
          ],
          io
        ),
        io.err()
      ).toBe(0);
      expect(io.err()).toBe('');
    }
    const pdf = readFileSync(join(dir, 'mono.pdf')).toString('latin1');
    expect(pdf).toMatch(/\/BaseFont \/[A-Z]{6}\+CascadiaMono-Medium/);
    expect(pdf).toMatch(/\/BaseFont \/[A-Z]{6}\+CascadiaMono-Bold/);
  });

  it('draws in a theme given as a file, and stops at one it cannot use', async () => {
    writeFileSync(
      join(dir, 'big.theme.json'),
      '{ "node": { "fontSize": 29, "strokeWidth": 3.25 } }'
    );
    const io = world(dir);
    expect(
      await run(
        [
          'render',
          'flow.mmd',
          '--colors',
          'light',
          '--out',
          'themed',
          '--theme',
          'big.theme.json',
        ],
        io
      )
    ).toBe(0);
    const themed = readFileSync(join(dir, 'themed', 'flow.svg'), 'utf8');
    expect(themed).toContain('font-size="29"');
    expect(themed).toContain('stroke-width="3.25"');
    writeFileSync(join(dir, 'list.theme.json'), '[1, 2]');
    writeFileSync(join(dir, 'broken.theme.json'), '{ "node": ');
    for (const [given, said] of [
      ['nowhere.json', 'drawsmith: Cannot read the theme nowhere.json.\n'],
      [
        'broken.theme.json',
        'drawsmith: The theme broken.theme.json is not valid JSON.\n',
      ],
      [
        'list.theme.json',
        'drawsmith: The theme list.theme.json must hold a JSON object of theme overrides, such as {"node": {"fontSize": 16}}.\n',
      ],
    ] as const) {
      const bad = world(dir);
      expect(await run(['render', 'flow.mmd', '--theme', given], bad)).toBe(2);
      expect(bad.err()).toBe(said);
      expect(bad.out()).toBe('');
    }
  });

  it('draws marks given as a file or from code, and stops at marks it cannot use', async () => {
    writeFileSync(
      join(dir, 'state.theme.json'),
      '{ "marks": { "running": { "color": "indigo", "strokeWidth": 2.5 } } }'
    );
    writeFileSync(join(dir, 'state.marks.json'), '{ "a": "running" }');
    const args = [
      'render',
      'flow.mmd',
      '--colors',
      'light',
      '--theme',
      'state.theme.json',
    ];
    expect(await run([...args, '--out', 'plain'], world(dir))).toBe(0);
    expect(
      await run(
        [...args, '--out', 'state', '--marks', 'state.marks.json'],
        world(dir)
      )
    ).toBe(0);
    expect(
      await run([...args, '--out', 'coded'], world(dir), {
        marks: { a: 'running' },
      })
    ).toBe(0);
    const plain = readFileSync(join(dir, 'plain', 'flow.svg'), 'utf8');
    const state = readFileSync(join(dir, 'state', 'flow.svg'), 'utf8');
    expect(plain).not.toContain('var(--drawsmith-indigo)"');
    expect(state).toContain('stroke="var(--drawsmith-indigo)"');
    expect(state).toContain('stroke-width="2.5"');
    expect(readFileSync(join(dir, 'coded', 'flow.svg'), 'utf8')).toBe(state);
    writeFileSync(join(dir, 'list.marks.json'), '["running"]');
    writeFileSync(join(dir, 'odd.marks.json'), '{ "a": "two  spaces" }');
    for (const [given, said] of [
      ['nowhere.json', 'drawsmith: Cannot read the marks nowhere.json.\n'],
      [
        'list.marks.json',
        'drawsmith: The marks list.marks.json must be a JSON object of marks by element id, such as {"build": "running"}.\n',
      ],
      [
        'odd.marks.json',
        'drawsmith: The mark of "a" in odd.marks.json is not one to eight words of letters, digits and hyphens.\n',
      ],
    ] as const) {
      const bad = world(dir);
      expect(await run(['render', 'flow.mmd', '--marks', given], bad)).toBe(2);
      expect(bad.err()).toBe(said);
    }
  });

  it('draws with a scene transform given from code', async () => {
    const io = world(dir);
    expect(
      await run(
        ['render', 'flow.mmd', '--colors', 'light', '--out', 'marked'],
        io,
        {
          transformScene: scene => ({
            ...scene,
            items: scene.items.map(item =>
              item.part === 'node'
                ? {
                    ...item,
                    elements: [
                      ...item.elements,
                      {
                        type: 'path',
                        d: 'M0 0 h4',
                        fill: 'none',
                        stroke: '#ff0000',
                        strokeWidth: 0.7,
                      },
                    ],
                  }
                : item
            ),
          }),
        }
      )
    ).toBe(0);
    const marked = readFileSync(join(dir, 'marked', 'flow.svg'), 'utf8');
    expect(marked.match(/stroke="#ff0000"/g)?.length).toBe(2);
  });

  it('writes a document as the Mermaid type it was read from, or the one named', async () => {
    writeFileSync(
      join(dir, 'day.mmd'),
      'journey\n  section Work\n    Plan: 4\n'
    );
    const there = world(dir);
    expect(await run(['convert', 'day.mmd', '--to', 'json', '-q'], there)).toBe(
      0
    );
    expect(JSON.parse(there.out()).notation).toEqual({
      name: 'mermaid',
      type: 'journey',
    });
    writeFileSync(join(dir, 'day.drawsmith.json'), there.out());
    const back = world(dir);
    expect(
      await run(
        ['convert', 'day.drawsmith.json', '--to', 'mermaid', '-q'],
        back
      )
    ).toBe(0);
    expect(back.out()).toBe('journey\n  section Work\n    Plan: 4\n');
    // A type that is named wins over where the document came from.
    const named = world(dir);
    expect(
      await run(
        ['convert', 'day.drawsmith.json', '--to', 'mermaid', '--type', 'state'],
        named
      )
    ).toBe(0);
    expect(named.out()).toMatch(/^stateDiagram-v2\n/);
    const flow = world(dir);
    expect(
      await run(
        ['convert', 'valid.drawsmith.json', '--to', 'mermaid', '--type', 'c4'],
        flow
      )
    ).toBe(0);
    expect(flow.out()).toMatch(/^C4Context\n/);
    expect(
      await run(
        ['convert', 'day.mmd', '--to', 'json', '--type', 'journey'],
        world(dir)
      )
    ).toBe(2);
  });

  it('converts a draw.io file to a document and to Mermaid, and nothing else reads one', async () => {
    const drawio = readFileSync(
      new URL(
        '../../core/src/drawio/fixtures/connections.drawio',
        import.meta.url
      ),
      'utf8'
    );
    writeFileSync(join(dir, 'links.drawio'), drawio);
    const json = world(dir);
    expect(await run(['convert', 'links.drawio', '--to', 'json'], json)).toBe(
      0
    );
    const doc = JSON.parse(json.out()) as DiagramDoc;
    expect(doc.nodes.map(n => n.id)).toEqual(['n1', 'n2', 'n3', 'n4']);
    expect(doc.edges.find(e => e.id === 'c1')).toMatchObject({
      fromPort: 'right',
      fromAt: 0.25,
    });
    // Each warning names the file and the cell it is about.
    expect(json.err()).toContain(
      'links.drawio: warning: Cell c8: its end is not attached to a shape, which a Drawsmith line needs, so it was left out. (element "c8") [free-end]'
    );

    const mermaid = world(dir);
    expect(
      await run(['convert', 'links.drawio', '--to', 'mermaid'], mermaid)
    ).toBe(0);
    expect(mermaid.out()).toMatch(/^flowchart/);
    expect(mermaid.out()).toContain('Customer');

    const stdin = world(dir, { stdin: encodeURIComponent(drawio) });
    expect(await run(['convert', '-', '--to', 'json', '-q'], stdin)).toBe(0);
    expect(JSON.parse(stdin.out())).toEqual(doc);

    const render = world(dir);
    expect(await run(['render', 'links.drawio'], render)).toBe(1);
    expect(render.err()).toContain('[convert-first]');

    writeFileSync(join(dir, 'picture.xml'), '<svg width="1" height="1"/>');
    const other = world(dir);
    expect(await run(['convert', 'picture.xml', '--to', 'json'], other)).toBe(
      1
    );
    expect(other.err()).toBe(
      'picture.xml: error: This XML is not a draw.io diagram: its first element is <svg>. [not-drawio]\n' +
        'convert: 1 file, 0 written, 1 failed.\n'
    );
  });

  it('converts PlantUML found by its name, its @start line or --from, and nothing else reads it', async () => {
    const text =
      '@startuml\nactor Shopper\nShopper -> Shop : order\nthis line is prose\n@enduml\n';
    writeFileSync(join(dir, 'order.puml'), text);
    const json = world(dir);
    expect(await run(['convert', 'order.puml', '--to', 'json'], json)).toBe(0);
    const doc = JSON.parse(json.out()) as DiagramDoc;
    expect(doc.notation).toEqual({ name: 'plantuml', type: 'sequence' });
    expect(doc.nodes.map(n => n.id)).toEqual(['Shopper', 'Shop']);
    // Each warning names the file and the line it is about.
    expect(json.err()).toContain(
      'order.puml:4:1: warning: Line 4 is not a statement'
    );
    expect(json.err()).toContain('[invalid-line]');

    const stdin = world(dir, { stdin: `Here it is:\n${text}` });
    expect(await run(['convert', '-', '--to', 'json', '-q'], stdin)).toBe(0);
    expect(JSON.parse(stdin.out()).nodes).toEqual(doc.nodes);

    writeFileSync(join(dir, 'order.txt'), text);
    const from = world(dir);
    expect(
      await run(
        ['convert', 'order.txt', '--from', 'plantuml', '--to', 'json', '-q'],
        from
      )
    ).toBe(0);
    expect(JSON.parse(from.out()).nodes).toEqual(doc.nodes);

    const mermaid = world(dir);
    expect(
      await run(['convert', 'order.puml', '--to', 'mermaid', '-q'], mermaid)
    ).toBe(0);
    expect(mermaid.out()).toMatch(/^sequenceDiagram/);

    const render = world(dir);
    expect(await run(['render', 'order.puml'], render)).toBe(1);
    expect(render.err()).toContain('PlantUML is read by convert');
    expect(render.err()).toContain('[convert-first]');

    writeFileSync(
      join(dir, 'plan.puml'),
      '@startgantt\n[Build] lasts 3 days\n@endgantt\n'
    );
    const gantt = world(dir);
    expect(await run(['convert', 'plan.puml', '--to', 'json'], gantt)).toBe(0);
    expect(gantt.err()).toContain(
      'plan.puml: warning: Drawsmith does not read PlantUML gantt diagrams, so this file was skipped. [unsupported-diagram]'
    );

    writeFileSync(join(dir, 'empty.puml'), 'just words\n');
    const empty = world(dir);
    expect(
      await run(['convert', 'empty.puml', '--to', 'json', '-q'], empty)
    ).toBe(1);
    expect(empty.err()).toContain('[not-plantuml]');

    const bad = world(dir);
    expect(
      await run(
        ['convert', 'order.puml', '--from', 'visio', '--to', 'json'],
        bad
      )
    ).toBe(2);
  });

  it('reads a file of pages under any name with --from drawsmith', async () => {
    writeFileSync(
      join(dir, 'pages.txt'),
      JSON.stringify({
        version: 1,
        pages: [
          {
            id: 'one',
            doc: { version: 1, nodes: [{ id: 'a', label: 'A' }], edges: [] },
          },
          {
            id: 'two',
            doc: { version: 1, nodes: [{ id: 'b', label: 'B' }], edges: [] },
          },
        ],
      })
    );
    const unnamed = world(dir);
    expect(await run(['check', 'pages.txt', '-q'], unnamed)).toBe(1);
    const named = world(dir);
    expect(
      await run(['check', 'pages.txt', '--from', 'drawsmith', '-q'], named)
    ).toBe(0);
    const old = world(dir);
    expect(await run(['check', 'pages.txt', '--from', 'file', '-q'], old)).toBe(
      2
    );
  });

  it('converts Mermaid and documents to draw.io files that read back', async () => {
    writeFileSync(
      join(dir, 'shop.mmd'),
      'flowchart LR\n  cart[Cart] -->|pay| pay{Paid?}\n  pay -->|yes| ship[(Ship)]\n'
    );
    const out = join(dir, 'drawio-out');
    const files = world(dir);
    expect(
      await run(['convert', 'shop.mmd', '--to', 'drawio', '--out', out], files)
    ).toBe(0);
    const text = readFileSync(join(out, 'shop.drawio'), 'utf8');
    expect(text).toMatch(/^<mxfile /);
    const { fromDrawio } = await import('@drawsmith/core/drawio');
    const read = await fromDrawio(text);
    expect(read.status).toBe('ok');
    if (read.status !== 'ok') return;
    expect(read.doc.nodes.map(n => [n.id, n.shape ?? 'rect'])).toEqual([
      ['cart', 'rect'],
      ['pay', 'diamond'],
      ['ship', 'cylinder'],
    ]);
    // A flowchart loses nothing draw.io cannot hold.
    expect(files.err()).not.toContain('warning:');

    writeFileSync(
      join(dir, 'shop.drawsmith.json'),
      JSON.stringify({
        version: 1,
        nodes: [{ id: 'a', label: 'A', x: 0, y: 0, meta: { team: 'core' } }],
        edges: [],
      })
    );
    const json = world(dir);
    expect(
      await run(['convert', 'shop.drawsmith.json', '--to', 'drawio'], json)
    ).toBe(0);
    expect(json.out()).toContain('<mxCell id="a" value="A"');
    // What draw.io cannot hold is listed, naming the file and the element.
    expect(json.err()).toContain(
      'shop.drawsmith.json: warning: Left out, as draw.io has no place for it: host data (`meta`) (first on "a").'
    );

    writeFileSync(join(dir, 'again.drawio'), text);
    const same = world(dir);
    expect(await run(['convert', 'again.drawio', '--to', 'drawio'], same)).toBe(
      1
    );
    expect(same.err()).toContain(
      'This is a draw.io file already. convert --to drawio reads Mermaid, PlantUML and documents, and --to json or --to mermaid writes a draw.io file as another format. [same-kind]'
    );
  });

  it('draws a turned node turned, and says Mermaid cannot hold its angle', async () => {
    writeFileSync(
      join(dir, 'turned.json'),
      '{\n  "version": 1,\n  "nodes": [{ "id": "a", "label": "A" }, { "id": "b", "label": "Tilted", "angle": 30 }, { "id": "c", "label": "Bar", "shape": "bar", "angle": 90 }],\n  "edges": [{ "id": "ab", "from": "a", "to": "b" }]\n}\n'
    );
    const render = world(dir);
    expect(
      await run(['render', 'turned.json', '--colors', 'light'], render)
    ).toBe(0);
    expect(readFileSync(join(dir, 'turned.svg'), 'utf8')).toMatch(
      /<g transform="rotate\(30 [\d.]+ [\d.]+\)">/
    );
    // A bar is drawn upright, and the problems say so.
    expect(render.out() + render.err()).toContain('[angle-not-drawn]');

    const mermaid = world(dir);
    expect(
      await run(['convert', 'turned.json', '--to', 'mermaid'], mermaid)
    ).toBe(0);
    expect(mermaid.out()).toMatch(/^flowchart/);
    expect(mermaid.err()).toMatch(/An angle .*\(element "b"\) \[dropped\]/);
  });

  it('writes beside the input and says what it wrote', async () => {
    const io = world(dir);
    expect(
      await run(['render', 'flow.mmd', '--colors', 'light,dark'], io)
    ).toBe(0);
    expect(io.out()).toBe(
      'wrote flow.light.svg\nwrote flow.dark.svg\nrender: 1 file, 2 written, 0 failed.\n'
    );
    expect(readFileSync(join(dir, 'flow.light.svg'), 'utf8')).toMatch(/^<svg /);
  });

  it('takes the bounds off groups whose members it places, and keeps the frames', async () => {
    const doc = {
      version: 1,
      nodes: [{ id: 'a', group: 'g' }, { id: 'b', group: 'g' }, { id: 'c' }],
      edges: [
        { id: 'ab', from: 'a', to: 'b' },
        { id: 'bc', from: 'b', to: 'c' },
      ],
      groups: [
        { id: 'g', label: 'Holds two', x: 0, y: 0, w: 90, h: 60 },
        { id: 'e', label: 'Empty', x: 600, y: 600, w: 160, h: 100 },
      ],
    };
    writeFileSync(
      join(dir, 'grouped.json'),
      `${JSON.stringify(doc, null, 2)}\n`
    );
    const io = world(dir);
    expect(await run(['layout', 'grouped.json', '--write', '-q'], io)).toBe(0);
    const written = JSON.parse(readFileSync(join(dir, 'grouped.json'), 'utf8'));
    expect(written.groups).toEqual([
      { id: 'g', label: 'Holds two' },
      { id: 'e', label: 'Empty', x: 600, y: 600, w: 160, h: 100 },
    ]);
    for (const n of written.nodes) {
      expect(Number.isInteger(n.x)).toBe(true);
      expect(Number.isInteger(n.y)).toBe(true);
    }
    // The frames drawn from the places are the frames of the fresh layout,
    // to within the rounding of whole-unit places.
    const frames = async (d: DiagramDoc) => {
      const { sizes } = measure(d, {
        shapes: shapeRegistry(),
        measurer: createTableMeasurer(DEFAULT_FACES),
      });
      const out = await layoutDoc(d, sizes, { worker: false });
      if (!out.ok) throw new Error(out.reason);
      return out.geometry.groups;
    };
    const fresh = await frames(doc as DiagramDoc);
    const placed = await frames(written);
    expect(placed.map(g => g.id)).toEqual(['g', 'e']);
    for (const [i, g] of placed.entries()) {
      const f = fresh[i] as (typeof fresh)[number];
      expect(f.id).toBe(g.id);
      for (const k of ['x', 'y', 'w', 'h'] as const)
        expect(Math.abs(f[k] - g[k])).toBeLessThanOrEqual(1);
    }
    // A second run changes nothing.
    const again = world(dir);
    expect(await run(['layout', 'grouped.json', '--write'], again)).toBe(0);
    expect(again.out()).toMatch(/unchanged/);
  });

  it('keeps a stack frame where it stands and gives its members no place', async () => {
    const doc = {
      version: 1,
      nodes: [{ id: 'a', group: 's' }, { id: 'b', group: 's' }, { id: 'c' }],
      edges: [{ id: 'ac', from: 'a', to: 'c' }],
      groups: [
        {
          id: 's',
          label: 'Stack',
          layout: { name: 'stack' },
          x: 400,
          y: 0,
          w: 1,
          h: 1,
        },
      ],
    };
    writeFileSync(
      join(dir, 'stacked.json'),
      `${JSON.stringify(doc, null, 2)}\n`
    );
    const io = world(dir);
    expect(await run(['layout', 'stacked.json', '--write', '-q'], io)).toBe(0);
    const written = JSON.parse(readFileSync(join(dir, 'stacked.json'), 'utf8'));
    expect(written.groups).toEqual(doc.groups);
    expect(written.nodes.map((n: { x?: number }) => n.x !== undefined)).toEqual(
      [false, false, true]
    );
  });
});
