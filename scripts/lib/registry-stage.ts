/* The registry's files as a host receives them.

   In the repository the registry's modules reach each other through the
   `@/` alias (`@/components/ui/button`), which the gallery, the workflow
   example, the site and the tests set to `registry/src`. In a host's
   project every one of them lands under one folder of its own,
   `components/lineweight/`, which no stock shadcn project uses, so adding
   the editor never touches the host's own `components/ui/button.tsx` or
   `lib/utils.ts`. The files are delivered as `registry:file`, which the
   shadcn command writes as given: it applies none of the rewrites it makes
   to its own components (Base UI's `render` in place of `asChild`, menu
   colours, icon libraries), so they arrive the same whatever the host's
   project uses. Their imports of each other are written relative to where
   they land, so they resolve whatever alias the host's project has. */

import { posix } from 'node:path';

/** The folder of a host's project the registry's files land in. */
export const INSTALL_ROOT = 'components/lineweight';

/** Where a source file of the registry (`src/...`) lands in a host's
 *  project: `src/components/<rest>` and `src/lib/<rest>` under the
 *  install root (the second in its `lib` folder), and the stylesheet at
 *  its top. */
export function installTarget(path: string): string {
  if (path === 'src/styles/lineweight.css')
    return `${INSTALL_ROOT}/lineweight.css`;
  if (path.startsWith('src/components/'))
    return `${INSTALL_ROOT}/${path.slice('src/components/'.length)}`;
  if (path.startsWith('src/lib/'))
    return `${INSTALL_ROOT}/lib/${path.slice('src/lib/'.length)}`;
  throw new Error(`${path} has no place in a host's project`);
}

const IMPORT = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(@\/[^'"]+)\2/g;

/**
 * A source file's text with each `@/` import written relative to where
 * the file lands. `sources` is every file the registry lists, by its path
 * in the registry. Throws when an import names no listed file, since the
 * host would get a file that does not compile.
 */
export function stageSource(
  path: string,
  text: string,
  sources: ReadonlySet<string>
): string {
  const from = posix.dirname(installTarget(path));
  return text.replace(IMPORT, (_all, lead: string, quote: string, spec) => {
    const base = `src/${(spec as string).slice(2)}`;
    const found = [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find(p =>
      sources.has(p)
    );
    if (!found) throw new Error(`${path} imports ${spec}, which is not listed`);
    const target = installTarget(found).replace(/(\/index)?\.tsx?$/, '');
    let relative = posix.relative(from, target);
    if (!relative.startsWith('.')) relative = `./${relative}`;
    return `${lead}${quote}${relative}${quote}`;
  });
}
