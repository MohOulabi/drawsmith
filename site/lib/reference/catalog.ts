/*
 * The reference area, as data: every package with its entry points, and
 * the pages its names are shown on, each page in groups a reader looks
 * for. Which names a group holds is a rule over the names an entry
 * exports, so a name added to an entry lands in its group, or in the
 * entry's last group, without this file changing. The words here are the
 * few the code cannot give: a sentence on each package, each entry point
 * and each page, and the groups' titles.
 */

/** One entry point a host imports. */
export interface RefEntryPoint {
  /** What a host writes in its import: `@drawsmith/core/render`, or for
   *  the ready-made editor `@/components/lineweight/editor/editor`. */
  name: string;
  /** Its declaration file, from the repository's root. What it holds
   *  and the stylesheets and schemas beside it are read from the
   *  package's own `package.json` and the docs' list of entries
   *  (`lib/packages.ts`). */
  types: string;
}

/** One group of a page: the names of one entry that pass its rule. */
export interface RefGroup {
  title: string;
  entry: string;
  /** Names it holds by name. */
  names?: readonly string[];
  /** Names it holds by pattern. */
  match?: RegExp;
  /** It takes every name of its entry no group before it took. */
  rest?: true;
}

/** One reference page of a package. */
export interface RefPage {
  /** Its address under the package's: `/docs/reference/core/drawing`. */
  slug: string;
  title: string;
  /** One sentence on what is on it. */
  about: string;
  groups: readonly RefGroup[];
  /** The page this one was split from: that page sends its old anchors
   *  for names now here on to this page. */
  splitFrom?: string;
  /** A table the page shows after its entries, read from the code. */
  extra?: 'cli-commands' | 'editor-slots' | 'icon-list' | 'editor-parts';
}

/** One package of the reference. */
export interface RefPackage {
  /** Its address: `/docs/reference/core`. */
  id: string;
  /** Its name, as a host installs it. */
  name: string;
  /** What it is, in one sentence, for a package the docs' list of
   *  packages does not hold (`lib/packages.ts`). */
  about?: string;
  /** The install line, as a shell runs it. */
  install: string;
  entries: readonly RefEntryPoint[];
  pages: readonly RefPage[];
}

const CORE = '@drawsmith/core';
const SVG = '@drawsmith/core/svg';
const THEME = '@drawsmith/core/theme';
const DOCUMENT = '@drawsmith/core/document';
const EDIT = '@drawsmith/core/edit';

/** Every package of the reference, in the order the sidebar lists them.
 *  A name exported from several entries of one package is shown once, at
 *  the first entry here that exports it. */
