import { afterEach, describe, expect, it } from 'vitest';
import {
  type Fixture,
  makeFixture,
  ROOT_MANIFEST,
  workspacePackage,
} from './fixture';
import {
  checkLicences,
  type InstalledPackage,
  judge,
  type LicencePolicy,
} from './licences';
import { parseSpdx } from './spdx';

const POLICY: LicencePolicy = {
  allowed: ['MIT', 'Apache-2.0', 'ISC', 'Zlib'],
  exceptions: [
    {
      package: 'elkjs',
      licence: 'EPL-2.0',
      scope: 'anywhere',
      reason: 'decided',
    },
    {
      package: 'lightningcss*',
      licence: 'MPL-2.0',
      scope: 'not-shipped',
      reason: 'build tool',
    },
    {
      package: 'libvips',
      licence: 'LGPL-3.0-or-later',
      scope: 'not-shipped',
      reason: 'native binary of a dev tool',
    },
  ],
};

function pkg(
  name: string,
  licence: string | undefined,
  shipped = true
): InstalledPackage {
  return {
    name,
    version: '1.0.0',
    dir: `/x/${name}`,
    licence,
    shipped,
    workspace: false,
  };
}

describe('parseSpdx', () => {
  it('binds AND tighter than OR', () => {
    expect(parseSpdx('MIT OR Apache-2.0 AND Zlib')).toEqual({
      kind: 'or',
      left: { kind: 'licence', id: 'MIT' },
      right: {
        kind: 'and',
        left: { kind: 'licence', id: 'Apache-2.0' },
        right: { kind: 'licence', id: 'Zlib' },
      },
    });
  });

  it('reads parentheses and WITH', () => {
    expect(parseSpdx('(MIT AND Zlib)').kind).toBe('and');
    expect(parseSpdx('Apache-2.0 WITH LLVM-exception')).toEqual({
      kind: 'licence',
      id: 'Apache-2.0',
      exception: 'LLVM-exception',
    });
  });

  it('rejects what is not an expression', () => {
    for (const text of ['', 'MIT OR', '(MIT', 'SEE LICENSE IN LICENSE.md']) {
      expect(() => parseSpdx(text)).toThrow();
    }
  });
});

describe('judge', () => {
  it('allows permissive licences and expressions', () => {
    expect(judge(pkg('a', 'MIT'), POLICY).status).toBe('allowed');
    expect(judge(pkg('a', '(MIT AND Zlib)'), POLICY).status).toBe('allowed');
    expect(judge(pkg('a', 'MIT OR GPL-3.0'), POLICY).status).toBe('allowed');
  });

  it('fails AND with copyleft, and copyleft alone', () => {
    expect(judge(pkg('a', 'MIT AND GPL-3.0'), POLICY).status).toBe('denied');
    for (const id of ['GPL-2.0', 'LGPL-2.1+', 'AGPL-3.0-only', 'GPL-3.0+']) {
      expect(judge(pkg('a', id), POLICY).status).toBe('denied');
    }
  });

  it('fails a missing or unreadable licence', () => {
    expect(judge(pkg('a', undefined), POLICY).status).toBe('denied');
    expect(judge(pkg('a', 'SEE LICENSE IN x'), POLICY).status).toBe('denied');
  });

  it('applies a named exception only to its package and licence', () => {
    const elk = judge(pkg('elkjs', 'EPL-2.0 OR GPL-3.0-or-later'), POLICY);
    expect(elk.status).toBe('exception');
    expect(judge(pkg('other', 'EPL-2.0'), POLICY).status).toBe('denied');
    expect(judge(pkg('elkjs', 'MPL-2.0'), POLICY).status).toBe('denied');
  });

  it('keeps not-shipped exceptions out of what packages ship', () => {
    expect(
      judge(pkg('lightningcss-x64', 'MPL-2.0', false), POLICY).status
    ).toBe('exception');
    expect(judge(pkg('lightningcss', 'MPL-2.0', true), POLICY).status).toBe(
      'denied'
    );
    expect(
      judge(pkg('libvips', 'LGPL-3.0-or-later', false), POLICY).status
    ).toBe('exception');
    expect(
      judge(pkg('libvips', 'LGPL-3.0-or-later', true), POLICY).status
    ).toBe('denied');
  });
});

describe('checkLicences', () => {
  let fixture: Fixture | undefined;
  afterEach(() => fixture?.remove());

  /* Bun's isolated layout: packages live in node_modules/.bun/<key>/
     node_modules/<name>, and their dependencies are symlinked beside them. */
  function isolatedTree(deepLicence: string): Fixture {
    return makeFixture(
      {
        'package.json': ROOT_MANIFEST,
        'packages/lib/package.json': workspacePackage('@drawsmith/lib', {
          dependencies: { wrapper: '1.0.0' },
          devDependencies: { tool: '1.0.0' },
        }),
        'node_modules/.bun/wrapper@1.0.0/node_modules/wrapper/package.json': {
          name: 'wrapper',
          version: '1.0.0',
          license: 'MIT',
          dependencies: { deep: '1.0.0' },
        },
        'node_modules/.bun/deep@1.0.0/node_modules/deep/package.json': {
          name: 'deep',
          version: '1.0.0',
          license: deepLicence,
        },
        'node_modules/.bun/tool@1.0.0/node_modules/tool/package.json': {
          name: 'tool',
          version: '1.0.0',
          license: 'MPL-2.0',
        },
      },
      {
        'packages/lib/node_modules/wrapper':
          'node_modules/.bun/wrapper@1.0.0/node_modules/wrapper',
        'packages/lib/node_modules/tool':
          'node_modules/.bun/tool@1.0.0/node_modules/tool',
        'node_modules/.bun/wrapper@1.0.0/node_modules/deep':
          'node_modules/.bun/deep@1.0.0/node_modules/deep',
      }
    );
  }

  it('follows the isolated store transitively and fails shipped GPL', () => {
    fixture = isolatedTree('GPL-3.0-only');
    const report = checkLicences(fixture.root, POLICY);
    const denied = report.findings.filter(f => f.verdict.status === 'denied');
    expect(denied.map(f => [f.pkg.name, f.pkg.shipped, f.pkg.via])).toEqual([
      ['deep', true, '@drawsmith/lib'],
      ['tool', false, undefined],
    ]);
  });

  it('passes a clean tree and reports dev dependencies as not shipped', () => {
    fixture = isolatedTree('ISC');
    const report = checkLicences(fixture.root, {
      ...POLICY,
      exceptions: [
        ...POLICY.exceptions,
        {
          package: 'tool',
          licence: 'MPL-2.0',
          scope: 'not-shipped',
          reason: 'x',
        },
      ],
    });
    expect(report.findings.filter(f => f.verdict.status === 'denied')).toEqual(
      []
    );
    expect(report.missing).toEqual([]);
    const names = report.findings.map(f => [f.pkg.name, f.pkg.shipped]);
    expect(names).toContainEqual(['deep', true]);
    expect(names).toContainEqual(['tool', false]);
  });

  it('reports a required dependency that is not installed', () => {
    fixture = makeFixture({
      'package.json': ROOT_MANIFEST,
      'packages/lib/package.json': workspacePackage('@drawsmith/lib', {
        dependencies: { absent: '1.0.0' },
      }),
    });
    expect(checkLicences(fixture.root, POLICY).missing).toEqual([
      'absent (needed by @drawsmith/lib, via @drawsmith/lib)',
    ]);
  });
});
