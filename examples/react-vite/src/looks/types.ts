// What a look is: one candidate for how Drawsmith looks, shown on the looks
// page (looks.html) beside the others so they can be compared and one
// chosen.
//
// A look is a folder here, `src/looks/<id>/`, holding `look.ts`, which
// exports `look` (a `Look`). The page finds every such folder by itself, so
// adding a look is adding a folder: no shared file is edited. Anything else
// the look needs (a stylesheet, a component for a slot) goes in the same
// folder.
//
//   // src/looks/harbour/look.ts
//   import { createTheme } from '@drawsmith/core/svg';
//   import css from './look.css?inline';
//   import type { Look } from '../types';
//
//   export const look: Look = {
//     id: 'harbour',
//     name: 'Harbour',
//     intent: 'Quiet blues and thin lines ...',
//     theme: createTheme({ node: { strokeWidth: 1.2 }, light: { ... } }),
//     css,
//   };
//
// What a look may not change, so nobody spends time on it:
//
// - The diagram's typeface. The engine measures every label from the font
//   tables of the bundled family, Fustat (with Inter Arabic behind it for
//   Greek, Cyrillic and some symbols), and only that family has tables, so
//   `theme.fonts` must keep it first and a stylesheet must not
//   set `font-family` on anything inside `.drawsmith-diagram`. The chrome
//   around the diagram (the kit's panels, the page in the third view) may
//   use any font the machine already has, or a CSS stack; no font file is
//   downloaded (no `@font-face`, no `@import`, no `url()` to a font).
// - The outlines of node shapes: they come from the shape registry. Their
//   corner radii are the theme's (`node.radii`), and a scene transform may
//   add marks to what is drawn, but neither may make a shape larger than
//   the box layout gave it.
// - Motion. Nothing may move for a reader who prefers reduced motion, and
//   otherwise motion stays short and calm: fades and small slides only.
// - Contrast. Text against its background meets 4.5 to 1, in light and in
//   dark; the page's check runs axe over every view of every look.
// - Direction. Every look works right to left: use logical properties
//   (`margin-inline-start`, `inset-inline-end`, `text-align: start`), never
//   left and right.
// - Scope. A look's stylesheet applies only while it is chosen: every
//   selector starts with `[data-look="<id>"]`, the attribute the page sets
//   on its stage, and nothing selects `:root`, `html`, `body` or the page's
//   own bar. The check fails a rule that matches anything while another
//   look is chosen.

import type { SceneTransform, Theme } from '@drawsmith/core/svg';
import type { ColorPickerProps, EditorProps } from '@drawsmith/react/ui';
import type { ComponentType, ReactElement } from 'react';

/**
 * One look. The page gives `theme` to every diagram and to the editor, so
 * the engine measures and draws with it (its sizes change the layout), and
 * scopes its colours to the stage; it adds `css` to the page; it sets
 * `data-look="<id>"` on the stage, with `data-theme` (`light` or `dark`),
 * `dir` (`ltr` or `rtl`) and `data-view` (`editor`, `types` or `page`)
 * beside it.
 */
