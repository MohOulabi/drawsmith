import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  type Fixture,
  makeFixture,
  ROOT_MANIFEST,
  workspacePackage,
} from './lib/fixture';

/* check-size.ts needs Bun.build, so it runs as a real `bun` process against
   a fixture repository rather than being imported. */
function run(root: string): { code: number | null; output: string } {
  const result = spawnSync(
    'bun',
    [join(import.meta.dirname, 'check-size.ts'), '--root', root],
    { encoding: 'utf8' }
  );
  return { code: result.status, output: result.stdout + result.stderr };
}

const EXPORTS = {
  exports: {
    '.': { import: './dist/index.js' },
    './tables': './dist/tables.json',
    './package.json': './package.json',
  },
};

function repo(
  code: string,
  budgets: object[],
  extra: Record<string, string | object> = {}
): Fixture {
  return makeFixture({
    'package.json': ROOT_MANIFEST,
    'scripts/size-budgets.json': { budgets },
    'packages/text/package.json': workspacePackage('@drawsmith/text', EXPORTS),
    'packages/text/dist/index.js': code,
    'packages/text/dist/tables.json': '{"a":1}\n',
    ...extra,
  });
}

/* Incompressible, so it stays big after gzip. */
const BIG = `export const blob = '${randomBytes(3000).toString('base64')}';\n`;

