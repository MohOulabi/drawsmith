/* What a kind is asked while a person moves one of its things, and what
   it is given to answer with. Types only: a move is one function from
   where the pointer is to what a drop there would do and what to show
   meanwhile, so a drag, a key and a screen reader's sentence come from
   the same answer. */

import type { Geometry, Rect } from '../geometry/types';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Id,
  Point,
} from '../model/types';
import type { KindUnit, KindWords } from './kind';

/** Where a node of a kind's unit is drawn. */
export interface KindBox extends Rect {
  /** How far the line under it runs below its box, for a node drawn with
   *  one (a `lifeline`). Absent: it has none. */
  readonly stem?: number;
  /** Where each rule across it is drawn, from its top down, for a node
   *  drawn with rules that part it (a `fragment`, one for each of its
   *  `branches`, in order). Absent: it has none, or nothing says where
   *  they are. */
  readonly sections?: readonly number[];
}

/** One unit of a kind as it stood when a drag began. */
export interface KindStart {
  /** The unit's own document at the press. */
  readonly doc: DiagramDoc;
  /** Where each of its nodes was drawn at the press, by id. */
  readonly boxes: ReadonlyMap<Id, KindBox>;
  /** The points each of its lines was drawn through at the press, by
   *  id. */
  readonly lines: ReadonlyMap<Id, readonly Point[]>;
}

/** One unit of a kind as it stands, with where it is drawn, in the
 *  diagram's own coordinates: what a kind's `editing.walk` reads. */
export interface KindDrawn extends KindUnit {
  /** Where each of the unit's nodes is drawn, by id. Empty while nothing
   *  is drawn yet. */
  readonly boxes: ReadonlyMap<Id, KindBox>;
  /** The points each of the unit's lines is drawn through, by id, from
   *  its `from` end to its `to` end. Empty while nothing is drawn yet. */
  readonly lines: ReadonlyMap<Id, readonly Point[]>;
}

/**
 * What a kind's own functions read while its things are drawn: one unit of
 * the kind as it stands (`KindUnit`), with where it is drawn
 * (`KindDrawn`). A kind's commands and its `editing.needs` are not given
 * this: they run with no drawing, in tests and on servers too, so they
 * read the `KindUnit` alone.
 */
export interface KindContext extends KindDrawn {
  /** The unit as it stood at the press. In a live move every frame runs
   *  on top of the last, so `doc`, `boxes` and `lines` are the frame
   *  before, and this is what a move measures from. Outside a drag it is
   *  the unit as it stands. */
  readonly start: KindStart;
  /** An object of the move's own, kept for the length of one drag and
   *  empty at each press: where a move keeps what it worked out on the
   *  first frame, or where the pointer has been. Outside a drag it is
   *  empty and nothing written to it is kept. */
  readonly memo: Record<string, unknown>;
  /** The name of the handle in hand, when the move was started from one
   *  of the kind's handles (`KindHandle.name`) or an arrow key is pressed
   *  while the keys are on one: for a move several handles of a thing
   *  share the `grip` of, as the corners of a box or the rules of a
   *  fragment, to know which is held. Absent: the move was started from
   *  the thing itself, or by a key with the keys on no handle. */
  readonly handle?: string;
  /** The kind's words, as the editor's dictionary gives them: what a
   *  landing's `word` is made from, so it is said in the host's
   *  language. */
  readonly words: KindWords;
  /** `n` written as the editor's language writes numbers, for a word
   *  filled with a number (`Tail {length}`): Arabic digits in Arabic. */
  number(n: number): string;
  /** The corner the unit is drawn from, when the unit is a region that
   *  holds one, for a move that writes it so the things that stay hold
   *  still. Null for a whole document and for a region with no corner
   *  stored. */
  readonly origin: Point | null;
  /** The node, line or group of the unit drawn under a point, as a press
   *  there would find it, or undefined over nothing of the unit's. */
  hit(at: Point): Id | undefined;
  /** Whether the element with this id may not be changed: it is locked,
   *  or something that holds it is, up to the unit itself. A move whose
   *  `of` leaves locked things out leaves a press on one to the editor,
   *  and a kind shows no handle that would change one. */
  locked(id: Id): boolean;
  /** `doc`, a changed copy of the unit's document, laid out at once by
   *  the kind's layout, for a move that must know where everything would
   *  stand before it answers. Undefined when the kind's layout cannot be
   *  run at once. */
  layout(doc: DiagramDoc): Geometry | undefined;
  /** The unit's own document as it would stand after `run`, with nothing
   *  changed: what a landing's `run` holds, tried on the document as it
   *  stands (in a live move, as the frame before left it). A move asks
   *  it, then `layout`, to know where everything would stand once a
   *  command had run. Undefined when it names no command, or the command
   *  cannot be run here. */
  after(run: NonNullable<Landing['run']>): DiagramDoc | undefined;
  /** The least size `node`, a node of the unit, may have at the width
   *  `w`: what its words need. For a move that sizes a thing. */
  least(node: DiagramNode, w: number): { w: number; h: number };
}

