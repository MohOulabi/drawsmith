/* The options every consumer that draws a document takes, with one name,
   one type and one meaning everywhere: `renderDiagram` and its two halves,
   PNG export, the viewer and its hook, the server entry, the editing
   session, the canvas, `EditorRoot`, the registry's editor,
   the Markdown plugins and the command line. Each consumer's options extend
   these rather than restate them, so a consumer that lacks one fails to
   compile. Types only: nothing here is loaded. */

import type { FontSet } from '../font-set';
import type { Kind } from '../kinds/kind';
import type { DiagramNode, Id } from '../model/types';
import type { DefaultLayout, LayoutEngine } from '../parts/layouts';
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
 * host's own definitions cannot cross from a server to a page and are not part
 * of the fingerprint a prepared drawing carries, so a host that prepares
 * on a server and draws in the browser gives both the same `shapes`,
 * `layouts`, `kinds`, `icons`, `nodeSize` and `transformScene`.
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
  /** The layout documents that name none are given: one layout for every
   *  kind of diagram (`'tree'`, `'custom:grid'`), or one for each kind
   *  listed (`{ flowchart: 'custom:dagre' }`), the kinds left out keeping
   *  the engine's own choice. A document's own `layout` always wins, the
   *  document is never changed, and a sequence diagram is always laid out
   *  as one. A name not among `layouts` is laid out layered, with a note.
   *  Absent: the engine's choice (radial for a mind map, a tree for an
   *  org chart that is one, layered otherwise). */
  defaultLayout?: DefaultLayout | undefined;
  /** The host's own diagram kinds, `custom:<name>` (see `Kind`, made with
   *  `defineKind`), which a document names as its `kind` and a group as
   *  its `layout.name`; checked as `shapes` is. A document of a kind that
   *  has a layout is laid out by it whatever its own `layout` says. A
   *  document naming a kind not given is drawn as a plain one, with a
   *  note, and is kept as it is. Absent: none. */
  kinds?: readonly Kind[] | undefined;
  /** The host's own drawing, applied to every scene once it is built: see
   *  `SceneTransform`. Keep the same function between calls. */
  transformScene?: SceneTransform | undefined;
  /** The size of nodes the host draws itself; see `NodeSizer`. */
  nodeSize?: NodeSizer | undefined;
  /** Tree layouts only: a parent with more leaf children than this sets
   *  them in a column under it, joined to a trunk, which keeps wide org
   *  charts narrow; see `LayoutDocOptions.stackLeavesOver`. Absent: leaves
   *  stay in their row. */
  stackLeavesOver?: number | undefined;
}

/** Marks by element id: a host's own words on drawn elements, for live
 *  state such as a step that is running or a line that data is passing
 *  along. A mark is one to eight words of letters, digits and hyphens,
 *  each at most 32 long, with one space between them, so CSS can match a
 *  word with `[data-drawsmith-mark~="running"]`. Marks are never part of
 *  the document. */
export type Marks = Readonly<Record<Id, string>>;

/** Marks that change, held outside the view; `createMarks` in
 *  `@drawsmith/react` makes one. */
export interface MarkStore {
  /** The mark of one element, if it has one. */
  get(id: Id): string | undefined;
  /** Every mark, as one object that stays the same until a mark
   *  changes. */
  all(): Marks;
  /** Replaces every mark: elements missing from `marks` lose theirs. */
  set(marks: Marks): void;
  /** Changes some marks; null or undefined takes an element's away. */
  update(changes: Readonly<Record<Id, string | null | undefined>>): void;
  /** Calls `listener` when the mark of element `id` changes. */
  subscribe(id: Id, listener: () => void): () => void;
  /** Calls `listener` after any mark changes. */
  listen(listener: () => void): () => void;
}

/** The marks every consumer that can show them takes, with one type
 *  everywhere: the live view, the canvas and the editors, and everything
 *  that makes a picture. */
export interface MarkOptions {
  /**
   * The host's words on drawn elements (see `Marks`), drawn as the
   * theme's `marks` style each word. A live view puts them on the page as
   * `data-drawsmith-mark` on the element's drawn groups and its content,
   * and the theme's stylesheet draws them, with no new layout or scene: a
   * store from `createMarks`, changed with `set` and `update`, renders
   * only the elements whose mark changed, and plain marks are given to
   * the view's own store whenever the object changes. Everything that
   * makes a picture (`renderDiagram`, PNG export, `StaticDiagram`, the
   * command line, the editors' exports) draws the marks it is given into
   * the scene as plain values, so the picture shows the state as a still
   * drawing; a store is read once, as it stands. A word the theme gives no
   * style is never in a picture. Absent: no marks.
   */
  marks?: Marks | MarkStore | undefined;
}

/** What a consumer that shows a picture takes besides the drawing: the
 *  colours it carries, and the host's marks. */
export interface ShowingOptions extends DrawingOptions, MarkOptions {
  /** `light` or `dark` fixes the colours; `system` follows the reader's
   *  system setting; `page` leaves every `var(--drawsmith-*)` to the page's
   *  `theme.css`, which follows a `.dark` class or `data-theme` on an
   *  ancestor. Each consumer says which it uses when absent. */
  colors?: Colors | undefined;
}
