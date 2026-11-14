/* The one place a command meets the editor's policy: `store.run`, the
   hooks that say whether a command is enabled and the editing session all
   ask here, so each gets the same answer. */

import {
  type AddConnectedNodeArgs,
  connectedNodePlan,
} from '../commands/add-connected';
import { contextFor, lookup } from '../commands/model';
import {
  ABILITIES,
  ABILITY_COMMANDS,
  type Ability,
  askCanConnect,
  type CanConnectQuestion,
  type ConnectionEnd,
  PATCH_FIELDS,
  policyAllows,
} from '../commands/policy';
import type { Command, CommandContext, CommandResult } from '../commands/types';
import type { Id } from '../model/types';
import { BUILTIN_COMMANDS } from '../parts/commands';

/** Why the policy keeps a command from running. */
export type PolicyRefusal =
  /** The editor is read-only. */
  | { readonly by: 'readOnly' }
  /** A switch the command needs is off. */
  | { readonly by: 'ability'; readonly ability: Ability }
  /** The host's `canConnect` said no to this connection. */
  | {
      readonly by: 'canConnect';
      readonly from: ConnectionEnd;
      readonly to: ConnectionEnd;
      /** The host's reason, if it gave one. */
      readonly reason: string | undefined;
    };

let builtinNames: Map<unknown, string> | undefined;

/** The built-in name of `command`, if it is one. */
export function builtinName(command: unknown): string | undefined {
  builtinNames ??= new Map(
    Object.entries(BUILTIN_COMMANDS).map(([name, run]) => [run, name])
  );
  return builtinNames.get(command);
}

let governing: Map<string, Ability> | undefined;

/** The switch that governs the built-in command `name`, if any. */
function abilityOf(name: string): Ability | undefined {
  if (!governing) {
    governing = new Map();
    for (const a of ABILITIES)
      for (const n of ABILITY_COMMANDS[a]) governing.set(n, a);
  }
  return governing.get(name);
}

type Rec = Record<string, unknown>;

const record = (v: unknown): Rec =>
  typeof v === 'object' && v !== null ? (v as Rec) : {};

const str = (v: unknown): string | undefined =>
  typeof v === 'string' ? v : undefined;

/** The connection a connecting command would make, as `canConnect` is
 *  asked about it; null when it would make none. */
function connection(
  ctx: CommandContext,
  name: string,
  args: unknown
): CanConnectQuestion | null {
  const a = record(args);
  const doc = ctx.doc;
  const isNode = (id: Id | undefined): id is Id =>
    id !== undefined && lookup(doc, id) !== undefined;
  if (name === 'addConnectedNode') {
    // Planned with the default ids, so the command's own run still names
    // its node as it would have.
    const plan = connectedNodePlan(
      contextFor(doc, {
        selection: ctx.selection,
        entered: ctx.entered,
        policy: ctx.policy,
      }),
      a as unknown as AddConnectedNodeArgs
    );
    if (!plan) return null;
    return {
      from: { id: plan.from, port: plan.edge.fromPort },
      to: { id: plan.node.id, port: plan.edge.toPort },
      dragging: 'to',
      doc: { ...doc, nodes: [...doc.nodes, plan.node] },
    };
  }
  if (name === 'moveUnder' || name === 'indent' || name === 'outdent') {
    // The line the move starts at a new parent, as its ops say.
    const run = BUILTIN_COMMANDS[name] as Command<unknown>;
    for (const op of run(ctx, args).ops) {
      if (op.op === 'connect')
        return {
          from: { id: op.from },
          to: { id: op.to },
          dragging: 'from',
          doc,
        };
      if (op.op !== 'update') continue;
      const from = str(op.set?.from);
      const line = from === undefined ? undefined : lookup(doc, op.id);
      if (from !== undefined && line?.kind === 'edge')
        return {
          from: { id: from },
          to: { id: line.el.to, port: line.el.toPort },
          dragging: 'from',
          edge: line.el,
          doc,
        };
    }
    return null;
  }
  if (name === 'connect' || name === 'connectSelected') {
    const [s0, s1] = ctx.selection;
    const from = name === 'connect' ? str(a.from) : s0;
    const to = name === 'connect' ? str(a.to) : s1;
    if (!isNode(from) || !isNode(to)) return null;
    const edge = record(a.edge);
    return {
      from: { id: from, port: str(edge.fromPort) },
      to: { id: to, port: str(edge.toPort) },
      dragging: 'to',
      doc,
    };
  }
  // reconnect
  const found = lookup(doc, str(a.id) ?? '');
  const target = str(a.target);
  if (found?.kind !== 'edge' || !isNode(target)) return null;
  const e = found.el;
  const moving: ConnectionEnd = { id: target, port: str(a.port) };
  return a.end === 'from'
    ? {
        from: moving,
        to: { id: e.to, port: e.toPort },
        dragging: 'from',
        edge: e,
        doc,
      }
    : {
        from: { id: e.from, port: e.fromPort },
        to: moving,
        dragging: 'to',
        edge: e,
        doc,
      };
}

/**
 * Why the editor's policy keeps `command` from running with `args` in
 * `ctx`, or null when it may run (always, when the context ignores the
 * policy). A command it refuses gives no ops. Read-only refuses every
 * command; a built-in command is refused while the switch that governs it
 * is off (`patch` by the fields it sets), and a connecting one when the
 * host's `canConnect` says no. Locks are the commands' own business.
 * @internal
 */
export function policyRefusal(
  ctx: CommandContext,
  command: unknown,
  args: unknown
): PolicyRefusal | null {
  if (ctx.ignorePolicy) return null;
  const policy = ctx.policy;
  if (policy.readOnly === true) return { by: 'readOnly' };
  const name = builtinName(command);
  if (name === undefined) return null;
  if (name === 'patch') {
    const set = record(record(args).set);
    for (const a of ABILITIES)
      if (
        !policyAllows(policy, a) &&
        PATCH_FIELDS[a].some(k => Object.hasOwn(set, k))
      )
        return { by: 'ability', ability: a };
    return null;
  }
  const ability = abilityOf(name);
  if (ability === undefined) return null;
  if (!policyAllows(policy, ability)) return { by: 'ability', ability };
  if (ability !== 'connect' || !policy.canConnect) return null;
  const q = connection(ctx, name, args);
  if (!q) return null;
  const said = askCanConnect(policy.canConnect, q);
  return said === true
    ? null
    : { by: 'canConnect', from: q.from, to: q.to, reason: said || undefined };
}

const NOTHING: CommandResult = { ops: [] };

/** Runs `command` in `ctx` as `store.run` does: nothing when the policy
 *  refuses it (see `policyRefusal`), else what the command gives.
 *  @internal */
export function runUnderPolicy<A>(
  ctx: CommandContext,
  command: Command<A>,
  args: A
): CommandResult {
  return policyRefusal(ctx, command, args) ? NOTHING : command(ctx, args);
}
