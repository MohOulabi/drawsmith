/* A diagram kind of the host's own: one plain object that says what a
   document naming it is. A timeline, a decision tree or a board of the
   host's is a kind, given in a `kinds` list to whatever draws or edits,
   as `shapes` and `layouts` are. Nothing is registered. */

import type { Rect } from '../geometry/types';
import type {
  BuiltinLayout,
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Direction,
  Id,
  NodeStyle,
  Point,
  ShapeName,
} from '../model/types';
import type {
  LayoutEditing,
  LayoutEngine,
  LayoutOptions,
  LayoutResult,
} from '../parts/layouts';
import type { Finding } from '../parts/rules';
import type { ShapeDefinition } from '../shapes/types';
import type { KindTypes } from './commands';
import type { KindHandle, KindLook, KindThing } from './look';
import type {
  AddedNode,
  KindContext,
  KindDrawn,
  Landing,
  Move,
  Pointer,
  Way,
} from './moves';

/**
 * The layout of a kind's own: what a `LayoutEngine` runs, with no name,
 * since the kind's name is the one a document writes. It is run on the
 * path a host's layout is run on, and on the same terms.
 */
export interface KindLayout {
  /** Places the kind's nodes; see `LayoutEngine.run`. */
  run: LayoutEngine['run'];
  /** The same places, worked out at once: what `run` gives for `doc`,
   *  with no waiting. A move of the kind's asks it through `ctx.layout`
   *  to know where everything would stand before it answers. Absent: the
   *  kind's layout cannot be run at once, and `ctx.layout` gives
   *  undefined. */
  runNow?(doc: DiagramDoc, options: LayoutOptions): LayoutResult;
}

/**
 * One unit of a kind as the document holds it, with nothing of how it is
 * drawn: what a kind's commands and its `editing.needs` read. The unit is
 * a whole document of the kind, or a group whose rule is the kind's name,
 * and everything here is the unit's own: `nodes` are its members and
 * never the rest of the canvas.
 */
export interface KindUnit {
  /** The unit's own document: its members, the lines it owns and its own
   *  `direction`, as the kind's layout is given it. */
  readonly doc: DiagramDoc;
  /** The unit's nodes, in document order: `doc.nodes`. */
  readonly nodes: readonly DiagramNode[];
  /** The unit's lines, in document order: `doc.edges`. */
  readonly edges: readonly DiagramEdge[];
  /** The unit's node with this id, or undefined. */
  node(id: Id): DiagramNode | undefined;
  /** The unit's line with this id, or undefined. */
  edge(id: Id): DiagramEdge | undefined;
  /** The selected ids that lie in the unit, in selection order. */
  readonly selection: readonly Id[];
  /** The group that is the unit, or null when the unit is the whole
   *  document. */
  readonly region: Id | null;
  /** The direction the unit is drawn in. */
  readonly direction: Direction;
  /** An id no element of the whole document uses yet; each call gives
   *  another. */
  newId(type: 'node' | 'edge' | 'group'): Id;
}

/**
 * How what a kind draws is edited: what a layout says about a document it
 * draws (`LayoutEditing`), under the same names, and whether the ends of
 * its lines are the document's to set. A kind says it here and nowhere
 * else: the layout inside a kind carries no `editing` of its own.
 */
