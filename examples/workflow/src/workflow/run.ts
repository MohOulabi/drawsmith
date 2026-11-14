// A small runner for a drawn workflow: the drawing is the program. It
// checks the document with the workflow's rules, reads it as a graph
// (`readGraph` from @drawsmith/core/graph) and walks it from its starts,
// calling the host's handler for each step's kind and following the lines
// that leave by the output the handler names. It says what happens as
// events, which a page turns into marks on the drawing and a server can
// send to a page that shows them. It is not an engine: no retries, no
// saved state, no schedules, no secrets, no time limits; a host that needs
// those runs its engine and shows its state the same way.
//
// Plain code with no DOM and no React, so the same run happens in a page,
// in Node and in Bun.

import type { DiagramDoc, DiagramNode, Id } from '@drawsmith/core';
import { readGraph } from '@drawsmith/core/graph';
import {
  KIND_INFO,
  type Kind,
  kindOf,
  metaOf,
  type Settings,
  settingsOf,
} from './kinds';
import { findProblems, type Problem } from './problems';

/** What a handler is given for one step. */
export interface StepCall {
  /** The step's node, as the document has it. */
  step: DiagramNode;
  kind: Kind;
  /** The step's settings, from its `meta`, each one it has not set at its
   *  first value. */
  settings: Settings;
  /** What the step before handed on: the run's `input` for a start. */
  value: unknown;
  /** Aborted when the run stops, for a handler with work to cancel. */
  signal: AbortSignal;
}

/** What a handler gives back: the output to leave by, and the value to
 *  hand on along its lines. A step with no outputs (an end) names none. */
export interface StepResult {
  output?: string;
  value?: unknown;
}

/** Runs one step. It may take as long as it likes; a throw fails the step
 *  and stops the run. */
export type StepHandler = (call: StepCall) => StepResult | Promise<StepResult>;

/** A handler for each kind of step. */
export type StepHandlers = Partial<Record<Kind, StepHandler>>;

/** Why a step failed. */
export type FailReason = 'threw' | 'no-output' | 'no-handler';

/** How a run ended. */
export type RunEnd = 'finished' | 'stopped' | 'failed' | 'limit' | 'refused';

/** What happens in a run, in order. `at` is milliseconds from the start
 *  of the run, and `via` the line a step was reached along. */
export type RunEvent =
  | { type: 'started'; at: number; step: Id; via?: Id }
  | {
      type: 'finished';
      at: number;
      step: Id;
      via?: Id;
      /** The output it left by; absent for a step with none. */
      output?: string;
      /** The lines leaving by that output, which the run follows. */
      lines: Id[];
      value: unknown;
    }
  | {
      /** A step that is turned off: passed over by its first output with
       *  the value it was given, its handler not called. */
      type: 'skipped';
      at: number;
      step: Id;
      via?: Id;
      output?: string;
      lines: Id[];
    }
  | {
      type: 'failed';
      at: number;
      step: Id;
      via?: Id;
      reason: FailReason;
      /** What was thrown, as words, for `threw`; the output named, for
       *  `no-output`. */
      detail: string;
    }
  | {
      type: 'done';
      at: number;
      end: RunEnd;
      /** How many steps were started. */
      steps: number;
      /** The rules' problems, for `refused`. */
      problems?: Problem[];
      /** The step limit, for `limit`. */
      limit?: number;
    };

export interface RunOptions {
  /** The value the starts are given. */
  input?: unknown;
  /** Most steps one run starts, so a loop cannot run for ever. Default
   *  400. */
  maxSteps?: number;
  /** The clock events are timed by, in milliseconds. Default the wall
   *  clock. */
  now?: () => number;
  /** Told each event as it happens. */
  onEvent?: (event: RunEvent) => void;
}

/** A run in progress. */
export interface WorkflowRun {
  /** Ends the run where it is: no more handlers are called, and `done`
   *  says `stopped`. */
  stop(): void;
  /** The last event, once the run is over. */
  done: Promise<Extract<RunEvent, { type: 'done' }>>;
}

/** The default step limit. */
export const MOST_STEPS = 400;

/**
 * Runs `doc` with `handlers`. Refuses at once, with the problems, when the
 * workflow's rules find any. Otherwise every start runs side by side; a
 * step reached along two lines runs once for each; a loop runs until a
 * handler leaves it by another output or the step limit is reached.
 */
