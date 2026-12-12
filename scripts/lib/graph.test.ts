import { afterEach, describe, expect, it } from 'vitest';
import {
  type Fixture,
  makeFixture,
  ROOT_MANIFEST,
  workspacePackage,
} from './fixture';
import {
  checkGraph,
  importsOf,
  type ModuleBoundaries,
  packageName,
  runtimeImportsOf,
} from './graph';

describe('runtimeImportsOf', () => {
  it('leaves out what is erased from the built code', () => {
    const source = [
      "import { a } from './code';",
      "import type { B } from './types';",
      "export type { C } from './more-types';",
      "export { type D, e } from './mixed';",
      "import { type F } from './inline';",
      "type G = import('./queried').G;",
      "const lazy = () => import('./lazy');",
    ].join('\n');
    expect(runtimeImportsOf(source)).toEqual([
      './code',
      './mixed',
      './inline',
      './lazy',
    ]);
  });
});

describe('importsOf', () => {
  it('finds static, dynamic, type-only and re-export specifiers', () => {
    const source = [
      "import { a } from '@drawsmith/core';",
      "import type { B } from '@drawsmith/svg/types';",
      "export * from './local';",
      "const lazy = () => import('elkjs');",
      "// import nope from '@drawsmith/commented';",
      'const text = "import x from \'@drawsmith/in-a-string\'";',
    ].join('\n');
    expect(importsOf(source)).toEqual([
      '@drawsmith/core',
      '@drawsmith/svg/types',
      './local',
      'elkjs',
    ]);
  });

  it('names packages, scoped or not, ignoring subpaths', () => {
    expect(packageName('@drawsmith/core/schema')).toBe('@drawsmith/core');
    expect(packageName('zod/mini')).toBe('zod');
    expect(packageName('./x')).toBeUndefined();
    expect(packageName('node:fs')).toBeUndefined();
  });
});

describe('checkGraph: packages', () => {
  let fixture: Fixture | undefined;
  afterEach(() => fixture?.remove());

  function repo(files: Record<string, string | object>): Fixture {
    return makeFixture({
      'package.json': ROOT_MANIFEST,
      'packages/core/package.json': workspacePackage('@drawsmith/core'),
      'packages/core/src/index.ts': 'export {};\n',
      ...files,
    });
  }

  it('passes declared imports', () => {
    fixture = repo({
      'packages/react/package.json': workspacePackage('@drawsmith/react', {
        dependencies: { '@drawsmith/core': 'workspace:*' },
      }),
      'packages/react/src/index.ts': "export * from '@drawsmith/core';\n",
    });
    expect(checkGraph(fixture.root).problems).toEqual([]);
  });

  it('fails an undeclared import, but lets tests use devDependencies', () => {
    fixture = repo({
      'packages/react/package.json': workspacePackage('@drawsmith/react', {
        devDependencies: { '@drawsmith/core': 'workspace:*' },
      }),
      'packages/react/src/index.ts': "export * from '@drawsmith/core/x';\n",
      'packages/react/src/index.test.ts': "import '@drawsmith/core';\n",
    });
    expect(checkGraph(fixture.root).problems).toEqual([
      {
        pkg: '@drawsmith/react',
        file: 'packages/react/src/index.ts',
        message:
          'imports "@drawsmith/core/x" but @drawsmith/core is not declared in its package.json',
      },
    ]);
  });

  it('fails an import from apps/, by path or by name', () => {
    fixture = repo({
      'package.json': {
        ...ROOT_MANIFEST,
        workspaces: ['packages/*', 'apps/*'],
      },
      'apps/docs/package.json': workspacePackage('@drawsmith/docs'),
      'packages/react/package.json': workspacePackage('@drawsmith/react', {
        dependencies: { '@drawsmith/docs': 'workspace:*' },
      }),
      'packages/react/src/index.ts': [
        "import '../../../apps/docs/src/page';",
        "import '@drawsmith/docs';",
      ].join('\n'),
    });
    expect(checkGraph(fixture.root).problems.map(p => p.message)).toEqual([
      'imports "../../../apps/docs/src/page", which is inside apps/',
      'imports "@drawsmith/docs", which is an app',
    ]);
  });

  it('fails an import from the registry, by path or by name', () => {
    fixture = repo({
      'package.json': {
        ...ROOT_MANIFEST,
        workspaces: ['packages/*', 'registry'],
      },
      'registry/package.json': workspacePackage('@drawsmith/registry'),
      'packages/react/package.json': workspacePackage('@drawsmith/react', {
        dependencies: { '@drawsmith/registry': 'workspace:*' },
      }),
      'packages/react/src/index.ts': [
        "import '../../../registry/src/components/ui/button';",
        "import '@drawsmith/registry';",
      ].join('\n'),
    });
    expect(checkGraph(fixture.root).problems.map(p => p.message)).toEqual([
      'imports "../../../registry/src/components/ui/button", which is inside registry/',
      'imports "@drawsmith/registry", which is the registry',
    ]);
  });
});

