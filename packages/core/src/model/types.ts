/**
 * The Drawsmith document, version 1.
 *
 * These interfaces are the documentation of the format. The schema in
 * `../schema` validates exactly this shape, and the published JSON Schema
 * carries these comments as its descriptions, so write them for a reader of
 * the format, not of this code. The rules that hold for the whole document
 * are on `DiagramDoc`, at the end.
 */

import type {
  ALIGNS,
  ARROW_HEADS,
  BUILTIN_KINDS,
  BUILTIN_LAYOUTS,
  BUILTIN_SHAPES,
  DASH_STYLES,
  DIRECTIONS,
  EDGE_JUMPS,
  EDGE_VARIANTS,
  FONT_KEYS,
  FONT_WEIGHTS,
  GRADIENT_DIRECTIONS,
  GROUP_LAYOUTS,
  ICON_PLACES,
  LOOP_SIDES,
  MESSAGE_TYPES,
  NOTE_SIDES,
  PALETTE_KEYS,
  RAIL_STYLES,
  ROUTINGS,
  SIDES,
  STACK_AXES,
  VALIGNS,
} from './constants';

/** A built-in kind of diagram. */
export type BuiltinKind = (typeof BUILTIN_KINDS)[number];
/** The kind a document names: built-in, or `custom:<name>` for one of the
 *  host's own, given as `kinds`. */
export type KindName = BuiltinKind | `custom:${string}`;
/** Flow axis and its sense: top to bottom, bottom to top, left to right,
 *  right to left. */
export type Direction = (typeof DIRECTIONS)[number];
/** A built-in layout algorithm. */
export type BuiltinLayout = (typeof BUILTIN_LAYOUTS)[number];
/** A layout algorithm: built-in, or `custom:<name>` for one of the host's
 *  own, given as `layouts`. */
export type LayoutName = BuiltinLayout | `custom:${string}`;
/** A rule a group lays its members out by: built-in, or `custom:<name>`
 *  for one of the host's own layouts, given as `layouts`. */
export type GroupLayoutName =
  | (typeof GROUP_LAYOUTS)[number]
  | `custom:${string}`;
/** A shape from the built-in catalogue. */
export type BuiltinShape = (typeof BUILTIN_SHAPES)[number];
/** A node shape: built-in, or `custom:<name>` for one of the host's own,
 *  given as `shapes`. A custom shape not given where the document is drawn
 *  falls back to `rect`. */
export type ShapeName = BuiltinShape | `custom:${string}`;
/** A theme palette key. */
export type PaletteKey = (typeof PALETTE_KEYS)[number];
/** A hex colour: `#rgb`, `#rrggbb` or `#rrggbbaa`. */
export type HexColor = `#${string}`;
/** A colour: a palette key, which follows the theme, or a hex colour, which
 *  does not. Prefer keys so documents re-theme. */
export type Color = PaletteKey | HexColor;
/** A font key, resolved to a font stack by the renderer. */
export type FontKey = (typeof FONT_KEYS)[number];
/** A font: a font key, or a font family name the host provides (letters,
 *  marks and digits of any script, spaces, commas, quotes, full stops,
 *  hyphens, underscores, and & + # @ only). Text is measured with a face for the family when the
 *  measurer has one; otherwise it is measured with the default face, and
 *  a host family is drawn first with the default font after it. */
export type FontName = FontKey | (string & {});
/** A CSS font weight the bundled fonts ship. */
export type FontWeight = (typeof FONT_WEIGHTS)[number];
/** Where a label sits across its box: at the left, in the middle or at the right. */
export type Align = (typeof ALIGNS)[number];
/** Where a label sits down its box: at the top, in the middle or at the bottom. */
export type VAlign = (typeof VALIGNS)[number];
/** A side of a node's box. */
export type Side = (typeof SIDES)[number];
/**
 * Where an edge attaches to a node: one of the four sides, or the name of a
 * port the node's shape defines (such as `false` on a decision, or `out2` on
 * a host shape). The side names are reserved and always mean the side, and
 * `auto` is not a name (leave the port out instead). A name is 1 to 64
 * letters, digits, `_`, `.` or `-`, and does not start with `.` or `-`. A
 * name the node's shape does not define
 * is not an error: the router picks the attachment, as if the port were
 * absent.
 */
export type PortName = Side | (string & {});
/** Edge routing style. */
export type Routing = (typeof ROUTINGS)[number];
/** What an edge is: a line of the flow, or a message in a sequence diagram. */
export type EdgeVariant = (typeof EDGE_VARIANTS)[number];
/** Sequence message kind. */
export type MessageType = (typeof MESSAGE_TYPES)[number];
/** The side a self-loop bows out to. */
export type LoopSide = (typeof LOOP_SIDES)[number];
/** The way a stacking group places its members. */
export type StackAxis = (typeof STACK_AXES)[number];
/** The side of its lifeline a sequence note sits on. */
export type NoteSide = (typeof NOTE_SIDES)[number];
/**
 * An edge end marker.
 *
 * - `none`: no marker.
 * - `solid`: filled triangle, the ordinary arrow.
 * - `open`: open V (barb); async messages, UML navigability.
 * - `triangle`: hollow triangle; UML inheritance and realisation.
 * - `diamond`: hollow diamond; UML aggregation.
 * - `diamondFilled`: filled diamond; UML composition.
 * - `circle`: hollow circle. `dot`: filled circle.
 * - `cross`: an X; Mermaid `--x`, lost messages.
 * - `bar`: a perpendicular tee.
 * - `lollipop`: a small hollow circle on the line; UML provided interface
 *   (Mermaid class `()--`).
 * - `one`, `zeroOrOne`, `oneOrMany`, `zeroOrMany`: crow's foot ends for ER
 *   (Mermaid `||`, `|o`, `}|`, `}o`).
 */
export type ArrowHead = (typeof ARROW_HEADS)[number];

/** An element id: any non-empty string up to 256 characters, kept verbatim.
 *  Unique across nodes, groups and edges. */
export type Id = string;

/** Any JSON value. */
export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

/**
 * Host data: a JSON object the engine never interprets and always preserves.
 * Numbers must be finite, nesting is at most 32 levels deep, and the key
 * `__proto__` is not allowed. By convention a host namespaces its keys
 * (`{ "acme": { ... } }`).
 */
