'use client';

import type { PaletteKey } from '@drawsmith/core';
import type { MermaidWriteType } from '@drawsmith/core/mermaid/write';
import * as React from 'react';
import {
  COLOUR_PICKER_LABELS,
  type ColourPickerLabels,
} from '@/components/colour-picker';

/** The categories the shape popover sorts shapes into: the engine's
 *  (`ShapeDefinition.category`), with `custom` for a host's own shapes
 *  that name none. */
export type ShapeCategoryName =
  | 'basic'
  | 'flowchart'
  | 'state'
  | 'uml'
  | 'general'
  | 'custom';

/** The groups the command palette sorts what it offers into. */
export type CommandGroupName =
  | 'edit'
  | 'select'
  | 'arrange'
  | 'layout'
  | 'lines'
  | 'tools'
  | 'view'
  | 'more';

/** The kinds of element the inspector names: a node, an edge, a frame
 *  (a group drawn as a frame) or a group that is not drawn. The engine's
 *  `ElementKind` has one `group` for the last two. */
export type ElementKindName = 'node' | 'edge' | 'frame' | 'group';

/** The engine's font keys. */
export type FontKeyName = 'sans' | 'serif' | 'mono' | 'rounded';

/** The font weights the bundled faces have. */
export type WeightName = '400' | '500' | '600' | '700';

/** How an edge is drawn between its ends. */
export type RoutingName = 'straight' | 'orthogonal' | 'curved';

/** Which way a diagram flows. */
export type DirectionName = 'TB' | 'BT' | 'LR' | 'RL';

/** The heads an edge can end in. */
export type HeadName =
  | 'none'
  | 'solid'
  | 'open'
  | 'triangle'
  | 'diamond'
  | 'diamondFilled'
  | 'circle'
  | 'dot'
  | 'cross'
  | 'bar'
  | 'lollipop'
  | 'one'
  | 'zeroOrOne'
  | 'oneOrMany'
  | 'zeroOrMany';

/** What the import dialog found, for its sentence. */
export interface ImportFound {
  readonly format: 'mermaid' | 'json' | 'drawio';
  /** The diagram's type, already in the interface's words. */
  readonly kind: string;
  readonly nodes: number;
  readonly edges: number;
}

/**
 * Every word the editor's interface says of its own. The names of
 * commands, tools, shapes and the session's actions are the engine's
 * (`useLabels()`); these are the words around them. Every key is
 * required, so a dictionary for another language that misses one does not
 * compile. Words with a count are functions of it, so a language with more
 * plural forms can say each.
 */
