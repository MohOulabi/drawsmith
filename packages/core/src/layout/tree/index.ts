/* The tree layout, its own entry, `@drawsmith/core/internal/layout/tree`, which
   layout-doc.ts loads on demand, so a page that never draws a tree never
   loads it. Its functions are for layout, not hosts, so they are tagged
   @internal and left out of the declaration files. */

export { layoutTree } from './layout-tree';