export function runWorkflow(
  doc: DiagramDoc,
  handlers: StepHandlers,
  options: RunOptions = {}
): WorkflowRun {
  const now = options.now ?? (() => Date.now());
  const limit = options.maxSteps ?? MOST_STEPS;
  const t0 = now();
  const at = () => now() - t0;
  const emit = (e: RunEvent) => options.onEvent?.(e);
  const abort = new AbortController();
  let over = false;
  let started = 0;
  let active = 0;
  let finish!: (e: Extract<RunEvent, { type: 'done' }>) => void;
  const done = new Promise<Extract<RunEvent, { type: 'done' }>>(resolve => {
    finish = resolve;
  });
  const end = (how: RunEnd, extra: { problems?: Problem[] } = {}) => {
    if (over) return;
    over = true;
    abort.abort();
    const event: Extract<RunEvent, { type: 'done' }> = {
      type: 'done',
      at: at(),
      end: how,
      steps: started,
      ...extra,
      ...(how === 'limit' ? { limit } : {}),
    };
    emit(event);
    finish(event);
  };

  const problems = findProblems(doc);
  if (problems.length) {
    end('refused', { problems });
    return { stop: () => {}, done };
  }
  const graph = readGraph(doc);
  const nodes = new Map(doc.nodes.map(n => [n.id, n]));

  /** The lines leaving `id` by `output`; a line that names no output
   *  leaves by the kind's first. */
  const linesOf = (id: Id, kind: Kind, output: string | undefined): Id[] => {
    if (output === undefined) return [];
    const first = KIND_INFO[kind].outputs[0];
    return graph
      .outgoing(id)
      .filter(l => (l.port ?? first) === output)
      .map(l => l.edge);
  };
  /** Where each line goes. */
  const reaches = new Map<Id, Id>();
  for (const id of graph.nodes)
    for (const l of graph.outgoing(id)) reaches.set(l.edge, l.node);

  async function step(id: Id, value: unknown, via?: Id): Promise<void> {
    if (over) return;
    if (started >= limit) return end('limit');
    started++;
    const node = nodes.get(id) as DiagramNode;
    const kind = kindOf(node);
    const v = via === undefined ? {} : { via };
    emit({ type: 'started', at: at(), step: id, ...v });
    const fail = (reason: FailReason, detail: string) => {
      if (over) return;
      emit({ type: 'failed', at: at(), step: id, ...v, reason, detail });
      end('failed');
    };
    if (!kind) return fail('no-handler', '');
    const outputs = KIND_INFO[kind].outputs;
    let output: string | undefined;
    let next: unknown = value;
    if (metaOf(node).off) {
      output = outputs[0];
      const lines = linesOf(id, kind, output);
      emit({ type: 'skipped', at: at(), step: id, ...v, output, lines });
      return follow(lines, next);
    }
    const handler = handlers[kind];
    if (!handler) return fail('no-handler', kind);
    try {
      const result = await handler({
        step: node,
        kind,
        settings: settingsOf(node),
        value,
        signal: abort.signal,
      });
      output = result.output;
      next = result.value;
    } catch (error) {
      return fail(
        'threw',
        error instanceof Error ? error.message : String(error)
      );
    }
    if (over) return;
    if (
      outputs.length
        ? output === undefined || !outputs.includes(output)
        : output !== undefined
    )
      return fail('no-output', output ?? '');
    const lines = linesOf(id, kind, output);
    emit({
      type: 'finished',
      at: at(),
      step: id,
      ...v,
      ...(output === undefined ? {} : { output }),
      lines,
      value: next,
    });
    return follow(lines, next);
  }

  /** Runs what each line reaches, each on its own. */
  function follow(lines: Id[], value: unknown): void {
    for (const line of lines) {
      const to = reaches.get(line);
      if (to !== undefined) begin(to, value, line);
    }
  }

  function begin(id: Id, value: unknown, via?: Id): void {
    active++;
    step(id, value, via).finally(() => {
      if (--active === 0) end('finished');
    });
  }

  // A start is a step nothing leads to: the rules have made sure every
  // step can be reached from a trigger, and a trigger takes no line in.
  active++;
  for (const id of graph.starts)
    if (kindOf(nodes.get(id))) begin(id, options.input);
  if (--active === 0) end('finished');
  return { stop: () => end('stopped'), done };
}
