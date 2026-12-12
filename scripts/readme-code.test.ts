/* The code in the READMEs, as a reader copies it: every TypeScript block
   compiles against the built packages, and every excerpt of an example
   still matches the example's source. Build first. */
import { describe, expect, it } from 'vitest';
import {
  allReadmeBlocks,
  checkReadmeBlocks,
  readmeBlocks,
  readmeFiles,
  unquotedLines,
} from './lib/readme-code';

describe('the code in the READMEs', () => {
  const blocks = allReadmeBlocks();

  it('reads every package README, and finds code in each', () => {
    const files = readmeFiles();
    for (const name of [
      'core',
      'dom',
      'react',
      'export',
      'markdown',
      'icons',
      'workflow',
    ])
      expect(blocks.some(b => b.file === `packages/${name}/README.md`)).toBe(
        true
      );
    expect(files).toContain('registry/README.md');
    expect(files).toContain('README.md');
  });

  it('type-checks every TypeScript block against the built packages', () => {
    expect(checkReadmeBlocks(blocks)).toEqual([]);
  }, 120_000);

  it('holds every excerpt to the source it quotes', () => {
    expect(blocks.flatMap(unquotedLines)).toEqual([]);
  });
});

describe('reading a README', () => {
  const text = [
    '<!-- check: declare const doc: unknown; -->',
    '```ts',
    'console.log(doc);',
    '```',
    '',
    '<!-- check: skip a bundler config -->',
    '```ts',
    'optimizeDeps: {}',
    '```',
    '',
    '<!-- check: excerpt ../packages/core/package.json -->',
    '```ts',
    '"name": "@drawsmith/core",',
    '// ...',
    '"name": "@drawsmith/elsewhere",',
    '```',
    '',
    '```sh',
    'npm install',
    '```',
  ].join('\n');
  const [given, skipped, excerpt, ...rest] = readmeBlocks('scripts/x.md', text);

  it('takes what the comment above a block gives', () => {
    expect(given).toMatchObject({
      line: 2,
      given: 'declare const doc: unknown;',
      skip: null,
    });
    expect(skipped).toMatchObject({ skip: 'a bundler config', given: null });
    expect(rest).toEqual([]);
  });

  it('names each line of an excerpt the files do not hold', () => {
    expect(excerpt?.excerpt).toEqual(['../packages/core/package.json']);
    expect(excerpt ? unquotedLines(excerpt) : null).toEqual([
      {
        file: 'scripts/x.md',
        line: 15,
        message:
          'not in ../packages/core/package.json: "name": "@drawsmith/elsewhere",',
      },
    ]);
  });

  it('places a type error on its README line', () => {
    const [block] = readmeBlocks(
      'scripts/x.md',
      '```ts\nconst n: number = "one";\n```'
    );
    const problems = block ? checkReadmeBlocks([block]) : [];
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ file: 'scripts/x.md', line: 2 });
  });
});
