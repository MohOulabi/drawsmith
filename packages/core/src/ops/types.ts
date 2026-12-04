/**
 * Ops: the changes `applyOps` makes to a document.
 *
 * These interfaces are the documentation of the op format, as `model/types.ts`
 * is of the document; the published JSON Schema of ops carries these comments
 * as its descriptions. An op is plain JSON, so any program can write it, an API
 * can carry it and a history can store it.
 *
 * Rules that hold for every op:
 *
 * - **Ids alone.** An op names elements by id. Nodes, groups and edges share
 *   one id space, so an id says what it names; nothing reads meaning into an
 *   id.
 * - **Ids are stable.** No op changes an element's id. A new element keeps the
 *   id it was given, or gets a fresh one (see `CreatedId`).
 * - **A valid document stays valid.** An op that would make the document
 *   invalid is refused, with a path, a stable code and a message.
 * - **A batch is atomic.** `applyOps` applies a list of ops in order. Either
 *   every op applies, or none does and the document is returned untouched.
 * - **Element content is read tolerantly.** What an op says a node, edge or
 *   group holds is read the way `coerceDoc` reads elements: a number written
 *   as a string, `text` for `label`, a style field on the element itself, and
 *   so on are repaired, and each repair is reported as a note. Fields and
 *   values this release does not know are kept under the element's
 *   `meta.$drawsmith`. The op itself (its `op`, ids, `at`, `to`, `by`) is
 *   read strictly.
 * - **`locked` is not enforced.** It tells the editor what the user may
 *   change by hand; ops and host code may change anything.
 * - **Defaults are never written.** No op adds a field only to state its
 *   default, so a document stays as small as its author made it.
 */

import type {
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Id,
} from '../model/types';

/** A node as an op gives it: a `DiagramNode` whose `id` may be left out, in
 *  which case one is minted. */
export interface NodeContent extends Omit<DiagramNode, 'id'> {
  /** The new node's id. Absent: minted (`n1`, `n2`, ... the first free). */
  id?: Id;
}

/** A group as an op gives it: a `DiagramGroup` whose `id` may be left out, in
 *  which case one is minted. */
export interface GroupContent extends Omit<DiagramGroup, 'id'> {
  /** The new group's id. Absent: minted (`g1`, `g2`, ... the first free). */
  id?: Id;
}

/** An edge as an op gives it: a `DiagramEdge` whose `id` may be left out, in
 *  which case one is minted. */
export interface EdgeContent extends Omit<DiagramEdge, 'id'> {
  /** The new edge's id. Absent: minted (`e1`, `e2`, ... the first free). */
  id?: Id;
}

/** The fields an `update` or `document` op sets, by name. */
export interface FieldValues {
  [field: string]: unknown;
}

/**
 * Adds one node, group or edge. Give exactly one of `node`, `group` and
 * `edge`. References in it (`group`, `lifeline`, `lifelineTo`, `from`,
 * `to`) must name elements that exist. Adding a message edge keeps every message index
 * in the document pointing at the same messages (see `ReorderOp`).
 */
export interface AddOp {
  op: 'add';
  /** The node to add. */
  node?: NodeContent;
  /** The group to add. A document without `groups` gets the list. */
  group?: GroupContent;
  /** The edge to add. `connect` says the same thing more briefly. */
  edge?: EdgeContent;
  /** Where in its list (`nodes`, `groups` or `edges`) the element goes, from
   *  0 to the list's length. Array order is paint order, and for messages
   *  time order. Absent: at the end. */
  at?: number;
}

/**
 * Adds an edge from one element to another: the same as `add` with an
 * `edge`, written the way one says it. `{ "op": "connect", "from": "api",
 * "to": "queue" }` draws an arrow from `api` to `queue` with a minted id.
 */
export interface ConnectOp {
  op: 'connect';
  /** Id of the node or group the edge starts at. Required. */
  from: Id;
  /** Id of the node or group the edge ends at. Required. */
  to: Id;
  /** The edge's other fields (an `id`, a `label`, ports, a `variant`, ...),
   *  without `from` and `to`. Absent: none. */
  edge?: Omit<EdgeContent, 'from' | 'to'>;
  /** Where in `edges` the edge goes, from 0 to its length. Absent: at the
   *  end. */
  at?: number;
}

/**
 * Changes some fields of one element and leaves the rest as they are.
 *
 * `unset` is applied first, then `set`. A field set to `null` is cleared, as
 * if it were listed in `unset`. `style` and `meta` are merged one level deep:
 * `"set": { "style": { "color": "rose" } }` changes the colour and keeps the
 * rest of the style; `"unset": ["style.fill"]` clears one style field. Keys
 * in `set` are field names and never dotted paths: `"meta.owner"` is
 * refused, and is written `"set": { "meta": { "owner": "payments" } }`. A
 * value that cannot be used is left out with a note, so the field takes its
 * default, exactly as `coerceDoc` would treat it.
 *
 * - `id` cannot change.
 * - A node's `x` and `y` are set or cleared together, and so are a group's
 *   `x`, `y`, `w` and `h`; an update that would leave them half set is
 *   refused.
 * - Setting an edge's `from` or `to` to another element reconnects that end
 *   and clears that end's port (`fromPort` or `toPort`) and place (`fromAt`
 *   or `toAt`), and the edge's `waypoints`, each unless the same update
 *   sets it.
 * - Changing or clearing an end's port clears its place, unless the same
 *   update sets it.
 * - Changing a node's `shape` does not touch the ports of its edges.
 * - A node's `shape` cannot change away from `lifeline` while other nodes are
 *   pinned to it (through `lifeline` or `lifelineTo`).
 * - Changing an edge's `variant` to or from `message` adds it to or takes it
 *   out of the message order, and message indices follow.
 */