describe('checkGraph: published entries', () => {
  let fixture: Fixture | undefined;
  afterEach(() => fixture?.remove());

  const RULES: ModuleBoundaries = {
    selfContained: [],
    forbidden: [],
    published: [{ folder: 'registry/src', reason: 'as a host' }],
  };

  function repo(files: Record<string, string | object>): Fixture {
    return makeFixture({
      'package.json': {
        ...ROOT_MANIFEST,
        workspaces: ['packages/*', 'registry'],
      },
      'packages/core/package.json': workspacePackage('@drawsmith/core', {
        exports: {
          '.': './dist/index.js',
          './svg': './dist/svg/index.js',
          './text/faces/*': './dist/text/faces/*.js',
        },
      }),
      'packages/core/src/index.ts': 'export {};\n',
      'packages/core/src/svg/index.ts': 'export {};\n',
      'packages/react/package.json': workspacePackage('@drawsmith/react'),
      'packages/react/src/index.ts': 'export {};\n',
      'registry/package.json': workspacePackage('@drawsmith/registry', {
        dependencies: { '@drawsmith/core': 'workspace:*', react: '^19' },
      }),
      ...files,
    });
  }

  it('passes the entries a package publishes', () => {
    fixture = repo({
      'registry/src/theme.ts': [
        "import '@drawsmith/core';",
        "import '@drawsmith/core/svg';",
        "import '@drawsmith/core/text/faces/inter-400';",
        "import 'react';",
        "import './local';",
      ].join('\n'),
    });
    const result = checkGraph(fixture.root, RULES);
    expect(result.problems).toEqual([]);
    expect(result.applied).toEqual(['registry/src']);
  });

  it('fails a path into packages/ and an entry not published', () => {
    fixture = repo({
      'registry/src/theme.ts': [
        "import '../../packages/core/src/theme';",
        "import '@drawsmith/core/src/theme';",
        "import '@drawsmith/core/text/faces/';",
        "import '@drawsmith/react';",
      ].join('\n'),
    });
    expect(
      checkGraph(fixture.root, RULES).problems.map(p => p.message)
    ).toEqual([
      'imports "../../packages/core/src/theme", which is inside packages/ (as a host)',
      'imports "@drawsmith/core/src/theme", which @drawsmith/core does not publish (as a host)',
      'imports "@drawsmith/core/text/faces/", which @drawsmith/core does not publish (as a host)',
    ]);
  });
  it('lets a folder reach the files it names as exceptions, and only those', () => {
    fixture = repo({
      'examples/a/scripts/check.ts': [
        "import '../../../packages/core/src/svg/index.ts';",
        "import '../../../packages/core/src/index';",
      ].join('\n'),
      'examples/b/scripts/check.ts':
        "import '../../../packages/core/src/svg';\n",
    });
    const rules: ModuleBoundaries = {
      selfContained: [],
      forbidden: [],
      published: [
        {
          folder: 'examples/*/scripts',
          reason: 'as a host',
          except: [{ path: 'packages/core/src/svg/index', reason: 'a test' }],
        },
      ],
    };
    const result = checkGraph(fixture.root, rules);
    expect(result.applied).toEqual(['examples/*/scripts']);
    expect(result.problems.map(p => `${p.file}: ${p.message}`)).toEqual([
      'examples/a/scripts/check.ts: imports "../../../packages/core/src/index", which is inside packages/ (as a host)',
      'examples/b/scripts/check.ts: imports "../../../packages/core/src/svg", which is inside packages/ (as a host)',
    ]);
  });
});