export interface KindEditing extends LayoutEditing {
  /** Whether a person may choose the shape of a node whose shape the
   *  kind's `look` gives. Absent: no, since the look draws over any shape
   *  chosen, and an inspector offers no shape for such a node; true for
   *  a look that reads the node's own shape. A node the look gives no
   *  shape keeps its shape picker either way. */
  readonly reshape?: boolean;
  /** Whether a line's ends are drawn as the document says: its arrowheads,
   *  and the side and place where each end meets its node. False for a
   *  kind whose layout sets them itself, so nothing offers to set them.
   *  Absent: as the kind's layout has it, which is true for every layout
   *  but `radial`. */
  readonly ends?: boolean;
  /**
   * What must be there for `element` to stay: the ids of the things of
   * its unit it means nothing without, as an event's note needs its
   * event. It is asked of the unit as it would stand after a change, and
   * an element that names an id its unit no longer holds goes with the
   * change: `deleteElements` (a cut too) takes it in the same undo step,
   * `paste` and `duplicate` leave its copy out, and text that arrives
   * leaves it out until what it needs is there. So return every id the
   * element needs; for one that needs any one of several, return nothing
   * while one of them is there. It reads the document alone
   * (`KindUnit`): nothing is drawn where it is asked. Absent: nothing
   * needs anything.
   */
  needs?(
    unit: KindUnit,
    element: DiagramNode | DiagramEdge | DiagramGroup
  ): readonly Id[];
  /**
   * The fields of the kind's elements that hold the id of another element,
   * each a dot path to an id or a list of ids (`'meta.stage'`, as a
   * milestone names its stage). A copy names the copy of what it named:
   * copying, `duplicate` and `paste` give the copies new ids and rename
   * what these fields name to match, and text that arrives under ids
   * already taken has them renamed the same way. Copying also takes
   * along every element whose field names one copied, as a lifeline's
   * bars come with it. A field naming something not copied keeps the id
   * as written, so a copy pasted beside its source names the same thing;
   * where that names nothing in the document it lands in, `needs` is
   * what leaves the copy out. The fields of every kind given are read on
   * every copy. Absent: none, and ids inside `meta` are copied as they
   * are.
   */
  readonly idFields?: readonly string[];
  /**
   * The ways a person moves the kind's things by hand, by a name of the
   * kind's own. A press on a thing a move is for starts that move: the
   * first in the order given whose `grip` is the part pressed and whose
   * `of` takes the thing. The editor asks its `land` as the pointer
   * moves, draws what the answer says and runs it at the drop as one undo
   * step, and gives arrow keys, touch and what is said from the same
   * answers (see `Move`). A thing no move is for is dragged as the rest
   * of `editing` allows. Absent: none.
   */
  readonly moves?: { readonly [name: string]: Move };
  /**
   * Where a new node lands in a unit of the kind, and what adding it
   * runs: asked while a node is dragged in over the unit and when it is
   * let go or placed there, with the node as it would be added, which
   * the landing's `run` passes on to the command that adds it. Null:
   * it is added as a member the kind's layout places. A landing with no
   * `run`: nothing is added there, and `word` says why. Absent: every
   * node is added as a member.
   */
  add?(ctx: KindContext, node: AddedNode, pointer: Pointer): Landing | null;
  /**
   * What a line drawn from `from`, one of the kind's things, does where
   * the pointer is: asked as the line is drawn with the connect tool and
   * at the drop. Null: nothing is connected there. A landing with no
   * `run`: nothing is connected, and `word` says why. Absent: lines are
   * drawn in the kind as the rest of `editing` allows. Use it to say
   * where a line goes and what it makes once it is being drawn. To refuse
   * a press before any line starts, use `connectsFrom`, and to refuse a
   * line between two given ends wherever it is made, the kind's
   * `canConnect`.
   */
  connect?(ctx: KindContext, from: Id, pointer: Pointer): Landing | null;
  /**
   * Whether a line may be drawn from `id`, one of the kind's nodes, with
   * the connect tool or a connection point: asked at the press, before
   * `connect`. False: the press is not the kind's, and the editor does
   * with it what it does where the kind connects nothing. Absent: a line
   * may be drawn from every node. Use it when some things never start a
   * line whatever the other end is: it is asked with only the start,
   * which the kind's `canConnect` never is, since that is asked about a
   * line with both ends known. It is the kind's own gesture alone that
   * asks it, so it does not refuse a line a command makes.
   */
  connectsFrom?(ctx: KindContext, id: Id): boolean;
  /**
   * The unit's things in the order they are read: the order the keys
   * that go to the next and the last thing walk them in, and the order
   * `describeDoc` tells them in. Given the unit's own document, and for
   * the keys what of it is drawn at the level being walked, it reads that
   * alone. For the keys it is also given `drawn`, where each stop at
   * that level is drawn (the box of a node or a group, the points of a
   * line), for an order that follows the drawing; the description gives
   * none. An id it leaves out comes after those it gives, and one that
   * is not drawn is passed over. Absent: as drawn, in rows, for the
   * keys, and in document order for the description.
   */
  order?(
    doc: DiagramDoc,
    drawn?: {
      readonly boxes: ReadonlyMap<Id, Rect>;
      readonly lines: ReadonlyMap<Id, readonly Point[]>;
    }
  ): readonly Id[];
  /**
   * Where a key that walks goes from `from`, one of the kind's nodes,
   * in the direction `way`: the thing a person would expect there, as a
   * tree's parent or child, read from where things are drawn. Undefined:
   * the nearest thing that way, as on any canvas. Absent: always the
   * nearest. A kind binds a key to the walk with `{ walk: way }` in its
   * `keys`.
   */
  walk?(unit: KindDrawn, from: Id, way: Way): Id | undefined;
}

