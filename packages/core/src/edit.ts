/* The `@drawsmith/core/edit` entry point: everything that changes a document.
   A page that only reads and draws a diagram never loads it. */
export * from './commands';
export * from './ops';
export * from './parts/commands';
export type { EditingOptions } from './parts/editing-options';
export * from './store';
