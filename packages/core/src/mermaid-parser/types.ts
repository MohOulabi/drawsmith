/**
 * The tree the Mermaid parser produces, and its warnings.
 *
 * The tree is Mermaid's own syntax, not a Drawsmith document: ids, labels and
 * style strings are kept as written (labels without their quotes, but with
 * entity codes, `<br/>` and Markdown still in them), so a later step can map
 * them however it likes, and an editor can find every statement in the source
 * through its span.
 */

/**
 * A stretch of the input. Offsets index the original text in UTF-16 code
 * units, `end` exclusive. Lines and columns are 1-based and count the same
 * units; `endColumn` is exclusive too.
 */
export interface Span {
  /** Offset of the first character. */
  start: number;
  /** Offset just past the last character. */
  end: number;
  /** Line of `start`. */
  line: number;
  /** Column of `start`. */
  column: number;
  /** Line of `end`. */
  endLine: number;
  /** Column of `end`. */
  endColumn: number;
}

/** How much a warning matters. `info` is for things that change nothing
 *  drawn (prose around a fence, a keyword in the wrong case). */
export type Severity = 'warning' | 'info';

/** The stable codes the parser reports. Messages may change; codes do not. */
export const PARSE_WARNING_CODES = [
  /** There is no text at all. */
  'empty-input',
  /** There is text, but no Mermaid diagram header in it. */
  'no-diagram',
  /** The diagram is a Mermaid type this parser recognises but does not
   *  read yet. */
  'unsupported-diagram',
  /** Text before or after the diagram (prose around a fence, a sentence
   *  before the header) was skipped. */
  'text-outside-diagram',
  /** A line is not a statement of the diagram's type and was skipped. */
  'invalid-line',
  /** A line is a statement of another diagram type (ER lines under a
   *  flowchart header) and was skipped. */
  'foreign-syntax',
  /** A block (a subgraph, a group, front matter) is never closed; it was
   *  closed at the end of the input. */
  'unclosed-block',
  /** An `end` with no open block. */
  'unexpected-end',
  /** A node shape is never closed; it was closed at the end of the line. */
  'unclosed-bracket',
  /** A quoted label is never closed; its line was skipped. */
  'unterminated-string',
  /** A keyword is not written in Mermaid's spelling (`Subgraph`, `END`). It
   *  was read anyway; Mermaid itself may reject it. */
  'non-standard-case',
  /** Front matter or a `%%{init}%%` directive was skipped; its settings are
   *  not applied. */
  'ignored-config',
  /** More warnings were found than are reported. */
  'too-many-warnings',
  /** The parser failed unexpectedly. Reported instead of throwing. */
  'internal-error',
] as const;

/** A stable parser warning code. */
export type ParseWarningCode = (typeof PARSE_WARNING_CODES)[number];

/** Something the parser skipped, repaired or could not read. Every warning
 *  points at the source it is about. */
export interface ParseWarning extends Span {
  /** What kind of problem it is. Stable across versions. */
  code: ParseWarningCode;
  /** How much it matters. */
  severity: Severity;
  /** A sentence for people and models. Not stable. */
  message: string;
}

/** A label as written: the text between its delimiters, quotes removed. */
export interface Label {
  /** The raw text. Entity codes, `<br/>`, Markdown and, for a label that
   *  spans lines, the line breaks and indentation are still in it. */
  text: string;
  /** `double` for `"..."`, `markdown` for "`...`" inside quotes, `none` for
   *  bare text. */
  quote: 'none' | 'double' | 'markdown';
  /** Where the text is, without its quotes. */
  span: Span;
}

/** One `key: value` of a Mermaid 11 `@{ ... }` block. */
export interface Prop {
  /** The key as written. */
  key: string;
  /** The value, without surrounding quotes. */
  value: string;
  /** Whether the value was quoted. */
  quoted: boolean;
  /** The whole `key: value`. */
  span: Span;
}

/** The front matter block at the top of a diagram (`---` ... `---`). */
export interface FrontMatter {
  /** The YAML between the fences, as written. */
  raw: string;
  /** The `title:` value, when there is one. */
  title?: string;
  /** The whole block, fences included. */
  span: Span;
}

/** What every parse result carries. */
interface ResultBase {
  /** Problems found, in source order; at most 200, then one
   *  `too-many-warnings`. */
  warnings: ParseWarning[];
}

/** The diagram types the parser recognises by their header. */
export const MERMAID_TYPES = [
  'flowchart',
  'architecture',
  'sequence',
  'class',
  'er',
  'state',
  'mindmap',
  'gantt',
  'pie',
  'journey',
  'gitGraph',
  'timeline',
  'quadrant',
  'requirement',
  'c4',
  'sankey',
  'xychart',
  'block',
  'packet',
  'kanban',
  'radar',
  'treemap',
  'zenuml',
  'info',
] as const;