export interface Meta {
  [key: string]: JsonValue;
}

/** A point in canvas units. */
export interface Point {
  /** Horizontal position. Required. */
  x: number;
  /** Vertical position. Required. */
  y: number;
}

/** Inset on each side, in canvas units. A missing side uses the default. */
export interface Padding {
  /** Top inset. Absent: the default inset. */
  t?: number;
  /** Right inset. Absent: the default inset. */
  r?: number;
  /** Bottom inset. Absent: the default inset. */
  b?: number;
  /** Left inset. Absent: the default inset. */
  l?: number;
}

/**
 * How a node looks. Every field is optional and falls back to the theme, so an
 * empty or absent style draws the node in the theme's default look. Set by the
 * author or the editor's style controls; importers map Mermaid `style` and
 * `classDef` here.
 */
export interface NodeStyle {
  /** Accent colour: drawn as the outline, and tinted to make the fill when
   *  `fill` is absent. Absent: the theme's default node colour. */
  color?: Color;
  /** Background fill, used as given. Absent: a soft tint of `color`. */
  fill?: Color;
  /** A second fill colour the fill fades into across the box: a straight
   *  blend from the fill as drawn at one side to this colour at the side
   *  `gradientDirection` names, a palette colour as a solid fill and a hex
   *  colour as given. A shape that fills nothing draws none. Absent: the
   *  fill is one colour. */
  gradient?: Color;
  /** The side of the box the `gradient` colour reaches, the fill's own
   *  colour being at the side across from it. A mirrored node mirrors it
   *  with its shape. It changes nothing without `gradient`. Absent:
   *  `bottom`. */
  gradientDirection?: GradientDirection;
  /** Label text colour, used as given. Absent: the theme's ink colour; or,
   *  when `fill` is a hex colour (which does not follow the theme), a dark or
   *  a light ink, whichever contrasts more with that fill; or, on a
   *  gradient, the ink that reads on both its colours. */
  textColor?: Color;
  /** Outline thickness in canvas units; 0 draws no outline. Absent: 1.6. */
  strokeWidth?: number;
  /** A dashed outline, in the theme's dash pattern for lines, as an
   *  edge's `dash` draws its line. Only the outline is dashed: the lines
   *  inside a shape stay solid. Absent: false. */
  dash?: boolean;
  /** How the dashed outline is broken: `dashed` in the theme's dash
   *  pattern, `dotted` in its dot pattern. It changes nothing while the
   *  outline is solid. Absent: `dashed`. */
  dashStyle?: DashStyle;
  /** How opaque the node is drawn, its label and icon with it, from 0 (not
   *  seen, though it is still there to select) to 1. The node is faded as
   *  one picture, so its outline does not show through its fill.
   *  Absent: 1. */
  opacity?: number;
  /** A shadow under the node, by the name the theme gives it (`low` and
   *  `high` in the default theme). The whole node casts it, its label and
   *  icon included, also where they stand outside its outline. A name the
   *  theme does not define draws none and is reported. Absent: none. */
  shadow?: string;
  /** Corner radius for shapes with corners. Absent: the shape's default. */
  radius?: number;
  /** Inset of the label from the box edge: one number for every side, or per
   *  side. Absent: 8 on every side. */
  padding?: number | Padding;
  /** Horizontal alignment of the label, with its icon when it has one.
   *  Absent: `center`. */
  align?: Align;
  /** Vertical alignment of the label, with its icon when it has one.
   *  Absent: `middle`. */
  valign?: VAlign;
  /** Label font. Absent: `sans`, the bundled default font. */
  font?: FontName;
  /** Label font size in canvas units. Absent: the theme's label size. */
  fontSize?: number;
  /** Label font weight. Absent: the theme's label weight. */
  fontWeight?: FontWeight;
  /** The whole label slanted. Absent: upright. */
  italic?: boolean;
  /** The whole label with a line under it. Absent: none. */
  underline?: boolean;
  /** The whole label with a line through it. Absent: none. */
  strikethrough?: boolean;
  /** Icon glyph colour. Absent: `color`. An icon the document carries
   *  with `colors: 'keep'`, and a path of a set's icon that keeps a colour,
   *  are drawn in their own colours whatever this says. */
  iconColor?: Color;
  /** Icon glyph box size in canvas units. Absent: the theme's, made
   *  smaller to fit a height the node fixes. */
  iconSize?: number;
  /** Gap between the icon and the label, in canvas units. Absent: the
   *  theme's, 6. */
  iconGap?: number;
  /** Where the icon stands by the label: `above` it, or `before` or
   *  `after` it on the same line, as the label is read (so `before` is on
   *  the right of right-to-left words). The icon and the label are one
   *  block, which `align` and `valign` place in the node. A node whose
   *  shape is `icon` always has its label under its glyph. Absent:
   *  `above`. */
  iconPlace?: IconPlace;
}

/** Where a node's icon stands by its label. */
export type IconPlace = (typeof ICON_PLACES)[number];

/** How a dashed line or outline is broken (`DASH_STYLES`). */
export type DashStyle = (typeof DASH_STYLES)[number];

/** How a stack's rail is drawn (`RAIL_STYLES`, `GroupStyle.rail`). */
export type RailStyle = (typeof RAIL_STYLES)[number];

/** The side of a box a fill's gradient runs to (`GRADIENT_DIRECTIONS`). */
export type GradientDirection = (typeof GRADIENT_DIRECTIONS)[number];

/** How a line is drawn where it crosses a line painted before it
 *  (`EDGE_JUMPS`). */
export type EdgeJumps = (typeof EDGE_JUMPS)[number];

/** One path of an icon's glyph. */
export interface IconPath {
  /** SVG path data, in the glyph's view box: path commands and numbers
   *  only, at most 32,768 characters. */
  d: string;
  /** `fill` fills the path; `stroke` draws its outline, with round caps and
   *  joins, and no fill. */
  paint: 'fill' | 'stroke';
  /** For `stroke`: the line width in view box units. Absent: a twelfth of
   *  the view box's larger side (2 in a 24 box). */
  strokeWidth?: number;
  /** For `fill`: `evenodd` when holes are made by direction-free overlap.
   *  Absent: SVG's default, `nonzero`. */
  fillRule?: 'evenodd';
  /** A colour the path keeps whatever the node's colour, as `#rgb` or
   *  `#rrggbb`, for sets whose terms forbid recolouring. Absent: the node's
   *  icon colour. Anything that is not a hex colour is ignored. */
  color?: string;
}

