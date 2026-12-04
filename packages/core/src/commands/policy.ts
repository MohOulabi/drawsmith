/* What a person may do in an editor, said once and held by the store: a
   switch for each ability, a read-only mode, and the host's answer about connections.
   Every route a person has (a key, a pointer, a hook, a control, a
   command) reads it from there, so each gets the same answer. */

import type { DiagramDoc, DiagramEdge, Id } from '../model/types';
import type { CommandContext } from './types';

/** The things a person can be kept from doing, each a switch. */
export const ABILITIES: readonly [
  'move',
  'resize',
  'rotate',
  'connect',
  'editText',
  'delete',
] = ['move', 'resize', 'rotate', 'connect', 'editText', 'delete'];

/** One of the switches. */
export type Ability = (typeof ABILITIES)[number];

/** The switches: each is on unless given as false. */
export type Abilities = { readonly [K in Ability]?: boolean | undefined };

/** Each switch as it stands, with `readOnly` turning every one off. */
export type AbilitiesInForce = { readonly [K in Ability]: boolean } & {
  /** True when the editor is read-only. */
  readonly readOnly: boolean;
};

/**
 * Which built-in commands each switch turns off: while a switch is off,
 * each command listed under it gives no ops, the way a command on a
 * locked element gives none. `patch`, the field setter, is governed field
 * by field instead (see `PATCH_FIELDS`). Every other built-in command is
 * governed by none of the switches: adding (`addNode`, `addChild`,
 * `addSibling`, `paste`, `duplicate`, `insertTemplate`), reordering a
 * tree's branches (`moveSibling`), structure (`group`, `ungroup`, `frameSelection`,
 * `setGroup`), paint order, style, hiding, locking, backdrops (`setBackdrop`),
 * folding a frame and the document's own settings. `readOnly` turns those off too.
 */
export const ABILITY_COMMANDS: {
  readonly [K in Ability]: readonly string[];
} = {
  move: [
    'moveBy',
    'align',
    'distribute',
    'tidy',
    'tidySelection',
    'autoLayout',
    'autoLayoutSelection',
    'setMessageY',
    'moveMessage',
    'moveLifeline',
    'moveLane',
    'addWaypoint',
    'moveWaypoint',
    'removeWaypoint',
    'setWaypoints',
    'clearWaypoints',
    'setLabelAt',
  ],
  resize: ['resize', 'resizeSelection', 'resizeBy', 'matchSize'],
  rotate: ['rotate'],
  connect: [
    'connect',
    'addMessage',
    'reconnect',
    'connectSelected',
    'reverseEdge',
    'mergeEnds',
    'separateEnds',
    'addConnectedNode',
    'moveUnder',
    'indent',
    'outdent',
  ],
  editText: ['relabel', 'renameGroup', 'setRow', 'addRow', 'removeRow'],
  delete: ['deleteElements'],
};

/** The built-in commands that may take bends off lines a person bent, as
 *  they move, resize or lay out what the lines end at: their undo step
 *  counts the bends taken off (`StepName.bends`), and the session says
 *  so. @internal */
export const BEND_COMMANDS: ReadonlySet<string> = new Set([
  'moveBy',
  'resize',
  'resizeSelection',
  'resizeBy',
  'matchSize',
  'rotate',
  'align',
  'distribute',
  'tidy',
  'tidySelection',
  'autoLayout',
  'autoLayoutSelection',
  'moveLane',
]);

/** The fields `patch` sets that a switch governs: a patch that sets one
 *  of them gives no ops while its switch is off. */
export const PATCH_FIELDS: { readonly [K in Ability]: readonly string[] } = {
  move: ['x', 'y', 'waypoints', 'labelAt', 'labelOffset'],
  resize: ['w', 'h', 'stem'],
  rotate: ['angle'],
  connect: ['from', 'to', 'fromPort', 'toPort', 'fromAt', 'toAt'],
  editText: ['label', 'compartments'],
  delete: [],
};

/** One end of a connection: a node, and the side or named port offered,
 *  or none for the node's body (routing then chooses). */
export interface ConnectionEnd {
  readonly id: Id;
  readonly port?: string | undefined;
}