/** What a kind's `read` is told about the text it is given. */
export interface KindReadOptions {
  /** True while the text is still arriving, a little at a time, and may
   *  end in the middle of a line: leave out what is not finished yet,
   *  as an unfinished last line, so that nothing is read twice in two
   *  forms. Absent or false: the text is all there. */
  readonly streaming?: boolean;
}

/** Something a kind's `read` could not take as written, for a person or a
 *  model to fix. */
export interface KindWarning {
  /** Stable, the kind's own, under `custom:` (`custom:no-date`). */
  readonly code: string;
  /** A sentence saying what was left out or read another way. */
  readonly message: string;
  /** `warning` when something written is left out or guessed; `info`
   *  when what is drawn is what the text meant. Absent: `warning`. What
   *  the library hands on from a kind's `read` always carries one. */
  readonly severity?: 'warning' | 'info';
  /** The line of the text it is about, counted from 1, when it is about
   *  one. */
  readonly line?: number;
}

/** What a kind's `read` gives for text that is its own. */
export interface KindRead {
  /** A document of the kind: its `kind` is the kind's name. */
  readonly doc: DiagramDoc;
  /** What was not read as written. Absent: nothing. */
  readonly warnings?: readonly KindWarning[];
}

/** A key of a kind's with more than the command it runs. */
export interface KindKey {
  /** The command: a short name of the kind's own, or a built-in
   *  command's name. */
  readonly command: string;
  /** The arguments to run it with. Absent: none, so it acts on the
   *  selection. */
  readonly args?: unknown;
  /** Whether a held key repeats it. Absent: it runs once per press. */
  readonly repeat?: boolean;
  /** `canvas` (the default): not while the person types in a text field.
   *  `always`: in text fields too. */
  readonly when?: 'canvas' | 'always';
  /** Only on this platform. Absent: on both. */
  readonly platform?: 'apple' | 'other';
}

/** A key of a kind's that moves the selection from the selected thing to
 *  the next one in a direction: to where the kind's `editing.walk` says,
 *  else to the nearest thing that way. */
export interface KindWalkKey {
  /** The direction it goes. */
  readonly walk: Way;
  /** Whether a held key repeats it. Absent: it runs once per press. */
  readonly repeat?: boolean;
  /** Only on this platform. Absent: on both. */
  readonly platform?: 'apple' | 'other';
}

/**
 * A kind's keys: each chord (`Enter`, `Mod+D`, written as a key binding's
 * `keys` is) and the command it runs while the whole selection lies in
 * one unit of the kind, or with nothing selected in a document of the
 * kind. The command is a short name of the kind's own commands or a
 * built-in command's name, alone or in a `KindKey` with more; a
 * `KindWalkKey` moves the selection in place of running a command. In a
 * unit of the kind a chord given here wins over the editor's own binding
 * for it, and a host's binding for the same chord, which comes later in
 * the list, wins over this.
 *
 * A key the kind binds that the text field of one of its things has
 * taken to commit the text (Tab) then does what the kind bound it to, so
 * a person adds one thing after another without leaving the keys. The
 * word `keysHelp` among the kind's `words`, when it has one, is said
 * once, the first time the keys come to a canvas where the kind's keys
 * apply. The word `locked`, when it has one, is said where a drag or a
 * key of one of its moves is kept from changing a locked thing.
 */
export type KindKeys = {
  readonly [chord: string]: string | KindKey | KindWalkKey;
};