/**
 * An icon a document carries: a glyph as checked path data, never SVG
 * markup. It is read again before it is drawn, as a host set's glyphs are,
 * so nothing in it reaches a drawing as written.
 */
export interface DocIcon {
  /** Its name in this document: letters, digits, `.`, `_` and `-`, up to 32
   *  characters. A node names it `doc:<id>`. An editor that adds one names
   *  it by its content, so the same glyph is kept once. */
  id: string;
  /** The glyph's coordinates, as an SVG `viewBox`: left, top, width,
   *  height. Width and height are greater than 0. */
  viewBox: [number, number, number, number];
  /** Drawn in order, one to 64 of them. */
  paths: IconPath[];
  /** `keep` draws each path in the colour it carries, as a logo needs.
   *  Absent: every path is drawn in the node's icon colour. */
  colors?: 'keep';
}

/**
 * A stretch of a label with one look: its characters and how they look.
 * A label with runs (`labelRuns`, `fromLabelRuns`, `toLabelRuns`) is its
 * plain text cut into runs, in reading order as typed. Every field but
 * `text` is optional, and a field left out takes the element's: a run's
 * `fontWeight` wins over `style.fontWeight` for its characters only.
 */
export interface TextRun {
  /** The characters, never empty. `\n` breaks the line, as in the label
   *  itself. Required. */
  text: string;
  /** The weight of these characters. Absent: the element's. */
  fontWeight?: FontWeight;
  /** Slanted, or with `false` upright in an element whose style is
   *  italic. Absent: as the element's. */
  italic?: boolean;
  /** A line under these characters, or with `false` none where the
   *  element's style has one. Absent: as the element's. */
  underline?: boolean;
  /** A line through these characters, or with `false` none where the
   *  element's style has one. Absent: as the element's. */
  strikethrough?: boolean;
  /** The colour of these characters. Absent: the element's text colour. */
  textColor?: Color;
  /** The size of these characters as a share of the element's label size,
   *  from 0.25 to 4 (1.5 is half as large again), so they keep their
   *  proportion when the element's size or the theme's changes. Absent:
   *  1. */
  fontScale?: number;
  /** The font of these characters. Absent: the element's. */
  font?: FontName;
  /** A link these characters open in the viewer, read as a node's `link`
   *  is: an `http`, `https` or `mailto` URL, or a relative reference. The
   *  element's own `link`, where it has one, then covers its shape and
   *  not these characters. Absent: none. */
  link?: string;
}

/** How a run looks: a run without its text. */
export type RunStyle = Omit<TextRun, 'text'>;

/** How an edge looks. Every field is optional and falls back to the theme. */
export interface EdgeStyle {
  /** Line and arrowhead colour. Absent: the theme's default edge colour for
   *  flow edges, the sending lifeline's colour for messages. */
  color?: Color;
  /** Line thickness in canvas units, greater than 0 (hide an edge with
   *  `hidden`). Absent: the theme's edge width. */
  strokeWidth?: number;
  /** How opaque the line, its heads and the words of its labels are
   *  drawn, from 0 (not seen) to 1. A label's backing stays as it is, so
   *  the line never shows through the words. Absent: 1. */
  opacity?: number;
  /** Colour of the edge's labels. Absent: the theme's ink colour, or on a
   *  `labelFill` the ink that reads on it. */
  textColor?: Color;
  /** The ground every label of the edge sits on, used as given as a
   *  node's `fill` is, and drawn even where the theme draws no label
   *  backing. Its size stays the theme's. Absent: the theme's label
   *  backing, or the surface behind the label. */
  labelFill?: Color;
  /** How the line is drawn where it crosses a line painted before it,
   *  away from corners, ends and labels, where both run straight across
   *  each other at a right angle: `arc` over the other line, `gap` to
   *  break its own line, `none` straight through. Only lines that are not
   *  curved jump, and never a sequence diagram's messages. The size is
   *  the theme's. It is a drawing matter only: the route is the same
   *  either way. Absent: the theme's `edge.jumps`, which is `none` by
   *  default. */
  jumps?: EdgeJumps;
  /** Font of the edge's labels. Absent: `sans`. */
  font?: FontName;
  /** Font size of the edge's labels. Absent: the theme's edge label size. */
  fontSize?: number;
  /** Font weight of the edge's labels. Absent: the theme's edge label
   *  weight. */
  fontWeight?: FontWeight;
  /** Every label of the edge slanted. Absent: upright. */
  italic?: boolean;
  /** Every label of the edge with a line under it. Absent: none. */
  underline?: boolean;
  /** Every label of the edge with a line through it. Absent: none. */
  strikethrough?: boolean;
}

/** How a group's frame looks. Every field is optional and falls back to the
 *  theme. */
