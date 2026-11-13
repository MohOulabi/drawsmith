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
  /** The command palette's accessible name. */
  readonly commandPalette: string;
  /** The name of its field, and what the field shows while empty. */
  readonly commandSearch: string;
  readonly commandPlaceholder: string;
  /** Shown when what was typed matches nothing. */
  readonly noCommands: string;
  /** Said when what was typed changes what is listed. */
  commandsShown(count: number): string;
  /** Commands with an argument, as the palette lists them. */
  readonly alignLeft: string;
  readonly alignCentre: string;
  readonly alignRight: string;
  readonly alignTop: string;
  readonly alignMiddle: string;
  readonly alignBottom: string;
  readonly distributeAcross: string;
  readonly distributeDown: string;
  readonly flowDown: string;
  readonly flowUp: string;
  readonly flowRight: string;
  readonly flowLeft: string;
  readonly straightLines: string;
  readonly squareLines: string;
  readonly curvedLines: string;
  /** Zooms to the natural size. */
  readonly zoomActual: string;
  /** The minimap's accessible name, and what kind of thing it is. */
  readonly minimap: string;
  readonly minimapRole: string;
  /** How to use the minimap, as its description. */
  readonly minimapHint: string;
  /** The button that shows or hides the minimap. */
  readonly showMinimap: string;
  readonly hideMinimap: string;
  /** The button that closes a dialog. */
  readonly close: string;
  /** The button that opens the export dialog, and the dialog's title. */
  readonly export: string;
  readonly exportTitle: string;
  /** The name of the choice of format. */
  readonly exportFormat: string;
  /** The formats the kit offers. */
  readonly formatJson: string;
  readonly formatMermaid: string;
  readonly formatSvg: string;
  /** The name of the box that shows the exported text. */
  readonly exportText: string;
  /** The heading over what a format could not keep. */
  readonly exportWarnings: string;
  /** Why there is nothing to export, before the canvas has drawn. */
  readonly exportNothing: string;
  /** Said when a format could not be made, with why. */
  exportFailed(reason: string): string;
  readonly download: string;
  /** Said when the text was copied, or could not be. */
  readonly copied: string;
  readonly copyFailed: string;
  /** The button that opens the import dialog, and the dialog's title. */
  readonly import: string;
  readonly importTitle: string;
  /** The name of the box to paste into, and what it shows while empty. */
  readonly importText: string;
  readonly importPlaceholder: string;
  /** The button that chooses a file. */
  readonly importFile: string;
  /** What was found: how it was written, the type of diagram (from
   *  `diagramKind`) and its counts. */
  importFound(found: {
    source: 'mermaid' | 'json';
    kind: string;
    nodes: number;
    edges: number;
  }): string;
  /** A type of diagram by the name the importer gives it (`flowchart`,
   *  `sequence`, `er`, `mindmap`, ...). */
  diagramKind(kind: string): string;
  /** Mermaid of a type that cannot be drawn, by the keyword written. */
  importUnsupported(keyword: string): string;
  /** No diagram in the text. */
  readonly importNothing: string;
  /** Text that starts as JSON does but is not JSON. */
  readonly importInvalid: string;
  /** Text longer than can be imported. */
  readonly importTooLarge: string;
  /** The heading over what the importer changed or left out. */
  readonly importWarnings: string;
  readonly importReplace: string;
  readonly importBeside: string;
  /** Said while the diagram is laid out and added. */
  readonly importBusy: string;
  /** Said when nothing could be added, with why. */
  importFailed(reason: string): string;
  /** The name of the button that shows or hides the inspector and the
   *  layers together, beside the canvas. */
  readonly sidePanel: string;
  /** Command palette and context menu entries that lay the diagram out
   *  afresh flowing one way. */
  readonly autoLayoutDown: string;
  readonly autoLayoutUp: string;
  readonly autoLayoutRight: string;
  readonly autoLayoutLeft: string;
  /** The diagram's grid field, its size field, and the name of each way
   *  the grid is drawn (`none`, `dots`, `lines`). */
  readonly grid: string;
  readonly gridSize: string;
  gridName(style: string): string;
}

