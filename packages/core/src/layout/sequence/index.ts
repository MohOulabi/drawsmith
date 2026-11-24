/* The sequence layout, its own entry, `@drawsmith/core/internal/layout/sequence`,
   which layout-doc.ts loads on demand, so a page that never draws a
   sequence diagram never loads it. Its function is for layout, not
   hosts, so it is tagged @internal and left out of the declaration files. */

export { layoutSequence } from './layout-sequence';
