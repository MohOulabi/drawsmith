/* @drawsmith/markdown: fenced `mermaid` and `drawsmith` blocks drawn as
   inline SVG at build time, at the Markdown stage (`remarkDrawsmith`, which
   MDX accepts) or the HTML stage (`rehypeDrawsmith`). */

export type { Colors } from '@drawsmith/core/theme';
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

import { remarkDrawsmith } from './remark';

/** `remarkDrawsmith`, for a host that names the plugin by the package's
 *  name, as Next.js's MDX setup does under Turbopack. */
export default remarkDrawsmith;