/** The types of diagram in English, by the importer's names. */
const KINDS: Readonly<Record<string, string>> = {
  flowchart: 'flowchart',
  sequence: 'sequence diagram',
  class: 'class diagram',
  er: 'entity relationship diagram',
  state: 'state diagram',
  mindmap: 'mind map',
  architecture: 'architecture diagram',
  org: 'org chart',
  network: 'network diagram',
};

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
  commandPalette: 'Commands',
  commandSearch: 'Search commands',
  commandPlaceholder: 'Type a command',
  noCommands: 'No commands match',
  commandsShown: n => (n === 1 ? '1 command' : `${n} commands`),
  alignLeft: 'Align left edges',
  alignCentre: 'Align centres across',
  alignRight: 'Align right edges',
  alignTop: 'Align top edges',
  alignMiddle: 'Align middles down',
  alignBottom: 'Align bottom edges',
  distributeAcross: 'Space evenly across',
  distributeDown: 'Space evenly down',
  flowDown: 'Flow from top to bottom',
  flowUp: 'Flow from bottom to top',
  flowRight: 'Flow from left to right',
  flowLeft: 'Flow from right to left',
  straightLines: 'Straight lines',
  squareLines: 'Right-angled lines',
  curvedLines: 'Curved lines',
  zoomActual: 'Zoom to 100%',
  minimap: 'Overview of the diagram',
  minimapRole: 'minimap',
  minimapHint:
    'Press or drag to move the view there. The arrow keys move it too.',
  showMinimap: 'Show overview',
  hideMinimap: 'Hide overview',
  close: 'Close',
  export: 'Export',
  exportTitle: 'Export the diagram',
  exportFormat: 'Format',
  formatJson: 'Drawsmith JSON',
  formatMermaid: 'Mermaid text',
  formatSvg: 'SVG picture',
  exportText: 'Exported text',
  exportWarnings: 'What this format leaves out',
  exportNothing: 'There is no picture to export yet.',
  exportFailed: reason => `It could not be exported: ${reason}`,
  download: 'Download',
  copied: 'Copied.',
  copyFailed: 'It could not be copied.',
  import: 'Import',
  importTitle: 'Import a diagram',
  importText: 'Mermaid text or Drawsmith JSON',
  importPlaceholder: 'Paste Mermaid text or Drawsmith JSON here',
  importFile: 'Choose a file',
  importFound: f => {
    const nodes = f.nodes === 1 ? '1 node' : `${f.nodes} nodes`;
    const edges = f.edges === 1 ? '1 edge' : `${f.edges} edges`;
    const from = f.source === 'mermaid' ? 'Mermaid' : 'Drawsmith JSON';
    return `${from}, ${f.kind}: ${nodes} and ${edges}.`;
  },
  diagramKind: kind => KINDS[kind] ?? 'diagram',
  importUnsupported: keyword =>
    `This is a Mermaid ${keyword} diagram, which cannot be drawn yet.`,
  importNothing: 'No diagram was found in this text.',
  importInvalid: 'This text starts like JSON but is not valid JSON.',
  importTooLarge: 'This is too long to import.',
  importWarnings: 'What the import changed or left out',
  importReplace: 'Replace the diagram',
  importBeside: 'Add beside it',
  importBusy: 'Laying out the diagram.',
  importFailed: reason => `Nothing was added: ${reason}`,
  sidePanel: 'Inspector and layers',
  autoLayoutDown: 'Auto layout from top to bottom',
  autoLayoutUp: 'Auto layout from bottom to top',
  autoLayoutRight: 'Auto layout from left to right',
  autoLayoutLeft: 'Auto layout from right to left',
  grid: 'Grid',
  gridSize: 'Grid size',
  gridName: named({ none: 'Off', dots: 'Dots', lines: 'Lines' }),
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
