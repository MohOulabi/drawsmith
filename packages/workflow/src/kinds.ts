/* Step kinds made ready: each kind becomes a host shape whose ports sit on
   the sides the flow comes from and goes to, and the kinds answer the
   questions a host asks about a step. Pure: the same kinds always make the
   same values. */

import {
  BUILTIN_DEFINITIONS,
  DIRECTIONS,
  type DiagramNode,
  portNameProblem,
  type ShapeDefinition,
  type ShapePort,
  type Side,
} from '@drawsmith/core';
import { stepCanConnect } from './connect';
import { readFlow, SIDES_BY_DIRECTION } from './flow';
import { mergeLabels } from './labels';
import { reachableRule, requiredPortsRule, rulePrefix } from './rules';
import type {
  Placed,
  PortsOf,
  StepIn,
  StepKindMap,
  StepKinds,
  StepKindsOptions,
  StepOut,
  StepPorts,
  StepSettings,
} from './types';

/** A host shape's name, as core reads one. */
const CUSTOM_NAME = /^custom:[A-Za-z0-9][A-Za-z0-9._:/-]{0,63}$/;

/** Core's rectangle, whose size and outline a kind takes by default. */
const RECT = BUILTIN_DEFINITIONS.find(
  d => d.name === 'rect'
) as ShapeDefinition;

/** A place along `side`, from 0 to 1, as a port's place on the box. */
function onSide(side: Side, at: number): { x: number; y: number } {
  if (side === 'left') return { x: 0, y: at };
  if (side === 'right') return { x: 1, y: at };
  if (side === 'top') return { x: at, y: 0 };
  return { x: at, y: 1 };
}

/** A plain object, as settings must be. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Every problem in the kinds' names and their fixed ports' names. */
function kindProblems(
  kinds: StepKindMap,
  prefix: string,
  options: StepKindsOptions
): string[] {
  const problems: string[] = [];
  if (
    options.direction !== undefined &&
    !(DIRECTIONS as readonly string[]).includes(options.direction)
  )
    problems.push(
      `direction ${JSON.stringify(options.direction)} is not one of ${DIRECTIONS.join(', ')}`
    );
  if (options.loops !== undefined && !['any', 'none'].includes(options.loops))
    problems.push(`loops ${JSON.stringify(options.loops)} is not any or none`);
  for (const [kind, def] of Object.entries(kinds)) {
    const shape = `${prefix}${kind}`;
    if (!CUSTOM_NAME.test(shape))
      problems.push(
        `${kind}: ${JSON.stringify(shape)} is not a valid custom: name`
      );
    const seen = new Set<string>();
    for (const side of ['ins', 'outs'] as const) {
      const list = def?.[side];
      if (list === undefined || typeof list === 'function') continue;
      list.forEach((port, i) => {
        const where = `${kind}.${side}[${i}]`;
        const name: unknown = port?.name;
        const problem = portNameProblem(name);
        if (problem)
          problems.push(
            `${where}: port name ${JSON.stringify(name)} ${problem}`
          );
        else if (seen.has(String(name).toLowerCase()))
          problems.push(`${where}: port name ${String(name)} is used twice`);
        else seen.add(String(name).toLowerCase());
      });
    }
  }
  return problems;
}

/** A list of ports with a place for each, the ports whose name is bad or
 *  taken (in `seen`) left out. */
