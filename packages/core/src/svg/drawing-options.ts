/* The options every consumer that draws a document takes, with one name,
   one type and one meaning everywhere: `renderDiagram` and its two halves,
   PNG export, the viewer and its hook, the server entry, the editing
   session, the canvas, `EditorRoot`, the kit's and the registry's editors,
   the Markdown plugins and the command line. Each consumer's options extend
   these rather than restate them, so a consumer that lacks one fails to
   compile. Types only: nothing here is loaded. */

import type { FontSet } from '../font-set';
import type { DiagramNode } from '../model/types';
import type { LayoutEngine } from '../parts/layouts';
import type { ShapeDefinition } from '../shapes/types';
import type { Colors, Theme } from '../theme';
import type { IconSet } from './icons';
import type { SceneTransform } from './scene/transform';

/** The size of a node whose drawing is the host's own (custom content in a
 *  React view), for nodes the document gives no `w` and `h`: layout then
 *  makes room for that size instead of fitting the label. The document's
 *  own `w` and `h` win; undefined leaves the node to its label. */
export type NodeSizer = (
  node: DiagramNode
) => { w: number; h: number } | undefined;

/**
 * What every consumer that draws a document takes. Functions and the
 * host's own parts cannot cross from a server to a page and are not part
 * of the fingerprint a prepared drawing carries, so a host that prepares
 * on a server and draws in the browser gives both the same `shapes`,
 * `layouts`, `icons`, `nodeSize` and `transformScene`.
 */
export interface DrawingOptions {
  /** The theme to measure and draw with, from `createTheme`: its sizes,
   *  weights and paddings decide the layout, and its colours the look.
   *  Absent: the default theme. */
  theme?: Theme | undefined;
  /** The host's own fonts, from `createFontSet` in
   *  `@drawsmith/core/font-set`: text in their families, or in a theme key
   *  the set gives, is measured from the set's tables, and the theme's
   *  stacks for its keys name its families first. A page needs the set's
   *  `@font-face` rules (`fontFaceCss`). Absent: the bundled faces. */
  fontSet?: FontSet | undefined;
  /** The icons nodes are drawn with, such as a set from
   *  `@drawsmith/icons`. Absent: none, and nodes are drawn as if they had
   *  no icon. */
  icons?: IconSet | undefined;
  /** The host's own shapes, `custom:<name>`, which a node names as its
   *  `shape`; the built-ins are always there. Keep the same array between
   *  calls: it is checked and made ready once. A list that cannot be used
   *  (a definition that is not valid, a built-in's name, a name twice)
   *  fails the drawing with a message naming each problem. Absent: the
   *  built-ins alone. */
  shapes?: readonly ShapeDefinition[] | undefined;
  /** The host's own layouts, `custom:<name>`, which a document asks for as
   *  its `layout`; checked as `shapes` is. A document asking for a layout
   *  not given is laid out layered, with a note. Absent: none. */
  layouts?: readonly LayoutEngine[] | undefined;
  /** The host's own drawing, applied to every scene once it is built: see
   *  `SceneTransform`. Keep the same function between calls. */
  transformScene?: SceneTransform | undefined;
  /** The size of nodes the host draws itself; see `NodeSizer`. */
  nodeSize?: NodeSizer | undefined;
  /** Tree layouts only: a parent with more leaf children than this sets
   *  them in a column under it, joined to a trunk, which keeps wide org
   *  charts narrow; see `LayoutDocOptions.stackLeaves`. Absent: leaves
   *  stay in their row. */
  stackLeaves?: number | undefined;
}

/** What a consumer that shows a picture takes besides the drawing: the
 *  colours it carries. */
export interface ShowingOptions extends DrawingOptions {
  /** `light` or `dark` fixes the colours; `system` follows the reader's
   *  system setting; `page` leaves every `var(--drawsmith-*)` to the page's
   *  `theme.css`, which follows a `.dark` class or `data-theme` on an
   *  ancestor. Each consumer says which it uses when absent. */
  colors?: Colors | undefined;
}
