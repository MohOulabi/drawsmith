/* The registry's manifest, registry/registry.json, against its source: what
   `shadcn build` reads must list every file once, with the packages and the
   other items each one imports, or a host who adds an item gets a file that
   does not compile. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importsOf, packageName } from './lib/graph';

const REGISTRY = join(import.meta.dirname, '..', 'registry');
const NAMESPACE = '@lineweight/';

interface Item {
  name: string;
  type: string;
  dependencies?: string[];
  registryDependencies?: string[];
  files: { path: string; type: string; target?: string }[];
}

const manifest = JSON.parse(
  readFileSync(join(REGISTRY, 'registry.json'), 'utf8')
) as { name: string; items: Item[] };
const workspace = JSON.parse(
  readFileSync(join(REGISTRY, 'package.json'), 'utf8')
) as { dependencies?: Record<string, string> };

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory()
      ? walk(join(dir, entry.name))
      : [relative(REGISTRY, join(dir, entry.name)).split('\\').join('/')]
  );
}

// Which item each file belongs to.
const owner = new Map<string, string>();
for (const item of manifest.items)
  for (const file of item.files) owner.set(file.path, item.name);

/* The file an `@/` import names, as the registry's tsconfig resolves it. */
function resolveAlias(specifier: string): string | undefined {
  const base = `src/${specifier.slice(2)}`;
  return [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find(path =>
    owner.has(path)
  );
}

describe('registry.json', () => {
  it('lists every source file once, and only files that exist', () => {
    const listed = manifest.items.flatMap(item => item.files.map(f => f.path));
    expect(new Set(listed).size).toBe(listed.length);
    expect([...listed].sort()).toEqual(walk(join(REGISTRY, 'src')).sort());
    for (const path of listed)
      expect(existsSync(join(REGISTRY, path))).toBe(true);
  });

  it("names each item's packages and items as its files import them", () => {
    for (const item of manifest.items) {
      const packages = new Set<string>();
      const items = new Set<string>();
      for (const file of item.files) {
        const source = readFileSync(join(REGISTRY, file.path), 'utf8');
        for (const specifier of importsOf(source)) {
          if (specifier.startsWith('@/')) {
            const path = resolveAlias(specifier);
            expect(path, `${file.path} imports ${specifier}`).toBeDefined();
            const other = owner.get(path ?? '');
            if (other && other !== item.name) items.add(NAMESPACE + other);
            continue;
          }
          if (specifier.startsWith('.')) continue;
          const name = packageName(specifier) ?? specifier;
          if (name !== 'react' && name !== 'react-dom') packages.add(name);
        }
      }
      if (item.type === 'registry:style')
        expect(item.dependencies ?? []).toEqual([
          '@fontsource-variable/fustat',
          '@fontsource/cascadia-mono',
        ]);
      else
        expect([...(item.dependencies ?? [])].sort(), item.name).toEqual(
          [...packages].sort()
        );
      // Utilities carry the stylesheet, so every component brings it.
      if (item.name === 'utils') items.add(`${NAMESPACE}lineweight`);
      expect([...(item.registryDependencies ?? [])].sort(), item.name).toEqual(
        [...items].sort()
      );
    }
  });

  it('depends only on items it has and packages its workspace declares', () => {
    const names = new Set(manifest.items.map(item => NAMESPACE + item.name));
    const declared = new Set(Object.keys(workspace.dependencies ?? {}));
    for (const item of manifest.items) {
      for (const dependency of item.registryDependencies ?? [])
        expect(names.has(dependency), dependency).toBe(true);
      for (const dependency of item.dependencies ?? [])
        expect(declared.has(dependency), dependency).toBe(true);
    }
  });

  it('carries no icon library: the icons are its own', () => {
    const icons =
      /lucide|phosphor|heroicons|tabler|radix-ui\/react-icons|react-icons|hugeicons/;
    for (const dependency of Object.keys(workspace.dependencies ?? {}))
      expect(dependency).not.toMatch(icons);
    for (const item of manifest.items)
      for (const dependency of item.dependencies ?? [])
        expect(dependency).not.toMatch(icons);
  });
});
