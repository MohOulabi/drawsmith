/**
 * The closed vocabularies of the v1 document, as readonly tuples. Each union
 * type of the document is derived from one of these, and the schema validates
 * against the same tuples, so a value cannot be added to one and not the other.
 *
 * Adding a value to any of these lists changes the v1 contract: a document
 * using the new value fails an older validator. Hosts extend the open ones
 * (shapes, layouts) through the `custom:<name>` form instead.
 */

/** The document format version this package reads and writes. */
export const SCHEMA_VERSION = 1 as const;

/** The built-in kinds of diagram a document may name. Hosts add their own
 *  as `custom:<name>`. */
export const BUILTIN_KINDS = [
  'flowchart',
  'sequence',
  'class',
  'er',
  'state',
  'mindmap',
  'org',
  'network',
  'free',
] as const;

/** Flow axis and its sense. RL is the reading direction of Arabic and Hebrew
 *  diagrams. */
export const DIRECTIONS = ['TB', 'BT', 'LR', 'RL'] as const;

/** Built-in layout algorithms. Hosts add their own as `custom:<name>`.
 *  `tree` came after the first release: a reader from before it keeps the
 *  value under `meta` and lays the document out with its default. */
export const BUILTIN_LAYOUTS = ['layered', 'radial', 'tree'] as const;

/** The built-in rules a group may lay its members out by, which make it a
 *  region: `stack` (one after another), `layered`, `tree`, `radial` (a
 *  mind map round its root) and `sequence` (lifelines and messages).
 *  Hosts add their own as `custom:<name>`. */
export const GROUP_LAYOUTS = [
  'stack',
  'layered',
  'tree',
  'radial',
  'sequence',
] as const;

/**
 * The built-in shape catalogue: today's 53 shapes less `frame` (a frame is a
 * group in v1, not a node), each pure geometry derived from the node's box.
 * Hosts give more as `shapes` and reference them as `custom:<name>`. Outlines, default sizes and ports live in the shape
 * registry, not here.
 *
 * `text` came after the first release: a reader from before it keeps the
 * value under `meta` and draws the node as its default shape, a rectangle
 * round the words, which still reads.
 */
export const BUILTIN_SHAPES = [
  // basic
  'rect',
  'round',
  'stadium',
  'diamond',
  'ellipse',
  'circle',
  'hexagon',
  'parallelogram',
  'cylinder',
  'document',
  'note',
  'icon',
  // sequence, state and activity
  'lifeline',
  'fragment',
  'bar',
  'initial',
  'final',
  'sendSignal',
  'receiveSignal',
  'hourglass',
  // flowchart (ANSI and ISO 5807)
  'predefined',
  'manualInput',
  'manualOp',
  'delay',
  'display',
  'storedData',
  'internalStorage',
  'offPage',
  'merge',
  'or',
  'summing',
  'card',
  'tape',
  'multiDoc',
  // UML
  'package',
  'component',
  'lollipop',
  'socket',
  'boundary',
  'control',
  'entityCircle',
  // general
  'triangle',
  'trapezoid',
  'cross',
  'star',
  'cloud',
  'callout',
  'step',
  'cube',
  'queue',
  'arrowRight',
  'arrowLeft',
  'arrowBi',
  // added after the first release
  'text',
] as const;

/** Theme palette keys. A key resolves to a theme colour (`--drawsmith-<key>`), so a
 *  document that uses keys re-themes with the host; a hex colour does not. */
export const PALETTE_KEYS = [
  'teal',
  'indigo',
  'amber',
  'rose',
  'emerald',
  'slate',
  'violet',
  'sky',
] as const;

/** The names of the fonts a document may ask for, each drawn with the font stack the theme gives it. */
export const FONT_KEYS = ['sans', 'serif', 'mono', 'rounded'] as const;

/** Font weights the bundled fonts ship (decision 14.5). */
export const FONT_WEIGHTS = [400, 500, 600, 700] as const;

/** Horizontal alignment of a node's content inside its box. */
export const ALIGNS = ['left', 'center', 'right'] as const;

/** Vertical alignment of a node's content inside its box. */
export const VALIGNS = ['top', 'middle', 'bottom'] as const;

/** Where a node's icon stands by its label: above it, or before or after
 *  it as the label is read. */
