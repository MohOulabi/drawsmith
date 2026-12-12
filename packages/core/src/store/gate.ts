/* The one place a command meets the editor's policy: `store.run`, the
   hooks that say whether a command is enabled and the editing session all
   ask here, so each gets the same answer. */

import {
  type AddConnectedNodeArgs,
  connectedNodePlan,
} from '../commands/add-connected';
import { connectRuleOf } from '../commands/connect-rule';
import type { TargetArgs } from '../commands/elements';
import { type MergeEndsArgs, mergeable, reversible } from '../commands/ends';
import {
  type AskedResizeArgs,
  type MoveArgs,
  moveQuestion,
  resizeQuestion,
} from '../commands/geometry';
import { contextFor, lookup, targets } from '../commands/model';
import {
  ABILITIES,
  ABILITY_COMMANDS,
  type Ability,
  askCanConnect,
  askOnMove,
  askOnResize,
  type CanConnectQuestion,
  type ConnectionEnd,
  type OnMove,
  type OnResize,
  PATCH_FIELDS,
  policyAllows,
} from '../commands/policy';
import type { Command, CommandContext, CommandResult } from '../commands/types';
import type { Id } from '../model/types';
import { BUILTIN_COMMANDS, kindFormOf } from '../parts/commands';

/** Why the policy keeps a command from running. */
export type PolicyRefusal =
  /** The editor is read-only. */
  | { readonly by: 'readOnly' }
  /** A switch the command needs is off. */
  | { readonly by: 'ability'; readonly ability: Ability }
  /** The host's `canConnect`, or a kind's, said no to this connection. */
  | {
      readonly by: 'canConnect';
      readonly from: ConnectionEnd;
      readonly to: ConnectionEnd;
      /** The host's reason, if it gave one. */
      readonly reason: string | undefined;
    }
  /** The host's `onMove` refused the move. */
  | { readonly by: 'onMove' }
  /** The host's `onResize` refused the resize. */
  | { readonly by: 'onResize' }
  /** The host's `canChange`, or an extension's, refused the change. */
  | {
      readonly by: 'canChange';
      /** The reason given, if one was. */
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

/** One connection a command would make, as `canConnect` is asked about
 *  it, with the line it belongs to when the command acts on several. */
interface Asked {
  question: CanConnectQuestion;
  line?: Id;
}

/** The connections a connecting command would make with `args`, as
 *  `canConnect` is asked about them: one for each command but
 *  `reverseEdge`, which asks once for each line it would turn round.
 *  Empty when it would make none. */
function connections(
  ctx: CommandContext,
  name: string,
  args: unknown
): Asked[] {
  const a = record(args);
  const doc = ctx.doc;
  const isNode = (id: Id | undefined): id is Id =>
    id !== undefined && lookup(doc, id) !== undefined;
  switch (name) {
    case 'addConnectedNode': {
      // Planned with the default ids, so the command's own run still names
      // its node as it would have.
      const plan = connectedNodePlan(
        contextFor(doc, {
          selection: ctx.selection,
          entered: ctx.entered,
          policy: ctx.policy,
          layouts: ctx.layouts,
          defaultLayout: ctx.defaultLayout,
          kinds: ctx.kinds,
        }),
        args as AddConnectedNodeArgs
      );
      // A new root of a tree is reached by no line.
      if (!plan?.edge) return [];
      return [
        {
          question: {
            from: { id: plan.from, port: plan.edge.fromPort },
            to: { id: plan.node.id, port: plan.edge.toPort },
            dragging: 'to',
            doc: { ...doc, nodes: [...doc.nodes, plan.node] },
          },
        },
      ];
    }
    case 'moveUnder':
    case 'indent':
    case 'outdent': {
      // The line the move starts at a new parent, as its ops say.
      const run = BUILTIN_COMMANDS[name] as Command<unknown>;
      for (const op of run(ctx, args).ops) {
        if (op.op === 'connect')
          return [
            {
              question: {
                from: { id: op.from },
                to: { id: op.to },
                dragging: 'from',
                doc,
              },
            },
          ];
        if (op.op !== 'update') continue;
        const from = str(op.set?.from);
        const line = from === undefined ? undefined : lookup(doc, op.id);
        if (from !== undefined && line?.kind === 'edge')
          return [
            {
              question: {
                from: { id: from },
                to: { id: line.el.to, port: line.el.toPort },
                dragging: 'from',
                edge: line.el,
                doc,
              },
            },
          ];
      }
      return [];
    }
    case 'connect':
    case 'addMessage':
    case 'connectSelected': {
      const [s0, s1] = ctx.selection;
      const from = name === 'connectSelected' ? s0 : str(a.from);
      const to = name === 'connectSelected' ? s1 : str(a.to);
      if (!isNode(from) || !isNode(to)) return [];
      const edge = record(a.edge);
      return [
        {
          question: {
            from: { id: from, port: str(edge.fromPort) },
            to: { id: to, port: str(edge.toPort) },
            dragging: 'to',
            doc,
          },
        },
      ];
    }
    case 'reconnect': {
      const found = lookup(doc, str(a.id) ?? '');
      const target = str(a.target);
      if (found?.kind !== 'edge' || !isNode(target)) return [];
      const e = found.el;
      const moving: ConnectionEnd = { id: target, port: str(a.port) };
      return [
        {
          question:
            a.end === 'from'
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
                },
        },
      ];
    }
    case 'reverseEdge': {
      // Each line it would turn round, asked about the other way round.
      const out: Asked[] = [];
      for (const e of reversible(ctx, args as TargetArgs)) {
        out.push({
          line: e.id,
          question: {
            from: { id: e.to, port: e.toPort },
            to: { id: e.from, port: e.fromPort },
            dragging: 'to',
            edge: e,
            doc,
          },
        });
      }
      return out;
    }
    case 'mergeEnds': {
      // Each end the merge would put on another side or port, asked
      // about as moving that end there.
      const out: Asked[] = [];
      for (const w of mergeable(ctx, args as MergeEndsArgs)) {
        const found = lookup(doc, w.id);
        if (found?.kind !== 'edge') continue;
        const e = found.el;
        const node = w.end === 'from' ? e.from : e.to;
        if ((w.end === 'from' ? e.fromPort : e.toPort) === w.port) continue;
        const moving: ConnectionEnd = { id: node, port: w.port };
        out.push({
          line: e.id,
          question:
            w.end === 'from'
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
                },
        });
      }
      return out;
    }
    default:
      return [];
  }
}

