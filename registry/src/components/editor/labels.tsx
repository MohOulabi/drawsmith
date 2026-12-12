'use client';

import type { PaletteKey, TurnRefusal } from '@drawsmith/core';
import type { MermaidWriteType } from '@drawsmith/core/mermaid/write';
import type { ShortcutGroup } from '@drawsmith/react/edit';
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
 *  (a group drawn as a frame), a group that is not drawn, or a region (a
 *  group with a rule of its own, as a mind map on the canvas). The
 *  engine's `ElementKind` has one `group` for the last three. */
export type ElementKindName = 'node' | 'edge' | 'frame' | 'group' | 'region';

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

/** What a column of a box's rows holds, as the engine's `ColumnRole`
 *  names it. */
export type RowColumnName = 'key' | 'name' | 'type' | 'comment' | 'text';

/** A class member's visibility mark, `none` for no mark. */
export type VisibilityName =
  | 'none'
  | 'public'
  | 'private'
  | 'protected'
  | 'package';

/** What the import dialog found, for its sentence. */
export interface ImportFound {
  /** `kind`: the text of a kind of the host's own. */
  readonly format: 'mermaid' | 'json' | 'drawio' | 'plantuml' | 'kind';
  /** The diagram's type, already in the interface's words. */
  readonly kind: string;
  readonly nodes: number;
  readonly edges: number;
}

/** What one of the import's warnings is about: a shape by its label, a
 *  draw.io cell with no label by its id, or a line of the text. */
export type ImportSubject =
  | { readonly name: string }
  | { readonly cell: string }
  | { readonly line: number };

/** A reader's warning as the import dialog's dictionary reads it: its
 *  code and the values the reader gives beside its sentence. */
export interface ImportNote {
  /** What the text was read as. */
  readonly format: 'drawio' | 'mermaid' | 'plantuml' | 'json';
  /** The reader's code (`DrawioWarningCode`, `MermaidWarningCode`,
   *  `PlantUMLWarningCode`, or a repair's code for JSON). */
  readonly code: string;
  /** What the file wrote, as it wrote it (draw.io only). */
  readonly given?: string;
  /** What is drawn instead, in the editor's words for a shape (draw.io
   *  only). */
  readonly drawnAs?: string;
  /** How many (pages, layers, labels, or warnings not listed). */
  readonly count?: number;
  /** The page it is about, by name (draw.io only). */
  readonly page?: string;
  /** Where in the document a JSON repair was made, as its path. */
  readonly path?: string;
}

/** A writer's warning as the export dialog's dictionary reads it. */
export interface ExportNote {
  /** The format being written. */
  readonly format: 'drawio' | 'mermaid';
  /** The writer's code (`DrawioWriteWarningCode` or
   *  `MermaidWriteWarningCode`). */
  readonly code: string;
  /** The element it is about, or the first of its kind. */
  readonly id?: string;
  /** For draw.io's `stand-in`: the host's shape, in the editor's words. */
  readonly given?: string;
  /** For draw.io's `stand-in`: the built-in written instead, in the
   *  editor's words. */
  readonly drawnAs?: string;
}

/** Warnings of one kind about several things, for the import dialog's
 *  one line for them. */