function place<P extends { name: string; at?: number }>(
  list: readonly P[],
  seen: Set<string>
): Placed<P>[] {
  const kept = list.filter(p => {
    if (portNameProblem(p?.name)) return false;
    const key = p.name.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return kept.map((p, i) => ({
    ...p,
    at: p.at ?? (i + 1) / (kept.length + 1),
  }));
}

/**
 * Makes step kinds ready: a shape for each kind, `custom:<kind>` (or
 * `custom:<namespace>/<kind>`), with its ins on the side the flow comes
 * from and its outs on the side it goes to; the connection rule; the
 * reachable and required-ports rules; and the words. A step's kind is its
 * shape, and its settings are its node's `meta.settings`. Throws one error
 * naming every problem: a kind whose shape name is not a valid `custom:`
 * name, or a fixed port whose name breaks the port rule or is used twice
 * in one kind. Call it once and keep the result.
 */
export function defineStepKinds<const T extends StepKindMap>(
  kinds: T,
  options: StepKindsOptions = {}
): StepKinds<T> {
  const prefix =
    options.namespace === undefined
      ? 'custom:'
      : `custom:${options.namespace}/`;
  const problems = kindProblems(kinds, prefix, options);
  if (problems.length)
    throw new Error(
      `These step kinds cannot be used, so none were: ${problems.join('; ')}.`
    );
  const direction = options.direction ?? 'LR';
  const [inSide, outSide] = SIDES_BY_DIRECTION[direction];
  const labels = mergeLabels(options.labels);
  type Name = keyof T & string;
  const byShape = new Map<string, Name>();
  for (const kind of Object.keys(kinds)) byShape.set(`${prefix}${kind}`, kind);

  function kindOf(node: DiagramNode | undefined): Name | undefined {
    return node?.shape === undefined ? undefined : byShape.get(node.shape);
  }
  function settingsOf(node: DiagramNode): StepSettings {
    const kind = kindOf(node);
    if (kind === undefined) return {};
    const own = node.meta?.settings;
    // A kind's defaults are JSON as code writes it, read-only, and the
    // same values as a step's own.
    return {
      ...(kinds[kind]?.settings as StepSettings | undefined),
      ...(isRecord(own) ? (own as StepSettings) : {}),
    };
  }
  function listOf<P>(
    ports: PortsOf<P> | undefined,
    node: DiagramNode
  ): readonly P[] {
    if (ports === undefined) return [];
    if (typeof ports !== 'function') return ports;
    const list = ports(node, settingsOf(node));
    return Array.isArray(list) ? list : [];
  }
  function portsOf(node: DiagramNode): StepPorts {
    const kind = kindOf(node);
    if (kind === undefined) return { ins: [], outs: [] };
    const def = kinds[kind];
    const seen = new Set<string>();
    const ins = place<StepIn>(listOf(def?.ins, node), seen);
    const outs = place<StepOut>(listOf(def?.outs, node), seen);
    return { ins, outs };
  }
  function shapePorts(ports: StepPorts): ShapePort[] {
    return [
      ...ports.ins.map(p => ({
        name: p.name,
        ...onSide(inSide, p.at),
        dir: inSide,
      })),
      ...ports.outs.map(p => ({
        name: p.name,
        ...onSide(outSide, p.at),
        dir: outSide,
      })),
    ];
  }
  function labelOf(kind: keyof T & string, port?: string): string {
    if (port === undefined) return labels.kinds[kind] ?? kind;
    return labels.ports[`${kind}.${port}`] ?? labels.ports[port] ?? port;
  }

  const shapes: ShapeDefinition[] = Object.entries(kinds).map(([kind, def]) => {
    const name: `custom:${string}` = `${prefix as 'custom:'}${kind}`;
    const fixed =
      typeof def?.ins !== 'function' && typeof def?.outs !== 'function';
    // A node of the kind with no id, for ports that are the same for
    // every step of it.
    const any: DiagramNode = { id: '', shape: name };
    return {
      size: RECT.size,
      outline: RECT.outline,
      ...def?.shape,
      name,
      ports: fixed
        ? shapePorts(portsOf(any))
        : (node: DiagramNode) => shapePorts(portsOf(node)),
    };
  });

  const made: {
    -readonly [K in keyof StepKinds<T>]: StepKinds<T>[K];
  } = {
    byName: kinds,
    pack: { shapes, rules: [] },
    canConnect: () => true,
    labels,
    direction,
    kindOf: kindOf as StepKinds<T>['kindOf'],
    portsOf,
    settingsOf,
    newStep(kind, fields = {}) {
      const def = shapes.find(s => s.name === `${prefix}${kind}`);
      if (!def) throw new Error(`newStep: no step kind is named ${kind}`);
      return {
        shape: def.name as `custom:${string}`,
        w: def.size.w,
        h: def.size.h,
        label: labelOf(kind),
        ...fields,
      };
    },
    freePorts(doc, step, without) {
      const node = doc.nodes.find(n => n.id === step);
      if (!node) return { ins: [], outs: [] };
      const flow = readFlow(made as StepKinds, doc);
      const room = (list: readonly { id: string }[], max: number | undefined) =>
        max === undefined || list.filter(e => e.id !== without).length < max;
      const { ins, outs } = portsOf(node);
      return {
        ins: ins.filter(p => room(flow.in(step, p.name), p.maxEdges)),
        outs: outs.filter(p => room(flow.out(step, p.name), p.maxEdges)),
      };
    },
    labelOf,
  };
  const ready = made as StepKinds<T>;
  const rulesPrefix = rulePrefix(ready, options.namespace);
  made.canConnect = stepCanConnect(ready, options.loops ?? 'any');
  made.pack = {
    shapes,
    rules: [
      reachableRule(ready, rulesPrefix),
      requiredPortsRule(ready, rulesPrefix),
    ],
  };
  return ready;
}
