// A run in the editor: a runner that checks the workflow with its rules,
// runs it, marks the drawing and keeps the log (`createRunner`), the Run
// button (Stop while a run is going), the list of what the rules find
// before a run, and the run's log, in words with times. The runner holds
// the run for the editor's life, with no React, and the parts subscribe
// to it. It names no step type: what a run says comes from `lines`. The
// log's lines as plain data are in run-log.ts beside it, which a script
// with no page can import.

import type { DiagramDoc, Rule } from '@drawsmith/core';
import type { Marks } from '@drawsmith/core/svg';
import type { MarkStore } from '@drawsmith/react';
import {
  useDiagramStore,
  useDoc,
  useEditorSession,
  useMarks,
} from '@drawsmith/react/edit';
import {
  runStepRules,
  type StepReport,
  type StepTypeMap,
  type StepTypes,
} from '@drawsmith/workflow';
import {
  eventMarks,
  type RunEvent,
  runWorkflow,
  type StepHandlers,
  type WorkflowRun,
} from '@drawsmith/workflow/run';
import * as React from 'react';
import { PlayIcon } from '@/components/icons/play';
import { QueryIcon } from '@/components/icons/query';
import { StopIcon } from '@/components/icons/stop';
import { Button } from '@/components/ui/button';
import {
  eventLines,
  type LogLine,
  refusedLines,
} from '@/components/workflow/run-log';

/** What one run is given: its handlers, and the clock it is timed by. */
export interface RunSetup<T extends StepTypeMap> {
  handlers: StepHandlers<T>;
  /** Milliseconds. Absent: the wall clock. */
  now?: () => number;
  /** Called once the run is over or stopped. */
  stop?: () => void;
}

/** What a runner is doing, for the page to show. */
export interface RunState {
  running: boolean;
  log: readonly LogLine[];
}

export interface Runner {
  get(): RunState;
  subscribe(listener: () => void): () => void;
  /** Runs `doc` on `marks`, from the start; a workflow the rules find
   *  something in is refused, the findings in the log. */
  start(doc: DiagramDoc, marks: MarkStore): void;
  /** Ends the run where it is, leaving the marks as they are. */
  stop(): void;
}

export interface RunnerOptions<T extends StepTypeMap> {
  stepTypes: StepTypes<T>;
  /** The rules a run is refused by. */
  rules: readonly Rule[];
  /** The handlers, or a setup made afresh for each run. */
  handlers: StepHandlers<T> | (() => RunSetup<T>);
  /** The value every call is given. */
  initial?: unknown;
  /** Most calls one run makes. */
  maxStepRuns?: number;
  /** The log's lines for an event. Absent: `eventLines`. */
  lines?: (doc: DiagramDoc, event: RunEvent) => LogLine[];
  /** The log's lines for a refused run. Absent: `refusedLines`. */
  refused?: (found: readonly StepReport[]) => LogLine[];
  /** The marks an event sets. Absent: `eventMarks`. */
  marks?: (doc: DiagramDoc, event: RunEvent) => Marks;
  /** The marks a run starts with. Absent: none. */
  startMarks?: (doc: DiagramDoc) => Marks;
  /** The log's first line. */
  first?: LogLine;
}

/** A runner for one editor's workflow. */
export function createRunner<T extends StepTypeMap>(
  options: RunnerOptions<T>
): Runner {
  let state: RunState = { running: false, log: [] };
  const listeners = new Set<() => void>();
  let run: WorkflowRun | null = null;
  const set = (next: RunState) => {
    state = next;
    for (const l of [...listeners]) l();
  };
  const head = options.first ? [options.first] : [];
  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start(doc, marks) {
      run?.cancel();
      run = null;
      const found = runStepRules(doc, options.rules);
      if (found.length) {
        set({
          running: false,
          log: [...head, ...(options.refused ?? refusedLines)(found)],
        });
        return;
      }
      const setup =
        typeof options.handlers === 'function'
          ? options.handlers()
          : { handlers: options.handlers };
      marks.set(options.startMarks?.(doc) ?? {});
      set({ running: true, log: head });
      const mine = runWorkflow(options.stepTypes, doc, setup.handlers, {
        ...(options.initial === undefined ? {} : { initial: options.initial }),
        ...(options.maxStepRuns === undefined
          ? {}
          : { maxStepRuns: options.maxStepRuns }),
        ...(setup.now ? { now: setup.now } : {}),
        onEvent: event => {
          if (event.type === 'ended') setup.stop?.();
          // A run started again says nothing more to the page.
          if (run !== mine) return;
          const changes = options.marks?.(doc, event) ?? eventMarks(event);
          if (Object.keys(changes).length) marks.update(changes);
          const lines = (options.lines ?? eventLines)(doc, event);
          if (lines.length || event.type === 'ended')
            set({
              running: event.type !== 'ended',
              log: [...state.log, ...lines],
            });
          if (event.type === 'ended') run = null;
        },
      });
      run = mine;
    },
    stop() {
      // The run's own `ended` says it stopped, once every call still
      // running has seen its signal; nothing more comes after it.
      run?.cancel();
    },
  };
}

