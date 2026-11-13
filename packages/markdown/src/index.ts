/* @drawsmith/markdown: fenced `mermaid` and `drawsmith` blocks drawn as
   inline SVG at build time, at the Markdown stage (`remarkDrawsmith`, which
   MDX accepts) or the HTML stage (`rehypeDrawsmith`). */

export type { Colors } from '@drawsmith/core/svg';
export { clearDrawsmithCache } from './cache';
export type {
  DiagramEvent,
  DiagramLanguage,
  DrawsmithMarkdownOptions,
} from './draw';
export { rehypeDrawsmith } from './rehype';
export {
  type DrawsmithFigure,
  type DrawsmithFigureData,
  remarkDrawsmith,
} from './remark';