export interface GroupStyle {
  /** Frame outline and title colour, tinted to make the fill when `fill` is
   *  absent. Absent: the theme's default frame colour. */
  color?: Color;
  /** Frame background, used as given. Absent: a soft tint of `color`. */
  fill?: Color;
  /** A second background colour the frame's background fades into, as a
   *  node's `gradient` does. Absent: one colour. */
  gradient?: Color;
  /** The side of the frame the `gradient` colour reaches, as a node's
   *  `gradientDirection`. Absent: `bottom`. */
  gradientDirection?: GradientDirection;
  /** Title text colour, used as given. Absent: `color`; or, when `fill` is a
   *  hex colour (which does not follow the theme), a dark or a light ink,
   *  whichever contrasts more with that fill. */
  textColor?: Color;
  /** Frame outline thickness; 0 draws no outline. Absent: 1.6. */
  strokeWidth?: number;
  /** A dashed frame outline, in the theme's dash pattern for frames, or
   *  for lines when the theme draws frames solid. False draws it solid
   *  whatever the theme says. Absent: as the theme draws frames. */
  dash?: boolean;
  /** How the dashed frame outline is broken: `dashed` in the theme's
   *  dash pattern, `dotted` in its dot pattern. It changes nothing while
   *  the outline is solid. Absent: `dashed`. */
  dashStyle?: DashStyle;
  /** Room between the frame's edge and what it holds: one number for
   *  every side, or per side. With a title, the top is the room below
   *  the title. A frame with bounds of its own keeps them. Absent: 16 on
   *  every side, and 10 below a title. */
  padding?: number | Padding;
  /** How opaque the frame and the words of its title are drawn, from 0
   *  (not seen) to 1. It does not reach what the frame holds: each member
   *  has its own. Absent: 1. */
  opacity?: number;
  /** A shadow under the frame, by the name the theme gives it (`low` and
   *  `high` in the default theme). It falls on the canvas and on frames
   *  beneath, never on what the frame holds. A name the theme does not
   *  define draws none and is reported. Absent: none. */
  shadow?: string;
  /** Frame corner radius. Absent: 12. */
  radius?: number;
  /** The frame drawn as a header alone: a band across its top that
   *  holds its title, filled and outlined as the frame would be, and no
   *  outline or background round what it holds, so its members stand on
   *  the canvas under a coloured heading (a timeline's period, a user
   *  journey's stage). The room inside is a frame's room. It changes
   *  nothing for a group that is not drawn as a frame. Absent: false. */
  header?: boolean;
  /** A stack only: a line drawn along the way it stacks, beneath its
   *  members, in the frame's colour, as one line, dashes or dots. It runs
   *  through the middle of the members from the top of the room inside
   *  (below the title) to the middle of the last member, as the line a
   *  timeline's period hangs its events on. Where stacks it holds (at any
   *  depth, through stacks with no rail) have rails of their own running
   *  the other way, it runs instead the whole length of the stack, across
   *  them where their rails begin, so the rails join, as a timeline's
   *  line through its periods. Ignored for a group that does not stack.
   *  Absent: none. */
  rail?: RailStyle;
  /** Title font. Absent: `sans`. */
  font?: FontName;
  /** Title font size. Absent: the theme's frame title size. */
  fontSize?: number;
  /** Title font weight. Absent: the theme's frame title weight. */
  fontWeight?: FontWeight;
  /** The whole title slanted. Absent: upright. */
  italic?: boolean;
  /** The whole title with a line under it. Absent: none. */
  underline?: boolean;
  /** The whole title with a line through it. Absent: none. */
  strikethrough?: boolean;
}

/** An inclusive range of message indices. A message's index is its position
 *  among the document's message edges, in `edges` order. */
export interface MessageRange {
  /** First message covered, 0-based. Required. */
  from: number;
  /** Last message covered, inclusive; not less than `from`. Required. */
  to: number;
}

/** A later section of a sequence fragment (`else`, `and`, `option`). */
export interface FragmentBranch {
  /** Index of the message where the section starts; layout draws a dashed
   *  separator above it, and above the notes before that message that
   *  belong to this section (a note there whose `messageRange.from` is in
   *  an earlier section stays above the separator).
   *  A section with no messages has the `at` of the section after it, or
   *  one more than the fragment's last message when it is the last section;
   *  layout gives it a row of its own. Required. */
  at: number;
  /** The section's label with its keyword, such as `else no MFA`, `and
   *  notify` or `option timeout`. Required; may be empty. */
  label: string;
}

/**
 * A node: a box with a label, drawn as one of the shapes.
 *
 * Sequence diagrams use nodes too: a participant is a `lifeline` node, a
 * combined fragment is a `fragment` node, a note is a `note` node, and an
 * activation bar is a narrow `rect` pinned to a lifeline. Class and ER boxes
 * are nodes with `compartments`.
 */