function useRun(runner: Runner) {
  return React.useSyncExternalStore(runner.subscribe, runner.get, runner.get);
}

/** Run, or Stop while a run is going. */
export function RunButton({
  runner,
  words,
}: {
  runner: Runner;
  words: { run: string; stop: string };
}): React.JSX.Element {
  const { running } = useRun(runner);
  const store = useDiagramStore();
  const marks = useMarks();
  return running ? (
    <Button size='sm' variant='plain' data-run='stop' onClick={runner.stop}>
      <StopIcon />
      {words.stop}
    </Button>
  ) : (
    <Button
      size='sm'
      data-run='start'
      onClick={() => runner.start(store.getState().doc, marks)}
    >
      <PlayIcon />
      {words.run}
    </Button>
  );
}

/** A section of the lists column, with its heading. */
export function ListSection({
  title,
  aside,
  children,
  ...data
}: {
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
  [data: `data-${string}`]: string | undefined;
}): React.JSX.Element {
  const id = React.useId();
  return (
    <section
      aria-labelledby={id}
      className='flex min-h-[96px] flex-[2_1_0] flex-col border-t border-rule'
      {...data}
    >
      <div className='flex h-9 shrink-0 items-center justify-between gap-2 px-3.5'>
        <h2 id={id} className='text-meta font-[650]'>
          {title}
        </h2>
        {aside}
      </div>
      <div className='min-h-0 flex-1 overflow-y-auto px-2 pb-2'>{children}</div>
    </section>
  );
}

/** What the rules find in the workflow before a run, each with the query
 *  icon and its sentence, never a colour; choosing one selects its step. */
export function ProblemList({
  rules,
  words,
}: {
  rules: readonly Rule[];
  words: { problems: string; noProblems: string };
}): React.JSX.Element {
  const { doc } = useDoc();
  const store = useDiagramStore();
  const session = useEditorSession();
  const found = React.useMemo(() => runStepRules(doc, rules), [doc, rules]);
  return (
    <ListSection title={words.problems} data-list='problems'>
      {found.length === 0 ? (
        <p className='px-1.5 py-1 text-meta text-ink-soft'>
          {words.noProblems}
        </p>
      ) : (
        <ul className='grid gap-0.5'>
          {found.map(f => (
            <li key={`${f.rule}:${f.code}:${f.step ?? ''}:${f.port ?? ''}`}>
              <button
                type='button'
                data-problem={f.code}
                data-step={f.step}
                data-port={f.port}
                disabled={!f.step}
                onClick={() => {
                  if (!f.step) return;
                  store.select([f.step]);
                  session?.fitSelection();
                }}
                className='flex w-full items-start gap-2 rounded-soft px-1.5 py-1 text-start text-meta text-ink outline-none enabled:cursor-pointer enabled:hover:bg-ground-sunk focus-visible:focus-ring'
              >
                <QueryIcon size={14} className='mt-0.5' />
                <span>{f.message}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </ListSection>
  );
}

/** The run's log, in words with times. `aside` sits by its heading. */
export function RunLog({
  runner,
  words,
  aside,
}: {
  runner: Runner;
  words: {
    log: string;
    logEmpty: string;
    seconds(ms: number): string;
    line(line: LogLine): string;
  };
  aside?: React.ReactNode;
}): React.JSX.Element {
  const { log } = useRun(runner);
  return (
    <ListSection title={words.log} data-list='log' aside={aside}>
      {log.length === 0 ? (
        <p className='px-1.5 py-1 text-meta text-ink-soft'>{words.logEmpty}</p>
      ) : (
        <ol className='grid gap-0.5' aria-live='polite'>
          {log.map((l, i) => (
            <li
              // Lines are only ever added at the end.
              // biome-ignore lint/suspicious/noArrayIndexKey: see above
              key={i}
              data-key={l.key}
              data-detail={l.detail}
              data-step={l.step}
              data-at={l.at}
              className='flex gap-2 px-1.5 py-0.5 text-meta'
            >
              <span className='w-12 shrink-0 text-end font-code text-key leading-[1.45rem] text-ink-soft tabular-nums'>
                {words.seconds(l.at)}
              </span>
              <span>{words.line(l)}</span>
            </li>
          ))}
        </ol>
      )}
    </ListSection>
  );
}