/**
 * A kind's own words, by key, in the language the kind is written in: the
 * name of each of its commands under the command's short name, of each of
 * its node types under the type's name, of each panel field under its
 * `field`, and anything else its menu rows or `describe` name. A host
 * gives them in another language through the editor's dictionary, under
 * the kind's name (`labels.kinds`). A key with no word is shown made
 * from the key (`addAfter` reads `Add after`).
 */
export type KindWords = { readonly [key: string]: string };

/** A node a kind offers to add: one the tool rail or a palette places
 *  while the document, or the unit the selection lies in, is of the
 *  kind. Its name in words is the kind's word under its type's name. */
export interface KindNode {
  /** Its shape: a built-in shape's name (`round`), or a host's own shape
   *  (`custom:card`) given in the kind's `shapes` or the editor's. */
  readonly shape: ShapeName;
  /** The text a new one has. Absent: none. */
  readonly label?: string;
  /** Its width. Absent: what its text needs, else its shape's. */
  readonly w?: number;
  /** Its height. Absent: what its text needs, else its shape's. */
  readonly h?: number;
  /** Its look, as a node's own `style`. Absent: the theme's. */
  readonly style?: NodeStyle;
  /** The icon a new one has, by its name in the icon sets the editor
   *  draws with (a built-in such as `user`, or a set's `prefix:name`).
   *  The rail shows it on the node's button. Absent: none, and the rail
   *  shows the shape. */
  readonly icon?: string;
}

/** The editor's own actions a kind's menu row may do in place of a
 *  command. Each changes only the selection, so it is no undo step:
 *  growing it along its lines (`selectConnected`, `selectReachable`), by
 *  the messages that follow in time (`selectFollowing`), or to what a
 *  frame holds (`selectContents`). */
export type KindMenuAction =
  | 'selectConnected'
  | 'selectReachable'
  | 'selectFollowing'
  | 'selectContents';

/** A row a kind adds to the context menu of its own things. It runs a
 *  `command` or does an `action`, never both. */
export interface KindMenuRow {
  /** The command it runs: a short name of the kind's own, or a built-in
   *  command's name. Absent for a row that does an `action`. */
  readonly command?: string;
  /** The arguments to run it with. Absent: none, so it acts on the
   *  selection. */
  readonly args?: unknown;
  /** The editor's own action it does in place of a command, on the
   *  selection, named by the editor's words unless `label` says. */
  readonly action?: KindMenuAction;
  /** The key of the kind's word it shows. Absent: the command's own
   *  name in words. */
  readonly label?: string;
}

/** The types of field a kind's panel row may be, a closed list: `switch`
 *  is on or off, `number` a number, `text` a line of text, `choice` one
 *  of the row's `choices`, and `size` a width and a height (`KindSize`). */
export type KindFieldType = 'switch' | 'number' | 'text' | 'choice' | 'size';

/** The types of field a kind's panel row may be. */
export const KIND_FIELD_TYPES: readonly KindFieldType[] = [
  'switch',
  'number',
  'text',
  'choice',
  'size',
];

/** The value of a `size` field: a width and a height. */
export interface KindSize {
  readonly w: number;
  readonly h: number;
}

/** A value a kind's panel field holds: true or false for a `switch`, a
 *  number for a `number`, a string for `text` and `choice`, and a
 *  `KindSize` for a `size`. */
export type KindFieldValue = boolean | number | string | KindSize;

/**
 * A field a kind adds to the inspector for its own things, as data: what
 * it is, how its value is read, and the command that writes it. The
 * inspector draws it, so a kind holds no interface code.
 */