export interface ImportRepeated {
  /** What they are about: shapes, lines of the diagram, elements of
   *  both kinds, or lines of the text. */
  readonly of: 'shape' | 'line' | 'element' | 'text';
  /** How many warnings there are. */
  readonly count: number;
  /** What they say, without what each is about and with no full stop,
   *  in the importer's own words. */
  readonly kind: string;
  /** The first few they are about, in order. */
  readonly subjects: readonly ImportSubject[];
  /** How many more they are about. */
  readonly more: number;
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
  /** The switch that turns snapping on and off for the whole canvas. */
  readonly snap: string;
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
  /** A swimlane added after the one selected, or after the last from the
   *  canvas; and the selected lane moved one place earlier or later among
   *  its lanes, in reading order. */
  readonly addLane: string;
  readonly laneEarlier: string;
  readonly laneLater: string;
  /** A stack's rows (`STACK_CALLS`): a member added inside a stack held
   *  by a stack, the next member or stack added after the one selected,
   *  and either moved one turn earlier or later in reading order. */
  readonly addInside: string;
  readonly addNext: string;
  readonly turnEarlier: string;
  readonly turnLater: string;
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
  /** The inspector's Rows section for a table, a class or another box of
   *  rows: its heading, the stereotype field, each part's heading (a
   *  class with two parts names them `attributes` and `methods`), the
   *  name of each column's field, the name of a line and of each field in
   *  it, the key and visibility choices, and the buttons. */
  readonly rows: string;
  readonly stereotype: string;
  rowPart(n: number): string;
  readonly attributes: string;
  readonly methods: string;
  rowColumn(role: RowColumnName, n: number): string;
  rowLine(row: number, count: number): string;
  rowCell(column: string, row: number, count: number): string;
  readonly noKey: string;
  readonly visibility: string;
  readonly visibilities: Readonly<Record<VisibilityName, string>>;
  readonly member: string;
  readonly moveRowUp: string;
  readonly moveRowDown: string;
  readonly deleteRow: string;
  readonly addRow: string;
  readonly addPart: string;
  /** The line the inspector shows in place of a node's angle where the
   *  node may not be turned, one per reason (`turnRefusal`). */
  readonly cannotTurn: Readonly<Record<TurnRefusal, string>>;
  /** The line under the Angle field when some of several selected nodes
   *  may not be turned: how many, the field turning the others. */
  cannotTurnSome(count: number): string;
  /** The Angle field (in degrees, with `degree` drawn inside it), the
   *  name of its reset button, and the two quarter turn buttons beside
   *  it. */
  readonly angle: string;
  readonly degree: string;
  readonly resetAngle: string;
  readonly turnLeft: string;
  readonly turnRight: string;
  /** The button that mirrors the selection left to right. */
  readonly flipAcross: string;
  /** The button that mirrors the selection top to bottom. */
  readonly flipDown: string;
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
  /** A node's or frame's second fill colour (`style.gradient`), what the
   *  row says with none, the side it reaches (`style.gradientDirection`)
   *  and the four sides. */
  readonly gradient: string;
  readonly noGradient: string;
  readonly gradientDirection: string;
  readonly gradientDirections: Readonly<
    Record<'bottom' | 'right' | 'top' | 'left', string>
  >;
  readonly textColour: string;
  /** The ground a selected line's labels sit on (`style.labelFill`). */
  readonly labelFill: string;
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
  /** The buttons that slant, underline and strike through a whole label. */
  readonly italic: string;
  readonly underline: string;
  readonly strikethrough: string;
  /** The name of the row of those three buttons. */
  readonly textLines: string;
  readonly fontWeights: Readonly<Record<WeightName, string>>;
  readonly textAlign: string;
  readonly textAligns: Readonly<Record<'left' | 'center' | 'right', string>>;
  /** Where a label sits up and down, for the buttons that set it. */
  readonly textVAligns: Readonly<Record<'top' | 'middle' | 'bottom', string>>;
  readonly line: string;
  readonly lineWeight: string;
  readonly routing: string;
  readonly routings: Readonly<Record<RoutingName, string>>;
  /** The choice of how a line or an outline is drawn: whole, in
   *  dashes or in dots. */
  readonly pattern: string;
  readonly patterns: Readonly<Record<'solid' | 'dashed' | 'dotted', string>>;
  /** The choice of how a selected line is drawn where it crosses a line
   *  drawn before it (`style.jumps`), with the theme's own first. */
  readonly lineJumps: string;
  readonly jumpStyles: Readonly<Record<'arc' | 'gap' | 'none', string>>;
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
  /** Under an end that runs in with other lines as one: how many. */
  endMerged: (count: number) => string;
  /** Under an end on one point with other lines that does not merge with
   *  them: how many, and the engine's clause for why when one is known. */
  endOnPoint: (count: number, reason: string | undefined) => string;
  /** The button that takes one end off the point it shares. */
  readonly separateEnd: string;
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
  /** How a group or frame stacks its members: the name of the choice,
   *  its three ways, and the field for the space between members. */
  readonly stack: string;
  readonly stackAxes: Readonly<Record<'none' | 'down' | 'across', string>>;
  readonly stackGap: string;
  /** The action that takes a resized frame's own bounds off, so it fits
   *  what it holds again, as a button and a menu row. */
  readonly fitToContents: string;
  readonly link: string;
  /** What a link field says when its text cannot be a link. */
  readonly linkUnusable: string;
  readonly hide: string;
  readonly show: string;
  readonly lock: string;
  /** The line under Lock when the one selected element is held still by
   *  a group round it that is locked (`lockedBy`), naming that group as
   *  the inspector's heading names it. */
  lockedWith(name: string): string;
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
  /** The bar shown while text arrives into the editor, given how many
   *  elements it has added so far. */
  writing(count: number): string;
  /** The button on that bar that stops the writing where it is. */
  readonly stopWriting: string;
  /** The button on that bar that brings what is being written into
   *  view, and its longer name for a screen reader. */
  readonly showWriting: string;
  readonly showWritingLabel: string;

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
  /** Said beside a Mermaid type that leaves out nothing any other type
   *  keeps: what it leaves out, no Mermaid text can hold. */
  readonly mermaidTypeWhole: string;
  /** Said beside a Mermaid type that leaves out what another type keeps:
   *  how many elements and how many kinds of field, either of which may
   *  be nought. */
  mermaidTypeLeaves(elements: number, fields: number): string;
  /** The draw.io exporter's name. */
  readonly formatDrawio: string;
  readonly formatSvg: string;
  readonly exportScope: string;
  readonly scopeDiagram: string;
  scopeSelection(count: number): string;
  readonly fileName: string;
  readonly exportText: string;
  readonly exportFile: string;
  readonly exportBusy: string;
  exportFailed(reason: string): string;
  /** Why nothing was made when the app's `onExport` refused it, as
   *  `exportFailed` gives it. */
  readonly exportRefused: string;
  readonly exportWarnings: string;
  /** A writer's warning in this language, one entry for each code. A code
   *  with no entry is shown in the writer's own English sentence, so the
   *  English dictionary has none: the writer's sentence says more. */
  readonly exportWarningCodes: Readonly<
    Partial<Record<string, (note: ExportNote) => string>>
  >;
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

