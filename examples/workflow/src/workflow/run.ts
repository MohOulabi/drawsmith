// A run of a workflow, simulated with no network: `planRun` works out what
// happens and when, from the document and a seed alone, so the same seed
// always gives the same run; `createRunner` plays a plan in time, telling
// the editor's marks what each step and line is doing and keeping a log.

import type { DiagramDoc, DiagramEdge, Id } from '@drawsmith/core';
import type { MarkStore, Marks } from '@drawsmith/react';
import { KIND_INFO, type Kind, kindOf, metaOf, settingsOf } from './kinds';

/** What the log says, by key; the page puts it in words. */
export type LogKey =
  | 'start'
  | 'done'
  | 'failed'
  | 'chose'
  | 'off'
  | 'waited'
  | 'ended'
  | 'nowhere'
  | 'finished'
  | 'stopped';

export interface LogLine {
  /** Milliseconds from the start of the run. */
  at: number;
  key: LogKey;
  /** The step it is about, and its name. */
  step?: Id;
  name?: string;
  /** The branch a condition took, or an end's outcome. */
  detail?: string;
}

/** One moment of a run: marks to set, and a line for the log. */
export interface RunEvent {
  at: number;
  marks?: Marks;
  log?: LogLine;
}

/** How long each kind takes, in milliseconds; a wait takes half a second
 *  for each second it is set to. */
const TAKES: Record<Kind, number> = {
  trigger: 500,
  action: 900,
  condition: 600,
  wait: 0,
  end: 300,
};
/** How long data takes along a line. */
const FLOW = 500;
/** A run stops after this many steps, so a loop cannot run for ever. */
const MOST_STEPS = 400;

/** A number from 0 to 1 for a seed and a step, the same every time. */
function chance(seed: number, id: Id): number {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  for (let i = 0; i < id.length; i++)
    h = Math.imul(h ^ id.charCodeAt(i), 0x5bd1e995) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** Everything that happens in a run of `doc` with `seed`, in time order. */
export function planRun(doc: DiagramDoc, seed: number): RunEvent[] {
  const events: RunEvent[] = [];
  const steps = doc.nodes.filter(n => kindOf(n));
  const nodes = new Map(steps.map(n => [n.id, n]));
  const lines = (from: Id, port: string): DiagramEdge[] =>
    doc.edges.filter(
      e =>
        e.from === from &&
        nodes.has(e.to) &&
        (e.fromPort ??
          KIND_INFO[kindOf(nodes.get(from)) as Kind].outputs[0]) === port
    );
  const all: Record<Id, string> = {};
  for (const n of steps) all[n.id] = 'waiting';
  events.push({ at: 0, marks: all, log: { at: 0, key: 'start' } });
  // Steps to start, in time order; ties keep the order they were found.
  const queue: { at: number; id: Id; turn: number }[] = steps
    .filter(n => kindOf(n) === 'trigger')
    .map((n, turn) => ({ at: 0, id: n.id, turn }));
  const visited = new Map<Id, number>();
  let turn = queue.length;
  let count = 0;
  let end = 0;
  while (queue.length && count++ < MOST_STEPS) {
    queue.sort((a, b) => a.at - b.at || a.turn - b.turn);
    const { at, id } = queue.shift() as (typeof queue)[number];
    const node = nodes.get(id);
    if (!node) continue;
    const kind = kindOf(node) as Kind;
    const settings = settingsOf(node);
    const name = node.label ?? id;
    const times = (visited.get(id) ?? 0) + 1;
    visited.set(id, times);
    const salt = times > 1 ? `${id}#${times}` : id;
    let done = at;
    let state = 'done';
    let port = KIND_INFO[kind].outputs[0];
    if (metaOf(node).off) {
      state = 'skipped';
      done = at + 150;
      events.push({ at, marks: { [id]: 'skipped' } });
      events.push({ at, log: { at, key: 'off', step: id, name } });
    } else {
      events.push({ at, marks: { [id]: 'running' } });
      done =
        at + (kind === 'wait' ? Number(settings.seconds) * 500 : TAKES[kind]);
      let log: LogLine = { at: done, key: 'done', step: id, name };
      if (kind === 'action') {
        const fails =
          settings.fails === 'always' ||
          (settings.fails === 'sometimes' && chance(seed, salt) < 0.4);
        if (fails) {
          state = 'failed';
          port = 'failed';
          log = { ...log, key: 'failed' };
        } else port = 'done';
      } else if (kind === 'condition') {
        port =
          chance(seed, salt) * 100 < Number(settings.chance) ? 'yes' : 'no';
        log = { ...log, key: 'chose', detail: port };
      } else if (kind === 'wait') log = { ...log, key: 'waited' };
      else if (kind === 'end')
        log = { ...log, key: 'ended', detail: String(settings.outcome) };
      events.push({ at: done, marks: { [id]: state }, log });
    }
    end = Math.max(end, done);
    if (port === undefined) continue;
    const next = lines(id, port);
    if (!next.length && kind !== 'end')
      events.push({
        at: done,
        log: { at: done, key: 'nowhere', step: id, name, detail: port },
      });
    for (const e of next) {
      events.push({ at: done, marks: { [e.id]: 'flowing' } });
      events.push({ at: done + FLOW, marks: { [e.id]: 'passed' } });
      queue.push({ at: done + FLOW, id: e.to, turn: turn++ });
      end = Math.max(end, done + FLOW);
    }
  }
  // What the run never reached was skipped.
  const skipped: Record<Id, string> = {};
  for (const n of steps) if (!visited.has(n.id)) skipped[n.id] = 'skipped';
  events.push({
    at: end,
    marks: skipped,
    log: { at: end, key: 'finished' },
  });
  return events.sort((a, b) => a.at - b.at);
}

/** What a runner is doing, for the page to show. */
export interface RunState {
  running: boolean;
  log: readonly LogLine[];
}

export interface Runner {
  get(): RunState;
  subscribe(listener: () => void): () => void;
  /** Plays a run of `doc` with `seed` on `marks`, from the start. */
  start(doc: DiagramDoc, seed: number, marks: MarkStore): void;
  /** Ends the run where it is. */
  stop(): void;
}

/** A runner that plays each event of a plan at its time. */
export function createRunner(): Runner {
  let state: RunState = { running: false, log: [] };
  const listeners = new Set<() => void>();
  let timers: ReturnType<typeof setTimeout>[] = [];
  let started = 0;
  const set = (next: RunState) => {
    state = next;
    for (const l of [...listeners]) l();
  };
  const halt = () => {
    for (const t of timers) clearTimeout(t);
    timers = [];
  };
  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start(doc, seed, marks) {
      halt();
      marks.set({});
      started = performance.now();
      set({ running: true, log: [] });
      const plan = planRun(doc, seed);
      const last = plan.at(-1)?.at ?? 0;
      for (const event of plan)
        timers.push(
          setTimeout(() => {
            if (event.marks) marks.update(event.marks);
            if (event.log) set({ ...state, log: [...state.log, event.log] });
          }, event.at)
        );
      // Timers of the same time run in the order set, so everything at the
      // last moment has run once this does.
      timers.push(setTimeout(() => set({ ...state, running: false }), last));
    },
    stop() {
      if (!state.running) return;
      halt();
      const at = Math.round(performance.now() - started);
      set({ running: false, log: [...state.log, { at, key: 'stopped' }] });
    },
  };
}
