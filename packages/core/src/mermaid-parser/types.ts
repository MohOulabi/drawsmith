/**
 * The tree the Mermaid parser produces, and its warnings.
 *
 * The tree is Mermaid's own syntax, not a Drawsmith document: ids, labels and
 * style strings are kept as written (labels without their quotes, but with
 * entity codes, `<br/>` and Markdown still in them), so a later step can map
 * them however it likes, and an editor can find every statement in the source
 * through its span.
 */
import type { JourneyDiagram } from './journey';
import type { KanbanDiagram } from './kanban';
import type { TimelineDiagram } from './timeline';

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
  /** An `else`, `and` or `option` outside the fragment it belongs to. */
  'misplaced-section',
  /** A mind map node that is not indented under the root. Mermaid allows
   *  one root and rejects the diagram; it was read as the root of a tree
   *  of its own. */
  'second-root',
  /** A mind map indents some lines with tabs and others with spaces. A tab
   *  was read as reaching the next multiple of four columns, as editors
   *  show it; Mermaid counts it as one space, so the two may nest such
   *  lines differently. */
  'mixed-indentation',
  /** A kanban card nested under a card, read as a card of the same
   *  column. */
  'flattened-nesting',
  /** A timeline period holds a colon with no blank after it
   *  (`2024:Launch`). The line was read as one period, since only a colon
   *  followed by a blank or the end of the line parts a period from its
   *  events. */
  'unspaced-colon',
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
  /** For `too-many-warnings`: how many more were found and not listed,
   *  for a host that says it in its own words. */
  count?: number;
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
  /** Streaming only: the diagram, or the search for one, runs to the end
   *  of the text with no fence closing it, so more text may still change
   *  this result. Absent when the result is final. */
  partial?: true;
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
  'swimlane',
  'usecase',
  'eventmodeling',
  'venn',
  'ishikawa',
  'wardley',
  'cynefin',
  'treeView',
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

// ------------------------------------------------------------ sequence ---

/** `participant A as Alice`, `actor A`, `create participant A`, with
 *  Mermaid 11 `@{ ... }` properties. */
export interface SeqParticipant {
  kind: 'participant';
  /** The id, verbatim. */
  id: string;
  idSpan: Span;
  /** Declared with `actor` rather than `participant`. */
  actor: boolean;
  /** Declared with `create`: it appears at the next message. */
  create: boolean;
  /** The text after `as`. */
  alias?: Label;
  /** `@{ "type": "database" }` and the like, in order. */
  props?: Prop[];
  span: Span;
}

/** The line of a message arrow: `->` and `->>` are solid, `-->` and
 *  `-->>` dotted. */
export type SeqLine = 'solid' | 'dotted';

/** The end of a message arrow: `->>` an arrowhead, `->` none, `-x` a
 *  cross, `-)` an open (async) arrowhead. */
export type SeqHead = 'arrow' | 'none' | 'cross' | 'open';

/** `A->>+B: text`. */
export interface SeqMessage {
  kind: 'message';
  from: string;
  fromSpan: Span;
  to: string;
  toSpan: Span;
  /** The arrow as written (`-->>`). */
  arrow: string;
  line: SeqLine;
  head: SeqHead;
  /** `<<->>` and `<<-->>`: an arrowhead at both ends. */
  both: boolean;
  /** `+` activates the receiver from this message on; `-` deactivates the
   *  sender after it. */
  activation?: '+' | '-';
  /** The text after `:`, possibly empty. */
  text: Label;
  span: Span;
}

/** `activate A` or `deactivate A`. */
export interface SeqActivation {
  kind: 'activate' | 'deactivate';
  id: string;
  idSpan: Span;
  span: Span;
}

/** `destroy A`: the lifeline ends at the next message. */
export interface SeqDestroy {
  kind: 'destroy';
  id: string;
  idSpan: Span;
  span: Span;
}

/** `Note right of A: text`, `Note over A,B: text`. */
export interface SeqNote {
  kind: 'note';
  placement: 'over' | 'left' | 'right';
  /** One id, or two for `over A,B`. */
  ids: string[];
  text: Label;
  span: Span;
}

/** The fragment operators. `rect` is a highlighted band, not a UML
 *  fragment, but it nests and closes like one. */
export type SeqFragmentOp =
  | 'alt'
  | 'opt'
  | 'loop'
  | 'par'
  | 'critical'
  | 'break'
  | 'rect';