export interface DiagramNode {
  /** Unique id across nodes, groups and edges. Required. Authored ids are
   *  kept verbatim; coercion mints one when input has none. */
  id: Id;
  /** The text drawn in the node. Plain text; `\n` breaks a line. For a class or
   *  entity box it is the title; for a fragment, the operator (`alt`,
   *  `loop`). Absent: empty. */
  label?: string;
  /** `label` cut into runs that each look their own way: bold, italic,
   *  underlined, struck through, in a colour, size or font, or linked. The
   *  runs' texts joined are exactly `label`, which always holds the whole
   *  text; when they differ, `label` wins and the runs are fitted to it
   *  by the text the two still share, or dropped when they share none.
   *  Neighbouring runs look different, and at least one run looks other
   *  than the element. A look over the whole label is said in `style`, not
   *  here. At most 256 runs. For example, `"label": "Orders API v2"` with
   *  `"labelRuns": [{ "text": "Orders API", "fontWeight": 700 }, { "text":
   *  " v2" }]` draws "Orders API" bold and " v2" as the rest of the node.
   *  Absent: the label is drawn in one look. */
  labelRuns?: TextRun[];
  /** The node's outline. Absent: `rect`. */
  shape?: ShapeName;
  /** Left edge in canvas units. Set together with `y`, or neither. Absent:
   *  layout places the node. Written by layout or by the editor when the node
   *  is moved. Ignored, with `y`, for a node a group with `stack` holds,
   *  which the stack places. */
  x?: number;
  /** Top edge in canvas units. Set together with `x`, or neither. */
  y?: number;
  /** Width in canvas units, greater than 0. Absent: fitted to the label and
   *  compartments, at least the shape's default width. */
  w?: number;
  /** Height in canvas units, greater than 0. Absent: fitted to the content, at
   *  least the shape's default height. */
  h?: number;
  /** How far the node is turned, in degrees clockwise as drawn, about the
   *  centre of its box (`x + w / 2`, `y + h / 2`); `x`, `y`, `w` and `h`
   *  stay the box before turning. From 0 up to but not 360. Its label,
   *  icon and inner parts turn with it. Ignored for a member of a stack, a
   *  fork or join bar, and in documents that place their own nodes
   *  (sequence diagrams, mind maps and other radial layouts, trees).
   *  Absent: 0. */
  angle?: number;
  /** Mirrored left to right, about the centre of its box, before any
   *  `angle` turns it: the outline, a host shape's drawn parts, named
   *  ports and the sides lines name are mirrored, while text and icons
   *  read as ever. Ignored where `angle` is, and for a node of shape
   *  `text` or `icon`, a node with compartments, and a shape whose
   *  definition says `flips: false`. Absent: false. */
  flipX?: boolean;
  /** Mirrored top to bottom, as `flipX` is left to right. Both together
   *  draw the outline as a half turn does, but for the text, which stays
   *  upright. Absent: false. */
  flipY?: boolean;
  /** Id of the innermost group this node belongs to. A node is in at most one
   *  group; nesting is expressed by the group's own `group`. Absent: in no
   *  group. */
  group?: Id;
  /** How the node looks. Absent: the theme's default look. */
  style?: NodeStyle;
  /** An icon key drawn inside the box above the label, or the whole node for
   *  shape `icon`. Keys come from the icon set in use (built-in names such as
   *  `server`, or a host set's `prefix:name`). Absent: no icon. */
  icon?: string;
  /** UML and ER compartments: each inner array is one compartment's rows,
   *  drawn under the title and separated by rules. A class has fields and
   *  methods; an entity has one compartment of attribute rows. Present: the
   *  node is drawn as a class or entity box whatever its shape. Absent: no
   *  compartments.
   *
   *  A row is one string. A tab parts its cells, so a compartment where
   *  some row holds a tab is a table: `"PK\tid\tbigint"`, and
   *  `"\temail\ttext"` for a row with no key. A table row always holds a
   *  tab (`"PK\t"` is a key alone), and empty cells at its end may be left
   *  off. Rows with no tab whose words are parted by two or more spaces are
   *  read as a table too: cut where the columns start when the rows line
   *  up, else each row at its own runs of spaces. Any other row is one
   *  line, wrapped when long. In an entity document (`kind: 'er'`) a
   *  table's cells are key, name, type and comment, in that order. Keys
   *  are `PK`, `FK` and `UK`, alone or with commas, and a first column of
   *  keys is drawn muted. */
  compartments?: string[][];
  /** A stereotype drawn as `«text»` above the title, such as `interface` or
   *  `table`. Absent: none. */
  stereotype?: string;
  /** A display name for lists such as the element list. It does not change
   *  what is drawn. Absent: the label. */
  name?: string;
  /** A link opened when the node is clicked in the viewer: an `http`, `https`
   *  or `mailto` URL, or a relative reference. Absent: no link. */
  link?: string;
  /** Hidden from the canvas and from exports, but kept and listed so it can be
   *  shown again. Absent: false. */
  hidden?: boolean;
  /** Locked: the editor does not move, resize, restyle or delete the node
   *  through direct manipulation until it is unlocked. A node inside a
   *  locked group is locked too, whatever it says itself. Ops
   *  and host code are not restricted by it. Absent: false. */
  locked?: boolean;
  /** A backdrop: drawn beneath the edges, with the frames, so edges pass
   *  over it. It is never in an edge's way, layout leaves it where it is
   *  and keeps nothing clear of it, and nothing is dropped into it. Edges
   *  may still end on it. It needs a position of its own; one without is
   *  placed at the origin. Ignored in sequence diagrams. Absent: false. */
  backdrop?: boolean;
  /** Folded: in a tree document (a mind map, or a document laid out as a
   *  tree), the node's descendants are not laid out or drawn, and the node
   *  shows how many it hides; a line from outside to a hidden node ends
   *  on the folded node. Ignored in other documents. Absent: false, the
   *  branch is open. */
  collapsed?: boolean;
  /** Lifelines only: length of the dashed stem below the header box, in canvas
   *  units. It never ends above the last thing on its lifeline (its lowest
   *  message end or activation bar), where a shorter one is drawn as long
   *  as that. Absent: layout sizes it to the last message. */
  stem?: number;
  /** Lifelines only: how much more space stands before this lifeline in
   *  its row than layout gives it, in canvas units, so it and every
   *  lifeline after it move along. Less than none counts only when the
   *  lifeline before it also has `room`, and never brings two stems closer
   *  than an activation bar's width. Written by an editor when a person
   *  spaces a lifeline by hand. A program that writes a diagram leaves it
   *  out. Not read when every lifeline and message has a position. Absent:
   *  the space layout gives. */
  room?: number;
  /** Lifelines only: how far the header starts below the top row, in canvas
   *  units, above it when less than none. No message moves with it. Not
   *  read for a lifeline a message creates, or when every lifeline and
   *  message has a position. Written by an editor when a person drags a
   *  header up or down. A program that writes a diagram leaves it out.
   *  Absent: on the top row. */
  drop?: number;
  /** Lifelines only (Mermaid `create`): index of the message at which this
   *  participant appears, usually the message that creates it; layout puts
   *  the header there instead of the top row. Absent: present from the
   *  start. */
  createAt?: number;
  /** Lifelines only (Mermaid `destroy`): index of the message at which the
   *  lifeline ends with a cross, usually the message that destroys it.
   *  Layout draws the cross; no separate node is needed. Absent: runs to the
   *  end. */
  destroyAt?: number;
  /** Activation bars, destroy marks and notes: id of the lifeline node this
   *  node is pinned to. Must name a node whose shape is `lifeline`. A note
   *  with a lifeline is placed against it: over it, beside it (`noteSide`),
   *  or over it and `lifelineTo` together, in a row of its own (see
   *  `messageRange`). Absent: not pinned; a note is placed from the messages
   *  it spans. */
  lifeline?: Id;
  /** Notes only: a second lifeline. The note stretches over `lifeline`,
   *  this one and every lifeline between them, in either order (Mermaid
   *  `Note over A,B`). Must name a node whose shape is `lifeline`; ignored
   *  without `lifeline`. Absent: the note covers `lifeline` alone. */
  lifelineTo?: Id;
  /** Notes only: the note sits beside its `lifeline`, on this side of the
   *  page, instead of over it (Mermaid `Note left of A`, `Note right of
   *  A`); `direction: 'RL'` does not swap the sides. Ignored without
   *  `lifeline`, or when `lifelineTo` is set. Absent: over it. */
  noteSide?: NoteSide;
  /**
   * Fragments, notes and activation bars: the messages this node spans.
   * Layout places and sizes the node from it. Absent: the node keeps the
   * geometry the author gave it.
   *
   * - A fragment spans its first through its last message, those of
   *   fragments inside it included. Of two fragments with the same range,
   *   the one earlier in `nodes` encloses the other.
   * - An activation bar spans the message it starts at through the message
   *   it ends at; the arrow of its first message lands on its top. Bars on
   *   one lifeline whose ranges overlap nest: the one later in `nodes` is
   *   drawn inside, offset from the one before.
   * - A note without `lifeline` sits beside the messages it spans.
   * - A note with `lifeline` takes a row of its own, directly before
   *   message `to`; `to` may be the number of messages, after the last one.
   *   It is in the fragments and sections that message `from` is in: `to`
   *   itself, or an earlier message. When both are the number of messages
   *   it is outside every fragment. Membership decides over the row: a note
   *   before the first message of a section whose `from` is in an earlier
   *   section belongs to that earlier one, above the section's rule. Notes
   *   in the same row stack in `nodes` order, and that order never comes
   *   back into a fragment after leaving it, so each fragment's notes in a
   *   row are together.
   */
  messageRange?: MessageRange;
  /** Fragments only: the guard of the first section, drawn next to the
   *  operator tab (`[MFA enrolled]` is written `MFA enrolled`). A fragment
   *  whose label is empty has no operator tab: it is a highlighted band
   *  (Mermaid `rect`), coloured by its style. Absent: none. */
  guard?: string;
  /** Fragments only: the later sections, in message order. Absent: a single
   *  section. */
  branches?: FragmentBranch[];
  /** Host data. Absent: none. */
  meta?: Meta;
}