/** A connection `canConnect` is asked about. */
export interface CanConnectQuestion {
  /** Where the edge leaves. */
  readonly from: ConnectionEnd;
  /** Where it arrives. */
  readonly to: ConnectionEnd;
  /** The end the person is choosing: `to` for a new edge (and for
   *  `connectSelected`), the end being moved when an edge is
   *  reconnected. */
  readonly dragging: 'from' | 'to';
  /** The edge whose end is being moved, when it is a reconnection. */
  readonly edge?: DiagramEdge | undefined;
  /** The document as it is now; for a line to a node the same step adds
   *  (`addConnectedNode`), with that node in it. */
  readonly doc: DiagramDoc;
}

/** An answer to a yes-or-no question a host is asked: true for yes;
 *  false, or `{ allowed: false, reason }` with a short reason to show,
 *  for no. */
export type Answer =
  | boolean
  | { readonly allowed: boolean; readonly reason?: string | undefined };

/** Decides whether a connection may be made; see `CanConnectQuestion`.
 *  It asks about two ends, so it is a function of its own beside the
 *  switches. */
export type CanConnect = (question: CanConnectQuestion) => Answer;

/**
 * What a person may do, as every consumer that edits takes it under these
 * names: `createDiagramStore`, `createEditor`, `EditorRoot`, `Canvas` and
 * the design system's editor. The store holds it, and `store.run` obeys
 * it unless run with `ignorePolicy`.
 */
export interface EditPolicy {
  /** The switches, each on unless given as false. A command the
   *  switch governs (see `ABILITY_COMMANDS`) gives no ops while it is
   *  off, and the gesture or key that does the same does not start.
   *  Absent: every switch on. */
  abilities?: Abilities | undefined;
  /** Every ability off, and nothing a person does changes the document:
   *  no command run through `store.run` gives ops (a host's commands
   *  included), undo and redo do nothing, and paste, cut, import and drop
   *  change nothing. A program's own edits still work. */
  readOnly?: boolean | undefined;
  /** Which connections may be made: asked while an edge is dragged, on
   *  its drop, and by `connect`, `reconnect`, `connectSelected`,
   *  `addConnectedNode`, and the tree moves that start a line at a new
   *  parent (`moveUnder`, `indent`, `outdent`), run
   *  through the store. A function that throws counts as yes, with one
   *  warning. Absent: every connection, at no cost. */
  canConnect?: CanConnect | undefined;
}

/** The policy of a context or a store given none: everything allowed.
 *  @internal */
export const OPEN_POLICY: EditPolicy = Object.freeze({});

/** Each switch of `policy` as it stands. */
export function abilitiesOf(policy: EditPolicy): AbilitiesInForce {
  const ro = policy.readOnly === true;
  const on = (a: Ability) => !ro && policy.abilities?.[a] !== false;
  return {
    move: on('move'),
    resize: on('resize'),
    rotate: on('rotate'),
    connect: on('connect'),
    editText: on('editText'),
    delete: on('delete'),
    readOnly: ro,
  };
}

/** Whether `policy` lets a person do what `ability` names. */
export function policyAllows(policy: EditPolicy, ability: Ability): boolean {
  return policy.readOnly !== true && policy.abilities?.[ability] !== false;
}

/** Whether a command running in `ctx` may do what `ability` names: always
 *  when the context ignores the policy. */
export function allows(ctx: CommandContext, ability: Ability): boolean {
  return ctx.ignorePolicy || policyAllows(ctx.policy, ability);
}

/** Whether two policies say the same. @internal */
export function samePolicy(a: EditPolicy, b: EditPolicy): boolean {
  if ((a.readOnly === true) !== (b.readOnly === true)) return false;
  if (a.canConnect !== b.canConnect) return false;
  return ABILITIES.every(
    k => (a.abilities?.[k] !== false) === (b.abilities?.[k] !== false)
  );
}

const WARNED = new WeakSet<CanConnect>();

/**
 * Asks `canConnect` about `question`: true for yes, else the reason
 * (empty when none was given). A function that throws is taken as yes,
 * with one warning on the console for that function.
 * @internal
 */
export function askCanConnect(
  canConnect: CanConnect,
  question: CanConnectQuestion
): true | string {
  let answer: Answer;
  try {
    answer = canConnect(question);
  } catch (error) {
    if (!WARNED.has(canConnect)) {
      WARNED.add(canConnect);
      (
        globalThis as {
          console?: { warn?: (text: string, error: unknown) => void };
        }
      ).console?.warn?.('drawsmith: canConnect threw; taken as yes.', error);
    }
    return true;
  }
  if (answer === true || (typeof answer === 'object' && answer?.allowed))
    return true;
  return (typeof answer === 'object' && answer?.reason) || '';
}