  /** The keyboard shortcuts dialog, opened by ? and from the command
   *  palette: its title, the line under it, the filter field's name and
   *  what it shows while empty, and what it says when nothing matches. */
  readonly shortcuts: string;
  readonly shortcutsDescription: string;
  readonly shortcutsFilter: string;
  readonly shortcutsFilterPlaceholder: string;
  shortcutsNone(typed: string): string;
  /** How many shortcuts match what is typed, said when it changes. */
  shortcutsFound(n: number): string;
  /** Said after a shortcut that does nothing where the selection is. */
  readonly shortcutsNotHere: string;
  /** Between two chords that do the same. */
  readonly shortcutsOr: string;
  /** The heading of each group the dialog lists, and of a kind's own
   *  keys (`kind` is the kind's name). */
  readonly shortcutGroups: Readonly<
    Record<Exclude<ShortcutGroup, 'kind'>, string>
  >;
  shortcutsOfKind(kind: string): string;
  /** The keys a screen reader says in place of a key cap, by name (see
   *  `KeyCap.key`): modifiers, arrows and the other named keys, and
   *  punctuation. A key not listed is said as written. */
  readonly keyNames: Readonly<Record<string, string>>;
  /** The names of what keys do that are not the engine's commands or
   *  actions: the shell's own actions, by name. */
  readonly keyActions: Readonly<Record<string, string>>;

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
  /** A PlantUML type that is not read; `type` as the reader names it
   *  (`gantt`, `timing`). */
  importUnsupportedPlantUML(type: string): string;
  /** XML that is not a draw.io diagram; `root` is its first element's
   *  name. */
  importOtherXml(root: string): string;
  readonly importInvalid: string;
  readonly importTooLarge: string;
  readonly importNothing: string;
  readonly importWarnings: string;
  /** One line for warnings of one kind about several things: their count,
   *  what they say and the first few names ("6 shapes: the gradient is
   *  not carried: Christmas, Go shopping, Let me think and 3 more"). */
  importRepeated(repeated: ImportRepeated): string;
  /** A reader's warning in this language, one entry for each code, with
   *  no subject and no full stop. A code with no entry is shown in the
   *  reader's own English sentence, so the English dictionary has none:
   *  the reader's sentence says more. */
  readonly importWarningCodes: Readonly<
    Partial<Record<string, (note: ImportNote) => string>>
  >;
  /** The fonts a file asks for that this page has not loaded, named by
   *  family, so a person knows why its words look otherwise. */
  importFontsMissing(families: readonly string[]): string;
  /** One warning about one thing, `text` from `importWarningCodes`. */
  importWarningAbout(subject: ImportSubject, text: string): string;
  readonly importReplace: string;
  readonly importBeside: string;
  readonly importBusy: string;
  importFailed(reason: string): string;
  /** Why nothing was added when the app's `onImport` refused it, as
   *  `importFailed` gives it. */
  readonly importRefused: string;
  /** The template dialog, its button and its palette row, and what an
   *  empty canvas offers. */
  readonly templates: string;
  readonly templatesTitle: string;
  readonly templatesDescription: string;
  /** The grid of templates, by name. */
  readonly templatesList: string;
  /** Using a template on an empty canvas. */
  readonly templateUse: string;
  readonly templateReplace: string;
  readonly templateBeside: string;
  readonly templateBusy: string;
  templateFailed(reason: string): string;
  /** The history's name for the step that put the template named in
   *  place of the diagram, empty or not. */
  templateStartedStep(name: string): string;
  /** The history's name for the step that added the template named
   *  beside the diagram. */
  templateAddedStep(name: string): string;
  /** The templates after the shapes under "More shapes": the search
   *  field's name while they are there, how many a search found, and the
   *  row that opens the template dialog. */
  readonly searchShapesAndTemplates: string;
  templatesFound(count: number): string;
  readonly allTemplates: string;
  readonly emptyTitle: string;
  readonly emptyHint: string;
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
  /** The bar that floats by an open text field: its name, and the
   *  button for bold and the one that removes the selected words' link.
   *  Italic, underline, the line through and the colour use the words
   *  above. */
  readonly textBar: string;
  readonly bold: string;
  readonly removeLink: string;
  /** The card that floats by an element under the pointer, named for the
   *  element. */
  elementCard(name: string): string;
  /** Why Tidy up and Auto layout are off: no node is placed by hand,
   *  the layout or the stacks placing every one. */
  readonly nothingToArrange: string;
  /** Why Tidy up and Auto layout are off on a diagram with swimlanes:
   *  they would take the lanes apart, which are placed by hand. */
  readonly lanesKept: string;