export interface KindPanelRow {
  /** Its name: the key of the kind's word it is shown with, and how the
   *  inspector marks it (`data-field`). */
  readonly field: string;
  /** What sort of field it is. */
  readonly type: KindFieldType;
  /** For a `choice`, the values to choose from, each shown with the
   *  kind's word under it. */
  readonly choices?: readonly string[];
  /**
   * Its value on one selected element, or undefined when the field is not
   * about that element. The field is shown when it gives a value for
   * every element selected, all in one unit of the kind, and reads as
   * mixed when they differ. `unit` holds where the unit is drawn, empty
   * while nothing is drawn yet.
   */
  read(
    element: DiagramNode | DiagramEdge | DiagramGroup,
    unit: KindDrawn
  ): KindFieldValue | undefined;
  /** The command that writes it: a short name of the kind's own, or a
   *  built-in command's name, run on the selection with `{ value }` as
   *  one undo step, or with what `args` gives. */
  readonly command: string;
  /**
   * The arguments the command is run with to write `value` on one
   * selected element, for a command that takes more than `{ value }`
   * (a built-in one, say). Given, the command runs once for each element
   * selected, all one undo step. `value` is null for the row's Reset
   * (see `isSet`). Absent: the command runs once with `{ value }`.
   */
  args?(
    value: KindFieldValue | null,
    element: DiagramNode | DiagramEdge | DiagramGroup,
    unit: KindDrawn
  ): unknown;
  /** Whether the value on one element was set by hand. Given, the row
   *  says whether it is set or left to the layout and, while it is set,
   *  offers Reset, which writes null through `args`. */
  isSet?(
    element: DiagramNode | DiagramEdge | DiagramGroup,
    unit: KindDrawn
  ): boolean;
  /** For a `number` or a `size`, the least value it takes. Absent: none. */
  readonly min?: number;
  /** The editor's switches the field needs on to be changed (`move`,
   *  `resize` and the rest), as a move's `needs` are. It is shown and
   *  cannot be changed while one is off, nor while a selected element is
   *  locked. */
  readonly needs?: readonly string[];
  /** The key of the kind's word for the heading of the section the row
   *  stands in. Rows that name one section are drawn together under its
   *  heading, in the order of the first of them, after the rows that name
   *  none. Absent: the kind's own section, with no heading. */
  readonly section?: string;
}

/** A check a kind brings, run over each unit of the kind a document
 *  holds, where a host's rules run (`runRules`, `drawsmith check`). */
export interface KindRule {
  /** What breaks the rule in `doc`, the unit's own document (its
   *  members and the lines it owns): findings as a `Rule` gives them,
   *  with paths in `doc`, which are reported as paths in the whole
   *  document. Pure: it never changes the document. */
  check(doc: DiagramDoc): readonly Finding[];
}

/** A built-in layout a kind may name as its `layout`: one a document may
 *  name, or `sequence`, which only a kind and a group's rule name. */
export type KindBuiltinLayout = BuiltinLayout | 'sequence';

/**
 * The types of the three parts of a kind that only the drawing steps or
 * an editor call, as a list of kinds holds them: loose, so that a kind of
 * any types fits in one. `KindTypes` from `@drawsmith/core/edit` holds
 * them as they are given, and `defineKind` types a kind with it unless
 * given another.
 */
export interface AnyKindTypes {
  /** `Kind.look`. */
  readonly look: (node: DiagramNode, ctx: never) => KindLook | undefined;
  /** `Kind.canConnect`. */
  readonly canConnect: (question: never) => unknown;
  /** `Kind.commands`. */
  readonly commands: {
    readonly [name: string]:
      | {
          readonly run: (ctx: never, args: never) => unknown;
          readonly takesArgs?: boolean;
          readonly needs?: readonly string[];
        }
      | undefined;
  };
}

/**
 * A diagram kind of the host's own. A document names it in its `kind`,
 * and a group names it as its `layout.name` to hold a unit of the kind
 * beside other things on a canvas. Make one with `defineKind`.
 *
 * `T` types the parts only an editor or the drawing steps call (`look`,
 * `canConnect` and `commands`). Every list of kinds takes a kind of any
 * `T`; a kind made with `defineKind` has them typed as they are given
 * (`KindTypes`).
 */