/** Where the pointer is during a move. */
export interface Pointer {
  /** Where it is now. */
  readonly at: Point;
  /** How far it has come since the press, already kept to one axis while
   *  Shift is held, unless the move says `oneAxis: false`. */
  readonly by: Point;
  /** Whether places pull: false while Cmd or Ctrl is held, when a move
   *  should follow the pointer exactly. */
  readonly pull: boolean;
  /** How near a place pulls, in the diagram's units at the zoom in
   *  force: the host's snapping distance. 0 while `pull` is false. */
  readonly reach: number;
  /** One pixel of the screen in the diagram's units at the zoom in
   *  force, for a distance that is meant on screen. */
  readonly px: number;
  /** The step of the grid, when the grid is shown and `pull` is true:
   *  a move that keeps to the grid rounds to it. Absent: no grid to keep
   *  to. */
  readonly grid?: number;
  /** True while copies of the things would land and the things
   *  themselves stay: Alt was held at the press of a move that says
   *  `copies`. Absent or false: the things themselves move. */
  readonly copy?: boolean;
}

/** What a landing runs: a command by its name, with its arguments. */
export interface LandingRun {
  /** The command's name. */
  readonly command: string;
  /** Its arguments. Absent: none. */
  readonly args?: unknown;
}

/**
 * What a drop here would do, and what to show while the pointer is held
 * here. The editor draws the line, the outline, the stop, the guides and
 * the preview, shows `word` and says it at the drop.
 */
export interface Landing {
  /** What the drop runs: a command's name, run with the ids being moved,
   *  a command with its own arguments, or a list of either, run in order
   *  as one undo step that is named by the last of them. In a live move,
   *  what this frame runs. Absent: a drop here changes nothing, and
   *  `word` says why. */
  readonly run?: string | LandingRun | readonly (string | LandingRun)[];
  /** The gap the things would land in, as a line drawn there. */
  readonly line?: { readonly from: Point; readonly to: Point };
  /** The element they would land in or on, which is outlined: a node or
   *  a group round its box, a line along its length. */
  readonly into?: Id;
  /** Where the move stops, with the words for why: a short bar is drawn
   *  there, across the axis the move is stopped on (`x` for a move
   *  stopped going across, `y` for one stopped going up or down), and
   *  across the way the pointer came when `axis` is absent. */
  readonly stop?: {
    readonly at: Point;
    readonly word: string;
    readonly axis?: 'x' | 'y';
  };
  /** The lines a pull is holding to: each at `at` on its axis, drawn
   *  from `from` to `to` along the other. */
  readonly guides?: readonly {
    readonly axis: 'x' | 'y';
    readonly at: number;
    readonly from: number;
    readonly to: number;
  }[];
  /** A line being made, drawn through these points while the pointer is
   *  held: a connection from the end that stays to where it would end.
   *  With `into`, what it lands on is outlined as the end of a line being
   *  drawn is. */
  readonly preview?: readonly Point[];
  /** The words for this landing: shown while held, at the stop when
   *  there is one and else at the grip (the handle dragged, or the
   *  pointer), and said at the drop. A live move that changed nothing
   *  says nothing. */
  readonly word?: string;
  /** Words said at the drop and never shown while held: after the name
   *  of the step the drop ran, for what else it did, and alone where it
   *  ran nothing. A landing with a `word` says that alone. */
  readonly also?: string;
}