describe('checkGraph: declared imports outside the packages', () => {
  let fixture: Fixture | undefined;
  afterEach(() => fixture?.remove());

  const RULES: ModuleBoundaries = {
    selfContained: [],
    forbidden: [],
    declared: [
      { folder: 'examples/*/src', reason: 'its own install' },
      { folder: 'examples/*/scripts', reason: 'its own install' },
      { folder: 'registry/src', reason: 'a host installs it' },
    ],
  };

  function repo(files: Record<string, string | object>): Fixture {
    return makeFixture({
      'package.json': {
        ...ROOT_MANIFEST,
        workspaces: ['packages/*', 'examples/*', 'registry'],
      },
      'packages/core/package.json': workspacePackage('@drawsmith/core'),
      'packages/core/src/index.ts': 'export {};\n',
      'packages/icons/package.json': workspacePackage('@drawsmith/icons'),
      'packages/icons/src/index.ts': 'export {};\n',
      'examples/app/package.json': workspacePackage('app', {
        dependencies: { '@drawsmith/core': 'workspace:*', react: '^19' },
        devDependencies: { 'playwright-core': '1' },
      }),
      'examples/app/tsconfig.json':
        '{\n  // its own files\n  "compilerOptions": { "paths": { "@/*": ["./src/*"] } }\n}\n',
      'registry/package.json': workspacePackage('@drawsmith/registry', {
        dependencies: { react: '^19' },
      }),
      ...files,
    });
  }

  it('passes declared packages, built-ins, aliases and relative paths', () => {
    fixture = repo({
      'examples/app/src/main.tsx': [
        "import '@drawsmith/core/svg';",
        "import 'react';",
        "import '@/lib/utils';",
        "import './local';",
        "import 'node:fs';",
        "import 'path';",
      ].join('\n'),
      'examples/app/scripts/check.ts': [
        "import 'playwright-core';",
        "import { $ } from 'bun';",
        "import 'bun:test';",
      ].join('\n'),
      'registry/src/a.tsx': "import 'react';\n",
    });
    const result = checkGraph(fixture.root, RULES);
    expect(result.problems).toEqual([]);
    expect(result.applied).toEqual([
      'examples/*/src',
      'examples/*/scripts',
      'registry/src',
    ]);
  });

  it('fails a Drawsmith or third-party package the folder does not declare', () => {
    fixture = repo({
      'examples/app/src/main.tsx': [
        "import '@drawsmith/icons/all';",
        "import 'radix-ui';",
      ].join('\n'),
      'examples/app/scripts/check.ts': "import 'axe-core';\n",
      'registry/src/a.tsx': "import '@drawsmith/core';\n",
    });
    expect(
      checkGraph(fixture.root, RULES).problems.map(
        p => `${p.file}: ${p.message}`
      )
    ).toEqual([
      'examples/app/src/main.tsx: imports "@drawsmith/icons/all" but @drawsmith/icons is not declared in examples/app/package.json',
      'examples/app/src/main.tsx: imports "radix-ui" but radix-ui is not declared in examples/app/package.json',
      'examples/app/scripts/check.ts: imports "axe-core" but axe-core is not declared in examples/app/package.json',
      'registry/src/a.tsx: imports "@drawsmith/core" but @drawsmith/core is not declared in registry/package.json',
    ]);
  });

  it('skips a rule whose folders do not exist yet', () => {
    fixture = repo({});
    const result = checkGraph(fixture.root, RULES);
    expect(result.skipped).toEqual([
      'examples/*/src',
      'examples/*/scripts',
      'registry/src',
    ]);
  });
});