export interface Kind<T extends AnyKindTypes = AnyKindTypes> {
  /** `custom:<name>`, as a document or a group's rule names it. */
  readonly name: string;
  /** Its name in words, as a person reads it: the import dialog, the
   *  dialog that saves in other formats, the region's chip and the
   *  element list show it, and a
   *  screen reader hears it as the diagram's title. A host gives it in
   *  another language through the editor's dictionary (`labels.kinds`).
   *  Absent: made from its name (`custom:timeline` reads `Timeline`). */
  readonly label?: string;
  /** Its own words, by key; see `KindWords`. Absent: none. */
  readonly words?: KindWords;
  /**
   * The shapes of its own its things are drawn with, each named
   * `custom:<name>`: wherever the kind is given (`kinds`), its shapes are
   * drawn, measured, routed to and hit as a host's `shapes` are, with no
   * separate `shapes` to give. A name the host's `shapes` also give is
   * drawn with the host's, and a name two kinds give with the first
   * kind's, each said once as a console warning (a host that gives the
   * kind's own definitions in its `shapes` too is told nothing). Absent:
   * none.
   */
  readonly shapes?: readonly ShapeDefinition[];
  /** The nodes it offers to add, by type name, in the order given. The
   *  tool rail of the ready-made editor offers them while the document,
   *  or the unit the selection lies in, is of the kind. Absent: none. */
  readonly nodes?: { readonly [type: string]: KindNode };
  /** Rows it adds to the context menu, shown while what the menu is
   *  about lies in one unit of the kind, each disabled while its command
   *  or action would do nothing. Absent: none. */
  readonly menu?: readonly KindMenuRow[];
  /** Fields it adds to the inspector, shown while the selection lies in
   *  one unit of the kind; see `KindPanelRow`. Absent: none. */
  readonly panel?: readonly KindPanelRow[];
  /**
   * The sentences it adds to a diagram's description (`describeDoc`, which
   * the viewer and `renderDiagram` give a screen reader), after those
   * told of a unit of the kind: given the unit's own document and the
   * kind's words. It never throws: one that throws, or gives anything but
   * strings, adds nothing. Absent: nothing is added.
   */
  describe?(doc: DiagramDoc, words: KindWords): readonly string[];
  /** Its checks, by a short name: `custom:timeline/<name>` is the rule a
   *  finding names. Absent: none. */
  readonly rules?: { readonly [name: string]: KindRule };
  /** How its things are placed: a built-in layout's name, or a layout of
   *  its own. A document of this kind is laid out by it whatever its own
   *  `layout` says, and so is a group whose rule is the kind's name.
   *  `sequence` lays its things out, draws them and edits them as a
   *  sequence diagram, which a kind made with `extends: sequence` has
   *  from the library's own. Absent: a document of this kind is laid out
   *  as its `layout` says, as a plain diagram is. */
  readonly layout?: KindBuiltinLayout | KindLayout;
  /** How its lines are drawn. `'branches'`: as the branches of a tree,
   *  read from the unit's lines, the first line into a node being the
   *  one from its parent. Each first-level node takes the next of the
   *  branch colours unless it names its own, everything under it takes
   *  that colour, and a line takes the colour of the node it leads to.
   *  Where the theme tapers branches (`theme.mindmap.taper`), a curved
   *  line with no arrowhead, dash or width of its own thins from its
   *  parent's end to its child's, and the line under a node whose look
   *  is `underline` is as wide as the branch that reaches it. A count
   *  beside a node stands on the side away from its parent. Absent:
   *  each line as its own style and the theme say, which under the
   *  `radial` layout is as branches. */
  readonly lines?: 'branches';
  /** Whether its things on a free canvas are one unit. `'always'`: a
   *  document of the kind is made one region (a group, not drawn, whose
   *  rule is the kind's name) when an editor opens it, pastes it or adds
   *  it beside other things, so anything can stand beside it, and
   *  ungrouping leaves a region of the kind whole. It needs a layout that
   *  sets every place (`layout: 'radial'`, or `editing.byPosition`
   *  false). `'never'`: its things are loose on the canvas, never wrapped
   *  in a region, and a region of the kind that is pasted lands as what
   *  it held. It cannot be given with a layout that sets every place.
   *  Absent: a document of the kind is edited whole, and a region of it
   *  (a group whose rule names the kind) may be ungrouped. */
  readonly grouped?: 'always' | 'never';
  /** How its things are edited. A facet left out is as the kind's layout
   *  has it: a built-in layout's own answer (under `radial` nothing is
   *  placed by hand and no line is bent), and for a layout of the kind's
   *  own, or none, a plain diagram's. */
  readonly editing?: KindEditing;
  /** Its commands, by a short name, each an object with `run`: a
   *  `KindCommands` record in a kind made with `defineKind`,
   *  which says what each is given and what a short name that is a
   *  built-in command's means. Absent: none. */
  readonly commands?: T['commands'];
  /** Its keys, by chord; see `KindKeys`. Absent: none. */
  readonly keys?: KindKeys;
  /**
   * Which lines may join its things: asked as the editor's own
   * `canConnect` is (while a line is dragged, at its drop, and by every
   * command that makes or moves a line), about each line one of whose
   * ends lies in a unit of the kind. The editor's `canConnect` is asked
   * first, and a line is made only where both say yes. In a kind made
   * with `defineKind` it is a `CanConnect`, asked a
   * `CanConnectQuestion`. One that throws counts as yes. Use it to refuse a line by its two ends, wherever the line is
   * made. Whether a thing may start a line at all, before the other end
   * is known, is `editing.connectsFrom`. Absent: every line the editor
   * allows.
   */
  readonly canConnect?: T['canConnect'];
  /**
   * What one of its nodes looks like where it stands: the shape, the text
   * style, the padding and the paint it takes from its place in the unit,
   * as a root against a leaf. Measuring asks it once for each node of a
   * unit of the kind and drawing reads what measuring kept, so the two
   * agree. It reads the document alone, and gives the same answer for the
   * same node and unit. Undefined: the node as it is. One that throws
   * counts as undefined. Absent: every node as it is.
   *
   * In a kind made with `defineKind` its second argument is a
   * `KindLookContext`: the unit's own document, the theme in force, the
   * direction and a memo for the whole unit.
   */
  readonly look?: T['look'];
  /**
   * The handles it shows by one of its things: asked for each selected
   * node and line of a unit of the kind and for the node under the
   * pointer, with which of the two it is, so a kind that shows nothing on
   * hover gives none then. Only an editor asks. See `KindHandle`. Of the
   * library's own kinds, a handle that is a button is shown only where
   * the host gives the kind in `kinds`. Absent: none.
   */
  handles?(ctx: KindContext, thing: KindThing): readonly KindHandle[];
  /**
   * Reads text of the kind's own into a document of the kind, or gives
   * null for text that is not its own, so the next reader is asked. Paste
   * and the import dialog ask the kinds given before every reader of the
   * library's but our own copies and JSON (`readKindText`), and a writing
   * of arriving text may be given it (`createStream`). It never throws: a
   * read that throws is taken as null.
   *
   * The same element gets the same id on every call. Text that grows at
   * its end, read again, gives every element it gave before under the
   * id it had, so arriving text is merged element by element and what a
   * person did to one stays with it. Make ids from what the text says
   * (a name, or a line's place among lines of its sort), never from a
   * counter that something later in the text could move.
   *
   * Absent: the kind reads no text.
   */
  readonly read?: (text: string, options: KindReadOptions) => KindRead | null;
  /** Writes a document of the kind as the kind's own text, which `read`
   *  reads back to the same document. Absent: the kind writes no text. */
  readonly write?: (doc: DiagramDoc) => string;
}