/** One section of a fragment: the first, after its opening line, or a
 *  later one after `else`, `and` or `option`. */
export interface SeqSection {
  /** `alt`, `else`, `and`, `option`... as written, lower-cased. */
  keyword: string;
  /** The text after the keyword. */
  label?: Label;
  body: SeqStatement[];
  /** The opening line of the section. */
  span: Span;
}

/** `alt ... else ... end`, `loop ... end`, `rect rgb(...) ... end`. */
export interface SeqFragment {
  kind: 'fragment';
  op: SeqFragmentOp;
  /** `rect` only: the colour as written. */
  color?: string;
  sections: SeqSection[];
  /** Whether an `end` closed it. */
  closed: boolean;
  span: Span;
}

/** `box Aqua Title` ... `end`: participants drawn in one frame. */
export interface SeqBox {
  kind: 'box';
  /** The colour as written, when the line starts with one. */
  color?: string;
  title?: Label;
  body: SeqStatement[];
  closed: boolean;
  span: Span;
}

/** `autonumber`, `autonumber 10 5`, `autonumber off`. */
export interface SeqAutonumber {
  kind: 'autonumber';
  start?: number;
  step?: number;
  off: boolean;
  span: Span;
}

/** `title: text` or `title text`. */
export interface SeqTitle {
  kind: 'title';
  text: Label;
  span: Span;
}

/** `link A: Dashboard @ https://...`. */
export interface SeqLink {
  kind: 'link';
  id: string;
  label: string;
  url: string;
  span: Span;
}

/** `links A: {...}`, `properties A: {...}`, `details A: {...}`, kept
 *  raw. */
export interface SeqActorData {
  kind: 'links' | 'properties' | 'details';
  id: string;
  /** The JSON text as written. */
  raw: string;
  span: Span;
}

/** Any sequence statement. */
export type SeqStatement =
  | SeqParticipant
  | SeqMessage
  | SeqActivation
  | SeqDestroy
  | SeqNote
  | SeqFragment
  | SeqBox
  | SeqAutonumber
  | SeqTitle
  | SeqLink
  | SeqActorData
  | FlowAccessibility
  | FlowComment;

/** A sequence diagram (`sequenceDiagram`). */
export interface SequenceDiagram extends DiagramBase {
  type: 'sequence';
  /** The statements, in source order; fragments and boxes nest. */
  body: SeqStatement[];
}

// --------------------------------------------------------------- class ---

/** A class as a statement names it. `Repository~T~` is the class
 *  `Repository` with the generic parameter `T`; the id never carries the
 *  tildes, so every mention of the class names the same id. */
export interface ClassRef {
  /** The id, verbatim (backticks removed). */
  id: string;
  /** The text between the tildes. */
  generic?: string;
  /** The whole name, tildes included. */
  span: Span;
}

/** `class Name~T~["Label"]:::cls <<annotation>> {` ... `}`. */
export interface ClassDecl {
  kind: 'class';
  ref: ClassRef;
  /** The `["..."]` label. */
  label?: Label;
  /** `:::name` classes. */
  classes: string[];
  /** `<<interface>>` and the like, without the angle brackets, from the
   *  declaration line and the body, in order. */
  annotations: Label[];
  /** The member lines of the body, as written. */
  members: Label[];
  /** Whether the declaration opens a `{ }` body. */
  body: boolean;
  /** Whether a `}` closed the body. True when there is no body. */
  closed: boolean;
  span: Span;
}

/** `Name : +member`. */
export interface ClassMemberStmt {
  kind: 'member';
  ref: ClassRef;
  member: Label;
  span: Span;
}

/** `<<interface>> Name`. */
export interface ClassAnnotationStmt {
  kind: 'annotation';
  ref: ClassRef;
  /** The annotation without its angle brackets. */
  name: Label;
  span: Span;
}

/**
 * An end of a class relation: `<|` or `|>` (`inheritance`), `*`
 * (`composition`), `o` (`aggregation`), `<` or `>` (`association`), `()`
 * (`lollipop`) or nothing.
 */
export type ClassEnd =
  | 'none'
  | 'inheritance'
  | 'composition'
  | 'aggregation'
  | 'association'
  | 'lollipop';