/** The way an arrow key points. */
export type Way = 'left' | 'right' | 'up' | 'down';

/**
 * One way a person may move a kind's things by hand. The kind answers
 * what a drop would do; the editor keeps the rest: when a drag starts,
 * touch, Escape, the one undo step, locks and abilities.
 */
export interface Move {
  /** Which elements this move is for. Absent: the unit's nodes of the
   *  shape the kind's node type of the move's own name has (`moves.event`
   *  with `nodes.event`), and every node of the unit when the kind has
   *  no node type of that name. */
  of?(
    element: DiagramNode | DiagramEdge | DiagramGroup,
    ctx: KindContext
  ): boolean;
  /** What is pressed to start it: `body` for the thing itself, the name
   *  of a part its shape is hit by (a lifeline's `stem`, or a part of a
   *  host's shape given a `name`, `ShapePart.name`), or the `grip`
   *  of a handle the kind shows by the thing (`Kind.handles`). Absent:
   *  `body`, which is every part no other move of the kind names. */
  readonly grip?: string;
  /** Whether each frame's landing is run as the pointer moves, all as
   *  one undo step, where otherwise only the drop's is. A function is
   *  asked once at the press, for a move that is live only where its
   *  unit can be laid out at once. Absent: false. */
  readonly live?: boolean | ((ctx: KindContext, ids: readonly Id[]) => boolean);
  /** The editor's switches this move needs on, by name (`connect`,
   *  `move`; the `Ability` names of `@drawsmith/core/edit`): with one of
   *  them off a press is not this move's, and nothing of it is shown.
   *  What a landing runs is refused by the switches of its commands
   *  whatever is said here. Absent: none. */
  readonly needs?: readonly string[];
  /** Whether a drag begun with Alt held lands copies. The move is then
   *  asked as ever, with `pointer.copy` true, to show where a copy would
   *  land. At the drop the things are copied where they stand and `land`
   *  is asked once more with the copies as `ids`: what that landing runs
   *  places them, the copying and the placing one undo step, and the
   *  copies are selected. Absent or false: a press with Alt held is not
   *  this move's. A drag that lands copies is never live. */
  readonly copies?: boolean;
  /** What a drop here would do, asked once a frame while dragging. `ids`
   *  are the selected things the move is for, the pressed one first; a
   *  locked one among the others is left out. Null: a drop here changes
   *  nothing. */
  land(ctx: KindContext, ids: readonly Id[], pointer: Pointer): Landing | null;
  /** What one press of an arrow key does, as a landing. `far` is whether
   *  Shift is held with it, for a move with a second thing an arrow can
   *  reach, and `by` is how far one press of the chord goes in the
   *  diagram's units (a unit, more with Shift, a cell where the grid is
   *  kept to), for a move that goes by a distance. Absent: the move has
   *  no keys. */
  step?(
    ctx: KindContext,
    ids: readonly Id[],
    way: Way,
    far: boolean,
    by: number
  ): Landing | null;
  /** Which of the editor's two arrow chords drives `step`: the one that
   *  moves, or the one that resizes. Absent: `move` for a `body` grip,
   *  `resize` for any other grip. */
  readonly keys?: 'move' | 'resize';
  /** The cursor over the part that starts it, and while it is dragged:
   *  `connect` for the editor's own cursor of a line being drawn, or a
   *  cursor as CSS names one (`ns-resize`). Absent: the editor's own for
   *  a thing that is taken hold of. */
  readonly cursor?: string;
  /** Whether Shift held while dragging keeps `pointer.by` to one axis,
   *  the one the pointer has gone further along. Absent or true: it
   *  does. False: Shift changes nothing for this move, as for one that
   *  only ever goes one way, which the lock would hold still while the
   *  pointer strays further across than along. */
  readonly oneAxis?: boolean;
}

/** The node being added to a unit of a kind: what the palette, the tool
 *  rail or a connection point would add, before it has an id. */
export interface AddedNode {
  /** Its shape. Absent: the default shape. */
  readonly shape?: string;
  /** Its text. Absent: none. */
  readonly label?: string;
  /** Whatever else what adds it gave it, as a node holds it (a style, an
   *  icon): pass the whole object on to the command that adds it. */
  readonly [field: string]: unknown;
}