describe('checkGraph: module boundaries', () => {
  let fixture: Fixture | undefined;
  afterEach(() => fixture?.remove());

  const RULES: ModuleBoundaries = {
    selfContained: [
      { folder: 'packages/core/src/text', allow: [], reason: 'test' },
      { folder: 'packages/core/src/router', allow: [], reason: 'test' },
      { folder: 'packages/dom/src/snap', allow: ['rbush'], reason: 'test' },
    ],
    forbidden: [
      {
        folder: 'packages/dom/src/session',
        imports: ['react', 'react-dom'],
        reason: 'no React in the session',
      },
      {
        folder: 'packages/core/src',
        imports: ['@drawsmith/react'],
        reason: 'no binding in core',
      },
    ],
  };

  function repo(files: Record<string, string | object>): Fixture {
    return makeFixture({
      'package.json': ROOT_MANIFEST,
      'packages/core/package.json': workspacePackage('@drawsmith/core', {
        dependencies: { zod: '^4' },
        devDependencies: { vitest: '^4' },
      }),
      'packages/core/src/index.ts': "export * from './text';\n",
      'packages/dom/package.json': workspacePackage('@drawsmith/dom', {
        dependencies: { '@drawsmith/core': 'workspace:*', rbush: '^4' },
      }),
      'packages/dom/src/index.ts': "export * from './snap';\n",
      ...files,
    });
  }

  function messages(root: string): string[] {
    return checkGraph(root, RULES).problems.map(p => `${p.file}: ${p.message}`);
  }

  it('passes a module that stays in its folder', () => {
    fixture = repo({
      'packages/core/src/text/index.ts': "export * from './wrap';\n",
      'packages/core/src/text/wrap.ts': 'export const wrap = 1;\n',
      'packages/core/src/text/faces/400.ts':
        "import type {} from '../index';\n",
      'packages/core/src/text/wrap.test.ts':
        "import { it } from 'vitest';\nimport 'node:fs';\n",
      'packages/dom/src/snap/index.ts': "import RBush from 'rbush';\n",
    });
    const result = checkGraph(fixture.root, RULES);
    expect(result.problems).toEqual([]);
    expect(result.applied).toEqual([
      'packages/core/src/text',
      'packages/dom/src/snap',
      'packages/core/src',
    ]);
  });

  it('fails a relative import that leaves the module', () => {
    fixture = repo({
      'packages/core/src/text/index.ts': "import { LIMITS } from '../model';\n",
      'packages/core/src/model/index.ts': 'export const LIMITS = 1;\n',
    });
    expect(messages(fixture.root)).toEqual([
      'packages/core/src/text/index.ts: is a self-contained module but imports "../model", which is outside its folder',
    ]);
  });

  it('fails a package import that is not on the allowlist', () => {
    fixture = repo({
      'packages/core/src/text/index.ts': [
        "import '@drawsmith/core';",
        "import 'zod/mini';",
        "import { readFileSync } from 'node:fs';",
      ].join('\n'),
      'packages/dom/src/snap/index.ts': [
        "import RBush from 'rbush';",
        "import Flatbush from 'flatbush';",
      ].join('\n'),
    });
    expect(messages(fixture.root)).toEqual([
      'packages/core/src/text/index.ts: is a self-contained module but imports "@drawsmith/core" (it may import nothing outside its folder)',
      'packages/core/src/text/index.ts: is a self-contained module but imports "zod/mini" (it may import nothing outside its folder)',
      'packages/core/src/text/index.ts: is a self-contained module but imports "node:fs" (it may import nothing outside its folder)',
      'packages/dom/src/snap/index.ts: is a self-contained module but imports "flatbush" (it may import only rbush)',
    ]);
  });

  it('lets tests import test tooling but not the rest of the package', () => {
    fixture = repo({
      'packages/core/src/text/wrap.test.ts': [
        "import { it } from 'vitest';",
        "import { validateDoc } from '../schema';",
      ].join('\n'),
    });
    expect(messages(fixture.root)).toEqual([
      'packages/core/src/text/wrap.test.ts: is a self-contained module but imports "../schema", which is outside its folder',
    ]);
  });

  it('fails React in the session and the React binding in core', () => {
    fixture = repo({
      'packages/dom/src/session/gestures.ts': [
        "import { useEffect } from 'react';",
        "import { createPortal } from 'react-dom/client';",
        "import { wrap } from '@drawsmith/core';",
      ].join('\n'),
      'packages/core/src/svg/index.ts':
        "import '@drawsmith/react/styles.css';\n",
    });
    expect(messages(fixture.root)).toEqual([
      'packages/core/src/svg/index.ts: imports "@drawsmith/react/styles.css" but @drawsmith/react is not declared in its package.json',
      'packages/dom/src/session/gestures.ts: must not import react but imports "react" (no React in the session)',
      'packages/dom/src/session/gestures.ts: must not import react-dom but imports "react-dom/client" (no React in the session)',
      'packages/core/src/svg/index.ts: must not import @drawsmith/react but imports "@drawsmith/react/styles.css" (no binding in core)',
    ]);
  });

  const ENTRY_RULES: ModuleBoundaries = {
    selfContained: [],
    forbidden: [],
    entries: [
      {
        entry: 'packages/core/src/index.ts',
        mustNotReach: ['packages/core/src/ops', 'zod'],
        reason: 'reading only',
      },
    ],
  };

  it('passes an entry point that reaches nothing it must not', () => {
    fixture = repo({
      'packages/core/src/index.ts': "export * from './model';\n",
      'packages/core/src/model/index.ts': 'export const version = 1;\n',
      'packages/core/src/edit.ts': "export * from './ops';\n",
      'packages/core/src/ops/index.ts': "import 'zod/mini';\n",
    });
    expect(checkGraph(fixture.root, ENTRY_RULES).problems).toEqual([]);
  });

  it('fails an entry point that reaches a forbidden folder or package, however far', () => {
    fixture = repo({
      'packages/core/src/index.ts': "export * from './model';\n",
      'packages/core/src/model/index.ts': "export * from './deep';\n",
      'packages/core/src/model/deep.ts': [
        "import { apply } from '../ops/apply';",
        "import * as z from 'zod/mini';",
      ].join('\n'),
      'packages/core/src/ops/apply.ts': 'export const apply = 1;\n',
    });
    const problems = checkGraph(fixture.root, ENTRY_RULES).problems.map(
      p => `${p.file}: ${p.message}`
    );
    expect(problems).toEqual([
      'packages/core/src/model/deep.ts: reaches packages/core/src/ops/apply.ts, which is under packages/core/src/ops (reading only)',
      'packages/core/src/model/deep.ts: reaches the package zod through "zod/mini" (reading only)',
    ]);
  });

  it('fails an entry point that imports an entry of a package it must not', () => {
    fixture = repo({
      'packages/react/src/edit.ts': "export * from './canvas';\n",
      'packages/react/src/canvas.ts': [
        "import { layOutOverlay } from '@drawsmith/dom/overlay';",
        "import { drawOverlays } from '@drawsmith/dom/overlay/draw';",
      ].join('\n'),
    });
    const problems = checkGraph(fixture.root, {
      selfContained: [],
      forbidden: [],
      entries: [
        {
          entry: 'packages/react/src/edit.ts',
          mustNotReach: ['@drawsmith/dom/overlay/draw'],
          reason: 'drawn with React',
        },
      ],
    }).problems.map(p => `${p.file}: ${p.message}`);
    expect(problems).toEqual([
      'packages/react/src/canvas.ts: reaches the entry @drawsmith/dom/overlay/draw (drawn with React)',
    ]);
  });

  it('skips rules for folders that do not exist yet', () => {
    fixture = repo({});
    const result = checkGraph(fixture.root, RULES);
    expect(result.problems).toEqual([]);
    expect(result.skipped).toEqual([
      'packages/core/src/text',
      'packages/core/src/router',
      'packages/dom/src/snap',
      'packages/dom/src/session',
    ]);
  });
});
