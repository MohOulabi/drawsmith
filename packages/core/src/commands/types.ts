import type { DiagramDoc, Id } from '../model/types';
import type { Op } from '../ops/types';
import type { HostLayouts } from '../parts/layouts';
import type { EditPolicy } from './policy';

/** The three kinds of element, which share one id namespace. */
export type ElementKind = 'node' | 'edge' | 'group';

/** Gives a new element an id that no element of the document uses yet. Each
 *  call returns a different id. */
export type NewId = (kind: ElementKind) => Id;

/** Makes the id source for one command run on `doc`. */
export type IdFactory = (doc: DiagramDoc) => NewId;

/**
 * What a command reads: the document, the selection and how to name new
 * elements. Plain data, so a command can run without a store. It carries
 * what the host says about layout (`layouts` and `defaultLayout`, as the
 * store holds them), so a command asks `editingOf(ctx.doc, id, ctx)` and
 * gets the answer the editor draws by.
 */
export interface CommandContext extends HostLayouts {
  /** The document the command's ops will be applied to. */
  readonly doc: DiagramDoc;
  /** The selected ids (nodes, edges and groups), in selection order. */
  readonly selection: readonly Id[];
  /** The group the user has entered, whose members are selected one by one
   *  instead of as the group. Null when none is. */
  readonly entered: Id | null;
  /** Names new elements. */
  readonly newId: NewId;
  /** What a person may do: the editor's policy, which commands obey
   *  (through `allows` and `isLocked`) unless `ignorePolicy` is set. */
  readonly policy: EditPolicy;
  /** When true, the policy does not apply: commands change locked
   *  elements and do what a switch that is off names. A program's own
   *  edits, never the interface's. */
  readonly ignorePolicy: boolean;
}

/**
 * What a command returns: the ops that make the change, and the selection
 * that follows it. An empty list of ops means there is nothing to do.
 */
export interface CommandResult {
  /** The ops, applied as one atomic batch. */
  readonly ops: readonly Op[];
  /** The selection after the change. Absent: the selection stays, less any
   *  element the ops removed. */
  readonly select?: readonly Id[];
}

/**
 * A command: the current state and some arguments in, a batch of ops and
 * the selection that follows out. It reads nothing else and changes
 * nothing, so it can be tested without a store, run by a host or an agent,
 * and given by a host as one of its own `commands`.
 */
export type Command<A> = (ctx: CommandContext, args: A) => CommandResult;
