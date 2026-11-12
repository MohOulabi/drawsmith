import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  expandBraces,
  glob,
  isGlob,
  segmentRegExp,
  splitPattern,
} from './glob';

describe('expandBraces', () => {
  it('expands groups in order, nested and across folders', () => {
    expect(expandBraces('a.{mmd,json}')).toEqual(['a.mmd', 'a.json']);
    expect(expandBraces('{x,y/{p,q}}/*.mmd')).toEqual([
      'x/*.mmd',
      'y/p/*.mmd',
      'y/q/*.mmd',
    ]);
    expect(expandBraces('a{b}c')).toEqual(['a{b}c']);
    expect(expandBraces('a{b,c')).toEqual(['a{b,c']);
    expect(expandBraces('a\\{b,c}')).toEqual(['a\\{b,c}']);
  });
});

describe('segmentRegExp', () => {
  it('reads stars, marks, sets and escapes', () => {
    const re = segmentRegExp('*.dr?wsmith.[jJ]son');
    expect(re.test('flow.drawsmith.json')).toBe(true);
    expect(re.test('flow.drawsmith.Json')).toBe(true);
    expect(re.test('flow.drawsmith.yaml')).toBe(false);
    expect(segmentRegExp('[!a]*').test('abc')).toBe(false);
    expect(segmentRegExp('[!a]*').test('bc')).toBe(true);
    expect(segmentRegExp('a\\*b').test('a*b')).toBe(true);
    expect(segmentRegExp('a\\*b').test('axb')).toBe(false);
    expect(segmentRegExp('(x)+').test('(x)+')).toBe(true);
  });
});

describe('isGlob and splitPattern', () => {
  it('finds the folder to walk from', () => {
    expect(isGlob('docs/a.mmd')).toBe(false);
    expect(isGlob('docs/*.mmd')).toBe(true);
    expect(isGlob('docs/\\*.mmd')).toBe(false);
    expect(splitPattern('docs/diagrams/**/*.mmd')).toEqual({
      base: 'docs/diagrams',
      rest: ['**', '*.mmd'],
    });
    expect(splitPattern('*.mmd')).toEqual({ base: '.', rest: ['*.mmd'] });
    expect(splitPattern('/srv/*.mmd')).toEqual({
      base: '/srv',
      rest: ['*.mmd'],
    });
    expect(splitPattern('docs\\a\\*.mmd', true)).toEqual({
      base: 'docs/a',
      rest: ['*.mmd'],
    });
  });
});

describe('glob', () => {
  let root: string;
  const files = [
    'docs/a.mmd',
    'docs/b.drawsmith.json',
    'docs/deep/er/c.mmd',
    'docs/deep/d.mermaid',
    'docs/.hidden/e.mmd',
    'docs/.f.mmd',
    'other/g.mmd',
  ];

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'drawsmith-glob-'));
    for (const f of files) {
      mkdirSync(join(root, f, '..'), { recursive: true });
      writeFileSync(join(root, f), '');
    }
    // A link back up the tree must not make ** walk for ever.
    try {
      symlinkSync(join(root, 'docs'), join(root, 'docs/deep/loop'), 'dir');
    } catch {
      // Some systems do not allow links; the rest still holds.
    }
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  const found = async (pattern: string): Promise<string[]> =>
    (await glob(pattern, root)).map(p =>
      relative(root, p).split(sep).join('/')
    );

  it('finds nested files with **, and never dot names', async () => {
    expect(await found('docs/**/*.mmd')).toEqual([
      'docs/a.mmd',
      'docs/deep/er/c.mmd',
    ]);
    expect(await found('**/*.{mmd,mermaid}')).toEqual([
      'docs/a.mmd',
      'docs/deep/d.mermaid',
      'docs/deep/er/c.mmd',
      'other/g.mmd',
    ]);
    expect(await found('docs/**')).toEqual([
      'docs/a.mmd',
      'docs/b.drawsmith.json',
      'docs/deep/d.mermaid',
      'docs/deep/er/c.mmd',
    ]);
  });

  it('matches dot names when the pattern asks for them', async () => {
    expect(await found('docs/.*.mmd')).toEqual(['docs/.f.mmd']);
    expect(await found('docs/.hidden/*.mmd')).toEqual(['docs/.hidden/e.mmd']);
  });

  it('gives sorted absolute paths and nothing for a missing folder', async () => {
    const all = await glob('*/*.mmd', root);
    expect(all).toEqual([...all].sort());
    expect(all.every(p => p.startsWith(root))).toBe(true);
    expect(await found('missing/**/*.mmd')).toEqual([]);
  });
});