export interface Look {
  /** The folder's name: lower case letters, digits and hyphens. It is the
   *  value of `?look=` and of `data-look`. */
  id: string;
  /** What the page calls it, in a few words. */
  name: string;
  /** Two or three sentences on what the look is after and why, for the
   *  person choosing. */
  intent: string;
  /**
   * The theme, made with `createTheme` from `@drawsmith/core/svg` (start
   * from the default and change what the look needs). What it holds:
   *
   * - `light` and `dark`: each mode's colours as hex values. `background`
   *   is the canvas behind everything, `surface` what tints are mixed
   *   into and what nodes and panels sit on, `ink` the text, `muted`
   *   secondary text, `edge` lines that name no colour, `selection` the
   *   editor's selection and focus colour, `guide` its snap guides, and
   *   `palette` the eight named colours (`teal`, `indigo`, `amber`,
   *   `rose`, `emerald`, `slate`, `violet`, `sky`) a diagram can use.
   * - `tint`: how much of a palette colour goes into a node's fill
   *   (`soft`, into the surface) and a frame's fill (`faint`, into the
   *   background), from 0 to 1.
   * - `node`: label size, weight and line height, padding round the label,
   *   widest label line before wrapping, outline width, the colour a node
   *   gets when it names none, and icon sizes and gaps.
   * - `edge`: label size and weight, line width, the radius of corners on
   *   right-angled lines, the dash of dashed lines, the padding and corner
   *   radius of a label's backing, widest label, arrowhead scale.
   * - `frame` (groups): title size and weight, outline width, corner
   *   radius, dash (empty for solid), title inset, default colour.
   * - `compartment` (class and ER boxes): title, row and stereotype text,
   *   vertical padding, widest row, column gap.
   * - `sequence`: the fragment tab's text and size, guard text, the
   *   lifeline stem's width and dash, the destroy cross and the actor
   *   figure's size.
   * - `canvasPadding`: room round the drawing.
   * - `fonts`: the CSS stacks for `sans` (labels), `serif`, `mono` and
   *   `rounded`. Keep `Fustat` first in each one a diagram's labels use;
   *   see the rules above.
   *
   * Every size is in canvas units (one unit is one CSS pixel at 100%).
   * The colours reach the page as `--drawsmith-*` custom properties
   * (`--drawsmith-bg`, `-surface`, `-ink`, `-muted`, `-edge`,
   * `-selection`, `-guide`, `-font`, `-font-<key>`, and for each palette
   * key `--drawsmith-<key>`, `-<key>-soft` and `-<key>-faint`).
   */
  theme: Theme;
  /**
   * The look's stylesheet, as text: `import css from './look.css?inline'`.
   * Every selector starts with `[data-look="<id>"]`. What it can style:
   *
   * - The kit's own tokens, set on `[data-look="<id>"]`:
   *   `--drawsmith-ui-radius`, `--drawsmith-ui-gap`, `--drawsmith-ui-target`
   *   (the least size of anything pressed), `--drawsmith-ui-font-size`,
   *   `--drawsmith-ui-fade` (the length of a fade) and
   *   `--drawsmith-ui-layer`.
   * - The kit's parts, by class: `drawsmith-ui-editor` (with `-frame`,
   *   `-bar`, `-start`, `-end`, `-stage`, `-corner`, `-actions`, `-label`,
   *   `-heading`, `-inspector`, `-layers`), `drawsmith-ui-toolbar`,
   *   `-group`, `-separator`, `-button`, `-icon`, `-tooltip`,
   *   `-tooltip-keys`, `drawsmith-ui-palette` (`-search`, `-search-field`,
   *   `-search-icon`, `-list`, `-item`, `-shape`, `-label`, `-empty`),
   *   `drawsmith-ui-inspector`, `-section`, `-section-title`, `-field`,
   *   `-field-label`, `-field-note`, `-input`, `-check`, `-choices`,
   *   `-choice`, `-swatches`, `-swatch`, `-color`, `-arrange`,
   *   `drawsmith-ui-layers`, `-layer`, `-layer-name`, `-layer-kind`,
   *   `-layer-toggle`, `-layer-twisty`, `-layer-rename`,
   *   `drawsmith-ui-minimap` (`-panel`, `-frame`, `-view`, `-toggle`),
   *   `drawsmith-ui-zoom-level`, `drawsmith-ui-menu`, `-menuitem`,
   *   `-menuitem-icon`, `-menuitem-label`, `-menuitem-keys`,
   *   `-menu-separator`, `drawsmith-ui-command-palette` (`-field`,
   *   `-list`, `-item`, `-label`, `-keys`, `-empty`), `drawsmith-ui-dialog`
   *   (`-head`, `-title`, `-close`, `-body`, `-label`, `-text`, `-said`,
   *   `-summary`, `-notes`, `-error`, `-actions`, `-primary`),
   *   `drawsmith-ui-file`, `drawsmith-ui-file-input`, `drawsmith-ui-place`.
   * - Their states, as attributes: `data-active`, `data-pressed`,
   *   `data-selected`, `data-checked`, `data-disabled`, `data-armed`,
   *   `data-hidden`, `data-busy`, `data-touch`, `data-narrow`,
   *   `data-collapsed`, `data-over`, `data-orientation`, `data-flip`, and
   *   `data-drawsmith-region` and `data-drawsmith-side` on the editor's
   *   regions.
   * - The canvas and the viewer: `.drawsmith-canvas`, `.drawsmith-view`,
   *   `.drawsmith-diagram` (the `<svg>`; colours only, never its fonts),
   *   `.drawsmith-text-field` (the field a label is typed into), and
   *   inside the drawing `[data-drawsmith-kind]` and `[data-drawsmith-part]`
   *   for colours and strokes, though the theme is the better place.
   * - The page's own parts in each view: `.looks-stage` (the root),
   *   `.looks-editor`, `.looks-gallery`, `.looks-card`, `.looks-card-title`,
   *   `.looks-card-note`, `.looks-article`, `.looks-figure`,
   *   `.looks-caption`, `.looks-chat`, `.looks-message`, `.looks-reply`.
   */
  css?: string;
  /**
   * A drawing of the look's own, given to every diagram and to the editor
   * with the theme: a function from the built scene to the scene to draw
   * (see `SceneTransform` in `@drawsmith/core/svg`), for what no theme
   * value and no stylesheet can say, such as a second outline or an
   * underline. Define it once in `look.ts`, not inside a component. Absent:
   * the scene as built; `today` has none.
   */
  transformScene?: SceneTransform;
  /** Pieces of the kit the look fills itself, where the kit leaves a
   *  slot. Absent: the kit's own parts. */
  kit?: LookKit;
  /** The page around the diagrams in the gallery and the article. Absent:
   *  what the page uses for today's look. */
  page?: LookPage;
}