/** What the gate says of one run: refused, or allowed with the arguments
 *  to run it with (narrowed when only some of its lines may be turned)
 *  and, when a kind gives its own form of the command for what it acts
 *  on, that form to run in its place. */
type Gate =
  | { refusal: PolicyRefusal }
  | { args: unknown; run?: Command<never> | undefined };

/** A kind's own form of the built-in command `name` for this run: the
 *  one of the kind in a unit of which everything the command acts on
 *  lies. `paste` acts where the selection is; the others on their
 *  targets, and on nothing when there are none. */
function kindForm(
  ctx: CommandContext,
  name: string | undefined,
  args: unknown
): ReturnType<typeof kindFormOf> {
  if (name === undefined || !ctx.kinds?.length) return undefined;
  const ids =
    name === 'paste'
      ? ctx.selection
      : targets(ctx, (record(args) as TargetArgs).ids);
  if (name !== 'paste' && ids.length === 0) return undefined;
  return kindFormOf(ctx.kinds, name, ctx.doc, ids);
}

/** The policy's answer for `command` run with `args` in `ctx`, `needs`
 *  being the switches its entry says it needs; see `policyRefusal`. */
function gate(
  ctx: CommandContext,
  command: unknown,
  args: unknown,
  needs: readonly Ability[] | undefined
): Gate {
  const name = builtinName(command);
  const form = kindForm(ctx, name, args);
  const g = policyGate(ctx, name, args, [
    ...(needs ?? []),
    ...(form?.needs ?? []),
  ]);
  return 'refusal' in g ? g : { args: g.args, run: form?.run };
}

/** The policy's answer alone, for the built-in command named `name` (or
 *  a command that is none) and the switches `needs`. */
function policyGate(
  ctx: CommandContext,
  name: string | undefined,
  args: unknown,
  needs: readonly Ability[]
): { refusal: PolicyRefusal } | { args: unknown } {
  if (ctx.ignorePolicy) return { args };
  const policy = ctx.policy;
  if (policy.readOnly === true) return { refusal: { by: 'readOnly' } };
  // What the command's entry says it needs, in the order of the switches,
  // so the reason is the same whatever order the entry names them in.
  if (needs.length)
    for (const a of ABILITIES)
      if (needs.includes(a) && !policyAllows(policy, a))
        return { refusal: { by: 'ability', ability: a } };
  if (name === undefined) return { args };
  if (name === 'patch') {
    const set = record(record(args).set);
    for (const a of ABILITIES)
      if (
        !policyAllows(policy, a) &&
        PATCH_FIELDS[a].some(k => Object.hasOwn(set, k))
      )
        return { refusal: { by: 'ability', ability: a } };
    return { args };
  }
  const ability = abilityOf(name);
  if (ability === undefined) return { args };
  if (!policyAllows(policy, ability))
    return { refusal: { by: 'ability', ability } };
  if (name === 'moveBy' && policy.onMove)
    return movePlaced(ctx, policy.onMove, args);
  if (ability === 'resize' && policy.onResize)
    return resizePlaced(ctx, policy.onResize, name, args);
  // The editor's own rule, then the rules of the kinds the line is in.
  const rule = connectRuleOf(policy.canConnect, ctx.kinds);
  if (ability !== 'connect' || !rule) return { args };
  const asked = connections(ctx, name, args);
  let refusal: PolicyRefusal | undefined;
  const refused = new Set<Id>();
  for (const { question, line } of asked) {
    const said = askCanConnect(rule, question);
    if (said === true) continue;
    refusal ??= {
      by: 'canConnect',
      from: question.from,
      to: question.to,
      reason: said || undefined,
    };
    if (line !== undefined) refused.add(line);
  }
  if (!refusal) return { args };
  // A command that acts on several lines runs on those allowed, and is
  // refused only when none is.
  if (refused.size === 0 || refused.size === asked.length) return { refusal };
  const a = args as TargetArgs;
  return {
    args: { ...a, ids: targets(ctx, a.ids).filter(id => !refused.has(id)) },
  };
}