export const REFERENCE: readonly RefPackage[] = [
  {
    id: 'core',
    name: '@drawsmith/core',
    install: 'npm install @drawsmith/core',
    entries: [
      {
        name: CORE,
        types: 'packages/core/dist/index.d.ts',
      },
      {
        name: '@drawsmith/core/render',
        types: 'packages/core/dist/render/index.d.ts',
      },
      {
        name: SVG,
        types: 'packages/core/dist/svg/index.d.ts',
      },
      {
        name: '@drawsmith/core/svg/selection',
        types: 'packages/core/dist/svg/selection.d.ts',
      },
      {
        name: THEME,
        types: 'packages/core/dist/theme/public.d.ts',
      },
      {
        name: DOCUMENT,
        types: 'packages/core/dist/document/index.d.ts',
      },
      {
        name: '@drawsmith/core/layout',
        types: 'packages/core/dist/layout/index.d.ts',
      },
      {
        name: '@drawsmith/core/routing',
        types: 'packages/core/dist/routing/index.d.ts',
      },
      {
        name: '@drawsmith/core/routing/edit',
        types: 'packages/core/dist/routing/edit.d.ts',
      },
      {
        name: '@drawsmith/core/diagram-index',
        types: 'packages/core/dist/geometry/query.d.ts',
      },
      {
        name: EDIT,
        types: 'packages/core/dist/edit.d.ts',
      },
      {
        name: '@drawsmith/core/make-room',
        types: 'packages/core/dist/make-room/index.d.ts',
      },
      {
        name: '@drawsmith/core/validate',
        types: 'packages/core/dist/schema/index.d.ts',
      },
      {
        name: '@drawsmith/core/graph',
        types: 'packages/core/dist/graph/index.d.ts',
      },
      {
        name: '@drawsmith/core/json',
        types: 'packages/core/dist/json/index.d.ts',
      },
      {
        name: '@drawsmith/core/mermaid',
        types: 'packages/core/dist/mermaid/index.d.ts',
      },
      {
        name: '@drawsmith/core/mermaid/load',
        types: 'packages/core/dist/mermaid/load.d.ts',
      },
      {
        name: '@drawsmith/core/mermaid/write',
        types: 'packages/core/dist/mermaid/write/index.d.ts',
      },
      {
        name: '@drawsmith/core/plantuml',
        types: 'packages/core/dist/plantuml/index.d.ts',
      },
      {
        name: '@drawsmith/core/plantuml/load',
        types: 'packages/core/dist/plantuml/load.d.ts',
      },
      {
        name: '@drawsmith/core/drawio',
        types: 'packages/core/dist/drawio/index.d.ts',
      },
      {
        name: '@drawsmith/core/drawio/write',
        types: 'packages/core/dist/drawio/write/index.d.ts',
      },
      {
        name: '@drawsmith/core/text',
        types: 'packages/core/dist/text/index.d.ts',
      },
      {
        name: '@drawsmith/core/text/faces/default',
        types: 'packages/core/dist/text/faces/default.d.ts',
      },
      {
        name: '@drawsmith/core/text/faces/400',
        types: 'packages/core/dist/text/faces/400.d.ts',
      },
      {
        name: '@drawsmith/core/text/faces/500',
        types: 'packages/core/dist/text/faces/500.d.ts',
      },
      {
        name: '@drawsmith/core/text/faces/600',
        types: 'packages/core/dist/text/faces/600.d.ts',
      },
      {
        name: '@drawsmith/core/text/faces/700',
        types: 'packages/core/dist/text/faces/700.d.ts',
      },
      {
        name: '@drawsmith/core/text/build',
        types: 'packages/core/dist/text/build/index.d.ts',
      },
      {
        name: '@drawsmith/core/font-set',
        types: 'packages/core/dist/font-set/index.d.ts',
      },
      {
        name: '@drawsmith/core/kind-kit',
        types: 'packages/core/dist/kind-kit/index.d.ts',
      },
      {
        name: '@drawsmith/core/kind-kit/test',
        types: 'packages/core/dist/kind-kit/test.d.ts',
      },
      {
        name: '@drawsmith/core/kinds',
        types: 'packages/core/dist/kinds/own/index.d.ts',
      },
    ],
    pages: [
      {
        slug: 'drawing',
        title: 'Drawing',
        about:
          'Draw Mermaid text or a document as an SVG string in one call, or one step at a time.',
        groups: [
          {
            title: 'Drawing in one call',
            entry: '@drawsmith/core/render',
            rest: true,
          },
          {
            title: 'What drawing and showing take',
            entry: CORE,
            match:
              /^(DrawingOptions|ShowingOptions|NodeSizer|MarkOptions|MarkStore|Marks)$/,
          },
          {
            title: 'Drawing step by step',
            entry: SVG,
            match:
              /^(measure|MeasureOptions|Measured|MeasureNote|buildScene|buildSceneItems|BuildSceneOptions|renderSvg|RenderSvgOptions)$/,
          },
          {
            title: 'The colours a picture carries',
            entry: THEME,
            match: /^(Colors|ColorMode|embeddedCss)$/,
          },
          {
            title: 'Marks in a picture',
            entry: SVG,
            match: /^(markScene|marksOf)$/,
          },
          {
            title: 'Marks as CSS',
            entry: THEME,
            match: /^(markCss|MarkPiece|MarkStyle)$/,
          },
          {
            title: 'A picture of the selection',
            entry: '@drawsmith/core/svg/selection',
            rest: true,
          },
        ],
      },
      {
        slug: 'documents',
        title: 'Documents and repair',
        about:
          'Repair any JSON into a valid document, check one strictly, describe it in words and read it as a graph.',
        groups: [
          {
            title: 'Repairing a document',
            entry: CORE,
            match:
              /^(coerceDoc|COERCE_\w+|Coerce\w+|LIMITS|SCHEMA_VERSION|isUsableLink|needsLayout|nodesNeedingLayout)$/,
          },
          {
            title: 'Describing a document in words',
            entry: CORE,
            match:
              /^(describeDoc|DescribeOptions|DescribedNode|DiagramDescription)$/,
          },
          {
            title: 'Checking a document strictly',
            entry: '@drawsmith/core/validate',
            rest: true,
          },
          {
            title: 'A document as a graph',
            entry: '@drawsmith/core/graph',
            rest: true,
          },
        ],
      },
      {
        slug: 'document',
        title: 'Questions about a document',
        about:
          'Ask a document what holds an element, how it is laid out and edited, how far a node is turned, what a box’s rows say and which icons it carries, with nothing drawn.',
        groups: [
          {
            title: 'Rows of a class or entity box',
            entry: DOCUMENT,
            match: /^(readRows|writeRows|rowName|readMember|writeMember)$/,
          },
          {
            title: 'What rows are read into',
            entry: CORE,
            match: /^(Rows|RowRef|Member|ColumnRole)$/,
          },
          {
            title: 'Stacks, regions and backdrops',
            entry: DOCUMENT,
            match:
              /^(stackOf|regionOf|regionsOf|backdropIds|isBackdrop|lockedBy)$/,
          },
          {
            title: 'What regions are read into',
            entry: CORE,
            match: /^(Region|RegionPlan)$/,
          },
          {
            title: 'How a document is laid out and edited',
            entry: DOCUMENT,
            match: /^(layoutOf|editingOf|directionsOf|placesByHand)$/,
          },
          {
            title: 'What editing is read into',
            entry: CORE,
            match: /^(DocEditing|EditingModel|DocDirections)$/,
          },
          {
            title: 'Turning a node',
            entry: DOCUMENT,
            match: /^(turnRefusal)$/,
          },
          {
            title: 'Why a turn is refused',
            entry: CORE,
            match: /^(TurnRefusal)$/,
          },
          { title: 'More about a document', entry: DOCUMENT, rest: true },
        ],
      },
      {
        slug: 'reading',
        title: 'Reading formats',
        about:
          'Read Mermaid, PlantUML, draw.io and a document written as JSON text into a document, all at once, one type at a time or as the text arrives.',
        groups: [
          { title: 'Mermaid', entry: '@drawsmith/core/mermaid', rest: true },
          {
            title: 'Mermaid, one type at a time',
            entry: '@drawsmith/core/mermaid/load',
            rest: true,
          },
          { title: 'PlantUML', entry: '@drawsmith/core/plantuml', rest: true },
          {
            title: 'PlantUML, one type at a time',
            entry: '@drawsmith/core/plantuml/load',
            rest: true,
          },
          { title: 'draw.io', entry: '@drawsmith/core/drawio', rest: true },
          {
            title: 'A document written as JSON text',
            entry: '@drawsmith/core/json',
            rest: true,
          },
        ],
      },
      {
        slug: 'writing',
        title: 'Writing formats',
        about: 'Write a document as Mermaid text or as a draw.io file.',
        groups: [
          {
            title: 'Mermaid',
            entry: '@drawsmith/core/mermaid/write',
            rest: true,
          },
          {
            title: 'draw.io',
            entry: '@drawsmith/core/drawio/write',
            rest: true,
          },
        ],
      },
      {
        slug: 'layout',
        title: 'Layout',
        about:
          'Work out where every node and line goes, and bring layouts of your own.',
        groups: [
          { title: 'Laying out', entry: '@drawsmith/core/layout', rest: true },
          {
            title: 'Layouts of your own',
            entry: CORE,
            match:
              /^(Layout\w*|BuiltinLayout|DefaultLayout|HostLayouts|BUILTIN_LAYOUTS|layoutProblem)$/,
          },
          {
            title: 'What layout gives back',
            entry: CORE,
            match:
              /^(Geometry|Sizes|NodeBox|NodeSize|EdgePath|EdgeLabelSizes|GroupBox|GroupTitleSize|RegionBox|Rect|Point|Size)$/,
          },
        ],
      },
      {
        slug: 'routing',
        title: 'Routing and finding',
        about:
          'Route lines over placed boxes, keep a router while editing, and find what is under a point.',
        splitFrom: 'layout',
        groups: [
          {
            title: 'Routing lines',
            entry: '@drawsmith/core/routing',
            rest: true,
          },
          {
            title: 'Routing while editing',
            entry: '@drawsmith/core/routing/edit',
            rest: true,
          },
          {
            title: 'Finding what is where',
            entry: '@drawsmith/core/diagram-index',
            rest: true,
          },
        ],
      },
      {
        slug: 'themes',
        title: 'Themes',
        about:
          'Make a theme, write it as CSS and read the colours, sizes and shadows it holds.',
        groups: [
          {
            title: 'Making a theme',
            entry: THEME,
            match:
              /^(createTheme|DEFAULT_THEME|Theme|ThemeOverrides|DeepPartial|ThemeColors|fontSetTheme)$/,
          },
          {
            title: 'A theme as CSS',
            entry: THEME,
            match:
              /^(themeCss|themeVariables|themeSwatches|Swatch|SwatchColors|scopedThemeCss|shadowLooks|shadowVariables|Shadow)$/,
          },
          {
            title: 'The parts of a theme',
            entry: THEME,
            match: /^\w+Theme$/,
          },
          {
            title: 'Colours and fonts a theme names',
            entry: CORE,
            match: /^(PALETTE_KEYS|PaletteKey|FONT_KEYS|FontKey)$/,
          },
        ],
      },
      {
        slug: 'store',
        title: 'The store',
        about:
          'Keep a document an editor changes, with its selection, its history and what a person may do.',
        groups: [
          {
            title: 'The store',
            entry: EDIT,
            match:
              /^(createDiagramStore|DiagramStore|StoreOptions|StoreState|ChangeEvent|SelectionEvent|OpsEvent|HistoryList|HistoryStep|StepName|StepOptions|IdFactory|NewId|CreatedId)$/,
          },
          {
            title: 'What a person may do',
            entry: EDIT,
            match:
              /^(ABILITIES|ABILITY_COMMANDS|Abilities|AbilitiesInForce|Ability|abilitiesOf|allows|policyAllows|EditPolicy|PolicyRefusal|CanConnect|CanConnectQuestion|Answer|ConnectionEnd)$/,
          },
          {
            title: 'How a document is edited',
            entry: EDIT,
            match: /^(EditingOptions|placesByPosition|asRegion)$/,
          },
          {
            title: 'Operations',
            entry: EDIT,
            match:
              /^(Op|OpName|OpCode|OpIssue|OpSource|OP_CODES|OpsApplied|OpsRefused|DocumentOp|AddOp|ConnectOp|GroupOp|MoveOp|RemoveOp|ReorderOp|ReplaceOp|UngroupOp|UpdateOp|applyOps|ApplyOpsResult|ApplyOptions|ApplyResult|PATCH_FIELDS)$/,
          },
          {
            title: 'Room for what grew',
            entry: '@drawsmith/core/make-room',
            rest: true,
          },
        ],
      },
      {
        slug: 'commands',
        title: 'Commands',
        about:
          'Run a command through the store, and the commands that add, connect, group and remove.',
        groups: [
          {
            title: 'Running a command',
            entry: EDIT,
            match:
              /^(Command|CommandContext|CommandEntry|CommandRegistry|CommandResult|BUILTIN_COMMANDS|runCommand|commandProblem|RunOptions)$/,
          },
          {
            title: 'Adding, connecting and removing',
            entry: EDIT,
            match:
              /^(add(Child|ConnectedNode|Message|Node|Row|Sibling)|connect|connectSelected|duplicate|paste|deleteElements|insertTemplate|reconnect|reverseEdge|relabel|patch|indent|outdent|moveRow|removeRow|setRow)$/,
          },
          {
            title: 'Groups, frames and what is shown',
            entry: EDIT,
            match:
              /^(group|ungroup|relabelGroup|setGroup|setFrame|setStack|setBackdrop|setCollapsed|setHidden|setLocked|setDocIcon|docIconName)$/,
          },
          { title: 'Arguments', entry: EDIT, match: /Args$/ },
        ],
      },
      {
        slug: 'arranging',
        title: 'Commands that arrange',
        about:
          'The commands that move, size, turn, flip, align, lay out and bend lines, and set the canvas.',
        splitFrom: 'commands',
        groups: [
          {
            title: 'Moving and sizing',
            entry: EDIT,
            match:
              /^(move\w*|resize\w*|rotate|flip|grow|matchSize|moveWaypoint)$/,
          },
          {
            title: 'Aligning, ordering and laying out',
            entry: EDIT,
            match:
              /^(align|distribute|tidy|tidySelection|canTidy|autoLayout|autoLayoutSelection|sendBackward|sendToBack|bringForward|bringToFront|reorderByOne|reorderElement|setDirection|setLayout)$/,
          },
          {
            title: 'Lines and their labels',
            entry: EDIT,
            match:
              /^(addWaypoint|removeWaypoint|clearWaypoints|setWaypoints|setLabelAt|keptBends)$/,
          },
          {
            title: 'The canvas',
            entry: EDIT,
            match:
              /^(setBackground|setGrid|setGridSize|toggleGrid|editorGrid|EditorGrid|GridStyle|GRID_SIZE\w*)$/,
          },
        ],
      },
      {
        slug: 'command-reads',
        title: 'What commands read',
        about:
          'What commands read from a document and a selection, and the records they pass about.',
        splitFrom: 'commands',
        groups: [{ title: 'What commands read', entry: EDIT, rest: true }],
      },
      {
        slug: 'shapes',
        title: 'Shapes and packs',
        about:
          'The built-in shapes, shapes, rules and icons of your own, and packs that give them together.',
        groups: [
          {
            title: 'Shapes',
            entry: CORE,
            match:
              /^(BUILTIN_SHAPES|BuiltinShape|BUILTIN_DEFINITIONS|DEFAULT_CORNERS|DEFAULT_MIN_SIZE|Shape\w*|shape\w*|withCorners|minSizeOf|nodeAnchors|PortAnchor|resolvePort|portNameProblem|isClosedPath)$/,
          },
          {
            title: 'Drawing a shape as SVG',
            entry: SVG,
            match:
              /^(Svg\w+|svgElementToString|escapeXml|shapeElements|shapePreview|shapeSvg|ShapeStyle|ShapePreview)$/,
          },
          {
            title: 'Definitions and rules of your own',
            entry: CORE,
            match:
              /^(Registry|Named|DefinitionsError|Rule\w*|runRules|ruleProblem|RULE_FAILED|Finding)$/,
          },
          {
            title: 'Packs and icons',
            entry: CORE,
            match: /^(Pack|IconSet|IconGlyph|IconPath)$/,
          },
          {
            title: 'Joining packs and icons',
            entry: SVG,
            match: /^(combinePacks|combineIcons)$/,
          },
        ],
      },
      {
        slug: 'scene',
        title: 'The scene',
        about:
          'The plain records a drawing is made of, in paint order, and the questions a renderer asks of a document.',
        groups: [
          {
            title: 'The scene',
            entry: SVG,
            match: /^(Scene\w*|applySceneTransform|ItemTags)$/,
          },
          {
            title: 'What sizing gives each element',
            entry: SVG,
            match:
              /^(NodeText|EdgeText|GroupText|CompartmentText|LabelPlacement|NodeIcon|TextFont)$/,
          },
          { title: 'Where things are drawn', entry: SVG, rest: true },
        ],
      },
      {
        slug: 'text',
        title: 'Text and fonts',
        about:
          'Measure and wrap text, the bundled faces, fonts of your own and the builder of metric tables.',
        groups: [
          {
            title: 'Measuring text',
            entry: CORE,
            match:
              /^(TextMeasurer|TextStyle|FontMetrics|WrapResult|wrap|roundPx|FONT_WEIGHTS|FontWeight)$/,
          },
          {
            title: 'Measuring from tables',
            entry: '@drawsmith/core/text',
            rest: true,
          },
          {
            title: 'The bundled faces',
            entry: '@drawsmith/core/text/faces/default',
            rest: true,
          },
          {
            title: 'The bundled faces',
            entry: '@drawsmith/core/text/faces/400',
            rest: true,
          },
          {
            title: 'The bundled faces',
            entry: '@drawsmith/core/text/faces/500',
            rest: true,
          },
          {
            title: 'The bundled faces',
            entry: '@drawsmith/core/text/faces/600',
            rest: true,
          },
          {
            title: 'The bundled faces',
            entry: '@drawsmith/core/text/faces/700',
            rest: true,
          },
          {
            title: 'Fonts of your own',
            entry: '@drawsmith/core/font-set',
            rest: true,
          },
          {
            title: 'Building metric tables',
            entry: '@drawsmith/core/text/build',
            rest: true,
          },
        ],
      },
      {
        slug: 'kinds',
        title: 'Diagram kinds',
        about:
          "A kind of diagram of your own: its fields, its moves, the helpers that write one, the test that asks it what an editor asks, and the library's own kinds to start from.",
        splitFrom: 'types',
        groups: [
          {
            title: 'The kind',
            entry: CORE,
            match:
              /^(Kind|KindSpec|AnyKindTypes|defineKind|KindName|kindLabel|kindProblems|KindWords|KindEntries|KindBuiltinLayout|KindLayout|KindLook|KindEditing|KindNode|KindMenuRow|KindMenuAction|KindPanelRow|KindFieldType|KindFieldValue|KindSize|KindDrawn|KindRule|KindHandle|KindHandleGlyph|KindKey|KindKeys|KindWalkKey|KindLookContext|shapesWithKinds)$/,
          },
          {
            title: 'Moves',
            entry: CORE,
            match:
              /^(Move|Landing|LandingRun|KindContext|KindBox|KindStart|KindThing|KindUnit)$/,
          },
          {
            title: 'Its text',
            entry: CORE,
            match:
              /^(KindRead|KindReadOptions|KindTextRead|KindWarning|readKindText|writeKindText)$/,
          },
          {
            title: 'Helpers that write a kind',
            entry: '@drawsmith/core/kind-kit',
            rest: true,
          },
          {
            title: 'Testing a kind',
            entry: '@drawsmith/core/kind-kit/test',
            rest: true,
          },
          {
            title: "The library's own kinds",
            entry: '@drawsmith/core/kinds',
            rest: true,
          },
        ],
      },
      {
        slug: 'types',
        title: 'Types',
        about:
          'The types of the document, its nodes, lines and groups, and the closed lists their fields take.',
        groups: [
          {
            title: 'The document',
            entry: CORE,
            match:
              /^(DiagramDoc|DiagramNode|DiagramEdge|DiagramGroup|DocIcon|DOC_ICON_PREFIX|Notation|Meta|JsonValue|Id|Color|HexColor|FontName)$/,
          },
          {
            title: 'Styles',
            entry: CORE,
            match: /^(NodeStyle|EdgeStyle|GroupStyle|Padding|IconPath)$/,
          },
          { title: 'Closed lists', entry: CORE, match: /^[A-Z][A-Z_]+$/ },
          { title: 'More of the document', entry: CORE, rest: true },
        ],
      },
    ],
  },
  {
    id: 'react',
    name: '@drawsmith/react',
    install: 'npm install @drawsmith/react @drawsmith/core',
    entries: [
      {
        name: '@drawsmith/react',
        types: 'packages/react/dist/index.d.ts',
      },
      {
        name: '@drawsmith/react/server',
        types: 'packages/react/dist/server.d.ts',
      },
    ],
    pages: [
      {
        slug: 'diagram',
        title: 'Diagram',
        about: 'The component that draws a diagram, with every prop it takes.',
        groups: [
          {
            title: 'The component',
            entry: '@drawsmith/react',
            match: /^(Diagram|DiagramProps|DiagramHandle|ActivateEvent)$/,
          },
        ],
      },
      {
        slug: 'drawing',
        title: 'Hooks and results',
        about:
          'Draw without the component, and the states and results a drawing gives back.',
        groups: [
          {
            title: 'Drawing without the component',
            entry: '@drawsmith/react',
            match:
              /^(useDiagramScene|DiagramSceneOptions|drawDiagram|DrawDiagramOptions|DiagramInput|preloadDiagram|PreparedDiagram)$/,
          },
          {
            title: 'What a drawing gives back',
            entry: '@drawsmith/react',
            match:
              /^(DiagramSceneState|DiagramLoading|DiagramResult|DiagramOk|DiagramUnsupported|DiagramEmpty|DiagramError|DiagramReport|DiagramWarning|DiagramProgress)$/,
          },
        ],
      },
      {
        slug: 'content',
        title: 'Content and scenes',
        about:
          'Draw your own content inside nodes and labels, and draw a scene in an svg of your own.',
        groups: [
          {
            title: 'Content of your own',
            entry: '@drawsmith/react',
            match: /^(Render\w+|Content\w+|HostContent)$/,
          },
          {
            title: 'Drawing a scene yourself',
            entry: '@drawsmith/react',
            match:
              /^(SceneSvg|SceneSvgProps|SceneItems|SceneItemsProps|SceneFocus)$/,
          },
          { title: 'The view', entry: '@drawsmith/react', rest: true },
        ],
      },
      {
        slug: 'server',
        title: 'On a server',
        about: 'Draw on a React server, with the finished picture in the HTML.',
        groups: [
          {
            title: 'Drawing on a server',
            entry: '@drawsmith/react/server',
            rest: true,
          },
        ],
      },
    ],
  },
  {
    id: 'react-edit',
    name: '@drawsmith/react/edit',
    install: 'npm install @drawsmith/react @drawsmith/core',
    entries: [
      {
        name: '@drawsmith/react/edit',
        types: 'packages/react/dist/edit.d.ts',
      },
    ],
    pages: [
      {
        slug: 'editor-root',
        title: 'EditorRoot',
        about:
          'The component that holds the document, the store and the session every editing hook reads, with every prop.',
        groups: [
          {
            title: 'The root',
            entry: '@drawsmith/react/edit',
            match: /^(EditorRoot|EditorRootProps)$/,
          },
        ],
      },
      {
        slug: 'canvas',
        title: 'Canvas',
        about: 'The surface people edit on, with every prop and its handle.',
        groups: [
          {
            title: 'The canvas',
            entry: '@drawsmith/react/edit',
            match: /^(Canvas|CanvasProps|CanvasHandle)$/,
          },
          {
            title: 'What the canvas draws over the diagram',
            entry: '@drawsmith/react/edit',
            match:
              /^(OverlayComponents|OverlayProps|OverlaySwitchProps|CanvasOverlayName|HandleState|OverlayItem|(Selection|SelectedRow|Marquee|Guide|ResizeHandle|RotateHandle|LineHandle|ConnectPoint|ConnectPreview|DropMark|Ghost|Region|KindHandle|Hint|HoldRing)Item)$/,
          },
        ],
      },
      {
        slug: 'hooks',
        title: 'Hooks',
        about:
          'Every editing hook and what each gives, read from the store of the EditorRoot it is inside.',
        groups: [
          {
            title: 'Hooks',
            entry: '@drawsmith/react/edit',
            match: /^use[A-Z]/,
          },
          {
            title: 'Exporting',
            entry: '@drawsmith/react/edit',
            match:
              /^(Export[A-Z]\w*|Exporter\w*|EXPORT_SCALES|DEFAULT_EXPORT_CHOICES|kindExporters|pictureSize)$/,
          },
          {
            title: 'What the hooks give',
            entry: '@drawsmith/react/edit',
            match:
              /(Value|Values|Info|Options|Call|Step|Snapshot|Lookup|Choices|Option|Defaults|Field|Scope)$|^(Mixed|MIXED|AnchorSide|Shortcut)$/,
          },
        ],
      },
      {
        slug: 'more',
        title: 'More names',
        about:
          'The functions and constants of the entry that are not hooks or components.',
        groups: [
          { title: 'More names', entry: '@drawsmith/react/edit', rest: true },
        ],
      },
    ],
  },
  {
    id: 'editor',
    name: 'The ready-made editor',
    about:
      'A whole editor built from the public hooks, copied into your project with the shadcn command line, whose code you then own.',
    install:
      'npx shadcn@latest add @lineweight/lineweight @lineweight/whole-editor',
    entries: [],
    pages: [
      {
        slug: 'editor',
        title: 'Editor and EditorShell',
        about:
          'The whole editor and the shell it is laid out in, with every prop.',
        groups: [],
      },
      {
        slug: 'bars',
        title: 'Bars and menus',
        about:
          'The document bar, the tool rail, the zoom, the menus and the bars that float by the selection.',
        splitFrom: 'parts',
        groups: [],
      },
      {
        slug: 'inspector',
        title: 'Inspector',
        about:
          'The panel for the selection or the diagram, section by section.',
        splitFrom: 'parts',
        groups: [],
      },
      {
        slug: 'lists',
        title: 'Lists and pickers',
        about:
          'The element list, the history, the minimap and the icon picker.',
        splitFrom: 'parts',
        groups: [],
      },
      {
        slug: 'dialogs',
        title: 'Dialogs',
        about:
          'The export, import, template and keyboard shortcuts dialogs and the templates.',
        splitFrom: 'parts',
        groups: [],
      },
      {
        slug: 'shared',
        title: 'Shared parts',
        about:
          'What the parts share: buttons, fields, previews, finding and floating parts.',
        splitFrom: 'parts',
        groups: [],
      },
      {
        slug: 'words',
        title: 'Words and keys',
        about: 'The editor’s own words and their keys, and draw.io’s keys.',
        splitFrom: 'parts',
        groups: [],
      },
      {
        slug: 'arabic',
        title: 'Arabic words',
        about: 'The editor’s words and the engine’s words in Arabic.',
        splitFrom: 'parts',
        groups: [],
      },
      {
        slug: 'parts',
        title: 'Parts',
        about:
          'Every part of the editor other than the editor and its shell, on the pages listed here.',
        groups: [],
        extra: 'editor-parts',
      },
      {
        slug: 'slots',
        title: 'Slots and states',
        about:
          'Every data-slot the editor draws, with the states each one says.',
        groups: [],
        extra: 'editor-slots',
      },
    ],
  },
  {
    id: 'dom',
    name: '@drawsmith/dom',
    install: 'npm install @drawsmith/dom @drawsmith/core',
    entries: [
      {
        name: '@drawsmith/dom',
        types: 'packages/dom/dist/index.d.ts',
      },
      {
        name: '@drawsmith/dom/edit',
        types: 'packages/dom/dist/edit.d.ts',
      },
      {
        name: '@drawsmith/dom/make-room',
        types: 'packages/dom/dist/make-room.d.ts',
      },
      {
        name: '@drawsmith/dom/overlay',
        types: 'packages/dom/dist/overlay.d.ts',
      },
      {
        name: '@drawsmith/dom/overlay/draw',
        types: 'packages/dom/dist/overlay/draw.d.ts',
      },
      {
        name: '@drawsmith/dom/stream',
        types: 'packages/dom/dist/stream.d.ts',
      },
    ],
    pages: [
      {
        slug: 'viewport',
        title: 'Viewport and marks',
        about: 'Pan, zoom and fit on an element, and words on drawn elements.',
        groups: [
          {
            title: 'The viewport',
            entry: '@drawsmith/dom',
            match: /^Viewport/,
          },
          { title: 'Marks', entry: '@drawsmith/dom', rest: true },
        ],
      },
      {
        slug: 'session',
        title: 'The session',
        about:
          'Start an editing session on an svg and read what it hands out to draw.',
        groups: [
          {
            title: 'Starting a session',
            entry: '@drawsmith/dom/edit',
            match:
              /^(createEditor|EditorOptions|EditorBaseOptions|EditorSession|EditorStatus|SessionDefinitions|EditorExtension|ExtensionContext|replaceDoc|ShownPicture|LayoutContext|EditorAction)$/,
          },
          {
            title: 'Reports a host answers',
            entry: '@drawsmith/dom/edit',
            match:
              /Request$|^(ContextMenuFor|FieldEvent|FieldReply|PortClickOptions|InsertContext|InsertResult|NodeSpec|RefusedNode|ConnectionRefusal)$/,
          },
          {
            title: 'Room for what grew',
            entry: '@drawsmith/dom/make-room',
            rest: true,
          },
          {
            title: 'Text that arrives',
            entry: '@drawsmith/dom/stream',
            rest: true,
          },
        ],
      },
      {
        slug: 'overlay',
        title: 'Tools and the overlay',
        about:
          'The tools a press is read with, and what a session hands out to draw over the canvas.',
        splitFrom: 'session',
        groups: [
          {
            title: 'Tools',
            entry: '@drawsmith/dom/edit',
            match:
              /_TOOL$|^(ToolName|toolActionName|PlaceControls|PlaceOptions|Target|addBeside|connectedCopy)$/,
          },
          {
            title: 'What a session hands out to draw',
            entry: '@drawsmith/dom/edit',
            match:
              /Overlay$|Handle$|Guide$|^(Outline|ItemShift|Ghost|Glide|PointerHint|PointerKind|HintWords|LabelPlaceMark|RegionMark|REGION_CHIP|EndSetting|EndSlide|SlideTick|Fragment|TextField|MatchField|TextMatch)$/,
          },
          {
            title: "The overlay's looks as records",
            entry: '@drawsmith/dom/overlay',
            rest: true,
          },
          {
            title: 'The overlay drawn with no framework',
            entry: '@drawsmith/dom/overlay/draw',
            rest: true,
          },
        ],
      },
      {
        slug: 'keys',
        title: 'Keys',
        about: 'The keyboard map: bindings as data, chords by platform.',
        groups: [
          {
            title: 'Keys',
            entry: '@drawsmith/dom/edit',
            match:
              /Binding|Key|Chord|Shortcut|SHORTCUT_|ActionName|_ACTION$|^(keyCaps|shortcutPlace|Platform|detectPlatform|createKeymap|Keymap|KeymapOptions|parseKeys|formatKeys|FormatOptions|ariaKeys|rebind|unbindKeys|addBinding|removeBinding|findConflicts|bindingName|NUDGE|NUDGE_FAR|BuiltinCommandName)$/,
          },
        ],
      },
      {
        slug: 'labels',
        title: 'Words',
        about:
          'Every string the editor says, in one dictionary you can replace.',
        groups: [
          {
            title: 'Words',
            entry: '@drawsmith/dom/edit',
            match:
              /^(Labels|LabelsInput|DEFAULT_LABELS|mergeLabels|wordsOf|regionWords|StepLabel|StepWords|stepLabel|describeSelection|countElements|ElementCounts)$/,
          },
        ],
      },
      {
        slug: 'clipboard',
        title: 'Clipboard, snapping and elements',
        about:
          'Copy, cut and paste on an element, snapping for drags, and the element tree.',
        groups: [
          {
            title: 'The clipboard',
            entry: '@drawsmith/dom/edit',
            match:
              /^(CLIPBOARD_TYPE|Clipboard\w+|attachClipboard|MAX_PASTE_CHARS)$/,
          },
          {
            title: 'Snapping',
            entry: '@drawsmith/dom/edit',
            match:
              /^(Snap\w*|createSnap|snapPort|Snapper|SnappingOptions|PortSnap)$/,
          },
          {
            title: 'The element tree',
            entry: '@drawsmith/dom/edit',
            match: /^(Element\w+|elementTree|findElements)$/,
          },
          { title: 'More names', entry: '@drawsmith/dom/edit', rest: true },
        ],
      },
    ],
  },
  {
    id: 'workflow',
    name: '@drawsmith/workflow',
    install: 'npm install @drawsmith/workflow @drawsmith/core',
    entries: [
      {
        name: '@drawsmith/workflow',
        types: 'packages/workflow/dist/index.d.ts',
      },
      {
        name: '@drawsmith/workflow/run',
        types: 'packages/workflow/dist/run/index.d.ts',
      },
      {
        name: '@drawsmith/workflow/edit',
        types: 'packages/workflow/dist/edit/index.d.ts',
      },
    ],
    pages: [
      {
        slug: 'steps',
        title: 'Step types and rules',
        about:
          'Define step types, refuse connections they cannot take and check a workflow.',
        groups: [
          {
            title: 'Step types',
            entry: '@drawsmith/workflow',
            match:
              /^(defineSteps|DefineStepsOptions|Step(Type|Types|TypeMap|In|Out|Ports|Settings|Pack)|PortsOf|Placed|Json)$/,
          },
          {
            title: 'Words, connections and rules',
            entry: '@drawsmith/workflow',
            rest: true,
          },
        ],
      },
      {
        slug: 'run',
        title: 'Running',
        about: 'Run a workflow step by step and show the run as marks.',
        groups: [
          {
            title: 'Marks',
            entry: '@drawsmith/workflow/run',
            match: /^(eventMarks|RUN_MARKS|RunMark)$/,
          },
          { title: 'Running', entry: '@drawsmith/workflow/run', rest: true },
        ],
      },
      {
        slug: 'edit',
        title: 'Delete and join',
        about: 'Delete a step and join the flow round it.',
        groups: [
          {
            title: 'Delete and join',
            entry: '@drawsmith/workflow/edit',
            rest: true,
          },
        ],
      },
    ],
  },
  {
    id: 'export',
    name: '@drawsmith/export',
    install: 'npm install @drawsmith/export',
    entries: [
      {
        name: '@drawsmith/export',
        types: 'packages/export/dist/index.d.ts',
      },
      {
        name: '@drawsmith/export/node',
        types: 'packages/export/dist/node/index.d.ts',
      },
      {
        name: '@drawsmith/export/wasm',
        types: 'packages/export/dist/wasm/index.d.ts',
      },
      {
        name: '@drawsmith/export/browser',
        types: 'packages/export/dist/browser/index.d.ts',
      },
      {
        name: '@drawsmith/export/pdf',
        types: 'packages/export/dist/pdf/index.d.ts',
      },
    ],
    pages: [
      {
        slug: 'flatten',
        title: 'Flattening',
        about:
          'Turn the engine’s SVG into a plain SVG a strict renderer draws.',
        groups: [
          { title: 'Flattening', entry: '@drawsmith/export', rest: true },
        ],
      },
      {
        slug: 'node',
        title: 'PNG on a server',
        about: 'Draw PNG in Node and Bun.',
        groups: [
          {
            title: 'PNG on a server',
            entry: '@drawsmith/export/node',
            rest: true,
          },
        ],
      },
      {
        slug: 'wasm',
        title: 'PNG at the edge',
        about: 'Draw PNG in edge runtimes and workers.',
        groups: [
          {
            title: 'PNG at the edge',
            entry: '@drawsmith/export/wasm',
            rest: true,
          },
        ],
      },
      {
        slug: 'browser',
        title: 'PNG in a page',
        about: 'Draw PNG in the browser, and the editor’s PNG exporter.',
        groups: [
          {
            title: 'PNG in a page',
            entry: '@drawsmith/export/browser',
            rest: true,
          },
        ],
      },
      {
        slug: 'pdf',
        title: 'PDF',
        about:
          'Write a diagram as a one-page PDF, and the editor’s PDF exporter.',
        groups: [{ title: 'PDF', entry: '@drawsmith/export/pdf', rest: true }],
      },
    ],
  },
  {
    id: 'markdown',
    name: '@drawsmith/markdown',
    install: 'npm install @drawsmith/markdown @drawsmith/core',
    entries: [
      {
        name: '@drawsmith/markdown',
        types: 'packages/markdown/dist/index.d.ts',
      },
    ],
    pages: [
      {
        slug: 'plugins',
        title: 'Plugins',
        about:
          'The two plugins, their options and what they leave in the tree.',
        groups: [
          { title: 'The plugins', entry: '@drawsmith/markdown', rest: true },
        ],
      },
    ],
  },
  {
    id: 'cli',
    name: '@drawsmith/cli',
    install: 'npm install -D @drawsmith/cli',
    entries: [
      {
        name: '@drawsmith/cli',
        types: 'packages/cli/dist/index.d.ts',
      },
      {
        name: '@drawsmith/cli/font',
        types: 'packages/cli/dist/font/index.d.ts',
      },
    ],
    pages: [
      {
        slug: 'commands',
        title: 'Commands and flags',
        about: 'Every command and every flag, from the command’s own help.',
        groups: [],
        extra: 'cli-commands',
      },
      {
        slug: 'api',
        title: 'From code',
        about: 'Run the command line from code, and build a font module.',
        groups: [
          { title: 'Running from code', entry: '@drawsmith/cli', rest: true },
          {
            title: 'Building a font module',
            entry: '@drawsmith/cli/font',
            rest: true,
          },
        ],
      },
    ],
  },
  {
    id: 'icons',
    name: '@drawsmith/icons',
    install: 'npm install @drawsmith/icons',
    entries: [
      {
        name: '@drawsmith/icons',
        types: 'packages/icons/dist/index.d.ts',
      },
      {
        name: '@drawsmith/icons/all',
        types: 'packages/icons/dist/all.d.ts',
      },
      {
        name: '@drawsmith/icons/svg',
        types: 'packages/icons/dist/svg.d.ts',
      },
      {
        name: '@drawsmith/icons/iconify',
        types: 'packages/icons/dist/iconify.d.ts',
      },
      {
        name: '@drawsmith/icons/cloud',
        types: 'packages/icons/dist/cloud.d.ts',
      },
    ],
    pages: [
      {
        slug: 'sets',
        title: 'Icon sets',
        about: 'The shape of a set, and the sets the package makes.',
        groups: [
          {
            title: 'The shape of a set',
            entry: '@drawsmith/icons',
            match:
              /^(IconSet|IconGlyph|IconPath|HostIconSet|IconSetOptions|createIconSet|IconLibraryName|BuiltinIcon|MERMAID_ICON_ALIASES)$/,
          },
          {
            title: 'Every built-in icon as one set',
            entry: '@drawsmith/icons/all',
            rest: true,
          },
          {
            title: 'Your own SVG files',
            entry: '@drawsmith/icons/svg',
            rest: true,
          },
          { title: 'Iconify', entry: '@drawsmith/icons/iconify', rest: true },
          {
            title: 'Cloud providers',
            entry: '@drawsmith/icons/cloud',
            rest: true,
          },
        ],
      },
      {
        slug: 'built-in',
        title: 'Built-in icons',
        about: 'Every built-in icon, drawn from its own paths, and its value.',
        groups: [{ title: 'Each icon', entry: '@drawsmith/icons', rest: true }],
        extra: 'icon-list',
      },
    ],
  },
];