/**
 * The slots of the kit's `Editor` a look may fill. Each region takes an
 * element built from the kit's own parts (`Toolbar`, `Palette`, `Inspector`,
 * `LayersPanel`, `Minimap`, `ZoomControls`, `ContextMenu`, `CommandPalette`,
 * `ImportButton`, `ExportButton` from `@drawsmith/react/ui`), usually the
 * same part with a `className` (a string, or a function of the part's
 * state), or one of the look's own written with the hooks from
 * `@drawsmith/react/edit`. A region left out is the kit's own. Elements are
 * written in a `.tsx` file beside `look.ts`.
 */
export interface LookKit {
  /** Classes for the editor's root, a string or a function of its state
   *  (`narrow`, `touch`). */
  className?: EditorProps['className'];
  toolbar?: ReactElement;
  palette?: ReactElement;
  inspector?: ReactElement;
  layers?: ReactElement;
  minimap?: ReactElement;
  zoomControls?: ReactElement;
  contextMenu?: ReactElement;
  commandPalette?: ReactElement;
  importButton?: ReactElement;
  /** In place of the page's export button, which offers PNG besides the
   *  kit's formats. */
  exportButton?: ReactElement;
  /** A colour picker of the look's own, which the inspector shows beside
   *  the theme's swatches (`Inspector`'s `colorPicker` slot). Used only
   *  when `inspector` is not given. */
  colorPicker?: ComponentType<ColorPickerProps>;
}

/**
 * The page the diagrams sit in, in the gallery and the article: a guest's
 * host. Each value is CSS. Colours may name the theme's variables
 * (`var(--drawsmith-bg)`), which follow the mode, or give both modes with
 * `light-dark(<light>, <dark>)`; check the contrast of both.
 */
export interface LookPage {
  /** Behind everything. Absent: `var(--drawsmith-bg)`. */
  background?: string;
  /** Body text. Absent: `var(--drawsmith-ink)`. */
  ink?: string;
  /** Captions and notes. Absent: `var(--drawsmith-muted)`. */
  muted?: string;
  /** The body text's family: one the machine has, or a stack. Absent:
   *  `var(--drawsmith-font), sans-serif`. */
  font?: string;
  /** Headings' family. Absent: the body's. */
  headingFont?: string;
  /** Body text size. Absent: `15px`. */
  size?: string;
  /** Line height. Absent: `1.6`. */
  leading?: string;
  /** The article's column. Absent: `68ch`. */
  measure?: string;
}