/** A record whose every entry may be given as `null`, which removes the
 *  entry of that name from the kind a new one starts from. */
export type KindEntries<T> = { readonly [K in keyof T]?: T[K] | null };

/**
 * What `defineKind` is given: a kind's fields, and optionally the kind to
 * start from.
 */
export interface KindSpec<T extends AnyKindTypes = AnyKindTypes>
  extends Omit<
    Kind<T>,
    'editing' | 'commands' | 'keys' | 'words' | 'nodes' | 'rules'
  > {
  /** The kind to start from. A field that holds entries by name
   *  (`editing`, `commands`, `keys`, `words`, `nodes`, `rules`) is merged
   *  with its own, name by name: an entry given replaces the one of that
   *  name, an entry given as `null` is removed, and the others are kept.
   *  Every other field given replaces its own (`menu`, `panel` and
   *  `shapes` whole),
   *  and one left out is kept. Absent: nothing to start from. */
  readonly extends?: Kind;
  /** As `Kind.editing`. A facet given as `null` is left out, which gives
   *  it back its default. Its `moves` are merged with those of the kind
   *  it starts from, move by move, and a move given as `null` is left
   *  out. */
  readonly editing?: Omit<KindEntries<KindEditing>, 'moves'> & {
    readonly moves?: KindEntries<NonNullable<KindEditing['moves']>> | null;
  };
  /** As `Kind.commands`. A command given as `null` is left out. */
  readonly commands?: KindEntries<T['commands']>;
  /** As `Kind.keys`. A chord given as `null` is left out: chords are
   *  matched as written, so write one as the kind started from does. */
  readonly keys?: KindEntries<KindKeys>;
  /** As `Kind.words`. A word given as `null` is left out. */
  readonly words?: KindEntries<KindWords>;
  /** As `Kind.nodes`. A type given as `null` is left out. */
  readonly nodes?: KindEntries<NonNullable<Kind['nodes']>>;
  /** As `Kind.rules`. A rule given as `null` is left out. */
  readonly rules?: KindEntries<NonNullable<Kind['rules']>>;
}