export interface EditorLabels {
  /** The bar along the top: the document, history, arrange and actions. */
  readonly documentBar: string;
  /** The rail on the inline-start side: tools and shapes. */
  readonly toolRail: string;
  /** The column beside the rail that holds lists. */
  readonly lists: string;
  /** The column on the inline-end side that holds panels. */
  readonly panels: string;
  /** The buttons that show and hide those columns. */
  readonly showLists: string;
  readonly showPanels: string;
  /** Groups of the bars, for assistive technology. */
  readonly groupHistory: string;
  readonly groupArrange: string;
  readonly groupTools: string;
  readonly groupShapes: string;
  /** Align and distribute, with the edge or axis named. */
  readonly alignLeft: string;
  readonly alignCenter: string;
  readonly alignRight: string;
  readonly alignTop: string;
  readonly alignMiddle: string;
  readonly alignBottom: string;
  readonly distributeAcross: string;
  readonly distributeDown: string;
  /** Giving the selected nodes the first one's width, or its height. */
  readonly matchWidth: string;
  readonly matchHeight: string;
  /** The grid toggle. */
  readonly grid: string;
  /** The switch to the diagram's text. */
  readonly textView: string;
  /** The button that opens the command palette. */
  readonly commands: string;
  /** The export button. */
  readonly export: string;
  /** The button that opens every shape, its search field and what it
   *  says. */
  readonly moreShapes: string;
  /** The picker of what to make where a new line was dropped on empty
   *  canvas. */
  readonly nodePicker: string;
  /** The commands that add a node connected to the selected one, on each
   *  side. */
  readonly connectRight: string;
  readonly connectLeft: string;
  readonly connectAbove: string;
  /** A tree's topic moved one place earlier or later among its
   *  siblings: up or down, as they are drawn. */
  readonly moveEarlier: string;
  readonly moveLater: string;
  readonly connectBelow: string;
  readonly searchShapes: string;
  readonly noShapes: string;
  shapesFound(count: number): string;
  readonly shapeCategories: Readonly<Record<ShapeCategoryName, string>>;
  /** The zoom control. */
  readonly zoom: string;
  readonly zoomIn: string;
  readonly zoomOut: string;
  /** The readout's name, given the zoom as it is shown. */
  zoomLevel(percent: string): string;
  /** A zoom as it is shown: `0.75` is `75%`. */
  percent(zoom: number): string;
  readonly fit: string;
  readonly zoomActual: string;
  /** The inspector's row for where a line's middle label sits: placed by
   *  the editor (`labelPlaceAutomatic`) or by hand (`labelPlaceSet`), with
   *  a button that gives it back (`resetLabelPlace`, also the context
   *  menu's and the command palette's row). */
  readonly labelPlace: string;
  readonly labelPlaceAutomatic: string;
  readonly labelPlaceSet: string;
  readonly reset: string;
  readonly resetLabelPlace: string;
  /** The context menu's name, given how many elements it acts on. */
  menu(count: number): string;
  readonly cut: string;
  readonly copy: string;
  readonly colour: string;
  /** The eight pigments, by the engine's palette key, for a language
   *  the theme's names are not in. Absent: the theme's `paletteNames`
   *  (`useStyle().paletteNames`), which name them in English. */
  readonly pigments?: Readonly<Record<PaletteKey, string>>;
  /** The command palette. */
  readonly palette: string;
  readonly paletteHint: string;
  readonly searchCommands: string;
  readonly noCommands: string;
  commandsFound(count: number): string;
  readonly commandGroups: Readonly<Record<CommandGroupName, string>>;
  /** Commands the palette offers with arguments, by what they do. */
  readonly flowDown: string;
  readonly flowUp: string;
  readonly flowRight: string;
  readonly flowLeft: string;
  readonly straightLines: string;
  readonly squareLines: string;
  readonly curvedLines: string;
  readonly autoLayoutDown: string;
  readonly autoLayoutUp: string;
  readonly autoLayoutRight: string;
  readonly autoLayoutLeft: string;
  /** The key that closes the palette, as it is shown. */
  readonly escapeKey: string;
  /** A count as the interface shows it, in the language's digits. */
  count(n: number): string;
  /** A value the selected elements do not share. */
  readonly mixed: string;
  /** A field left to the theme. */
  readonly byDefault: string;

