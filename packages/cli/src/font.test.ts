import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFontInfo } from '@drawsmith/core/text/build';
import { FUSTAT_700 } from '@drawsmith/core/text/faces/700';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CliIo } from './files';
import { buildFontModule } from './font';
import { run } from './index';

const resolve = createRequire(import.meta.url).resolve;
const BOLD = new URL('../../core/fonts/Fustat-Bold.ttf', import.meta.url)
  .pathname;
const FUSTAT = resolve(
  '@fontsource-variable/fustat/files/fustat-latin-wght-normal.woff2'
);

// Building a table shapes every pair of the font's letters with HarfBuzz.
const BUILD = 120_000;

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

describe('drawsmith font add', () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'drawsmith-font-'));
    copyFileSync(BOLD, join(dir, 'Brand.ttf'));
    copyFileSync(FUSTAT, join(dir, 'fustat.woff2'));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it(
    'builds the table the bundled face was built with, named from the font',
    async () => {
      const io = world(dir);
      expect(
        await run(['font', 'add', 'Brand.ttf', '--format', 'json'], io)
      ).toBe(0);
      const face = JSON.parse(
        readFileSync(join(dir, 'fustat-700.json'), 'utf8')
      );
      // the bundled face's first table is Fustat's own
      expect(face.tables).toEqual(FUSTAT_700.tables.slice(0, 1));
      expect([face.family, face.weight, face.italic]).toEqual([
        'Fustat',
        700,
        false,
      ]);
      expect(io.out()).toContain('Fustat 700: fustat-700.json');
      expect(io.out()).toMatch(/measured: Latin \d+, Arabic \d+ characters/);
      expect(io.out()).toMatch(/table: [\d,]+ characters, [\d.]+ kB gzipped/);
    },
    BUILD
  );

  it(
    'builds a variable font at the weight asked, with a static instance',
    async () => {
      const io = world(dir);
      const code = await run(
        [
          'font',
          'add',
          'fustat.woff2',
          '--weight',
          '600',
          '--family',
          'Fustat Brand',
          '--instance',
          '--unicode-range',
          'U+0020-007E',
        ],
        io
      );
      expect(io.err()).toBe('');
      expect(code).toBe(0);
      const module = readFileSync(join(dir, 'fustat-brand-600.ts'), 'utf8');
      expect(module).toContain('export const FUSTAT_BRAND_600: FaceData = {');
      expect(module).toContain('unicodeRange: [\n    "U+0020-007E"\n  ]');
      expect(io.out()).toContain('instance: wght 600');
      expect(io.out()).toContain(
        'static instance for PNG export: fustat-brand-600.ttf'
      );
      expect(io.out()).not.toContain('add --instance');
      const ttf = new Uint8Array(
        readFileSync(join(dir, 'fustat-brand-600.ttf'))
      );
      expect(readFontInfo(ttf)).toMatchObject({ weight: 600, axes: [] });
    },
    BUILD
  );

  it(
    'refuses a font that forbids embedding, saying what it says',
    async () => {
      const bytes = new Uint8Array(readFileSync(BOLD));
      // OS/2.fsType of the bold face: 2, restricted licence embedding
      const { sfntTables } = await import('@drawsmith/core/text/build');
      const os2 = sfntTables(bytes).get('OS/2') as Uint8Array;
      os2[8] = 0;
      os2[9] = 2;
      writeFileSync(join(dir, 'Locked.ttf'), bytes);
      const io = world(dir);
      expect(
        await run(['font', 'add', 'Locked.ttf', '-o', 'locked.ts'], io)
      ).toBe(1);
      expect(io.err()).toContain(
        'the font does not allow embedding (fsType 2: restricted licence embedding'
      );
      expect(io.err()).toContain('--allow-restricted');
      const allowed = world(dir);
      expect(
        await run(
          [
            'font',
            'add',
            'Locked.ttf',
            '-o',
            'locked.ts',
            '--allow-restricted',
            '-q',
          ],
          allowed
        )
      ).toBe(0);
      expect(allowed.out()).toBe('');
    },
    BUILD
  );

  it('says what is wrong with how it was called', async () => {
    const io = world(dir);
    expect(await run(['font', 'add'], io)).toBe(2);
    expect(await run(['font', 'add', 'missing.ttf'], io)).toBe(2);
    expect(await run(['font', 'remove', 'Brand.ttf'], io)).toBe(2);
    expect(
      await run(
        [
          'font',
          'add',
          'Brand.ttf',
          '--unicode-range',
          'U+0020',
          '--unicode-range',
          'U+0030',
        ],
        io
      )
    ).toBe(2);
    writeFileSync(join(dir, 'notes.txt'), 'not a font at all, just words');
    expect(await run(['font', 'add', 'notes.txt'], io)).toBe(2);
    expect(io.err()).toContain(
      'not a TrueType, OpenType, WOFF or WOFF 2.0 font'
    );
    expect(io.err()).toContain('Give one --unicode-range for each file (1)');
  });

  it(
    'writes JavaScript as .mjs, which Node reads as a module anywhere',
    async () => {
      writeFileSync(join(dir, 'fustat-700.js'), '// written before\n');
      const io = world(dir);
      expect(
        await run(['font', 'add', 'Brand.ttf', '--format', 'js'], io)
      ).toBe(0);
      const module = readFileSync(join(dir, 'fustat-700.mjs'), 'utf8');
      expect(module).toContain('export const FUSTAT_700 = {');
      expect(io.out()).toContain('Fustat 700: fustat-700.mjs');
      // the file from before is named, and left alone
      expect(io.out()).toContain(
        'fustat-700.js, written before, is left as it was: import fustat-700.mjs in its place'
      );
      expect(readFileSync(join(dir, 'fustat-700.js'), 'utf8')).toBe(
        '// written before\n'
      );
    },
    BUILD
  );

  it(
    'is a function a build script can call',
    async () => {
      const built = await buildFontModule(
        [
          {
            bytes: new Uint8Array(readFileSync(BOLD)),
            name: 'Brand.ttf',
          },
        ],
        { family: 'Brand Sans', format: 'js' }
      );
      expect(built.fileName).toBe('brand-sans-700.mjs');
      expect(built.face.tables).toEqual(FUSTAT_700.tables.slice(0, 1));
      expect(built.module).toContain('export const BRAND_SANS_700 = {');
    },
    BUILD
  );
});

describe('drawsmith font add without harfbuzzjs', () => {
  it('says to install it and exits with 2', async () => {
    vi.resetModules();
    vi.doMock('harfbuzzjs', () => {
      throw new Error('Cannot find package harfbuzzjs');
    });
    const { run: fresh } = await import('./index');
    const dir = mkdtempSync(join(tmpdir(), 'drawsmith-font-'));
    try {
      copyFileSync(BOLD, join(dir, 'Brand.ttf'));
      const io = world(dir);
      expect(await fresh(['font', 'add', 'Brand.ttf'], io)).toBe(2);
      expect(io.err()).toBe(
        'drawsmith: font add needs harfbuzzjs, which builds the tables: install it beside @drawsmith/cli (npm install harfbuzzjs)\n'
      );
    } finally {
      vi.doUnmock('harfbuzzjs');
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