/** A Mermaid diagram type, named without its `Diagram` or `-beta` suffix. */
export type MermaidType = (typeof MERMAID_TYPES)[number];

/** What every diagram the parser reads carries. */
export interface DiagramBase extends ResultBase {
  /** The header keyword exactly as written (`graph`, `flowchart-elk`). */
  keyword: string;
  /** Where the header keyword is. */
  headerSpan: Span;
  /** The diagram was inside a Markdown fence (```` ```mermaid ````). */
  fenced: boolean;
  /** Front matter, when there is some. */
  frontMatter?: FrontMatter;
  /** `%%{ ... }%%` directives, skipped. */
  directives: Span[];
  /** Streaming only: the unfinished last line, held back until its line
   *  ends so that nothing half-typed is read. */
  pending?: Span;
}

// ----------------------------------------------------------- flowchart ---

/** A flowchart direction as written. `TD` means the same as `TB`. */
export type FlowDirection = 'TB' | 'TD' | 'BT' | 'LR' | 'RL';

/** The line style of a link: `-->`, `==>`, `-.->`, `~~~`. */
export type FlowStroke = 'normal' | 'thick' | 'dotted' | 'invisible';

/** A link end: `>` (`arrow`), `x` (`cross`), `o` (`circle`) or none. */
export type FlowHead = 'none' | 'arrow' | 'cross' | 'circle';

/** A node as mentioned in a statement. The same id may be mentioned many
 *  times; later shapes and labels win, as in Mermaid. */
export interface FlowNodeRef {
  /** The id, verbatim. */
  id: string;
  /** Where the id is. */
  idSpan: Span;
  /** The bracket shape as written, opener and closer (`[(` and `)]`). */
  bracket?: { open: string; close: string };
  /** The Mermaid 11 `@{ ... }` properties, in order. */
  props?: Prop[];
  /** The label: the bracket text, or the `label` property. */
  label?: Label;
  /** `:::name` classes, in order. */
  classes: string[];
  /** The whole mention, from the id to the last class. */
  span: Span;
}

/** A link between two node mentions. */
export interface FlowLink {
  /** The Mermaid 11 edge id (`e1@-->`). */
  id?: string;
  /** Line style. */
  stroke: FlowStroke;
  /** End at the start node. */
  startHead: FlowHead;
  /** End at the target node. */
  endHead: FlowHead;
  /** Rank span: 1 for `-->`, 2 for `--->`, and so on. */
  length: number;
  /** The label, from either syntax (`-->|text|` or `-- text -->`). */
  label?: Label;
  /** The whole link, label included. */
  span: Span;
}

/** `A --> B & C -.-> D`: groups of nodes joined by links. Group `i` and
 *  group `i + 1` are joined by link `i`, every node to every node. A single
 *  group with no links declares nodes. */
export interface FlowChain {
  kind: 'chain';
  groups: FlowNodeRef[][];
  links: FlowLink[];
  span: Span;
}

/** `subgraph id [Title]` ... `end`. */
export interface FlowSubgraph {
  kind: 'subgraph';
  /** The id, when the header gives one that can be an id. */
  id?: string;
  /** The title: the bracket text, or the whole header text when it is not
   *  an id. */
  title?: Label;
  /** The statements inside, nested subgraphs included. */
  body: FlowStatement[];
  /** Whether an `end` closed it. */
  closed: boolean;
  /** From `subgraph` to its `end` (or the last statement in it). */
  span: Span;
  /** The `subgraph ...` line alone. */
  headerSpan: Span;
}

/** `direction LR`, inside a subgraph or at the top. */
export interface FlowDirectionStatement {
  kind: 'direction';
  value: FlowDirection;
  span: Span;
}

/** `classDef name1,name2 fill:#f00,stroke:#333`. */
export interface FlowClassDef {
  kind: 'classDef';
  names: string[];
  /** `name:value` pieces, split on commas outside parentheses. */
  styles: string[];
  span: Span;
}

/** `class id1,id2 name`. */
export interface FlowClassAssign {
  kind: 'class';
  ids: string[];
  classes: string[];
  span: Span;
}

/** `style id fill:#f00`. */
export interface FlowStyle {
  kind: 'style';
  id: string;
  styles: string[];
  span: Span;
}

/** `linkStyle 0,2 stroke:#f00` or `linkStyle default ...`. */
export interface FlowLinkStyle {
  kind: 'linkStyle';
  /** 0-based link indices, or `default` for every link. */
  targets: number[] | 'default';
  /** `interpolate basis`, when given. */
  interpolate?: string;
  styles: string[];
  span: Span;
}