describe('check-size', () => {
  let fixture: Fixture | undefined;
  afterEach(() => fixture?.remove());

  it('passes under budget and measures subpath exports', () => {
    fixture = repo('export const a = 1;\n', [
      { entry: '@drawsmith/text', limitKb: 3, source: 'test' },
    ]);
    const { code, output } = run(fixture.root);
    expect(output).toContain('@drawsmith/text/tables');
    expect(output).toContain('Size check passed: 2 entries measured.');
    expect(code).toBe(0);
  });

  it('fails over budget, naming the entry and the budget', () => {
    fixture = repo(BIG, [
      { entry: '@drawsmith/text', limitKb: 3, source: 'test' },
    ]);
    const { code, output } = run(fixture.root);
    expect(output).toMatch(
      /@drawsmith\/text: [\d.]+ kB gzipped is over its 3 kB budget/
    );
    expect(code).toBe(1);
  });

  it('warns above the target but passes under the budget', () => {
    fixture = repo(BIG, [
      { entry: '@drawsmith/text', limitKb: 12, warnKb: 1, source: 'test' },
    ]);
    const { code, output } = run(fixture.root);
    expect(output).toContain('above its 1 kB target');
    expect(code).toBe(0);
  });

  it('fails a budget whose entry does not exist', () => {
    fixture = repo('export {};\n', [
      { entry: '@drawsmith/gone', limitKb: 3, source: 'test' },
    ]);
    const { code, output } = run(fixture.root);
    expect(output).toContain('@drawsmith/gone: has a budget but no such entry');
    expect(code).toBe(1);
  });

  it('leaves peer dependencies out of the bundle', () => {
    /* react is not installed in the fixture: bundling it would fail. */
    fixture = repo('export {};\n', [], {
      'packages/view/package.json': workspacePackage('@drawsmith/view', {
        peerDependencies: { react: '^19' },
        exports: { '.': './dist/index.js' },
      }),
      'packages/view/dist/index.js':
        "import { useState } from 'react';\nexport const use = useState;\n",
    });
    const { code, output } = run(fixture.root);
    expect(output).toContain('@drawsmith/view');
    expect(code).toBe(0);
  });

  it('fails when an entry has not been built', () => {
    fixture = repo('export {};\n', [], {
      'packages/view/package.json': workspacePackage('@drawsmith/view', {
        exports: { '.': './dist/index.js' },
      }),
    });
    const { code, output } = run(fixture.root);
    expect(output).toContain('missing packages/view/dist/index.js');
    expect(code).toBe(1);
  });

  it('measures each built file behind a pattern export', () => {
    fixture = repo('export {};\n', [], {
      'packages/view/package.json': workspacePackage('@drawsmith/view', {
        exports: {
          '.': './dist/index.js',
          './faces/*': { import: './dist/faces/*.js' },
        },
      }),
      'packages/view/dist/index.js': 'export {};\n',
      'packages/view/dist/faces/400.js': 'export const a = 400;\n',
      'packages/view/dist/faces/700.js': 'export const a = 700;\n',
      'packages/view/dist/faces/700.d.ts': 'export {};\n',
    });
    const { code, output } = run(fixture.root);
    expect(output).toContain('@drawsmith/view/faces/400');
    expect(output).toContain('@drawsmith/view/faces/700');
    expect(output).toContain('Size check passed: 5 entries measured.');
    expect(code).toBe(0);
  });

  const MODULE = {
    module: 'router',
    folder: 'packages/text/src/router',
    limitKb: 3,
    warnKb: 2,
    source: 'test',
  };

  function moduleRepo(extra: Record<string, string | object>): Fixture {
    return makeFixture({
      'package.json': ROOT_MANIFEST,
      'scripts/size-budgets.json': { budgets: [], modules: [MODULE] },
      'packages/text/package.json': workspacePackage(
        '@drawsmith/text',
        EXPORTS
      ),
      'packages/text/dist/index.js': 'export {};\n',
      'packages/text/dist/tables.json': '{}\n',
      ...extra,
    });
  }

  it('skips a module budget until its folder exists', () => {
    fixture = moduleRepo({});
    const { code, output } = run(fixture.root);
    expect(output).toContain(
      'module router: packages/text/src/router does not exist yet'
    );
    expect(code).toBe(0);
  });

  it('measures a module from its folder and passes under budget', () => {
    fixture = moduleRepo({
      'packages/text/src/router/index.ts': "export { route } from './route';\n",
      'packages/text/src/router/route.ts':
        'export function route(): number {\n  return 1;\n}\n',
    });
    const { code, output } = run(fixture.root);
    expect(output).toContain('module router');
    expect(output).toContain('Size check passed: 3 entries measured.');
    expect(code).toBe(0);
  });

  it('fails a module over its budget', () => {
    fixture = moduleRepo({ 'packages/text/src/router/index.ts': BIG });
    const { code, output } = run(fixture.root);
    expect(output).toMatch(
      /module router: [\d.]+ kB gzipped is over its 3 kB budget/
    );
    expect(code).toBe(1);
  });

  it('fails a module folder without an index.ts', () => {
    fixture = moduleRepo({ 'packages/text/src/router/route.ts': '' });
    const { code, output } = run(fixture.root);
    expect(output).toContain('packages/text/src/router has no index.ts');
    expect(code).toBe(1);
  });

  function tablesRepo(index: string): Fixture {
    return makeFixture({
      'package.json': ROOT_MANIFEST,
      'scripts/size-budgets.json': {
        budgets: [
          {
            entry: '@drawsmith/text',
            limitKb: 3,
            mustNotLoad: ['@drawsmith/text/faces/*'],
            source: 'test',
          },
        ],
      },
      'packages/text/package.json': workspacePackage('@drawsmith/text', {
        exports: {
          '.': './dist/index.js',
          './faces/*': './dist/faces/*.js',
        },
      }),
      'packages/text/dist/index.js': index,
      'packages/text/dist/faces/400.js':
        "export { TABLE } from '../shared/table.js';\n",
      'packages/text/dist/shared/table.js': "export const TABLE = 'abc';\n",
    });
  }

  it('passes an entry that loads nothing a forbidden entry loads', () => {
    fixture = tablesRepo('export const wrap = 1;\n');
    const { code, output } = run(fixture.root);
    expect(output).toContain('Size check passed: 2 entries measured.');
    expect(code).toBe(0);
  });

  it('fails an entry that loads a file a forbidden entry loads, at any size', () => {
    fixture = tablesRepo("export { TABLE } from './shared/table.js';\n");
    const { code, output } = run(fixture.root);
    expect(output).toMatch(
      /@drawsmith\/text: loads \S*shared\/table\.js, which @drawsmith\/text\/faces\/400 loads too/
    );
    expect(code).toBe(1);
  });

  /* A tool that stands on the same shared code as the entry, which may
     load that code and never the tool's own file. */
  function toolRepo(index: string): Fixture {
    return makeFixture({
      'package.json': ROOT_MANIFEST,
      'scripts/size-budgets.json': {
        budgets: [
          {
            entry: '@drawsmith/text',
            limitKb: 3,
            mustNotLoadOwn: ['@drawsmith/text/tool'],
            source: 'test',
          },
        ],
      },
      'packages/text/package.json': workspacePackage('@drawsmith/text', {
        exports: { '.': './dist/index.js', './tool': './dist/tool.js' },
      }),
      'packages/text/dist/index.js': index,
      'packages/text/dist/tool.js':
        "export { BASE } from './shared/base.js';\nexport const TOOL = 'tool';\n",
      'packages/text/dist/shared/base.js': "export const BASE = 'base';\n",
    });
  }

  it('lets an entry load the shared code of an entry named by mustNotLoadOwn', () => {
    fixture = toolRepo("export { BASE } from './shared/base.js';\n");
    const { code, output } = run(fixture.root);
    expect(output).toContain('Size check passed: 2 entries measured.');
    expect(code).toBe(0);
  });

  it('fails an entry that loads the own file of an entry named by mustNotLoadOwn', () => {
    fixture = toolRepo("export { TOOL } from './tool.js';\n");
    const { code, output } = run(fixture.root);
    expect(output).toMatch(
      /@drawsmith\/text: loads \S*dist\/tool\.js, which @drawsmith\/text\/tool loads too/
    );
    expect(code).toBe(1);
  });

  /* A front end and two readers it loads on demand: both readers load the
     base, and only the first loads the part it shares with nothing. */
  function readersRepo(front: string): Fixture {
    return makeFixture({
      'package.json': ROOT_MANIFEST,
      'scripts/size-budgets.json': {
        budgets: [
          {
            entry: '@drawsmith/text',
            limitKb: 3,
            mustNotLoad: ['@drawsmith/text/read/*'],
            mayLoadCommon: true,
            source: 'test',
          },
        ],
      },
      'packages/text/package.json': workspacePackage('@drawsmith/text', {
        exports: {
          '.': './dist/index.js',
          './read/*': './dist/read/*.js',
        },
      }),
      'packages/text/dist/index.js': front,
      'packages/text/dist/read/a.js':
        "export { BASE } from '../shared/base.js';\nexport { PART } from '../shared/part.js';\n",
      'packages/text/dist/read/b.js':
        "export { BASE } from '../shared/base.js';\n",
      'packages/text/dist/shared/base.js': "export const BASE = 'base';\n",
      'packages/text/dist/shared/part.js': "export const PART = 'part';\n",
    });
  }

  it('lets an entry load what every forbidden entry loads, with mayLoadCommon', () => {
    fixture = readersRepo("export { BASE } from './shared/base.js';\n");
    const { code, output } = run(fixture.root);
    expect(output).toContain('Size check passed: 3 entries measured.');
    expect(code).toBe(0);
  });

  it('fails an entry that loads what only some forbidden entries load, with mayLoadCommon', () => {
    fixture = readersRepo("export { PART } from './shared/part.js';\n");
    const { code, output } = run(fixture.root);
    expect(output).toMatch(
      /@drawsmith\/text: loads \S*shared\/part\.js, which @drawsmith\/text\/read\/a loads too/
    );
    expect(code).toBe(1);
  });

  function dependencyRepo(index: string): Fixture {
    return makeFixture({
      'package.json': ROOT_MANIFEST,
      'scripts/size-budgets.json': {
        budgets: [
          {
            entry: '@drawsmith/text',
            limitKb: 3,
            mustNotBundle: ['heavy'],
            source: 'test',
          },
        ],
      },
      'packages/text/package.json': workspacePackage('@drawsmith/text', {
        exports: { '.': './dist/index.js' },
      }),
      'packages/text/dist/index.js': index,
      'packages/text/node_modules/heavy/package.json': {
        name: 'heavy',
        version: '1.0.0',
        main: 'index.js',
        type: 'module',
      },
      'packages/text/node_modules/heavy/index.js': 'export const heavy = 1;\n',
    });
  }

  it('passes an entry that does not bundle a forbidden package', () => {
    fixture = dependencyRepo('export const wrap = 1;\n');
    const { code, output } = run(fixture.root);
    expect(output).toContain('Size check passed: 1 entries measured.');
    expect(code).toBe(0);
  });

  it('fails an entry that bundles a forbidden package, at any size', () => {
    fixture = dependencyRepo("export { heavy } from 'heavy';\n");
    const { code, output } = run(fixture.root);
    expect(output).toMatch(
      /@drawsmith\/text: bundles heavy \(\S*node_modules\/heavy\/index\.js\)/
    );
    expect(code).toBe(1);
  });
});