/** `A "1" <|-- "*" B : label`. */
export interface ClassRelation {
  kind: 'relation';
  from: ClassRef;
  to: ClassRef;
  /** The end written next to `from`. */
  fromEnd: ClassEnd;
  /** The end written next to `to`. */
  toEnd: ClassEnd;
  /** `..` rather than `--`. */
  dotted: boolean;
  /** The relation as written (`<|..`). */
  arrow: string;
  /** The quoted cardinality next to `from`. */
  fromCard?: Label;
  /** The quoted cardinality next to `to`. */
  toCard?: Label;
  /** The text after `:`. */
  label?: Label;
  span: Span;
}

/** `namespace Name {` ... `}`. */
export interface ClassNamespace {
  kind: 'namespace';
  id: string;
  body: ClassStatement[];
  closed: boolean;
  span: Span;
  headerSpan: Span;
}

/** `note "text"` or `note for Name "text"`. */
export interface ClassNote {
  kind: 'note';
  for?: ClassRef;
  text: Label;
  span: Span;
}

/** `cssClass "A,B" name`: the class diagram's way of assigning a
 *  `classDef` class, since `class` declares a class. */
export interface ClassCssClass {
  kind: 'cssClass';
  ids: string[];
  classes: string[];
  span: Span;
}

/** Any class diagram statement. `click`, `link` and `callback` are read as
 *  clicks. */
export type ClassStatement =
  | ClassDecl
  | ClassMemberStmt
  | ClassAnnotationStmt
  | ClassRelation
  | ClassNamespace
  | ClassNote
  | ClassCssClass
  | FlowDirectionStatement
  | FlowClassDef
  | FlowStyle
  | FlowClick
  | FlowAccessibility
  | FlowComment;

/** A class diagram (`classDiagram`, `classDiagram-v2`). */
export interface ClassDiagram extends DiagramBase {
  type: 'class';
  /** The statements, in source order; namespaces nest. */
  body: ClassStatement[];
}

// ------------------------------------------------------------------ ER ---

/** A crow's foot end: `||` exactly one, `|o` zero or one, `}|` one or
 *  many, `}o` zero or many (and Mermaid's word forms of each). */
export type ErCardinality = 'one' | 'zeroOrOne' | 'oneOrMany' | 'zeroOrMany';

/** `type name PK, FK "comment"` inside an entity. */
export interface ErAttribute {
  type: string;
  name: string;
  /** `PK`, `FK`, `UK`, in order, upper-cased. */
  keys: string[];
  comment?: string;
  span: Span;
}

/** `NAME`, `NAME["Alias"]`, `NAME:::cls`, optionally with a `{ }` block of
 *  attributes. */
export interface ErEntity {
  kind: 'entity';
  /** The name, verbatim (quotes removed). */
  id: string;
  idSpan: Span;
  /** The `[...]` alias. */
  alias?: Label;
  classes: string[];
  attributes: ErAttribute[];
  /** Whether a `{` block was opened. */
  body: boolean;
  /** Whether the block was closed with `}`. True when there is none. */
  closed: boolean;
  span: Span;
}

/** `A ||--o{ B : label`. */
export interface ErRelationship {
  kind: 'relationship';
  from: string;
  fromSpan: Span;
  to: string;
  toSpan: Span;
  fromClasses: string[];
  toClasses: string[];
  /** The cardinality at `from`'s end. */
  fromCard: ErCardinality;
  /** The cardinality at `to`'s end. */
  toCard: ErCardinality;
  /** `--` (or `to`) rather than `..` (or `optionally to`). */
  identifying: boolean;
  /** The relationship as written (`||--o{`). */
  arrow: string;
  label?: Label;
  span: Span;
}

/** Any ER statement. */
export type ErStatement =
  | ErEntity
  | ErRelationship
  | FlowDirectionStatement
  | FlowClassDef
  | FlowClassAssign
  | FlowStyle
  | FlowAccessibility
  | FlowComment;

/** An entity relationship diagram (`erDiagram`). */
export interface ErDiagram extends DiagramBase {
  type: 'er';
  body: ErStatement[];
}

// --------------------------------------------------------------- state ---

/** One side of a transition: a state, or `[*]`, which is the start of its
 *  scope on the left and the end on the right. */
export type StateRef =
  | { kind: 'state'; id: string; classes: string[]; span: Span }
  | { kind: 'start' | 'end'; span: Span };