  /** The inspector. */
  readonly inspector: string;
  /** What is selected, as the line over its name: its kind, and for a
   *  node its shape. */
  kindLine(kind: ElementKindName, shape?: string): string;
  /** The inspector's heading for several elements. */
  selectedCount(count: number): string;
  /** The line over that heading. */
  readonly severalKinds: string;
  /** The inspector's heading and line with nothing selected. */
  readonly diagram: string;
  readonly label: string;
  readonly frameTitle: string;
  readonly shape: string;
  readonly otherShapes: string;
  readonly placeAndSize: string;
  /** The four place fields: their names, and the letters drawn inside
   *  them. */
  readonly placeX: string;
  readonly placeY: string;
  readonly width: string;
  readonly height: string;
  readonly axisX: string;
  readonly axisY: string;
  readonly axisW: string;
  readonly axisH: string;
  /** The colour fields: a node's or frame's outline (an edge's is
   *  `line`), its fill and its text. `colour` above heads them. */
  readonly outline: string;
  readonly fill: string;
  readonly textColour: string;
  /** How opaque the selection is drawn, for the slider and its number. */
  readonly opacity: string;
  /** The shadow the selection casts, for its choice. */
  readonly shadow: string;
  /** The choice of no shadow. */
  readonly noShadow: string;
  /** The default theme's shadows by name. A name the theme adds is shown
   *  as written. */
  readonly shadows: Readonly<Record<'low' | 'high', string>>;
  /** Over the hex colours a document already uses, in a colour field's
   *  popover. */
  readonly usedColours: string;
  /** The words of the colour picker in a colour field's popover. */
  readonly colourPicker: ColourPickerLabels;
  readonly text: string;
  readonly font: string;
  readonly fontKeys: Readonly<Record<FontKeyName, string>>;
  /** A font the document names that no face is given for, so it is
   *  drawn in the default font. */
  fontInDefault: (name: string) => string;
  readonly fontSize: string;
  readonly fontWeight: string;
  readonly fontWeights: Readonly<Record<WeightName, string>>;
  readonly textAlign: string;
  readonly textAligns: Readonly<Record<'left' | 'center' | 'right', string>>;
  /** Where a label sits up and down, for the buttons that set it. */
  readonly textVAligns: Readonly<Record<'top' | 'middle' | 'bottom', string>>;
  readonly line: string;
  readonly lineWeight: string;
  readonly routing: string;
  readonly routings: Readonly<Record<RoutingName, string>>;
  readonly dashed: string;
  readonly startHead: string;
  readonly endHead: string;
  /** The rows of a line's ends: the section, each end's side and place,
   *  the choices of side, the place left to the router, the bends set by
   *  hand with their count, and the menu's row that gives both ends back. */
  readonly lineEnds: string;
  readonly startSide: string;
  readonly endSide: string;
  readonly startPlace: string;
  readonly endPlace: string;
  readonly endSides: Readonly<
    Record<'automatic' | 'top' | 'right' | 'bottom' | 'left', string>
  >;
  readonly placeAutomatic: string;
  readonly bends: string;
  bendCount: (count: number) => string;
  readonly giveEndsBack: string;
  readonly heads: Readonly<Record<HeadName, string>>;
  readonly cornerRadius: string;
  /** The icon field, and its choice of none. */
  readonly icon: string;
  readonly noIcon: string;
  /** The icon picker the icon field opens. */
  readonly iconPicker: {
    /** The search field. */
    readonly search: string;
    /** The row of choices: each icon set, then Custom. */
    readonly sets: string;
    /** A set that has no label of its own, by its count among those. */
    unnamedSet(n: number): string;
    /** How many icons a choice offers, after its name. */
    count(n: number): string;
    readonly custom: string;
    /** The grid of icons. */
    readonly grid: string;
    /** What the grid says when the search leaves nothing. */
    readonly none: string;
    /** What a screen reader hears after a search. */
    found(count: number): string;
    /** Under the grid when the nodes have no icon. */
    readonly noIcon: string;
    readonly remove: string;
    /** The icons the document carries, and one of them by its place. */
    readonly inDocument: string;
    customName(n: number): string;
    /** The field that takes SVG code or a name, and its hint. */
    readonly source: string;
    readonly sourceHint: string;
    readonly chooseFile: string;
    readonly preview: string;
    readonly keepColours: string;
    readonly use: string;
    /** Why SVG code is refused, round the reader's own reason. */
    refused(reason: string): string;
    readonly tooDetailed: string;
    readonly readerMissing: string;
    readonly fileTooLarge: string;
    readonly fileNotRead: string;
    /** A name whose set the editor was not given, and a name no set
     *  has. */
    setMissing(prefix: string): string;
    nameMissing(name: string): string;
    /** The document carries as many icons as it can, or refused one. */
    readonly full: string;
    readonly notAdded: string;
  };
  /** The icon node in the tool rail. */
  readonly iconNode: string;
  /** How a node's icon is drawn, under the icon field. */
  readonly iconSize: string;
  readonly iconColour: string;
  readonly iconPlace: string;
  readonly iconPlaces: Readonly<Record<'above' | 'before' | 'after', string>>;
  readonly frame: string;
  readonly collapsed: string;
  /** A group and a frame, told apart: the inspector's section for a
   *  group that is not drawn, the field naming it (a name only lists
   *  show), the name of the choice between the two kinds, what each is
   *  in one line, and the menu rows that turn one into the other. */
  readonly group: string;
  readonly groupName: string;
  readonly groupOrFrame: string;
  readonly groupNote: string;
  readonly frameNote: string;
  readonly turnIntoFrame: string;
  readonly turnIntoGroup: string;
  readonly link: string;
  /** What a link field says when its text cannot be a link. */
  readonly linkUnusable: string;
  readonly hide: string;
  readonly show: string;
  readonly lock: string;
  readonly unlock: string;
  readonly direction: string;
  readonly directions: Readonly<Record<DirectionName, string>>;
  readonly background: string;
  readonly gridStyle: string;
  readonly gridStyles: Readonly<Record<'none' | 'dots' | 'lines', string>>;
  readonly gridSize: string;

  /** The element list. */
  readonly elements: string;
  readonly hidden: string;
  readonly locked: string;
  /** The element list's section of what is drawn behind the lines. */
  readonly behindLines: string;
  /** The rename field's name, given the row's name. */
  rename(name: string): string;
  readonly noElements: string;

