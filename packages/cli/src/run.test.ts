import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
      version: 1,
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
      'notes.txt: error: Drawsmith reads Mermaid (.mmd, .mermaid) and documents (.json, .drawsmith.json); this name is neither. [unknown-kind]',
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
    expect(await run(['render', '-', '--theme', 'light'], io)).toBe(0);
    expect(io.out()).toMatch(/^<svg [\s\S]*<\/svg>$/);
    expect(io.err()).toBe('render: 1 file, 1 written, 0 failed.\n');
  });

  it('refuses what standard output cannot hold', async () => {
    expect(
      await run(['render', '-', '--theme', 'light,dark'], world(dir))
    ).toBe(2);
    expect(
      await run(['convert', 'flow.mmd', 'pie.mmd', '--to', 'json'], world(dir))
    ).toBe(2);
    expect(
      await run(['convert', 'flow.mmd', '--to', 'json', '--json'], world(dir))
    ).toBe(2);
  });

  it('writes PNGs through the export package, one per theme', async () => {
    const io = world(dir);
    expect(
      await run(
        [
          'render',
          'flow.mmd',
          '--format',
          'png',
          '--scale',
          '2',
          '--theme',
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
    // The two themes are different pictures of the same size.
    expect(light.readUInt32BE(16)).toBe(dark.readUInt32BE(16));
    expect(light.equals(dark)).toBe(false);
  });

  it('writes beside the input and says what it wrote', async () => {
    const io = world(dir);
    expect(await run(['render', 'flow.mmd', '--theme', 'light,dark'], io)).toBe(
      0
    );
    expect(io.out()).toBe(
      'wrote flow.light.svg\nwrote flow.dark.svg\nrender: 1 file, 2 written, 0 failed.\n'
    );
    expect(readFileSync(join(dir, 'flow.light.svg'), 'utf8')).toMatch(/^<svg /);
  });
});