/** `A --> B : label`. */
export interface StateTransition {
  kind: 'transition';
  from: StateRef;
  to: StateRef;
  label?: Label;
  span: Span;
}

/** `state Id`, `state "Description" as Id`, `state Id <<choice>>`, or a
 *  composite state, `state Id {` ... `}`. */
export interface StateDecl {
  kind: 'state';
  id: string;
  idSpan: Span;
  description?: Label;
  /** `<<choice>>`, `<<fork>>` or `<<join>>`. */
  pseudo?: 'choice' | 'fork' | 'join';
  classes: string[];
  /** A composite state's statements; absent for a simple state. */
  body?: StateStatement[];
  /** Whether a `}` closed the body. True when there is none. */
  closed: boolean;
  /** From `state` to its `}` (or the last statement in it). */
  span: Span;
  /** The `state ...` line alone. */
  headerSpan: Span;
}

/** `Id : description`, or a bare `Id`. */
export interface StateDescription {
  kind: 'description';
  id: string;
  idSpan: Span;
  text?: Label;
  classes: string[];
  span: Span;
}

/** `note left of Id : text`, or `note right of Id` ... `end note`. */
export interface StateNote {
  kind: 'note';
  side: 'left' | 'right';
  id: string;
  idSpan: Span;
  text: Label;
  /** Whether a multi-line note was closed with `end note`. */
  closed: boolean;
  span: Span;
}

/** `--` inside a composite state: the start of a concurrent region. */
export interface StateDivider {
  kind: 'divider';
  span: Span;
}

/** `hide empty description` or `scale 350 width`: settings of Mermaid's
 *  renderer, kept as written. */
export interface StateSetting {
  kind: 'setting';
  text: string;
  span: Span;
}

/** Any state diagram statement. */
export type StateStatement =
  | StateTransition
  | StateDecl
  | StateDescription
  | StateNote
  | StateDivider
  | StateSetting
  | FlowDirectionStatement
  | FlowClassDef
  | FlowClassAssign
  | FlowStyle
  | FlowAccessibility
  | FlowComment;

/** A state diagram (`stateDiagram`, `stateDiagram-v2`). */
export interface StateDiagram extends DiagramBase {
  type: 'state';
  /** The statements, in source order; composite states nest. */
  body: StateStatement[];
}

// ------------------------------------------------------------- mindmap ---

/** A mind map node's shape as written: `default` for bare text, `square`
 *  for `[...]`, `rounded` for `(...)`, `circle` for `((...))`, `bang` for
 *  `))...((`, `cloud` for `)...(` and `hexagon` for `{{...}}`. */
export type MindmapShape =
  | 'default'
  | 'square'
  | 'rounded'
  | 'circle'
  | 'bang'
  | 'cloud'
  | 'hexagon';

/** One mind map node: a line of text, indented under its parent. */
export interface MindmapNode {
  kind: 'node';
  /** The id written before the shape, such as `root` in `root((Launch))`.
   *  Absent for bare text and for a shape with nothing before it. */
  id?: string;
  /** Where the id is. */
  idSpan?: Span;
  /** The text: inside the shape's brackets, or the whole line. */
  label: Label;
  shape: MindmapShape;
  /** How far the line is indented, in columns; a tab reaches the next
   *  multiple of four. */
  indent: number;
  /** The index, among the diagram's nodes in source order, of the nearest
   *  node before this one that is indented less: its parent, as Mermaid
   *  reads it. Absent for the root, and for a node indented no deeper
   *  than the root (a `second-root` warning). */
  parent?: number;
  /** The node, from its indentation to the end of its text. */
  span: Span;
}

/** `::icon(fa fa-book)`: an icon for the node before it. */
export interface MindmapIcon {
  kind: 'icon';
  /** The index, among the diagram's nodes, of the node it belongs to. */
  node: number;
  /** What is between the parentheses, as written. */
  text: string;
  span: Span;
}

/** `:::urgent large`: CSS classes for the node before it. */
export interface MindmapClass {
  kind: 'class';
  /** The index, among the diagram's nodes, of the node it belongs to. */
  node: number;
  names: string[];
  span: Span;
}

/** Any mind map statement. */
export type MindmapStatement =
  | MindmapNode
  | MindmapIcon
  | MindmapClass
  | FlowAccessibility
  | FlowComment;

/** A mind map (`mindmap`). */
export interface MindmapDiagram extends DiagramBase {
  type: 'mindmap';
  /** The statements, in source order. Nodes nest through `parent`. */
  body: MindmapStatement[];
}