export const ICON_PLACES = ['above', 'before', 'after'] as const;

/** How a dashed line or outline is broken: into dashes, or into dots. */
export const DASH_STYLES = ['dashed', 'dotted'] as const;

/** How a stack's rail is drawn: one line, dashes or dots. */
export const RAIL_STYLES = ['solid', 'dashed', 'dotted'] as const;

/** Where a fill's gradient runs to from its first colour: the side of the
 *  box its second colour reaches. */
export const GRADIENT_DIRECTIONS = ['bottom', 'right', 'top', 'left'] as const;

/** How a line is drawn where it crosses a line painted before it: a small
 *  arc over the other line, a gap in its own line, or straight through. */
export const EDGE_JUMPS = ['arc', 'gap', 'none'] as const;

/** A side of a node's box, used to pin an edge end. */
export const SIDES = ['top', 'right', 'bottom', 'left'] as const;

/** Whether a port name is one of the four sides. */
export function isSide(
  port: string | undefined
): port is (typeof SIDES)[number] {
  return port !== undefined && (SIDES as readonly string[]).includes(port);
}

/** How an edge is drawn between its ends. */
export const ROUTINGS = ['straight', 'orthogonal', 'curved'] as const;

/** `flow` is an ordinary connector; `message` is a sequence-diagram message
 *  drawn horizontally between two lifelines. */
export const EDGE_VARIANTS = ['flow', 'message'] as const;

/** Sequence message kinds. */
export const MESSAGE_TYPES = ['sync', 'async', 'return'] as const;

/** The side a self-loop bows out to. */
export const LOOP_SIDES = ['left', 'right'] as const;

/** The way a stacking group places its members: `down` in a column,
 *  `across` in a row. */
export const STACK_AXES = ['down', 'across'] as const;

/** The side of its lifeline a sequence note sits on, instead of over it. */
export const NOTE_SIDES = ['left', 'right'] as const;

/** Edge end markers. `ArrowHead` says what each draws. */
export const ARROW_HEADS = [
  'none',
  'solid',
  'open',
  'triangle',
  'diamond',
  'diamondFilled',
  'circle',
  'dot',
  'cross',
  'bar',
  'lollipop',
  'one',
  'zeroOrOne',
  'oneOrMany',
  'zeroOrMany',
] as const;

/**
 * Bounds the validator enforces. They exist so that a document cannot carry
 * values no renderer can draw (NaN, 1e12-pixel boxes) or that cost unbounded
 * memory; ordinary documents never come near them.
 */
export const LIMITS = {
  /** Longest id, in UTF-16 code units. */
  idLength: 256,
  /** Longest label, row, guard or name. */
  textLength: 10_000,
  /** Largest absolute coordinate. */
  coordinate: 10_000_000,
  /** Largest width, height or lifeline stem. */
  size: 1_000_000,
  /** Largest font size. */
  fontSize: 1_000,
  /** Largest stroke width. */
  strokeWidth: 100,
  /** Largest radius, padding, icon size or icon gap. */
  inset: 10_000,
  /** Largest message index (`createAt`, `messageRange`, branch `at`). */
  messageIndex: 1_000_000,
  /** Longest link. */
  linkLength: 2_048,
  /** Longest port name. */
  portNameLength: 64,
  /** Longest name of a shadow (`style.shadow`). */
  shadowNameLength: 32,
  /** Longest word of a `notation` (its name, type or variant). */
  notationLength: 64,
  /** Deepest nesting of objects and arrays inside a `meta` value. */
  metaDepth: 32,
  /** Most icons one document carries (`DiagramDoc.icons`). */
  docIcons: 256,
  /** Most paths in one icon the document carries. */
  iconPaths: 64,
  /** Longest path data of one such path, in characters. */
  iconPathLength: 32_768,
  /** Most runs in one label (`labelRuns`, `fromLabelRuns`,
   *  `toLabelRuns`). */
  textRuns: 256,
  /** Smallest and largest `fontScale` of a run. */
  fontScaleMin: 0.25,
  fontScaleMax: 4,
} as const;

/** What a node's `icon` starts with when it names an icon the document
 *  carries: `doc:<id>` draws the entry of `DiagramDoc.icons` with that id. */
export const DOC_ICON_PREFIX = 'doc:';
