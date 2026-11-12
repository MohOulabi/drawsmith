/* The kit's own words, in a dictionary of its own beside the editor's.
   Command titles, tool names and shape names are the editor's and are
   read from `useLabels()`; only what the kit adds is here. Strings that
   hold a number are functions, so a language with more plural forms than
   English writes each one. */

import {
  type Context,
  createContext,
  type ReactNode,
  useContext,
  useMemo,
} from 'react';

/**
 * Everything the kit says that the editor's dictionary does not. Every key
 * is required, so a full dictionary for another language that misses one
 * does not compile.
 */
export interface UiLabels {
  /** The toolbar's accessible name. */
  readonly toolbar: string;
  /** Names of the toolbar's groups. */
  readonly groupTools: string;
  readonly groupHistory: string;
  readonly groupArrange: string;
  readonly undo: string;
  readonly redo: string;
  /** For a lock button or menu item, by what it would do. */
  readonly lock: string;
  readonly unlock: string;
  /** The palette's accessible name. */
  readonly palette: string;
  /** The search field's name and placeholder. */
  readonly search: string;
  readonly searchPlaceholder: string;
  /** Shown when the search leaves nothing. */
  readonly noMatch: string;
  /** Said when the search changes what is shown. */
  shapesShown(count: number): string;
  /** The zoom controls' accessible name. */
  readonly zoom: string;
  readonly zoomIn: string;
  readonly zoomOut: string;
  readonly fit: string;
  readonly fitSelection: string;
  /** A zoom as a person reads it, such as `100%`. */
  percent(zoom: number): string;
  /** The name of the button that shows the zoom and opens its menu. */
  zoomLevel(percent: string): string;
  /** The context menu's accessible name, by how many elements it acts on
   *  (0 on empty canvas). */
  menu(count: number): string;
  readonly cut: string;
  readonly copy: string;
  /** The inspector's accessible name. */
  readonly inspector: string;
  /** The inspector's section headings. */
  readonly sectionText: string;
  readonly sectionShape: string;
  readonly sectionColour: string;
  readonly sectionLine: string;
  readonly sectionPlace: string;
  readonly sectionFrame: string;
  readonly sectionDiagram: string;
  /** The inspector's field names. */
  readonly label: string;
  readonly title: string;
  readonly font: string;
  readonly fontSize: string;
  readonly fontWeight: string;
  readonly shape: string;
  readonly icon: string;
  readonly radius: string;
  readonly fill: string;
  /** The colour of a node's outline or an edge's line. */
  readonly stroke: string;
  readonly textColour: string;
  readonly strokeWidth: string;
  readonly dashed: string;
  readonly routing: string;
  /** The markers at an edge's start and end. */
  readonly fromHead: string;
  readonly toHead: string;
  readonly x: string;
  readonly y: string;
  readonly width: string;
  readonly height: string;
  readonly collapsed: string;
  readonly direction: string;
  readonly background: string;
  /** What a field shows when the selected elements differ. */
  readonly mixed: string;
  /** The choice that clears a colour, so the theme's default applies. */
  readonly byDefault: string;
  readonly noIcon: string;
  /** The name of a palette key (`teal`). */
  colourName(key: string): string;
  /** The name of a font key (`sans`). */
  fontName(key: string): string;
  /** The name of a font weight (400). */
  weightName(weight: number): string;
  /** The name of an edge routing (`orthogonal`). */
  routingName(routing: string): string;
  /** The name of an edge end marker (`solid`). */
  headName(head: string): string;
  /** The name of a flow direction (`TB`). */
  directionName(direction: string): string;
  /** The name of an alignment (`left`, `centerX`, `middleY`). */
  alignName(edge: string): string;
  /** The name of spacing evenly along an axis (`h` or `v`). */
  distributeName(axis: string): string;
  /** For a hide or show button, by what it would do. */
  readonly hide: string;
  readonly show: string;
  /** The layers panel's accessible name. */
  readonly layers: string;
  /** The name of the field that renames an element in the layers panel. */
  rename(name: string): string;
}

/** A part of the kit's dictionary; the rest stays English. */
export type UiLabelsInput = Partial<UiLabels>;

