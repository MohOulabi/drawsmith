/* Step types made ready: each type becomes a host shape whose ports sit on
   the sides the flow comes from and goes to, and the types answer the
   questions a host asks about a step. Pure: the same types always make the
   same values. */

import {
  BUILTIN_DEFINITIONS,
  DIRECTIONS,
  type DiagramDoc,
  type DiagramNode,
  defineKind,
  type Id,
  type Kind,
  type KindNode,
  type KindRule,
  type NodeStyle,
  portNameProblem,
  type ShapeDefinition,
  type ShapePort,
  type Side,
} from '@drawsmith/core';
import { stepCanConnect } from './connect';
import { type Flow, readFlow, SIDES_BY_DIRECTION } from './flow';
import { mergeLabels } from './labels';
import { reachableRule, requiredPortsRule, rulePrefix } from './rules';
import type {
  DefineStepsOptions,
  Placed,
  PortsOf,
  StepIn,
  StepLine,
  StepOut,
  StepPorts,
  StepSettings,
  StepType,
  StepTypeMap,
  StepTypes,
} from './types';

/** A host shape's name, as core reads one. */
const CUSTOM_NAME = /^custom:[A-Za-z0-9][A-Za-z0-9._:/-]{0,63}$/;

/** Core's rectangle, whose size and outline a type takes by default. */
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

