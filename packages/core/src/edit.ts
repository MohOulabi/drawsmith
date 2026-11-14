/* The `@drawsmith/core/edit` entry point: everything that changes a document.
   A page that only reads and draws a diagram never loads it. */
export * from './commands';
/** The layout a document is laid out with, which the editor asks to
 *  leave layout's own label places alone. @internal */
export { layoutOf } from './model/layout-of';
export * from './ops';
export * from './parts/commands';
export type { EditingOptions } from './parts/editing-options';
export * from './store';