/** A name with its first letter in capitals: `teal` reads `Teal`. */
function capital(name: string): string {
  const s = String(name);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** A name from a table, else the key with a capital. */
function named(
  table: Readonly<Record<string, string>>
): (key: string | number) => string {
  return key => table[key] ?? capital(String(key));
}

/** The kit's own English. */
export const DEFAULT_UI_LABELS: UiLabels = {
  toolbar: 'Editing tools',
  groupTools: 'Tools',
  groupHistory: 'History',
  groupArrange: 'Arrange',
  undo: 'Undo',
  redo: 'Redo',
  lock: 'Lock',
  unlock: 'Unlock',
  palette: 'Shapes',
  search: 'Search shapes',
  searchPlaceholder: 'Search shapes',
  noMatch: 'No shapes match',
  shapesShown: n => (n === 1 ? '1 shape' : `${n} shapes`),
  zoom: 'Zoom',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  fit: 'Fit',
  fitSelection: 'Fit selection',
  percent: zoom => `${Math.round(zoom * 100)}%`,
  zoomLevel: percent => `Zoom level ${percent}`,
  menu: n =>
    n === 0 ? 'Canvas' : n === 1 ? 'Selected element' : `${n} elements`,
  cut: 'Cut',
  copy: 'Copy',
  inspector: 'Inspector',
  sectionText: 'Text',
  sectionShape: 'Shape',
  sectionColour: 'Colour',
  sectionLine: 'Line',
  sectionPlace: 'Size and place',
  sectionFrame: 'Frame',
  sectionDiagram: 'Diagram',
  label: 'Label',
  title: 'Title',
  font: 'Font',
  fontSize: 'Text size',
  fontWeight: 'Weight',
  shape: 'Shape',
  icon: 'Icon',
  radius: 'Corner radius',
  fill: 'Fill',
  stroke: 'Outline',
  textColour: 'Text colour',
  strokeWidth: 'Line width',
  dashed: 'Dashed',
  routing: 'Routing',
  fromHead: 'Start marker',
  toHead: 'End marker',
  x: 'X',
  y: 'Y',
  width: 'Width',
  height: 'Height',
  collapsed: 'Collapsed',
  direction: 'Direction',
  background: 'Background',
  mixed: 'Mixed',
  byDefault: 'Default',
  noIcon: 'No icon',
  colourName: capital,
  fontName: named({ sans: 'Sans serif', mono: 'Monospace' }),
  weightName: named({
    400: 'Regular',
    500: 'Medium',
    600: 'Semibold',
    700: 'Bold',
  }),
  routingName: capital,
  headName: named({
    none: 'None',
    solid: 'Arrow',
    open: 'Open arrow',
    triangle: 'Hollow triangle',
    diamond: 'Hollow diamond',
    diamondFilled: 'Filled diamond',
    circle: 'Hollow circle',
    dot: 'Dot',
    cross: 'Cross',
    bar: 'Bar',
    lollipop: 'Lollipop',
    one: 'Exactly one',
    zeroOrOne: 'Zero or one',
    oneOrMany: 'One or many',
    zeroOrMany: 'Zero or many',
  }),
  directionName: named({
    TB: 'Top to bottom',
    BT: 'Bottom to top',
    LR: 'Left to right',
    RL: 'Right to left',
  }),
  alignName: named({
    left: 'Align left',
    centerX: 'Align centres',
    right: 'Align right',
    top: 'Align top',
    middleY: 'Align middles',
    bottom: 'Align bottom',
  }),
  distributeName: named({ h: 'Space evenly across', v: 'Space evenly down' }),
  hide: 'Hide',
  show: 'Show',
  layers: 'Layers',
  rename: name => `Rename ${name}`,
};

const UiLabelsContext: Context<UiLabels> =
  createContext<UiLabels>(DEFAULT_UI_LABELS);

/** Props of `UiLabelsProvider`. */
export interface UiLabelsProviderProps {
  /** Any part of the kit's dictionary, over the English defaults. Pass a
   *  stable value. */
  labels?: UiLabelsInput;
  children?: ReactNode;
}

/** Gives the kit's parts inside it the host's words. The editor's own
 *  words are given to `Root` as `labels`. */
export function UiLabelsProvider(props: UiLabelsProviderProps): ReactNode {
  const { labels } = props;
  const value = useMemo(
    () => (labels ? { ...DEFAULT_UI_LABELS, ...labels } : DEFAULT_UI_LABELS),
    [labels]
  );
  return (
    <UiLabelsContext.Provider value={value}>
      {props.children}
    </UiLabelsContext.Provider>
  );
}

/** The kit's words in force: the provider's, else English. */
export function useUiLabels(): UiLabels {
  return useContext(UiLabelsContext);
}