/** `moveBy` with `args` as the host's `onMove` places it: refused, or
 *  moved by the offset from where it starts to the place it answers, in
 *  whole units. A drag's frames are not asked again: the editor asked
 *  about the drag's place itself. */
function movePlaced(
  ctx: CommandContext,
  onMove: OnMove,
  args: unknown
): { refusal: PolicyRefusal } | { args: unknown } {
  const a = record(args) as unknown as MoveArgs;
  if (a.source === 'pointer') return { args };
  const q = moveQuestion(ctx, a);
  if (!q) return { args };
  const said = askOnMove(onMove, { ...q, via: a.source ?? 'command' });
  if (said === false) return { refusal: { by: 'onMove' } };
  if (said.x === q.to.x && said.y === q.to.y) return { args };
  const by = {
    x: Math.round(said.x - q.from.x),
    y: Math.round(said.y - q.from.y),
  };
  return { args: { ...a, by, grid: false } };
}

/** The resize command `name` with `args` as the host's `onResize` sizes
 *  it: refused, or run with the boxes it answers. A drag's frames are not
 *  asked again: the editor asked about the drag's boxes itself. Commands
 *  the resize switch governs that `onResize` does not ask about (a
 *  sequence diagram's bars and fragments) run as given. */
function resizePlaced(
  ctx: CommandContext,
  onResize: OnResize,
  name: string,
  args: unknown
): { refusal: PolicyRefusal } | { args: unknown } {
  const a = record(args) as AskedResizeArgs;
  if (a.source === 'pointer') return { args };
  const q = resizeQuestion(ctx, name, args);
  if (!q) return { args };
  const said = askOnResize(onResize, { ...q, via: a.source ?? 'command' });
  if (said === false) return { refusal: { by: 'onResize' } };
  if (Object.keys(said).length === 0) return { args };
  return { args: { ...record(args), answered: said } };
}

/**
 * Why the editor's policy keeps `command` from running with `args` in
 * `ctx`, or null when it may run (always, when the context ignores the
 * policy). A command it refuses gives no ops. Read-only refuses every
 * command; a built-in command is refused while the switch that governs it
 * is off (`patch` by the fields it sets), and a connecting one when the
 * host's `canConnect` says no. `moveBy` is refused when the host's
 * `onMove` says no, and runs by the place it answers otherwise; a resize
 * command likewise by the host's `onResize`. `reverseEdge` asks for each line and is
 * refused only when every line is; `runUnderPolicy` runs it on the lines
 * allowed. A host's command is refused the same way while a switch it
 * says it needs (`needs`, its entry's) is off, and by nothing but
 * read-only when it says none. A kind's own form of a built-in command
 * (`KindCommands`) is refused as the built-in is, and also while a switch
 * it says it needs is off. Locks are the commands' own business.
 * @internal
 */
export function policyRefusal(
  ctx: CommandContext,
  command: unknown,
  args: unknown,
  needs?: readonly Ability[]
): PolicyRefusal | null {
  const g = gate(ctx, command, args, needs);
  return 'refusal' in g ? g.refusal : null;
}

/** Runs `command` in `ctx` as `store.run` does: nothing, with the
 *  reason, when the policy refuses it (see `policyRefusal`), else what
 *  the command gives, or what a kind's own form of it gives where one
 *  applies (`KindCommands`).
 *  @internal */
export function runUnderPolicy<A>(
  ctx: CommandContext,
  command: Command<A>,
  args: A,
  needs?: readonly Ability[]
): CommandResult & { readonly refusal?: PolicyRefusal } {
  const g = gate(ctx, command, args, needs);
  if ('refusal' in g) return { ops: [], refusal: g.refusal };
  return ((g.run as Command<A> | undefined) ?? command)(ctx, g.args as A);
}
