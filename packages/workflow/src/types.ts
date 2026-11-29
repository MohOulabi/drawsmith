/* The types of the main entry: step kinds as a host gives them, what
   `defineStepKinds` makes of them, the connection rule's refusals and the
   rules' findings with their words. Types only. */

import type {
  DiagramDoc,
  DiagramNode,
  Direction,
  Finding,
  Id,
  JsonValue,
  Rule,
  RuleReport,
  ShapeDefinition,
} from '@drawsmith/core';
import type { CanConnect } from '@drawsmith/core/edit';
import type { Pack } from '@drawsmith/core/svg';

/** A JSON value as code writes it, lists and objects read-only as
 *  `as const` makes them: a kind's default settings. */
export type Json =
  | null
  | boolean
  | number
  | string
  | readonly Json[]
  | { readonly [key: string]: Json };

/** A step's settings by name, as its node's `meta.settings` keeps them:
 *  core's `JsonValue`, so `meta: { settings }` takes them as they are. */
export type StepSettings = Readonly<Record<string, JsonValue>>;

/** A port a line arrives at. */
export interface StepIn {
  /** The port's name, under the rule every shape's port follows: 1 to 64
   *  letters, digits, `_`, `.` or `-`, not starting with `.` or `-`, and
   *  never a side name or `auto`. */
  name: string;
  /** The types it takes. Absent: any. */
  accepts?: string | readonly string[];
  /** Most lines it holds. Absent: no limit. */
  maxEdges?: number;
  /** True when a line must arrive here: one missing is a finding. */
  required?: boolean;
  /** Where it sits along its side, from 0 to 1. Absent: spread evenly,
   *  port `i` of `n` at (i + 1) / (n + 1). */
  at?: number;
}

/** A port a line leaves by. */
export interface StepOut {
  /** The port's name, under the same rule as an in's. */
  name: string;
  /** The type it gives. Absent: it fits any in. */
  type?: string;
  /** Most lines it holds. Absent: no limit. */
  maxEdges?: number;
  /** True when a line must leave here: one missing is a finding. */
  required?: boolean;
  /** Where it sits along its side, from 0 to 1. Absent: spread evenly. */
  at?: number;
}

/** A kind's ports: one list for every step of the kind, or a list worked
 *  out for each step from its node and its settings. */
export type PortsOf<P> =
  | readonly P[]
  | ((node: DiagramNode, settings: StepSettings) => readonly P[]);

/** One kind of step, as a host defines it. */
export interface StepKind {
  /** The ports lines arrive at. Absent: none, so the step is a start. */
  ins?: PortsOf<StepIn>;
  /** The ports lines leave by. Absent: none, so the step is final. */
  outs?: PortsOf<StepOut>;
  /** The settings' defaults: a step that sets none has these. */
  settings?: Readonly<Record<string, Json>>;
  /** The host's own data about the kind, never read here; it comes back
   *  typed in `byName` and in a run's calls. */
  data?: unknown;
  /** How the step is drawn, as a shape definition without its name and
   *  ports. Absent fields: those of core's `rect` (its size and
   *  outline). */
  shape?: Partial<Omit<ShapeDefinition, 'name' | 'ports'>>;
}

/** Step kinds by name. */
export type StepKindMap = Readonly<Record<string, StepKind>>;

/** A port with its place along its side worked out. */
export type Placed<P> = P & { readonly at: number };

/** A step's ports, each with its place. */
export interface StepPorts {
  readonly ins: readonly Placed<StepIn>[];
  readonly outs: readonly Placed<StepOut>[];
}

/** Why the connection rule refuses a line. */
export type ConnectRefusal =
  | 'itself'
  | 'into-start'
  | 'out-of-final'
  | 'direction'
  | 'type'
  | 'full'
  | 'loop';

/** What the step rules find. */
export type StepFindingCode = 'no-start' | 'unreachable' | 'port-unconnected';

/** What a refusal's words are given: the steps' names and the ports'
 *  words, and for `full`, which end is full. */