/**
 * An edge: a connector between two nodes or groups.
 *
 * A `flow` edge is an ordinary connector. A `message` edge is a sequence
 * message, drawn horizontally between two lifelines. The time order of
 * messages is their order among the message edges in `edges`. Self-loops
 * (`from` equal to `to`) are valid for both.
 */
export interface DiagramEdge {
  /** Unique id across nodes, groups and edges. Required. */
  id: Id;
  /** Id of the node or group the edge starts at. Required. */
  from: Id;
  /** Id of the node or group the edge ends at. Required. */
  to: Id;
  /** `flow` or `message`. Absent: `flow`. */
  variant?: EdgeVariant;
  /** Label at the middle of the edge. Plain text; `\n` breaks a line. An empty
   *  string is kept. Absent: no label. */
  label?: string;
  /** `label` cut into runs that each look their own way: bold, italic,
   *  underlined, struck through, in a colour, size or font, or linked. The
   *  runs' texts joined are exactly `label`, which always holds the whole
   *  text; when they differ, `label` wins and the runs are fitted to it
   *  by the text the two still share, or dropped when they share none.
   *  Neighbouring runs look different, and at least one run looks other
   *  than the element. A look over every label of the edge is said in `style`, not
   *  here. At most 256 runs. Absent: the label is drawn in one look. */
  labelRuns?: TextRun[];
  /** Label at the `from` end, such as a cardinality (`1`, `0..*`). Absent:
   *  none. */
  fromLabel?: string;
  /** `fromLabel` cut into runs, as `labelRuns` cuts `label`. Absent: one
   *  look. */
  fromLabelRuns?: TextRun[];
  /** Label at the `to` end. Absent: none. */
  toLabel?: string;
  /** `toLabel` cut into runs, as `labelRuns` cuts `label`. Absent: one
   *  look. */
  toLabelRuns?: TextRun[];
  /** Flow edges: where the edge leaves the `from` node, a side or a port of
   *  its shape. Ignored on messages and on edges that start at a group.
   *  Absent, or a port the shape does not define: the router picks. */
  fromPort?: PortName;
  /** Flow edges: where the edge arrives at the `to` node, a side or a port of
   *  its shape. Ignored on messages and on edges that end at a group.
   *  Absent, or a port the shape does not define: the router picks. */
  toPort?: PortName;
  /** Flow edges: where along its side the `from` end sits, from 0 to 1,
   *  when `fromPort` names a side of a node. The side is the side of the
   *  node's box, in the node's own frame (it would turn and mirror with
   *  the node): 0 is the left end of a top or bottom side and the top end
   *  of a left or right side, 1 the other end. The end is drawn on the
   *  node's outline, at the first point met by a line through that place
   *  square to the side, coming from outside; where the outline there
   *  faces more than 45 degrees away from the side (near a diamond's
   *  corner, or the rounded end of a circle's side), it is drawn at the
   *  nearest place along the side where the outline faces it within 45
   *  degrees. The stored value is never changed by that, and the line
   *  leaves square to the side. Such an end is fixed: nothing automatic
   *  moves it along its side. Ignored with a named port, without a port,
   *  on an end at a group, and on messages. Absent: the end is at the
   *  middle of its side; how the ends there share it is the drawer's.
   *  Ends of like lines written on the same side and place of one node
   *  merge: they run into the node as one line with one mark. */
  fromAt?: number;
  /** Flow edges: where along its side the `to` end sits, as `fromAt` says
   *  for the `from` end, with `toPort`. Absent: the end is at the middle
   *  of its side, shared with the other ends there as the drawer
   *  decides. Ends of like lines written on the same side and place of
   *  one node merge: they run into the node as one line with one mark. */
  toAt?: number;
  /** Where the middle label's centre sits along the line as it is drawn,
   *  before line jumps, by length: 0 at the `from` end, 1 at the `to` end.
   *  A label so placed is never moved along its line by anything
   *  automatic; where it would cover a node it is drawn at the same
   *  fraction beside the line. Absent: the label placer chooses, and
   *  `labelOffset` is ignored. */
  labelAt?: number;
  /** How far the middle label's centre sits to the side of the line at
   *  `labelAt`, in canvas units, positive to the left of the direction of
   *  travel from `from` to `to`. Ignored without `labelAt`. Absent: on the
   *  line. */
  labelOffset?: number;
  /** Flow edges: how the line is drawn. Only `orthogonal` edges are routed
   *  around nodes. Absent: `curved` when the document's layout is `radial`
   *  (set with `layout`, or implied by `kind: 'mindmap'`), `orthogonal`
   *  otherwise. */
  routing?: Routing;
  /** Marker at the `from` end. Absent: `none`. */
  fromHead?: ArrowHead;
  /** Marker at the `to` end. Absent: `solid` for flow edges and sync
   *  messages, `open` for async and return messages. */
  toHead?: ArrowHead;
  /** Dashed line. Absent: false for flow edges, sync and async messages; true
   *  for return messages. */
  dash?: boolean;
  /** How a dashed line is broken: `dashed` in the theme's dash pattern,
   *  `dotted` in its dot pattern. It changes nothing while the line is
   *  solid. Absent: `dashed`. */
  dashStyle?: DashStyle;
  /** Flow edges: bend points the line passes through, in order, in canvas
   *  units. Written by the editor when the user bends an edge. Absent: the
   *  router decides. */
  waypoints?: Point[];
  /** How the edge looks. Absent: the theme's default look. */
  style?: EdgeStyle;
  /** A display name for lists such as the element list. Absent: the label. */
  name?: string;
  /** Hidden from the canvas and from exports, but kept and listed. Absent:
   *  false. */
  hidden?: boolean;
  /** Locked: the editor does not reconnect, bend, restyle or delete the edge
   *  through direct manipulation until it is unlocked. A line is locked by
   *  its own field, and also by a locked region that draws it (a mind
   *  map's branch, a sequence diagram's message), never by locked ends.
   *  Ops and host code are not restricted by it. Absent: false. */
  locked?: boolean;
  /** Messages only: what kind of message. Sets the default `toHead` and
   *  `dash`. Absent: `sync`. */
  messageType?: MessageType;
  /** Messages only: vertical position of the message line in canvas units.
   *  Absent: layout places it from the message order. */
  y?: number;
  /** Messages only: how much more space stands above this message than
   *  layout gives it, in canvas units, so it and every message after it
   *  move down together. Less than none counts only when the message
   *  before it also has `room`, and never draws its line above what comes
   *  before it. Written by an editor when a person spaces a message by
   *  hand. A program that writes a diagram leaves it out. Not read when
   *  every lifeline and message has a position. Absent: the space layout
   *  gives. */
  room?: number;
  /** Self-loops only: the side of the page the loop bows out to;
   *  `direction: 'RL'` does not swap the sides. Absent: `right`. */
  loopSide?: LoopSide;
  /** Host data. Absent: none. */
  meta?: Meta;
}

