// The generated icon modules match the libraries they come from, and a page
// that imports three icons bundles three.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILTIN_ICONS } from '../src/builtins.ts';
import { CATALOGUE } from './catalogue.ts';
import { readAll } from './glyphs.ts';

const SRC = join(import.meta.dirname, '..', 'src');

describe('the generated icons', () => {
  it('are the catalogue, read afresh from the libraries', async () => {
    expect(BUILTIN_ICONS.map(i => i.name)).toEqual(CATALOGUE.map(e => e.name));
    expect(JSON.parse(JSON.stringify(BUILTIN_ICONS))).toEqual(
      JSON.parse(JSON.stringify(await readAll()))
    );
  });
});

describe('tree-shaking', () => {
  function bundle(code: string): string {
    const dir = mkdtempSync(join(tmpdir(), 'drawsmith-icons-'));
    try {
      const entry = join(dir, 'entry.ts');
      writeFileSync(entry, code);
      const r = spawnSync(
        'bun',
        ['build', entry, '--minify', '--target=browser'],
        {
          encoding: 'utf8',
        }
      );
      if (r.status !== 0) throw new Error(r.stderr);
      return r.stdout;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  const count = (code: string): number =>
    code.match(/original:"/g)?.length ?? 0;

  it('bundles three icons when three are imported', () => {
    const code = bundle(
      `import { createIconSet, databaseIcon, serverIcon, userIcon } from '${join(SRC, 'index.ts')}';\n` +
        'console.log(createIconSet([serverIcon, databaseIcon, userIcon]));\n'
    );
    expect(count(code)).toBe(3);
    expect(code).not.toContain('readGlyph');
  });

  it('bundles every icon from the all entry', () => {
    const code = bundle(
      `import { builtinIcons } from '${join(SRC, 'all.ts')}';\nconsole.log(builtinIcons);\n`
    );
    expect(count(code)).toBe(BUILTIN_ICONS.length);
  });
});