  /** The history list. */
  readonly history: string;
  readonly newestFirst: string;
  readonly historyRedoable: string;
  readonly historyRedoableNote: string;
  readonly historyNow: string;
  readonly historyNowNote: string;
  readonly historyUndoable: string;
  readonly historyUndoableNote: string;
  readonly historyStart: string;
  readonly historyStartNote: string;
  /** The row before every step kept, when older steps were dropped. */
  readonly historyEarliest: string;
  /** The tag on the row the diagram stands at. */
  readonly historyHere: string;
  /** The tag on a step that was undone and can be redone. */
  readonly historyUndone: string;
  /** Said at the end of the list when the history limit dropped older
   *  steps, given how many. */
  historyDropped(count: number): string;
  /** Said after going to a step, given its title. */
  historyWent(title: string): string;

  /** The minimap. */
  readonly minimap: string;
  readonly minimapRole: string;
  readonly minimapHint: string;
  readonly hideMinimap: string;
  readonly showMinimap: string;

  /** The export dialog. */
  readonly exportTitle: string;
  readonly exportDescription: string;
  readonly exportFormat: string;
  readonly formatJson: string;
  readonly formatMermaid: string;
  /** The name of the row that chooses the Mermaid type an export is
   *  written as, and each type's name. */
  readonly mermaidType: string;
  readonly mermaidTypes: Readonly<Record<MermaidWriteType, string>>;
  readonly formatSvg: string;
  readonly exportScope: string;
  readonly scopeDiagram: string;
  scopeSelection(count: number): string;
  readonly fileName: string;
  readonly exportText: string;
  readonly exportFile: string;
  readonly exportBusy: string;
  exportFailed(reason: string): string;
  readonly exportWarnings: string;
  /** The heading of what an exporter that keeps everything says. */
  readonly exportNotes: string;
  /** How many nodes of the host's own shapes a format that writes the
   *  nearest thing it has draws as built-in shapes, of how many shapes,
   *  and, when few enough to name, which shapes (in the editor's words)
   *  become which built-in; `groups` is null when they are too many to
   *  name. */
  exportLostShape(at: {
    readonly count: number;
    readonly shapes: number;
    readonly groups: readonly ExportStandInGroup[] | null;
  }): string;
  /** How many of those nodes lose the host's settings. */
  exportLostSettings(count: number): string;
  /** How many of those nodes lose their shape's own connection points,
   *  their lines ending on the nearest side instead. */
  exportLostPorts(count: number): string;
  /** How many of those nodes the format cannot name the shape of, so they
   *  read back as built-in shapes. */
  exportLostName(count: number): string;
  readonly exportNothing: string;
  readonly download: string;
  readonly copyText: string;
  readonly copied: string;
  readonly copyFailed: string;
  /** The export dialog's choices for a picture, its preview and its
   *  size. */
  readonly exportScopeNote: string;
  readonly exportBackground: string;
  readonly backgroundKept: string;
  readonly backgroundClear: string;
  readonly exportColors: string;
  readonly colorsCanvas: string;
  readonly colorsLight: string;
  readonly colorsDark: string;
  readonly exportScale: string;
  scaleLabel(scale: number): string;
  readonly exportMarks: string;
  readonly marksDrawn: string;
  readonly marksLeftOut: string;
  readonly exportPreview: string;
  exportPixels(width: number, height: number): string;
  exportUnits(width: number, height: number): string;
  /** A picture too large for its format: the scale chosen, the size at
   *  it in pixels, the most pixels the format takes, the longest side it
   *  takes when a side is what is too long, and the largest scale that
   *  fits (null for none). */
  exportTooLarge(at: {
    readonly scale: number;
    readonly width: number;
    readonly height: number;
    readonly limit: number;
    readonly side?: number;
    readonly fits: number | null;
  }): string;
  readonly close: string;

  /** The import dialog and its button. */
  readonly import: string;
  readonly importTitle: string;
  readonly importDescription: string;
  readonly importText: string;
  readonly importFile: string;
  readonly importDrop: string;
  importFound(found: ImportFound): string;
  /** A diagram's type as the importer names it (`flowchart`, `er`, or a
   *  document's `kind`). */
  diagramKind(kind: string): string;
  importUnsupported(keyword: string): string;
  /** XML that is not a draw.io diagram; `root` is its first element's
   *  name. */
  importOtherXml(root: string): string;
  readonly importInvalid: string;
  readonly importTooLarge: string;
  readonly importNothing: string;
  readonly importWarnings: string;
  readonly importReplace: string;
  readonly importBeside: string;
  readonly importBusy: string;
  importFailed(reason: string): string;
  /** Finding elements by their words, in the element list's head: the
   *  field's name and what it shows while empty. */
  readonly find: string;
  readonly findPlaceholder: string;
  /** How many elements hold what is typed, said when it changes. */
  found(n: number): string;
  /** Which match the selection is on, beside the field: `2 of 5`. */
  foundAt(at: number, n: number): string;
  /** What the list says when no element holds what is typed. */
  foundNothing(query: string): string;
  /** The bar that floats by the selection: its name, the button that
   *  opens the context menu's rows, and the one that opens the aligns. */
  readonly selectionBar: string;
  readonly moreActions: string;
  readonly align: string;
  /** The card that floats by an element under the pointer, named for the
   *  element. */
  elementCard(name: string): string;
}

