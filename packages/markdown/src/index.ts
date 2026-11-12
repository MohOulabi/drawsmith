/* @drawsmith/markdown: fenced `mermaid` and `drawsmith` blocks drawn as
   inline SVG at build time, at the Markdown stage (`remarkDrawsmith`, which
   MDX accepts) or the HTML stage (`rehypeDrawsmith`). */

export { clearDrawsmithCache } from './cache';
export type {
  DiagramEvent,
  DiagramLanguage,
  DiagramTheme,
  DrawsmithOptions,
} from './draw';
export { type FenceOptions, parseMeta } from './meta';
export type { FileLike } from './page';
export { rehypeDrawsmith } from './rehype';
export {
  type DrawsmithFigure,
  type DrawsmithFigureData,
  remarkDrawsmith,
} from './remark';