// --------------------------------------------------------- requirement ---

/** What a requirement diagram's block opens: one of the six requirement
 *  kinds, or an element. */
export type RequirementKind =
  | 'requirement'
  | 'functionalRequirement'
  | 'interfaceRequirement'
  | 'performanceRequirement'
  | 'physicalRequirement'
  | 'designConstraint'
  | 'element';

/** `id: 1`, `text: "..."`, `docref: path` inside a block. */
export interface RequirementField {
  /** The field's name as written (`verifymethod`, `docRef`). */
  key: string;
  keySpan: Span;
  /** The value: the rest of the line, or one quoted string, which Mermaid
   *  reads as Markdown. */
  value: Label;
  span: Span;
}

/** `requirement name {` ... `}`, or `element name {` ... `}`. */
export interface RequirementBlock {
  kind: 'block';
  type: RequirementKind;
  /** The name, verbatim (quotes removed). */
  id: string;
  idSpan: Span;
  /** `:::` classes after the name. */
  classes: string[];
  /** The fields, in source order. */
  fields: RequirementField[];
  /** Whether the block was closed with `}`. */
  closed: boolean;
  span: Span;
}

/** `source - verb -> destination`, or `destination <- verb - source`. */
export interface RequirementRelation {
  kind: 'relation';
  /** The source, whichever way the line is written. */
  from: string;
  fromSpan: Span;
  /** The destination. */
  to: string;
  toSpan: Span;
  /** The verb as written (`satisfies`). */
  verb: string;
  verbSpan: Span;
  /** Written `destination <- verb - source`. */
  reversed: boolean;
  span: Span;
}

/** `name:::cls` alone on a line. */
export interface RequirementClasses {
  kind: 'classes';
  id: string;
  idSpan: Span;
  classes: string[];
  span: Span;
}

/** Any requirement diagram statement. */
export type RequirementStatement =
  | RequirementBlock
  | RequirementRelation
  | RequirementClasses
  | FlowDirectionStatement
  | FlowClassDef
  | FlowClassAssign
  | FlowStyle
  | FlowAccessibility
  | FlowComment;

/** A requirement diagram (`requirementDiagram`). */
export interface RequirementDiagram extends DiagramBase {
  type: 'requirement';
  body: RequirementStatement[];
}

// ------------------------------------------------------------------ C4 ---

/** One argument of a C4 call. */
export interface C4Arg {
  /** The value: a quoted string without its quotes, or the bare text, with
   *  the blanks round it left out. */
  value: string;
  /** For a named argument (`$link="https://..."`), its name without the
   *  `$`. Absent for a positional one. */
  name?: string;
  /** Whether the value was in double quotes. */
  quoted: boolean;
  /** Where the value is, without its quotes. */
  span: Span;
}

/** A macro call on one line: `Person(customer, "Customer")`,
 *  `Rel(web, api, "Calls", "JSON/HTTPS")`. Which macros exist and what
 *  their arguments mean is the adapter's business. */
export interface C4Call {
  kind: 'call';
  /** The macro's name as written. */
  name: string;
  nameSpan: Span;
  /** The arguments in order. Empty for `Name()`. */
  args: C4Arg[];
  span: Span;
}

/** A call that opens a block with `{` (a boundary or a deployment node),
 *  with the statements inside it, up to the `}` that closes it. */
export interface C4Block {
  kind: 'block';
  call: C4Call;
  body: C4Statement[];
  /** From the call to the closing `}`. */
  span: Span;
}

/** `title ...`. */
export interface C4Title {
  kind: 'title';
  text: Label;
  span: Span;
}

/** Any C4 statement. */
export type C4Statement =
  | C4Call
  | C4Block
  | C4Title
  | FlowAccessibility
  | FlowComment;

/** A C4 diagram, under any of its five headers (`keyword` says which). */
export interface C4Diagram extends DiagramBase {
  type: 'c4';
  /** The statements, in source order; blocks hold their own. */
  body: C4Statement[];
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
  | SequenceDiagram
  | ArchitectureDiagram
  | ClassDiagram
  | ErDiagram
  | StateDiagram
  | MindmapDiagram
  | RequirementDiagram
  | TimelineDiagram
  | C4Diagram
  | JourneyDiagram
  | KanbanDiagram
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