/**
 * A group: nodes that belong together, with nesting. It is drawn as a frame (a
 * labelled region behind its members) unless `frame` is false. Mermaid
 * subgraphs, composite states, sequence `box` blocks and network zones are
 * groups. Members, nodes and nested groups alike, point to their innermost
 * group with `group`.
 */
export interface DiagramGroup {
  /** Unique id across nodes, groups and edges. Required. Edges may end on a
   *  group. */
  id: Id;
  /** The frame's title. Absent: no title. */
  label?: string;
  /** `label` cut into runs that each look their own way: bold, italic,
   *  underlined, struck through, in a colour, size or font, or linked. The
   *  runs' texts joined are exactly `label`, which always holds the whole
   *  text; when they differ, `label` wins and the runs are fitted to it
   *  by the text the two still share, or dropped when they share none.
   *  Neighbouring runs look different, and at least one run looks other
   *  than the element. A look over the whole title is said in `style`, not
   *  here. At most 256 runs. Absent: the label is drawn in one look. */
  labelRuns?: TextRun[];
  /** Id of the group this one is nested in, named as a node names its
   *  group. The nesting must not form a cycle. Absent: a top-level group. */
  group?: Id;
  /** Whether the group is drawn as a frame. A group that is not drawn still
   *  moves and selects as one unit and lays out as a cluster. Absent: true. */
  frame?: boolean;
  /** Collapsed in the viewer: drawn as a single box with the title, members
   *  and nested groups hidden. Absent: false. */
  collapsed?: boolean;
  /** The frame is hidden from the canvas and exports, but kept and listed;
   *  members are not affected. Absent: false. */
  hidden?: boolean;
  /** Locked: the editor does not move, resize, restyle, ungroup or delete the
   *  group, or move or resize its frame, through direct manipulation until
   *  it is unlocked. The lock reaches everything the group holds, at any
   *  depth: each member is refused as a locked node is, and
   *  nothing is added to the group, dragged into it or out of it, or put in
   *  another order in it. Members can still be selected, and a member's own
   *  `locked` is kept, so unlocking the group leaves locked only what says
   *  so itself. Ops and host code are not restricted by it. Absent: false. */
  locked?: boolean;
  /** Left edge of the frame in canvas units. `x`, `y`, `w` and `h` come
   *  together or not at all. Absent: the frame is fitted around its members.
   *  Present: the frame is drawn at these bounds, so a frame the user resized,
   *  or one with no members yet, keeps its shape. */
  x?: number;
  /** Top edge of the frame. */
  y?: number;
  /** Width of the frame, greater than 0. */
  w?: number;
  /** Height of the frame, greater than 0. */
  h?: number;
  /** How the frame looks. Absent: the theme's default look. */
  style?: GroupStyle;
  /** The rule that lays out what the group holds, which makes the group a
   *  region: an area of the canvas whose members (its nodes and the plain
   *  groups in it, at any depth, short of a group with a rule of its own)
   *  are placed by that rule, while everything outside it is placed as the
   *  document's rule says. A rule that seats its members (`radial`,
   *  `sequence`, `stack`, a host's layout that sets every place itself)
   *  gives each member its seat and ignores any `x` and `y` it has; the
   *  group's own `x` and `y` are then where the rule's own drawing starts
   *  (for a mind map, the centre of its root), not the corner of its box.
   *  A backdrop is never a member of a region that seats. A `stack`
   *  places the members it holds directly one after another in a column
   *  or a row: its nodes in `nodes` order, then its groups in `groups`
   *  order, hidden nodes taking no room and a plain group in it moving as
   *  one block with everything in it; its stored bounds say only where it
   *  stands, by `x` and `y`, and its size always follows its members.
   *  Absent: a plain group, whose members are placed as the document's
   *  rule says. */
  layout?: GroupLayout;
  /** A display name for lists such as the element list. Absent: the label. */
  name?: string;
  /** Host data. Absent: none. */
  meta?: Meta;
}

/**
 * How a group lays out what it holds (`DiagramGroup.layout`). The fields
 * beside the name say what the document's own fields of the same names
 * say for the whole document.
 */
export interface GroupLayout {
  /** The rule: one of `GROUP_LAYOUTS`, or `custom:<name>` for a host's
   *  own. Required. A reader that does not know the name keeps the whole
   *  layout under `meta` and treats the group as a plain group. */
  name: GroupLayoutName;
  /** Flow direction inside the region. Absent: the document's
   *  `direction`, so turning the document's direction turns every region
   *  that names none. */
  direction?: Direction;
  /** `radial` only: every branch grows to one side of the root, as the
   *  document's `oneSided` says. Absent: false. */
  oneSided?: boolean;
  /** `stack` only: `down` places members in a column, top to bottom;
   *  `across` in a row, left to right, or right to left when the
   *  direction is `RL`. Absent: `down`. */
  axis?: StackAxis;
  /** `stack` only: space between one member and the next, in canvas
   *  units. Absent: 16. */
  gap?: number;
}