export interface UpdateOp {
  op: 'update';
  /** The element to change. */
  id: Id;
  /** Fields to set, by name, with their new values. Names are never
   *  dotted: nest the value instead. */
  set?: FieldValues;
  /** Fields to clear, by name: `label`, or one level into `style` or `meta`
   *  (`style.fill`, `meta.acme`). */
  unset?: string[];
}

/**
 * Replaces one element with new content, keeping its place in its list. Give
 * exactly one of `node`, `group` and `edge`, with the id of an element of
 * that kind. Fields the content leaves out are cleared. Unlike `update`, it
 * applies no rule about ports: the content is taken as given. Inverses use it
 * to put an element back exactly as it was.
 */
export interface ReplaceOp {
  op: 'replace';
  /** The node's new content, `id` included. */
  node?: DiagramNode;
  /** The group's new content, `id` included. */
  group?: DiagramGroup;
  /** The edge's new content, `id` included. */
  edge?: DiagramEdge;
}

/**
 * Removes one element and what depends on it. What goes with it:
 *
 * - a node takes with it the edges that start or end at it, and the nodes
 *   pinned to it through `lifeline` or `lifelineTo` (with their edges, and
 *   so on);
 * - a group is dissolved as `ungroup` does: its members and nested groups
 *   stay, one level up, and only the edges that end on the group itself go;
 * - an edge goes alone; removing a message keeps every message index pointing
 *   at the same messages, and an index that named the removed message names
 *   the one that takes its place.
 */
export interface RemoveOp {
  op: 'remove';
  /** The element to remove. */
  id: Id;
}

/**
 * Moves elements by an offset, as one rigid piece.
 *
 * - A listed node must have a position.
 * - A listed group moves its frame (when it has bounds), its nested groups,
 *   and every member node that has a position; members without one are left
 *   to layout.
 * - Nodes pinned through `lifeline` to a moved node move with it.
 * - An edge whose two ends both move keeps its shape: its `waypoints` and its
 *   `y` move too. Other edges are left as they are.
 * - Every resulting coordinate must stay within the format's limits.
 *
 * To put a single node at a given place, `update` its `x` and `y`.
 */
export interface MoveOp {
  op: 'move';
  /** The nodes and groups to move. At least one; no edges. */
  ids: Id[];
  /** The offset, in canvas units. */
  by: {
    /** Horizontal offset. Required. */
    x: number;
    /** Vertical offset. Required. */
    y: number;
  };
}

/**
 * Puts nodes and groups into a new group. Each listed node's or group's
 * `group` becomes the new group. The new group nests where the content's
 * `group` says, or, without one, where the listed elements already were when
 * they were all in the same place (so grouping inside a group stays inside
 * it), or at the top level. To move elements into a group that exists,
 * `update` their `group`.
 */
export interface GroupOp {
  op: 'group';
  /** The nodes and groups to put in the new group. At least one; no
   *  edges. */
  ids: Id[];
  /** The new group's fields. Absent: a group with a minted id and nothing
   *  else. */
  group?: GroupContent;
  /** Where in `groups` the new group goes. Absent: at the end. */
  at?: number;
}

/**
 * Dissolves a group: its member nodes and nested groups move one level up
 * (to the group's own `group`, or out of any group), the edges that end on
 * the group itself are removed, and the group goes. The same as `remove` on
 * a group.
 */
export interface UngroupOp {
  op: 'ungroup';
  /** The group to dissolve. */
  id: Id;
}

/**
 * Moves one element to another place in its own list. For nodes and edges
 * this is paint order. For a message edge it is also time order: every
 * message index in the document (`createAt`, `destroyAt`, `messageRange`,
 * fragment `branches`) keeps pointing at the same messages. A range keeps
 * the messages it covered; the moved message is inside a range exactly when
 * it lands between the range's first and last message.
 */
export interface ReorderOp {
  op: 'reorder';
  /** The element to move. */
  id: Id;
  /** Its new index in its list, from 0 to the list's length less one. */
  to: number;
}

/**
 * Changes the document's own fields (`kind`, `direction`, `layout`,
 * `background`, `$schema`, `meta`), with the same `set` and `unset` as
 * `update`, dotted keys in `set` refused as there. `version`, `nodes` and `edges` cannot be set; `groups` can only
 * be set to `[]` when the document has none, and unset when it is empty.
 */
export interface DocumentOp {
  op: 'document';
  /** Fields to set, by name, with their new values. Names are never
   *  dotted: nest the value instead (`"meta": { "editor": ... }`). */
  set?: FieldValues;
  /** Fields to clear, by name, or one level into `meta` (`meta.editor`). */
  unset?: string[];
  /** The order the document's keys are left in. Listed keys come first, in
   *  this order; the rest follow in their current order. Inverses use it to
   *  restore the document's bytes exactly. Absent: keys keep their order, and
   *  a new key goes at the end. */
  order?: string[];
}

/** One change to a document. */
export type Op =
  | AddOp
  | ConnectOp
  | UpdateOp
  | ReplaceOp
  | RemoveOp
  | MoveOp
  | GroupOp
  | UngroupOp
  | ReorderOp
  | DocumentOp;

/** The name of an op. */
export type OpName = Op['op'];
