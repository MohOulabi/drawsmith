import type { CoerceNote } from '../coerce/notes';
import type { DiagramDoc, Id } from '../model/types';
import type { Op } from './types';

/** Stable codes for why `applyOps` refused a batch. Tools may branch on
 *  these; messages may change. */
export const OP_CODES = [
  /** The ops are not a list, an op is not an object, its `op` is not one of
   *  the op names, or one of its own fields is missing, unknown or of the
   *  wrong form. */
  'invalid-op',
  /** The id names no element. */
  'not-found',
  /** The id names an element of a kind the op does not take (moving an
   *  edge, grouping an edge, replacing a node with edge content). */
  'wrong-kind',
  /** A new element's id is already used by another element. */
  'duplicate-id',
  /** A new element's id is longer than the format allows. */
  'invalid-id',
  /** The op tries to change an element's id. */
  'immutable-id',
  /** An edge lacks `from` or `to`. */
  'required',
  /** A reference (`from`, `to`, `group`, `parent`, `lifeline`,
   *  `lifelineTo`) names no element. */
  'unknown-reference',
  /** A reference names an element of the wrong kind: an edge end on an edge,
   *  a `group` or `parent` that is not a group, a `lifeline` or `lifelineTo`
   *  that is not a lifeline node. */
  'wrong-reference',
  /** The op would make group nesting loop back on itself. */
  'group-cycle',
  /** The op would leave a node with `x` but not `y`, or `y` but not `x`. */
  'incomplete-position',
  /** The op would leave a group with some of `x`, `y`, `w` and `h` but not
   *  all four. */
  'incomplete-bounds',
  /** The op would change the shape of a lifeline that other nodes are pinned
   *  to. */
  'lifeline-in-use',
  /** A node to move has no position. */
  'not-placed',
  /** An index (`at`, `to`) is outside its list, or a move would take a
   *  coordinate past the format's limits. */
  'out-of-range',
] as const;

/** A stable refusal code. */
export type OpCode = (typeof OP_CODES)[number];

/** Why a batch was refused. */
export interface OpIssue {
  /** Where, as a path into the list of ops: `[2].set.lifeline`. */
  path: string;
  /** What kind of problem it is. Stable across versions. */
  code: OpCode;
  /** A sentence for people and tools. Not stable. */
  message: string;
}

/** An element an op created, with the id it has. */
export interface CreatedId {
  /** Index of the op in the batch. */
  op: number;
  /** The new element's id: the one the op gave, or the one minted for it. */
  id: Id;
}

/** A batch that applied. */
export interface OpsApplied {
  ok: true;
  /** The new document. Elements no op touched are the same objects as in the
   *  input; the input is not changed. */
  doc: DiagramDoc;
  /** Ops that turn `doc` back into the input, deep-equal and with the same
   *  JSON bytes. Applying them gives an inverse of their own. */
  inverse: Op[];
  /** Every element the batch created (`add`, `connect`, `group`), in
   *  order. */
  created: CreatedId[];
  /** What was repaired in the ops' element content, as `coerceDoc` reports
   *  it, with paths into the list of ops. Ids minted for new elements are
   *  noted here too. */
  notes: CoerceNote[];
}

/** A batch that was refused. Nothing was applied. */
export interface OpsRefused {
  ok: false;
  /** The input document, unchanged. */
  doc: DiagramDoc;
  /** The first problem found. Ops after it were not read. */
  issue: OpIssue;
  /** Repairs noted before the refusal. */
  notes: CoerceNote[];
}

/** The result of `applyOps`. */
export type ApplyOpsResult = OpsApplied | OpsRefused;