  /** The strip of page tabs an editor given a file shows: its name, the
   *  name of a page that has none (`n` counts from 1), what a tab says
   *  to a screen reader beside its name, and the line of keys it
   *  describes itself with. */
  readonly pages: string;
  pageName(n: number): string;
  pageTab(at: number, count: number): string;
  readonly pageKeys: string;
  /** The buttons and menu rows of the strip. */
  readonly addPage: string;
  pageActions(name: string): string;
  readonly renamePage: string;
  readonly duplicatePage: string;
  readonly movePageEarlier: string;
  readonly movePageLater: string;
  readonly deletePage: string;
  /** The field a page is renamed in, named for the page. */
  pageNameField(name: string): string;
  /** Why a page cannot be deleted: it is the last. */
  readonly lastPage: string;
  /** What the strip says as pages change, for a screen reader. */
  pageShown(name: string, at: number, count: number): string;
  pageAdded(name: string): string;
  pageRenamed(name: string): string;
  pageMoved(name: string, at: number, count: number): string;
  pageDeleted(name: string): string;
  pageRestored(name: string): string;
  /** The button on the line a deleted page leaves, which brings it back. */
  readonly undoDelete: string;
  /** The import dialog with pages on: what a file of pages holds, and
   *  its buttons for it, and for one diagram. */
  importPagesFound(pages: number): string;
  readonly importOpenPages: string;
  readonly importAddPages: string;
  readonly importReplacePage: string;
  readonly importNewPage: string;
  /** The export dialog with pages on: the row that chooses between the
   *  page shown and every page, for a format that takes a file. */
  readonly exportPages: string;
  readonly exportThisPage: string;
  exportEveryPage(count: number): string;
  /** The inspector's link field with pages on: the list of pages a link
   *  may point at, and the button that follows a page link. */
  readonly linkToPage: string;
  readonly linkNoPage: string;
  goToPage(name: string): string;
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
  snap: 'Snap',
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
  addLane: 'Add lane',
  laneEarlier: 'Move lane earlier',
  laneLater: 'Move lane later',
  addInside: 'Add inside',
  addNext: 'Add next',
  turnEarlier: 'Move earlier',
  turnLater: 'Move later',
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
    `${
      {
        node: 'Node',
        edge: 'Line',
        frame: 'Frame',
        group: 'Group',
        region: 'Region',
      }[kind]
    }${shape ? ` · ${shape}` : ''}`,
  selectedCount: n => (n === 1 ? '1 selected' : `${n} selected`),
  severalKinds: 'Selection',
  diagram: 'Diagram',
  label: 'Label',
  frameTitle: 'Title',
  shape: 'Shape',
  otherShapes: 'Other shapes',
  placeAndSize: 'Position and size',
  rows: 'Rows',
  stereotype: 'Stereotype',
  rowPart: n => `Part ${n}`,
  attributes: 'Attributes',
  methods: 'Methods',
  rowColumn: (role, n) =>
    role === 'text'
      ? `Column ${n}`
      : { key: 'Key', name: 'Name', type: 'Type', comment: 'Comment' }[role],
  rowLine: (row, count) => `Row ${row} of ${count}`,
  rowCell: (column, row, count) => `${column}, row ${row} of ${count}`,
  noKey: 'No key',
  visibility: 'Visibility',
  visibilities: {
    none: 'None',
    public: 'Public',
    private: 'Private',
    protected: 'Protected',
    package: 'Package',
  },
  member: 'Member',
  moveRowUp: 'Move row up',
  moveRowDown: 'Move row down',
  deleteRow: 'Delete row',
  addRow: 'Add row',
  addPart: 'Add part',
  cannotTurn: {
    off: 'Turning and flipping nodes is switched off in this editor.',
    sequence:
      'Nodes in a sequence diagram are placed by the diagram and cannot be turned.',
    mindmap: 'Nodes in a mind map are placed by the map and cannot be turned.',
    'host-layout':
      'Nodes in this diagram are placed by its layout and cannot be turned.',
    bar: 'A fork or join bar cannot be turned.',
    stack: 'A node in a stack is placed by the stack and cannot be turned.',
    locked: 'A locked node cannot be turned.',
  },
  cannotTurnSome: n =>
    n === 1
      ? '1 node in the selection cannot be turned.'
      : `${n} nodes in the selection cannot be turned.`,
  angle: 'Angle',
  degree: '°',
  resetAngle: 'Reset angle',
  turnLeft: 'Turn left a quarter',
  turnRight: 'Turn right a quarter',
  flipAcross: 'Flip across',
  flipDown: 'Flip down',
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
  gradient: 'Fades to',
  noGradient: 'None',
  gradientDirection: 'Towards',
  gradientDirections: {
    bottom: 'Bottom',
    right: 'Right',
    top: 'Top',
    left: 'Left',
  },
  textColour: 'Text colour',
  labelFill: 'Label background',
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
  italic: 'Italic',
  underline: 'Underline',
  strikethrough: 'Strikethrough',
  textLines: 'Slant and lines',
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
  pattern: 'Pattern',
  patterns: { solid: 'Solid', dashed: 'Dashed', dotted: 'Dotted' },
  lineJumps: 'Line jumps',
  jumpStyles: { arc: 'Arc', gap: 'Gap', none: 'None' },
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
  endMerged: n => `Merged with ${n === 1 ? '1 line' : `${n} lines`}`,
  endOnPoint: (n, reason) =>
    `On one point with ${n === 1 ? '1 line' : `${n} lines`}. Not merged${reason ? `: ${reason}` : ''}.`,
  separateEnd: 'Separate',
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
  stack: 'Stack',
  stackAxes: { none: 'None', down: 'Down', across: 'Across' },
  stackGap: 'Gap',
  fitToContents: 'Fit to contents',
  link: 'Link',
  linkUnusable:
    'This cannot be a link. Start it with https://, mailto: or / for a page in this app, with no spaces.',
  hide: 'Hide',
  show: 'Show',
  lock: 'Lock',
  lockedWith: name => `Locked with ${name}, which holds it.`,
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
  writing: n =>
    n === 0 ? 'Writing' : `Writing: ${n} ${n === 1 ? 'element' : 'elements'}`,
  stopWriting: 'Stop',
  showWriting: 'Show',
  showWritingLabel: 'Show what is being written',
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
  mermaidTypeWhole: 'keeps all Mermaid can',
  mermaidTypeLeaves: (elements, fields) =>
    `leaves out ${[
      elements
        ? elements === 1
          ? '1 element'
          : `${elements.toLocaleString('en')} elements`
        : '',
      fields
        ? fields === 1
          ? '1 field'
          : `${fields.toLocaleString('en')} fields`
        : '',
    ]
      .filter(Boolean)
      .join(' and ')}`,
  formatDrawio: 'draw.io',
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
  exportRefused: 'this app does not let it out.',
  exportWarnings: 'What this format cannot keep',
  exportWarningCodes: {},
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
  shortcuts: 'Keyboard shortcuts',
  shortcutsDescription:
    'What each key does in this editor. A key that does nothing where the selection is now is shown faint.',
  shortcutsFilter: 'Filter shortcuts',
  shortcutsFilterPlaceholder: 'Filter by name or key',
  shortcutsNone: typed => `No shortcut matches “${typed}”.`,
  shortcutsFound: n => (n === 1 ? '1 shortcut' : `${n} shortcuts`),
  shortcutsNotHere: 'does nothing here now',
  shortcutsOr: 'or',
  shortcutGroups: {
    general: 'General',
    edit: 'Edit',
    select: 'Select',
    arrange: 'Move and size',
    lines: 'Lines',
    tools: 'Tools',
    view: 'View',
    rows: 'Rows of a table',
  },
  shortcutsOfKind: kind => `${kind} keys`,
  keyNames: {
    Control: 'Control',
    Command: 'Command',
    Option: 'Option',
    Alt: 'Alt',
    Shift: 'Shift',
    Meta: 'Meta',
    ArrowLeft: 'Left arrow',
    ArrowRight: 'Right arrow',
    ArrowUp: 'Up arrow',
    ArrowDown: 'Down arrow',
    Enter: 'Enter',
    Escape: 'Escape',
    Delete: 'Delete',
    Backspace: 'Backspace',
    Tab: 'Tab',
    Space: 'Space',
    ContextMenu: 'Menu key',
    '[': 'Left bracket',
    ']': 'Right bracket',
    '.': 'Full stop',
    ',': 'Comma',
    '?': 'Question mark',
    '/': 'Slash',
  },
  keyActions: {
    commandPalette: 'Open the command palette',
    find: 'Find elements',
    shortcuts: 'Show keyboard shortcuts',
    contextMenu: 'Open the menu',
    fit: 'Fit to view',
    nextRegion: 'Go to the next part of the editor',
    previousRegion: 'Go to the previous part of the editor',
    focusFloating: 'Go to the bar by the selection',
  },
  import: 'Import',
  importTitle: 'Import a diagram',
  importDescription:
    'Paste Mermaid, PlantUML, Drawsmith JSON or a draw.io diagram, drop a file here, or choose one.',
  importText: 'Mermaid, PlantUML, JSON or draw.io',
  importFile: 'Choose a file',
  importDrop: 'Drop the file to read it',
  importFound: f =>
    `${f.kind} in ${f.format === 'json' ? 'Drawsmith JSON' : f.format === 'drawio' ? 'draw.io' : f.format === 'plantuml' ? 'PlantUML' : f.format === 'kind' ? 'its own text' : 'Mermaid'}: ${f.nodes === 1 ? '1 node' : `${f.nodes} nodes`}, ${f.edges === 1 ? '1 edge' : `${f.edges} edges`}.`,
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
      activity: 'Activity diagram',
      component: 'Component diagram',
      deployment: 'Deployment diagram',
      usecase: 'Use case diagram',
      wbs: 'Work breakdown',
      free: 'Diagram',
    })[kind] ?? 'Diagram',
  importUnsupported: keyword =>
    `This is a Mermaid ${keyword} diagram, which cannot be drawn yet.`,
  importUnsupportedPlantUML: type =>
    `This is a PlantUML ${type} diagram, which cannot be drawn yet.`,
  importOtherXml: root =>
    `This XML is not a draw.io diagram: its first element is <${root}>.`,
  importInvalid: 'This starts like JSON but is not JSON.',
  importTooLarge: 'This is too long to import.',
  importNothing: 'There is no diagram in this text.',
  importWarnings: 'What the import changed or left out',
  importWarningCodes: {},
  importFontsMissing: families =>
    families.length === 1
      ? `This file uses the font ${families[0]}, which this page has not loaded.`
      : `This file uses the fonts ${families.slice(0, -1).join(', ')} and ${families[families.length - 1]}, which this page has not loaded.`,
  importWarningAbout: (subject, text) =>
    `${'name' in subject ? `"${subject.name}"` : 'cell' in subject ? `Cell ${subject.cell}` : `Line ${subject.line.toLocaleString('en')}`}: ${text}.`,
  importRepeated: r => {
    const counted = (one: string, many: string) =>
      `${r.count.toLocaleString('en')} ${r.count === 1 ? one : many}`;
    const names = r.subjects.map(s =>
      'name' in s
        ? s.name
        : 'cell' in s
          ? `cell ${s.cell}`
          : s.line.toLocaleString('en')
    );
    if (r.more > 0) names.push(`${r.more.toLocaleString('en')} more`);
    const list =
      names.length < 2
        ? (names[0] ?? '')
        : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
    const head =
      r.of === 'text'
        ? counted('time', 'times')
        : r.of === 'shape'
          ? counted('shape', 'shapes')
          : r.of === 'line'
            ? counted('line', 'lines')
            : counted('element', 'elements');
    const what =
      r.of === 'text'
        ? `${r.subjects.length + r.more === 1 ? 'line' : 'lines'} ${list}`
        : list;
    return `${head}: ${r.kind}: ${what}`;
  },
  importReplace: 'Replace the diagram',
  importBeside: 'Add beside',
  importBusy: 'Adding the diagram…',
  importFailed: reason => `It could not be added: ${reason}`,
  importRefused: 'this app does not take it.',
  templates: 'New from template',
  templatesTitle: 'Start from a template',
  templatesDescription:
    'Each one is a few elements with words to replace. Use it, then make it yours.',
  templatesList: 'Templates',
  templateUse: 'Use this template',
  templateReplace: 'Replace the diagram',
  templateBeside: 'Add beside it',
  templateBusy: 'Adding the template…',
  templateFailed: reason => `It could not be added: ${reason}`,
  templateStartedStep: name => `Started from ${name}`,
  templateAddedStep: name => `Added ${name}`,
  searchShapesAndTemplates: 'Search shapes and templates',
  templatesFound: n =>
    n === 0 ? 'no templates' : n === 1 ? '1 template' : `${n} templates`,
  allTemplates: 'All templates…',
  emptyTitle: 'Nothing drawn yet',
  emptyHint:
    'Start from a template, or draw: add a shape from the rail, or double click the canvas.',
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
  textBar: 'Text looks',
  bold: 'Bold',
  removeLink: 'Remove link',
  align: 'Align',
  elementCard: name => `About ${name}`,
  nothingToArrange:
    'The layout or the stacks place everything here, so there is nothing to arrange.',
  lanesKept:
    'The swimlanes are placed by hand, so Tidy up and Auto layout leave them as they are.',
  pages: 'Pages',
  pageName: n => `Page ${n.toLocaleString('en')}`,
  pageTab: (at, count) =>
    `${at.toLocaleString('en')} of ${count.toLocaleString('en')}`,
  pageKeys:
    'Enter shows the page. F2 renames it, Delete deletes it, and Alt with Shift and an arrow moves it.',
  addPage: 'Add page',
  pageActions: name => `Actions for ${name}`,
  renamePage: 'Rename',
  duplicatePage: 'Duplicate',
  movePageEarlier: 'Move earlier',
  movePageLater: 'Move later',
  deletePage: 'Delete page',
  pageNameField: name => `Name of ${name}`,
  lastPage: 'A file keeps at least one page.',
  pageShown: (name, at, count) =>
    `${name}, page ${at.toLocaleString('en')} of ${count.toLocaleString('en')}`,
  pageAdded: name => `Added ${name}.`,
  pageRenamed: name => `Renamed to ${name}.`,
  pageMoved: (name, at, count) =>
    `Moved ${name} to place ${at.toLocaleString('en')} of ${count.toLocaleString('en')}.`,
  pageDeleted: name => `Deleted ${name}.`,
  pageRestored: name => `Brought back ${name}.`,
  undoDelete: 'Undo',
  importPagesFound: n =>
    `A file of ${n.toLocaleString('en')} ${n === 1 ? 'page' : 'pages'}.`,
  importOpenPages: 'Open its pages',
  importAddPages: 'Add its pages',
  importReplacePage: 'Replace this page',
  importNewPage: 'Add as a new page',
  exportPages: 'Pages',
  exportThisPage: 'This page',
  exportEveryPage: n => `Every page (${n.toLocaleString('en')})`,
  linkToPage: 'Link to a page',
  linkNoPage: 'No page',
  goToPage: name => `Go to ${name}`,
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