export interface RefusalAbout {
  from: string;
  to: string;
  fromPort: string;
  toPort: string;
  full?: 'from' | 'to';
}

/** What a finding's words are given: the step's name and the port's
 *  words, each empty where the finding names none. */
export interface FindingAbout {
  step: string;
  port: string;
}

/** Every word the package says, in one dictionary a host can replace. */
export interface WorkflowLabels {
  /** A sentence for each refusal. */
  refusals: Readonly<Record<ConnectRefusal, (about: RefusalAbout) => string>>;
  /** A sentence for each finding. */
  findings: Readonly<Record<StepFindingCode, (about: FindingAbout) => string>>;
  /** Each step kind's name, by kind. Absent: the kind's own name. */
  kinds: Readonly<Record<string, string>>;
  /** Each port's words, by `<kind>.<port>`, then by `<port>`. Absent: the
   *  port's name. */
  ports: Readonly<Record<string, string>>;
}

/** A rule's finding about a step, and the port when it names one. */
export interface StepFinding extends Finding {
  step?: Id;
  port?: string;
}

/** A rule whose findings may name a step and a port. */
export interface StepRule extends Rule {
  check(doc: DiagramDoc): readonly StepFinding[];
}

/** A report from `runStepRules`: `runRules`' report with the finding's
 *  step and port kept. */
export interface StepReport extends RuleReport {
  step?: Id;
  port?: string;
}

/** The step kinds as definitions every consumer takes: a shape for each
 *  kind, and the rules a flow must meet. */
export interface StepPack extends Pack {
  readonly shapes: readonly ShapeDefinition[];
  readonly rules: readonly StepRule[];
}

/** How `defineStepKinds` reads the kinds. */
export interface StepKindsOptions {
  /** The way the flow runs, which puts ins on the side it comes from and
   *  outs on the side it goes to. Default `LR`. Give what the document
   *  has. */
  direction?: Direction;
  /** Whether a line may close a loop. Default `any`. */
  loops?: 'any' | 'none';
  /** Words merged over `WORKFLOW_LABELS`, key by key. */
  labels?: Partial<WorkflowLabels>;
  /** A name the shapes and the rules are kept under:
   *  `custom:<namespace>/<kind>`. Absent: `custom:<kind>`. */
  namespace?: string;
}

/** Step kinds made ready: their shapes, rules, connection rule and words,
 *  and the questions a host asks about a step. Plain values; make it once
 *  and keep it. */
export interface StepKinds<T extends StepKindMap = StepKindMap> {
  /** The kinds as given. */
  readonly byName: T;
  /** A shape for each kind, and the two rules every flow meets. */
  readonly pack: StepPack;
  /** Which lines may connect steps, for the editor's `canConnect`. */
  readonly canConnect: CanConnect;
  /** The words in use. */
  readonly labels: WorkflowLabels;
  /** The way the flow runs. */
  readonly direction: Direction;
  /** A node's step kind, or undefined for a node that is not a step.
   *  (Written as a conditional type so that kinds of any map can be given
   *  where `StepKinds` is asked for.) */
  kindOf(
    node: DiagramNode | undefined
  ): (T extends unknown ? keyof T & string : never) | undefined;
  /** A step's ports with their places; none for a node that is not a
   *  step. */
  portsOf(node: DiagramNode): StepPorts;
  /** A step's settings: its kind's defaults under its `meta.settings`. */
  settingsOf(node: DiagramNode): StepSettings;
  /** A new step's node without its id: the shape, the size and the kind's
   *  name as its label, then `fields` over them. It writes no settings,
   *  since a step without them has the defaults. */
  newStep(
    kind: keyof T & string,
    fields?: Partial<Omit<DiagramNode, 'id' | 'shape'>>
  ): Omit<DiagramNode, 'id'>;
  /** A step's ports with room for another line under `maxEdges`, not
   *  counting the edge `without`. */
  freePorts(doc: DiagramDoc, step: Id, without?: Id): StepPorts;
  /** A kind's words, or a port's words on that kind. */
  labelOf(kind: keyof T & string, port?: string): string;
}
