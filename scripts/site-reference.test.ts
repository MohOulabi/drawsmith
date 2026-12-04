/* The docs' reference area is whole: every public export of every entry
   point of every package, read from the built declarations (build first),
   has an entry on a reference page, or points from the entry that passes
   it on to its home. Every page the reference lists has its MDX file, and
   no MDX file under the reference names a page the reference does not
   have. The data is made as the site makes it, from the site's folder. */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const SITE = join(import.meta.dirname, '../site');
const CONTENT = join(SITE, 'content/docs/reference');

type Model = Awaited<
  ReturnType<typeof import('../site/lib/reference/build-model').buildModel>
>;
let model: Model;
let exported: { entry: string; name: string }[];

beforeAll(async () => {
  // The site's reference code reads paths from the site's folder.
  process.chdir(SITE);
  const { buildModel, referencePackages } = await import(
    '../site/lib/reference/build-model'
  );
  const { exportsOf } = await import('../site/lib/reference/api');
  model = await buildModel();
  exported = referencePackages().flatMap(pkg =>
    pkg.entries.flatMap(entry =>
      [...exportsOf(entry.types).keys()].map(name => ({
        entry: entry.name,
        name,
      }))
    )
  );
}, 120_000);

describe('the reference area', () => {
  it('has an entry for every public export of every entry point', () => {
    const items = model.packages.flatMap(p =>
      p.pages.flatMap(page => page.groups.flatMap(g => g.items))
    );
    const covered = new Set<string>();
    for (const item of items) {
      covered.add(`${item.entry}:${item.name}`);
      for (const other of item.alsoFrom) covered.add(`${other}:${item.name}`);
    }
    const missing = exported
      .filter(e => !covered.has(`${e.entry}:${e.name}`))
      .map(e => `${e.entry} ${e.name}`);
    expect(model.unplaced).toEqual([]);
    expect(missing).toEqual([]);
    expect(exported.length).toBeGreaterThan(1000);
    // A name passed on from another package points at its home.
    for (const item of items.filter(i => i.passedOn))
      expect(item.passedOn?.href, item.name).toMatch(/^\/docs\/reference\//);
  });

  it('gives each entry an anchor of its own on its page', () => {
    for (const pkg of model.packages)
      for (const page of pkg.pages) {
        const names = page.groups.flatMap(g => g.items.map(i => i.name));
        expect(new Set(names).size, page.address).toBe(names.length);
      }
  });

  it('has an MDX page for every page it lists, and no other', () => {
    const want = new Set<string>();
    for (const pkg of model.packages) {
      want.add(`${pkg.id}/index.mdx <ReferenceHub pkg='${pkg.id}' />`);
      for (const page of pkg.pages)
        want.add(
          `${pkg.id}/${page.slug}.mdx <ReferencePage pkg='${pkg.id}' page='${page.slug}' />`
        );
    }
    const have = new Set<string>();
    for (const folder of readdirSync(CONTENT, { withFileTypes: true })) {
      if (!folder.isDirectory()) continue;
      for (const file of readdirSync(join(CONTENT, folder.name))) {
        if (!file.endsWith('.mdx')) continue;
        const text = readFileSync(join(CONTENT, folder.name, file), 'utf8');
        const tag = /<Reference(Hub|Page)\b[^>]*\/>/.exec(text)?.[0] ?? '';
        have.add(`${folder.name}/${file} ${tag}`);
      }
      const meta = JSON.parse(
        readFileSync(join(CONTENT, folder.name, 'meta.json'), 'utf8')
      ) as { pages: string[] };
      const pkg = model.packages.find(p => p.id === folder.name);
      expect(meta.pages, folder.name).toEqual([
        'index',
        ...(pkg?.pages.map(p => p.slug) ?? []),
      ]);
    }
    expect([...have].sort()).toEqual([...want].sort());
  });
});
