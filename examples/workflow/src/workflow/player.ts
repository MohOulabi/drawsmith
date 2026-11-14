// The page's side of a run: it starts `runWorkflow` with the simulated
// handlers on a clock that follows real time, turns each event into marks
// on the drawing (a step running, done, failed or passed over; a line data
// is passing along, and one it has passed) and keeps the log.

import type { DiagramDoc, Id } from '@drawsmith/core';
import type { MarkStore } from '@drawsmith/react';
import { kindOf } from './kinds';
import { type RunEvent, runWorkflow, type WorkflowRun } from './run';
import { type LogLine, logLines, START_LINE } from './run-log';
import { createSimClock, simulatedHandlers } from './simulate';

/** The marks an event sets. A line is `flowing` from the moment a step
 *  leaves by it until the step it reaches is over, then `passed`. */
export function eventMarks(event: RunEvent): Record<Id, string> {
  const marks: Record<Id, string> = {};
  if (event.type === 'done') return marks;
  if (event.type === 'started') {
    marks[event.step] = 'running';
    return marks;
  }
  if (event.via !== undefined) marks[event.via] = 'passed';
  if (event.type === 'failed') marks[event.step] = 'failed';
  else {
    marks[event.step] =
      event.type === 'skipped'
        ? 'skipped'
        : event.output === 'failed'
          ? 'failed'
          : 'done';
    for (const line of event.lines) marks[line] = 'flowing';
  }
  return marks;
}

/** What a runner is doing, for the page to show. */
export interface RunState {
  running: boolean;
  log: readonly LogLine[];
}

export interface Runner {
  get(): RunState;
  subscribe(listener: () => void): () => void;
  /** Runs `doc` with `seed` on `marks`, from the start. */
  start(doc: DiagramDoc, seed: number, marks: MarkStore): void;
  /** Ends the run where it is, leaving the marks as they are. */
  stop(): void;
}

/** A runner that plays a run in real time. */
export function createRunner(): Runner {
  let state: RunState = { running: false, log: [] };
  const listeners = new Set<() => void>();
  let run: WorkflowRun | null = null;
  let stopClock = () => {};
  const set = (next: RunState) => {
    state = next;
    for (const l of [...listeners]) l();
  };
  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start(doc, seed, marks) {
      run?.stop();
      run = null;
      stopClock();
      const clock = createSimClock(1);
      stopClock = clock.stop;
      const waiting: Record<Id, string> = {};
      for (const n of doc.nodes) if (kindOf(n)) waiting[n.id] = 'waiting';
      marks.set(waiting);
      const reached = new Set<Id>();
      set({ running: true, log: [START_LINE] });
      const mine = runWorkflow(doc, simulatedHandlers(seed, clock), {
        now: clock.now,
        onEvent: event => {
          if (event.type === 'started') reached.add(event.step);
          const changes = eventMarks(event);
          // What a finished run never reached was passed over; a stopped
          // one keeps its marks as they were.
          if (event.type === 'done' && event.end === 'finished')
            for (const id of Object.keys(waiting))
              if (!reached.has(id)) changes[id] = 'skipped';
          if (Object.keys(changes).length) marks.update(changes);
          const lines = logLines(doc, event);
          if (lines.length || event.type === 'done')
            set({
              running: event.type !== 'done',
              log: [...state.log, ...lines],
            });
          if (event.type === 'done') clock.stop();
        },
      });
      // A run says nothing once it is over, so an earlier one stopped
      // above never reaches this one's marks or log. A refusal ends the
      // run before `runWorkflow` returns.
      run = state.running ? mine : null;
    },
    stop() {
      run?.stop();
      run = null;
      stopClock();
    },
  };
}