/** The ready-made editor's files, by the name a host imports them from:
 *  every code file of its folder in the registry. Filled in from the
 *  folder when the data is made. */
export const EDITOR_FOLDER = 'registry/src/components/editor';

/** The pages of the editor's parts, each by the registry items whose
 *  files it holds, or by a file named with its ending, which then leaves
 *  its item's page. A file of an item listed nowhere goes on `shared`. */
export const EDITOR_PART_PAGES: Readonly<Record<string, readonly string[]>> = {
  bars: [
    'editor-toolbar',
    'tool-rail',
    'zoom-control',
    'editor-context-menu',
    'node-picker',
    'selection-bar',
    'hover-card',
    'command-palette',
  ],
  inspector: ['inspector'],
  lists: ['element-list', 'history-list', 'minimap', 'icon-picker'],
  dialogs: [
    'export-dialog',
    'import-dialog',
    'template-dialog',
    'shortcuts-dialog',
    'default-templates',
  ],
  shared: ['editor-parts'],
  words: ['editor-labels', 'drawio-bindings'],
  arabic: ['editor-engine-labels-ar', 'labels-ar.ts'],
};

/** The files of the editor whose names go on its first page. */
export const EDITOR_MAIN_FILES: readonly string[] = ['editor', 'editor-shell'];

/** The address of a package's hub, or of one of its pages. */
export function refAddress(pkg: string, page?: string): string {
  return page ? `/docs/reference/${pkg}/${page}` : `/docs/reference/${pkg}`;
}

/** The package of the reference with this id. */
export function refPackage(id: string): RefPackage | undefined {
  return REFERENCE.find(p => p.id === id);
}

/** The reference pages whose every name must have a one sentence
 *  description, or the site's check fails: every page of every package,
 *  so a name added without a doc comment fails the check. */
export const FINISHED: readonly { pkg: string; page?: string }[] =
  REFERENCE.map(p => ({ pkg: p.id }));