/** The fields of a kind that hold entries by name, which `extends` merges
 *  name by name. Every other field is replaced whole. */
const NAMED = [
  'editing',
  'commands',
  'keys',
  'words',
  'nodes',
  'rules',
] as const;

/** A kind's name in words, in the kind's own language: its `label`, else
 *  made from its name (`custom:sales-funnel` reads `Sales funnel`). */
export function kindLabel(kind: Pick<Kind, 'name' | 'label'>): string {
  if (typeof kind.label === 'string' && kind.label.trim() !== '')
    return kind.label;
  const text = String(kind.name)
    .replace(/^custom:/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[\s\-_.:/]+/)
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** `over` laid on `base`, name by name: an entry of `over` replaces the
 *  one of its name, and `null` removes it. Undefined when nothing is
 *  left. */
function mergeEntries(
  base: object | undefined,
  over: object | undefined
): Record<string, unknown> | undefined {
  const out: Record<string, unknown> = { ...base };
  for (const [name, value] of Object.entries(over ?? {})) {
    if (value === null) delete out[name];
    else if (value !== undefined) out[name] = value;
  }
  return Object.keys(out).length > 0 ? Object.freeze(out) : undefined;
}

/**
 * A kind from its fields: the object itself, made whole and frozen. With
 * `extends` it is the kind named there with the fields given laid over
 * it, as `KindSpec.extends` says, so adding one entry never loses the
 * others. The kind it returns holds no `extends` and no `null`: whatever
 * reads a kind reads it as written.
 *
 * `look`, `canConnect` and `commands` are typed as an editor and the
 * drawing steps call them (`KindTypes`, from `@drawsmith/core/edit`), a
 * kind started from another (`extends`) included, so `canConnect`'s
 * question and a command's context need no annotation. Fields taken
 * from a kind typed loosely (`{ ...kind, grouped: 'always' }`) give a
 * kind typed as loosely, and a type argument types them as it says, as
 * the library's own kinds are typed.
 *
 * It checks nothing. `kindProblems` says what is wrong with a kind, and a
 * `kinds` list that holds one with a problem fails as a list of shapes
 * does, naming each.
 */
export function defineKind(spec: KindSpec<KindTypes>): Kind<KindTypes>;
export function defineKind<T extends AnyKindTypes = AnyKindTypes>(
  spec: KindSpec<T>
): Kind<T>;
export function defineKind<T extends AnyKindTypes>(spec: KindSpec<T>): Kind<T> {
  const { extends: base, ...own } = spec;
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(own))
    if (value !== undefined) out[key] = value;
  for (const key of NAMED) {
    let merged = mergeEntries(base?.[key], own[key]);
    // A kind's moves are entries by name too, one level down.
    if (key === 'editing' && merged?.moves) {
      const moves = mergeEntries(
        base?.editing?.moves,
        own.editing?.moves ?? {}
      );
      merged = { ...merged };
      if (moves) merged.moves = moves;
      else delete merged.moves;
      merged = Object.freeze(merged);
    }
    if (merged) out[key] = merged;
    else delete out[key];
  }
  return Object.freeze(out) as unknown as Kind<T>;
}