/** Every problem in the types' names and their fixed ports' names. */
function typeProblems(
  stepTypes: StepTypeMap,
  prefix: string,
  options: DefineStepsOptions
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
  for (const [stepType, def] of Object.entries(stepTypes)) {
    const shape = `${prefix}${stepType}`;
    if (!CUSTOM_NAME.test(shape))
      problems.push(
        `${stepType}: ${JSON.stringify(shape)} is not a valid custom: name`
      );
    const seen = new Set<string>();
    for (const side of ['ins', 'outs'] as const) {
      const list = def?.[side];
      if (list === undefined || typeof list === 'function') continue;
      list.forEach((port, i) => {
        const where = `${stepType}.${side}[${i}]`;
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
 * Makes step types ready: a shape for each type, `custom:<type>` (or
 * `custom:<namespace>/<type>`), with its ins on the side the flow comes
 * from and its outs on the side it goes to; the connection rule; the
 * reachable and required-ports rules; and the words. A step's type is its
 * shape, and its settings are its node's `meta.settings`. Throws one error
 * naming every problem: a type whose shape name is not a valid `custom:`
 * name, or a fixed port whose name breaks the port rule or is used twice
 * in one type. Call it once and keep the result.
 */
export function defineSteps<const T extends StepTypeMap>(
  stepTypes: T,
  options: DefineStepsOptions = {}
): StepTypes<T> {
  const prefix =
    options.namespace === undefined
      ? 'custom:'
      : `custom:${options.namespace}/`;
  const problems = typeProblems(stepTypes, prefix, options);
  if (problems.length)
    throw new Error(
      `These step types cannot be used, so none were: ${problems.join('; ')}.`
    );
  const direction = options.direction ?? 'LR';
  const [inSide, outSide] = SIDES_BY_DIRECTION[direction];
  const labels = mergeLabels(options.labels);
  type Name = keyof T & string;
  const byShape = new Map<string, Name>();
  for (const stepType of Object.keys(stepTypes))
    byShape.set(`${prefix}${stepType}`, stepType);

  function typeOf(node: DiagramNode | undefined): Name | undefined {
    return node?.shape === undefined ? undefined : byShape.get(node.shape);
  }
  function settingsOf(node: DiagramNode): StepSettings {
    const stepType = typeOf(node);
    if (stepType === undefined) return {};
    const own = node.meta?.settings;
    // A type's defaults are JSON as code writes it, read-only, and the
    // same values as a step's own.
    return {
      ...(stepTypes[stepType]?.settings as StepSettings | undefined),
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
    const stepType = typeOf(node);
    if (stepType === undefined) return { ins: [], outs: [] };
    const def = stepTypes[stepType];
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
  function labelOf(stepType: keyof T & string, port?: string): string {
    if (port === undefined) return labels.stepTypes[stepType] ?? stepType;
    return labels.ports[`${stepType}.${port}`] ?? labels.ports[port] ?? port;
  }

  const shapes: ShapeDefinition[] = Object.entries(stepTypes).map(
    ([stepType, def]) => {
      const name: `custom:${string}` = `${prefix as 'custom:'}${stepType}`;
      const fixed =
        typeof def?.ins !== 'function' && typeof def?.outs !== 'function';
      // A node of the type with no id, for ports that are the same for
      // every step of it.
      const any: DiagramNode = { id: '', shape: name };
      return {
        size: RECT.size,
        outline: RECT.outline,
        // A step's ports are its flow's ins and outs, which a mirror would
        // put on the wrong sides of the card; a type's own shape may say
        // otherwise.
        flips: false,
        ...def?.shape,
        name,
        ports: fixed
          ? shapePorts(portsOf(any))
          : (node: DiagramNode) => shapePorts(portsOf(node)),
      };
    }
  );

  const made: {
    -readonly [K in keyof StepTypes<T>]: StepTypes<T>[K];
  } = {
    byName: stepTypes,
    pack: { shapes, rules: [] },
    // Made below, once the questions above are ready.
    kind: undefined as unknown as Kind,
    canConnect: () => true,
    labels,
    direction,
    typeOf: typeOf as StepTypes<T>['typeOf'],
    portsOf,
    settingsOf,
    newStep(stepType, fields = {}) {
      const def = shapes.find(s => s.name === `${prefix}${stepType}`);
      if (!def) throw new Error(`newStep: no step type is named ${stepType}`);
      const { icon, style } = lookOf(stepTypes[stepType]);
      const { style: given, ...rest } = fields;
      const both = style || given ? { ...style, ...given } : undefined;
      return {
        shape: def.name as `custom:${string}`,
        w: def.size.w,
        h: def.size.h,
        label: labelOf(stepType),
        ...(icon === undefined ? {} : { icon }),
        ...(both === undefined ? {} : { style: both }),
        ...rest,
      };
    },
    freePorts(doc, step, without) {
      const node = doc.nodes.find(n => n.id === step);
      if (!node) return { ins: [], outs: [] };
      const { flow } = flowOf(doc);
      const room = (list: readonly { id: string }[], max: number | undefined) =>
        max === undefined || list.filter(e => e.id !== without).length < max;
      const { ins, outs } = portsOf(node);
      return {
        ins: ins.filter(p => room(flow.in(step, p.name), p.maxEdges)),
        outs: outs.filter(p => room(flow.out(step, p.name), p.maxEdges)),
      };
    },
    lineOf(doc, edge) {
      return flowOf(doc).lines.get(edge) ?? null;
    },
    labelOf,
  };
  // Each document read as a flow once, as long as it is kept.
  const flows = new WeakMap<
    DiagramDoc,
    { flow: Flow; lines: Map<Id, StepLine> }
  >();
  function flowOf(doc: DiagramDoc) {
    let read = flows.get(doc);
    if (!read) {
      const flow = readFlow(made as StepTypes, doc);
      read = { flow, lines: new Map(flow.edges.map(e => [e.id, e])) };
      flows.set(doc, read);
    }
    return read;
  }
  const ready = made as StepTypes<T>;
  const rulesPrefix = rulePrefix(ready, options.namespace);
  made.canConnect = stepCanConnect(ready, options.loops ?? 'any');
  const reachable = reachableRule(ready, rulesPrefix);
  const required = requiredPortsRule(ready, rulesPrefix);
  made.pack = { shapes, rules: [reachable, required] };
  made.kind = workflowKind(ready, shapes, {
    // `custom:workflow/`, without its last slash: the rules the kind
    // names `<kind>/<rule>` keep the names the pack gives them.
    name: rulesPrefix.slice(0, -1),
    rules: { reachable, 'required-ports': required },
  });
  return ready;
}

/** The icon and the look a new step of a type has: the type's own, the
 *  icon standing before the name unless the type's style places it. */
function lookOf(def: StepType | undefined): {
  icon?: string;
  style?: NodeStyle;
} {
  const icon =
    typeof def?.icon === 'string' && def.icon !== '' ? def.icon : undefined;
  const style: NodeStyle | undefined =
    icon === undefined ? def?.style : { iconPlace: 'before', ...def?.style };
  return {
    ...(icon === undefined ? {} : { icon }),
    ...(style === undefined ? {} : { style }),
  };
}

/** The step types as a diagram kind: a document whose `kind` is the
 *  kind's name is a workflow, and an editor given the kind offers its
 *  step types, checks its rules and asks its connection rule. */
function workflowKind(
  ready: StepTypes,
  shapes: readonly ShapeDefinition[],
  own: { name: string; rules: Record<string, KindRule> }
): Kind {
  const words: Record<string, string> = {};
  const nodes: Record<string, KindNode> = {};
  Object.keys(ready.byName).forEach((stepType, i) => {
    const { name, size } = shapes[i] as ShapeDefinition;
    const label = ready.labelOf(stepType);
    const { icon, style } = lookOf(ready.byName[stepType]);
    words[stepType] = label;
    nodes[stepType] = {
      shape: name as `custom:${string}`,
      label,
      ...size,
      ...(icon === undefined ? {} : { icon }),
      ...(style === undefined ? {} : { style }),
    };
  });
  return defineKind({
    name: own.name,
    label: ready.labels.kind ?? 'Workflow',
    words,
    nodes,
    // The kind brings the shapes its steps are drawn with, so a host that
    // gives the kind needs no `shapes` of its own.
    shapes,
    rules: own.rules,
    // Steps stand loose on the canvas, beside anything else.
    grouped: 'never',
    canConnect: ready.canConnect,
  });
}