/**
 * A Drawsmith document, format version 1: a diagram as nodes, edges and
 * groups.
 *
 * Rules that hold for the whole document:
 *
 * - **Optional means defaulted.** Every optional field has the default its
 *   comment states, and leaving it out means exactly that default. Drawsmith
 *   never adds a field only to state its default, and keeps one an author
 *   wrote out, so a valid document passes through loading and saving
 *   unchanged.
 * - **Missing positions mean "lay me out".** A node without `x` and `y` is
 *   placed by layout; a document without any positions is valid.
 * - **One id namespace.** Node, group and edge ids are unique across the whole
 *   document, so an id names exactly one thing and ops, selection and links
 *   can address it without a type tag. Ids are kept verbatim and never encode
 *   what they name.
 * - **Fields that apply only to some shapes are ignored elsewhere,** never an
 *   error, so changing a node's shape never makes a document invalid.
 * - **`meta` is for hosts.** Any JSON value the schema does not know goes in
 *   `meta`, on the document, a node, an edge or a group. The engine carries it
 *   through every edit and never reads it to draw or lay out. The one
 *   convention is `meta.editor` on the document, where the editor's default
 *   UI keeps its view settings (the grid's style and size).
 * - **Paint order.** Within a diagram, frames are drawn first, outer before
 *   inner and, at one depth, in `groups` order; then edge lines; then frame
 *   titles; then edge labels; then nodes in `nodes` order, later above
 *   earlier. A backdrop node is drawn with the frames: above the frame it
 *   belongs to and beneath everything else, so a top-level backdrop is
 *   beneath every frame, and backdrops at one depth keep `nodes` order.
 *   Sequence diagrams draw their bands and stems beneath the messages and
 *   ignore `backdrop`.
 * - **Adding fields and values after v1.** Later 1.x releases may add new
 *   optional fields, and new values to the closed lists (a new shape or
 *   arrowhead), and `version` stays 1. Strict validation rejects a key or a
 *   value it does not know, so a reader that may meet documents written by a
 *   newer Drawsmith loads them through `coerceDoc`. It keeps unknown fields
 *   under `meta` instead of failing, and for an unknown value it uses the
 *   field's default and keeps the original under `meta`. Only a change to the
 *   meaning of existing fields gets a new version and a `migrate()` step.
 */
export interface DiagramDoc {
  /** A JSON Schema URL for editors with JSON support. Ignored by Drawsmith and
   *  never written by it. Absent: none. */
  $schema?: string;
  /** Format version. Always `1`. Required; `coerceDoc` adds it to input that
   *  has none. */
  version: 1;
  /** What kind of diagram this is: one of `BUILTIN_KINDS`, or
   *  `custom:<name>` for a kind of the host's own, given as `kinds`. A
   *  built-in kind chooses the layout and the defaults of a document that
   *  names none. A host's kind is laid out and edited as the kind says,
   *  and its layout is used whatever `layout` says. It never changes what
   *  is valid, and a reader that was not given the kind draws the document
   *  as `free`, by its `layout`, and keeps the name. Absent: `free`. */
  kind?: KindName;
  /** Where the document was read from, set by the reader that made it and
   *  by nothing else: no command changes it and no export writes it. A
   *  writer of the same notation reads it to write the document back in the
   *  type it came in. Never drawn, and never read by layout or validation.
   *  Absent: not read from a notation, or not known. */
  notation?: Notation;
  /** Flow direction for layout. Absent: `TB`. */
  direction?: Direction;
  /** The layout algorithm to run when positions are missing or the user asks
   *  for a re-layout: `layered` (a graph in layers), `radial` (a mind map
   *  round its root) or `tree` (a tidy tree in rows, the lines to the
   *  children of one parent sharing a trunk). Absent: `radial` for mind
   *  maps, `tree` for org charts whose every node has at most one parent
   *  and no cycle, `layered` otherwise. */
  layout?: LayoutName;
  /** Radial documents (mind maps): every branch grows to one side of the
   *  root, the right (the left with `direction: 'RL'`), as a logic chart
   *  does. Absent: false, the branches are shared between both sides. */
  oneSided?: boolean;
  /** Canvas background, drawn in the editor and in exports. Absent: the
   *  theme's background. */
  background?: Color;
  /** The nodes, in paint order. Required; may be empty. */
  nodes: DiagramNode[];
  /** The edges, in paint order; message edges also in time order. Required;
   *  may be empty. */
  edges: DiagramEdge[];
  /** The groups. Absent: none. */
  groups?: DiagramGroup[];
  /** Icons the document carries itself, so it draws them wherever it is
   *  drawn with no icon set from the host. A node draws one by naming it
   *  `doc:<id>` in its `icon`, and a name the document carries wins over a
   *  host set's. At most 256, and ids are unique. Absent: none. */
  icons?: DocIcon[];
  /** Host data, and the editor's view settings under `meta.editor` (such as
   *  the grid's style and size). Absent: none. */
  meta?: Meta;
}

/**
 * Where a document was read from: the notation's name (`mermaid`,
 * `plantuml`, `drawio`), for a notation with several diagram types the type
 * (`timeline`), and where a type is written in several forms, which one
 * (the header of a C4 diagram). Each is a short word a reader gives, so a
 * newer reader's word is kept by a release that does not know it. Code
 * that meets a name, type or variant it does not know treats it as absent.
 */
export interface Notation {
  /** The notation: `mermaid`, `plantuml`, `drawio`, or a host reader's own
   *  word. */
  name: string;
  /** The diagram type within the notation. For Mermaid it is one of the
   *  types the Mermaid writer names, such as `flowchart`, `timeline` or
   *  `c4`. Absent: the notation has one type, or none was said. */
  type?: string;
  /** The form of the type as it was written. For a Mermaid C4 diagram it
   *  is the header, the word the text began with. Absent: the type has one
   *  form. */
  variant?: string;
}
