/* Dependency and boundary check over packages/*.

   Package level:
   - every @drawsmith/* import in a package's source is declared in its
     package.json (test files may use devDependencies);
   - nothing in packages/* imports from apps/ or registry/, by path or by
     name.

   Folder level, from scripts/module-boundaries.json:
   - a self-contained module imports nothing from outside its own folder,
     except the packages its rule allows;
   - a folder never imports the packages its rule forbids (no React in
     @drawsmith/dom, no @drawsmith/react in core);
   - an entry point never reaches, through its imports, what its rule keeps
     out of it (no editing code and no zod behind core's main entry),
     counting only the imports that bring code, so a type-only import or
     re-export reaches nothing;
   - a folder outside the packages (the registry) reaches them only by the
     entry names they publish.
   - a folder outside the packages (the examples' sources and scripts, the
     registry) declares in its own package.json every package it imports,
     Drawsmith's or anyone's.
   Rules for folders that do not exist yet are skipped.

   The rules live in scripts/lib/graph.ts.

   Usage: bun scripts/check-graph.ts [--root <repository root>] */
import { join, resolve } from 'node:path';
import { checkGraph, readBoundaries } from './lib/graph';
import { argument } from './lib/workspace';

const ROOT = resolve(argument('root') ?? join(import.meta.dir, '..'));
const boundaries = readBoundaries(join(ROOT, 'scripts/module-boundaries.json'));
const result = checkGraph(ROOT, boundaries);

console.log(
  `Checked ${result.packages} packages, ${result.files} source files.\n` +
    `Folder rules applied: ${result.applied.join(', ') || 'none'}.\n` +
    `Not present yet: ${result.skipped.join(', ') || 'none'}.`
);
if (result.problems.length > 0) {
  console.error(
    `\nDependency and boundary check failed:\n- ${result.problems
      .map(p => `${p.pkg}${p.file ? ` (${p.file})` : ''} ${p.message}`)
      .join('\n- ')}`
  );
  process.exit(1);
}
console.log('\nDependency and boundary check passed.');