/** `click id "url" "tooltip" _blank`, `click id href ...`, or a callback
 *  (`click id call fn()`, `click id fn`). */
export interface FlowClick {
  kind: 'click';
  id: string;
  /** The URL, for a link. */
  url?: string;
  /** The function name, for a callback. */
  callback?: string;
  tooltip?: string;
  /** `_blank`, `_self`, `_parent` or `_top`. */
  target?: string;
  span: Span;
}

/** `e1@{ animate: true }`: properties of an edge declared earlier with an
 *  id. */
export interface FlowEdgeProps {
  kind: 'edgeProps';
  id: string;
  props: Prop[];
  span: Span;
}

/** `accTitle: ...`, `accDescr: ...` or `accDescr { ... }`. */
export interface FlowAccessibility {
  kind: 'accTitle' | 'accDescr';
  text: string;
  span: Span;
}

/** A `%%` comment line. */
export interface FlowComment {
  kind: 'comment';
  text: string;
  span: Span;
}

/** Any flowchart statement. */
export type FlowStatement =
  | FlowChain
  | FlowSubgraph
  | FlowDirectionStatement
  | FlowClassDef
  | FlowClassAssign
  | FlowStyle
  | FlowLinkStyle
  | FlowClick
  | FlowEdgeProps
  | FlowAccessibility
  | FlowComment;

/** A flowchart (`flowchart`, `graph`, `flowchart-elk`). */
export interface FlowchartDiagram extends DiagramBase {
  type: 'flowchart';
  /** The direction on the header line. */
  direction?: { value: FlowDirection; span: Span };
  /** The statements, in source order. */
  body: FlowStatement[];
}

// -------------------------------------------------------- architecture ---

/** A side of an architecture service: `L`, `R`, `T` or `B`. */
export type ArchSide = 'L' | 'R' | 'T' | 'B';

/** `group id(icon)[Title] in parent`. */
export interface ArchGroup {
  kind: 'group';
  id: string;
  icon?: string;
  title?: Label;
  parent?: string;
  span: Span;
}

/** `service id(icon)[Title] in group`. */
export interface ArchService {
  kind: 'service';
  id: string;
  icon?: string;
  title?: Label;
  parent?: string;
  span: Span;
}

/** `junction id in group`. */
export interface ArchJunction {
  kind: 'junction';
  id: string;
  parent?: string;
  span: Span;
}

/** One end of an architecture edge: `fn:R`, or `fn{group}:R` for the edge
 *  to leave from the service's group. */
export interface ArchEnd {
  id: string;
  side: ArchSide;
  /** The `{group}` modifier was given. */
  group: boolean;
  span: Span;
}

/** `a:R --> L:b`, `a:R <-- L:b`, `a:R -- L:b`, with an optional label
 *  `a:R -[label]- L:b`. */
export interface ArchEdge {
  kind: 'edge';
  from: ArchEnd;
  to: ArchEnd;
  /** An arrow at the start (`<--`). */
  startArrow: boolean;
  /** An arrow at the end (`-->`). */
  endArrow: boolean;
  label?: Label;
  span: Span;
}

/** Any architecture statement. */
export type ArchStatement =
  | ArchGroup
  | ArchService
  | ArchJunction
  | ArchEdge
  | FlowAccessibility
  | FlowComment;

/** An architecture diagram (`architecture-beta`). */
export interface ArchitectureDiagram extends DiagramBase {
  type: 'architecture';
  body: ArchStatement[];
}

// ------------------------------------------------------------- results ---

/** A Mermaid diagram whose type this parser recognises but does not read
 *  yet. */
export interface UnsupportedDiagram extends DiagramBase {
  type: 'unsupported';
  /** Which type it is. */
  mermaidType: MermaidType;
  /** The diagram text from its header to its end, fence and surrounding
   *  prose removed, ready to hand to Mermaid itself. */
  source: string;
}

/** No diagram: the input is empty, or has no Mermaid header. */
export interface NoDiagram extends ResultBase {
  type: 'none';
  /** `empty` when there is no text (streaming: none that is complete yet),
   *  `not-mermaid` when there is text but no header. */
  reason: 'empty' | 'not-mermaid';
}

/** What `parseMermaid` returns. */
export type ParseResult =
  | FlowchartDiagram
  | ArchitectureDiagram
  | UnsupportedDiagram
  | NoDiagram;

/** Options for `parseMermaid`. */
export interface ParseOptions {
  /**
   * The text is a prefix of a longer text still arriving, such as a model's
   * reply being streamed. An unfinished last line is held back rather than
   * read, and nothing still open at the end (a subgraph, a quoted label) is
   * reported, so that what has been read keeps its meaning as more text
   * arrives. Default false.
   */
  streaming?: boolean;
}