/** Some shapes of the host's own, named in the editor's words, and the
 *  built-in they are all drawn as, for `exportLostShape`. */
export interface ExportStandInGroup {
  readonly standIn: string;
  readonly shapes: readonly string[];
}

/** `n` nodes, in English. */
function nodesEn(n: number): string {
  return n === 1 ? '1 node' : `${n.toLocaleString('en')} nodes`;
}

/** Names as a list in English: `A`, `A and B`, `A, B and C`. */
function listEn(names: readonly string[]): string {
  return names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The interface's own English. */
export const EDITOR_LABELS: EditorLabels = {
  documentBar: 'Document',
  toolRail: 'Tools and shapes',
  lists: 'Lists',
  panels: 'Panels',
  showLists: 'Lists',
  showPanels: 'Panels',
  groupHistory: 'History',
  groupArrange: 'Arrange',
  groupTools: 'Tools',
  groupShapes: 'Shapes',
  alignLeft: 'Align left edges',
  alignCenter: 'Align centres',
  alignRight: 'Align right edges',
  alignTop: 'Align top edges',
  alignMiddle: 'Align middles',
  alignBottom: 'Align bottom edges',
  distributeAcross: 'Space evenly across',
  distributeDown: 'Space evenly down',
  matchWidth: 'Match width',
  matchHeight: 'Match height',
  grid: 'Snap to grid',
  textView: 'Mermaid',
  commands: 'Commands',
  export: 'Export',
  moreShapes: 'More shapes',
  nodePicker: 'Add a node here',
  connectRight: 'Add connected node to the right',
  connectLeft: 'Add connected node to the left',
  connectAbove: 'Add connected node above',
  moveEarlier: 'Move up among siblings',
  moveLater: 'Move down among siblings',
  connectBelow: 'Add connected node below',
  searchShapes: 'Search shapes',
  noShapes: 'No shape has that name.',
  shapesFound: n =>
    n === 0 ? 'No shapes found' : n === 1 ? '1 shape' : `${n} shapes`,
  shapeCategories: {
    basic: 'Basic',
    flowchart: 'Flowchart',
    state: 'States and activities',
    uml: 'UML',
    general: 'General',
    custom: 'Your shapes',
  },
  zoom: 'Zoom',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  zoomLevel: p => `Zoom ${p}`,
  percent: z => `${Math.round(z * 100)}%`,
  fit: 'Fit to view',
  zoomActual: 'Actual size',
  labelPlace: 'Label place',
  labelPlaceAutomatic: 'Automatic',
  labelPlaceSet: 'Set',
  reset: 'Reset',
  resetLabelPlace: 'Reset label place',
  menu: n =>
    n === 0
      ? 'Canvas'
      : n === 1
        ? 'Selected element'
        : `${n} selected elements`,
  cut: 'Cut',
  copy: 'Copy',
  colour: 'Colour',
  palette: 'Command palette',
  paletteHint: 'Search for a command to run.',
  searchCommands: 'Search commands',
  noCommands: 'No command has that name.',
  commandsFound: n =>
    n === 0 ? 'No commands found' : n === 1 ? '1 command' : `${n} commands`,
  commandGroups: {
    edit: 'Edit',
    select: 'Select',
    arrange: 'Arrange',
    layout: 'Layout',
    lines: 'Lines',
    tools: 'Tools',
    view: 'View',
    more: 'More',
  },
  flowDown: 'Flow down',
  flowUp: 'Flow up',
  flowRight: 'Flow right',
  flowLeft: 'Flow left',
  straightLines: 'Straight lines',
  squareLines: 'Square lines',
  curvedLines: 'Curved lines',
  autoLayoutDown: 'Auto layout downwards',
  autoLayoutUp: 'Auto layout upwards',
  autoLayoutRight: 'Auto layout to the right',
  autoLayoutLeft: 'Auto layout to the left',
  escapeKey: 'esc',
  count: n => n.toLocaleString('en'),
  mixed: 'Mixed',
  byDefault: 'Default',
  inspector: 'Inspector',
  kindLine: (kind, shape) =>
    `${{ node: 'Node', edge: 'Line', frame: 'Frame', group: 'Group' }[kind]}${shape ? ` · ${shape}` : ''}`,
  selectedCount: n => (n === 1 ? '1 selected' : `${n} selected`),
  severalKinds: 'Selection',
  diagram: 'Diagram',
  label: 'Label',
  frameTitle: 'Title',
  shape: 'Shape',
  otherShapes: 'Other shapes',
  placeAndSize: 'Position and size',
  placeX: 'X position',
  placeY: 'Y position',
  width: 'Width',
  height: 'Height',
  axisX: 'X',
  axisY: 'Y',
  axisW: 'W',
  axisH: 'H',
  outline: 'Outline',
  fill: 'Fill',
  textColour: 'Text colour',
  opacity: 'Opacity',
  shadow: 'Shadow',
  noShadow: 'None',
  shadows: { low: 'Low', high: 'High' },
  usedColours: 'In this diagram',
  colourPicker: COLOUR_PICKER_LABELS,
  text: 'Text',
  font: 'Font',
  fontKeys: { sans: 'Sans', serif: 'Serif', mono: 'Mono', rounded: 'Rounded' },
  fontInDefault: name => `${name} (drawn in the default font)`,
  fontSize: 'Size',
  fontWeight: 'Weight',
  fontWeights: { 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold' },
  textAlign: 'Alignment',
  textAligns: {
    left: 'Align text left',
    center: 'Centre text',
    right: 'Align text right',
  },
  textVAligns: {
    top: 'Text at the top',
    middle: 'Text in the middle',
    bottom: 'Text at the bottom',
  },
  line: 'Line',
  lineWeight: 'Weight',
  routing: 'Routing',
  routings: { straight: 'Straight', orthogonal: 'Square', curved: 'Curved' },
  dashed: 'Dashed',
  startHead: 'Start',
  endHead: 'End',
  lineEnds: 'Ends',
  startSide: 'Start side',
  endSide: 'End side',
  startPlace: 'Start place, %',
  endPlace: 'End place, %',
  endSides: {
    automatic: 'Automatic',
    top: 'Top',
    right: 'Right',
    bottom: 'Bottom',
    left: 'Left',
  },
  placeAutomatic: 'Automatic',
  bends: 'Bends',
  bendCount: n => (n === 1 ? '1 bend set by hand' : `${n} bends set by hand`),
  giveEndsBack: 'Give the ends back',
  heads: {
    none: 'None',
    solid: 'Arrow',
    open: 'Open arrow',
    triangle: 'Hollow triangle',
    diamond: 'Hollow diamond',
    diamondFilled: 'Filled diamond',
    circle: 'Circle',
    dot: 'Dot',
    cross: 'Cross',
    bar: 'Bar',
    lollipop: 'Lollipop',
    one: 'Exactly one',
    zeroOrOne: 'Zero or one',
    oneOrMany: 'One or many',
    zeroOrMany: 'Zero or many',
  },
  cornerRadius: 'Corner radius',
  icon: 'Icon',
  noIcon: 'None',
  iconPicker: {
    search: 'Search icons',
    sets: 'Icon sets',
    unnamedSet: n => `Set ${n}`,
    count: n => n.toLocaleString('en'),
    custom: 'Custom',
    grid: 'Icons',
    none: 'No icon has that name.',
    found: n => (n === 1 ? '1 icon' : `${n.toLocaleString('en')} icons`),
    noIcon: 'No icon',
    remove: 'Remove icon',
    inDocument: 'In this diagram',
    customName: n => `Custom icon ${n}`,
    source: 'SVG code or an icon name',
    sourceHint: 'Paste SVG code, or type a name such as lucide:home',
    chooseFile: 'Choose an SVG file',
    preview: 'Preview',
    keepColours: 'Keep its own colours',
    use: 'Use icon',
    refused: reason =>
      reason
        ? `This SVG cannot be used because ${reason}.`
        : 'This SVG cannot be used.',
    tooDetailed: 'This SVG is too detailed to keep in a diagram.',
    readerMissing: 'The SVG reader could not be loaded.',
    fileTooLarge: 'That file is too large for an icon.',
    fileNotRead: 'That file could not be read.',
    setMissing: prefix =>
      `The icon set "${prefix}" is not available in this editor. Icons are never fetched from the internet.`,
    nameMissing: name =>
      `No icon set in this editor has an icon named "${name}".`,
    full: 'This diagram already keeps as many icons as it can.',
    notAdded: 'This icon could not be added.',
  },
  iconNode: 'Icon node',
  iconSize: 'Icon size',
  iconColour: 'Icon colour',
  iconPlace: 'Icon place',
  iconPlaces: {
    above: 'Above the label',
    before: 'Before the label',
    after: 'After the label',
  },
  frame: 'Frame',
  collapsed: 'Collapsed',
  group: 'Group',
  groupName: 'Name',
  groupOrFrame: 'Group or frame',
  groupNote: 'Not drawn; its members move and select as one.',
  frameNote: 'Drawn, with a border, a fill and a title.',
  turnIntoFrame: 'Turn into frame',
  turnIntoGroup: 'Turn into group without frame',
  link: 'Link',
  linkUnusable:
    'This cannot be a link. Start it with https://, mailto: or / for a page in this app, with no spaces.',
  hide: 'Hide',
  show: 'Show',
  lock: 'Lock',
  unlock: 'Unlock',
  direction: 'Direction',
  directions: { TB: 'Down', BT: 'Up', LR: 'Right', RL: 'Left' },
  background: 'Background',
  gridStyle: 'Grid',
  gridStyles: { none: 'None', dots: 'Dots', lines: 'Lines' },
  gridSize: 'Grid size',
  elements: 'Elements',
  hidden: 'Hidden',
  locked: 'Locked',
  behindLines: 'Behind lines',
  rename: name => `Rename ${name}`,
  noElements: 'Nothing is drawn yet. Add a shape from the tools.',
  history: 'History',
  newestFirst: 'newest first',
  historyRedoable: 'Changes you undid',
  historyRedoableNote: 'Redo brings them back, newest last',
  historyNow: 'Now',
  historyNowNote: 'The diagram as you see it',
  historyUndoable: 'Earlier changes',
  historyUndoableNote: 'Undo steps back one change at a time',
  historyStart: 'As it was opened',
  historyStartNote: 'Nothing to undo yet',
  historyEarliest: 'Before the oldest step kept',
  historyHere: 'now',
  historyUndone: 'undone',
  historyDropped: n =>
    `${n} older ${n === 1 ? 'step was' : 'steps were'} dropped to keep the history short`,
  historyWent: title => `Now at: ${title}`,
  minimap: 'Minimap',
  minimapRole: 'minimap',
  minimapHint:
    'Press or drag to move the view there. The arrow keys pan; with Shift, by half a view.',
  hideMinimap: 'Hide minimap',
  showMinimap: 'Show minimap',
  exportTitle: 'Export',
  exportDescription:
    'Choose a format, then download the file or copy its text.',
  exportFormat: 'Format',
  formatJson: 'Drawsmith JSON',
  formatMermaid: 'Mermaid',
  mermaidType: 'Diagram type',
  mermaidTypes: {
    flowchart: 'Flowchart',
    sequence: 'Sequence diagram',
    class: 'Class diagram',
    er: 'Entity diagram',
    state: 'State diagram',
    mindmap: 'Mind map',
    architecture: 'Architecture diagram',
    requirement: 'Requirement diagram',
    timeline: 'Timeline',
    c4: 'C4 diagram',
    journey: 'User journey',
    kanban: 'Kanban board',
  },
  formatSvg: 'SVG picture',
  exportScope: 'What to export',
  scopeDiagram: 'Whole diagram',
  scopeSelection: n =>
    n === 1 ? 'Selection, 1 element' : `Selection, ${n} elements`,
  fileName: 'File name',
  exportText: 'What will be saved',
  exportFile:
    'This format is a file with no text to show. Download it to open it.',
  exportBusy: 'Making the file…',
  exportFailed: reason => `It could not be made: ${reason}`,
  exportWarnings: 'What this format cannot keep',
  exportNotes: 'Notes',
  exportLostShape: t =>
    t.groups
      ? `${nodesEn(t.count)} ${t.count === 1 ? 'is' : 'are'} drawn as plain shapes: ${t.groups.map(g => `${listEn(g.shapes)} as ${g.standIn}`).join(', ')}.`
      : `${nodesEn(t.count)} of ${t.shapes === 1 ? '1 shape' : `${t.shapes.toLocaleString('en')} shapes`} ${t.count === 1 ? 'is' : 'are'} drawn as plain shapes.`,
  exportLostSettings: n => `Settings on ${nodesEn(n)} are not carried.`,
  exportLostPorts: n =>
    `Lines at ${nodesEn(n)} lose their connection points and end on the nearest side.`,
  exportLostName: n =>
    `This format cannot name the shapes of ${nodesEn(n)}, so they read back as plain shapes.`,
  exportNothing: 'There is nothing to export.',
  download: 'Download',
  copyText: 'Copy text',
  copied: 'Copied.',
  copyFailed: 'It could not be copied. Select the text and copy it yourself.',
  exportScopeNote:
    'A selected frame brings what is inside it; a line comes when both its ends do.',
  exportBackground: 'Background',
  backgroundKept: 'Kept',
  backgroundClear: 'Transparent',
  exportColors: 'Colours',
  colorsCanvas: 'As on the canvas',
  colorsLight: 'Light',
  colorsDark: 'Dark',
  exportScale: 'Size',
  scaleLabel: n => `${n}×`,
  exportMarks: 'Live states',
  marksDrawn: 'Drawn',
  marksLeftOut: 'Left out',
  exportPreview: 'Preview of the picture',
  exportPixels: (w, h) =>
    `${w.toLocaleString('en')} × ${h.toLocaleString('en')} pixels`,
  exportUnits: (w, h) =>
    `${w.toLocaleString('en')} × ${h.toLocaleString('en')} units`,
  exportTooLarge: t =>
    `At ${t.scale}× the picture would be ${t.width.toLocaleString('en')} × ${t.height.toLocaleString('en')} pixels, more than this format takes (${t.side !== undefined ? `${t.side.toLocaleString('en')} pixels a side` : `${t.limit.toLocaleString('en')} pixels`}). ${t.fits !== null ? `It fits at ${t.fits}×.` : 'It fits at no size: export a selection, or SVG.'}`,
  close: 'Close',
  import: 'Import',
  importTitle: 'Import a diagram',
  importDescription:
    'Paste Mermaid, Drawsmith JSON or a draw.io diagram, drop a file here, or choose one.',
  importText: 'Mermaid, JSON or draw.io',
  importFile: 'Choose a file',
  importDrop: 'Drop the file to read it',
  importFound: f =>
    `${f.kind} in ${f.format === 'json' ? 'Drawsmith JSON' : f.format === 'drawio' ? 'draw.io' : 'Mermaid'}: ${f.nodes === 1 ? '1 node' : `${f.nodes} nodes`}, ${f.edges === 1 ? '1 edge' : `${f.edges} edges`}.`,
  diagramKind: kind =>
    ({
      flowchart: 'Flowchart',
      sequence: 'Sequence diagram',
      architecture: 'Architecture diagram',
      class: 'Class diagram',
      er: 'Entity diagram',
      state: 'State diagram',
      mindmap: 'Mind map',
      orgchart: 'Org chart',
      network: 'Network diagram',
      free: 'Diagram',
    })[kind] ?? 'Diagram',
  importUnsupported: keyword =>
    `This is a Mermaid ${keyword} diagram, which cannot be drawn yet.`,
  importOtherXml: root =>
    `This XML is not a draw.io diagram: its first element is <${root}>.`,
  importInvalid: 'This starts like JSON but is not JSON.',
  importTooLarge: 'This is too long to import.',
  importNothing: 'There is no diagram in this text.',
  importWarnings: 'What the import changed or left out',
  importReplace: 'Replace the diagram',
  importBeside: 'Add beside',
  importBusy: 'Adding the diagram…',
  importFailed: reason => `It could not be added: ${reason}`,
  find: 'Find elements',
  findPlaceholder: 'Find',
  found: n =>
    n === 0
      ? 'No elements found'
      : n === 1
        ? '1 element found'
        : `${n.toLocaleString('en')} elements found`,
  foundAt: (at, n) => `${at.toLocaleString('en')} of ${n.toLocaleString('en')}`,
  foundNothing: query => `No element holds “${query}”.`,
  selectionBar: 'Selection actions',
  moreActions: 'More actions',
  align: 'Align',
  elementCard: name => `About ${name}`,
};

const LabelsContext = React.createContext<EditorLabels>(EDITOR_LABELS);

/** Gives the parts inside it the interface's words: `labels` over the
 *  English, so a host replaces only what it needs. Pass a stable value. */
export function EditorLabelsProvider({
  labels,
  children,
}: {
  labels?: Partial<EditorLabels> | undefined;
  children: React.ReactNode;
}): React.JSX.Element {
  const value = React.useMemo(
    () => (labels ? { ...EDITOR_LABELS, ...labels } : EDITOR_LABELS),
    [labels]
  );
  return (
    <LabelsContext.Provider value={value}>{children}</LabelsContext.Provider>
  );
}

/** The interface's words under the nearest `EditorLabelsProvider`, else
 *  the English. */
export function useEditorLabels(): EditorLabels {
  return React.useContext(LabelsContext);
}
