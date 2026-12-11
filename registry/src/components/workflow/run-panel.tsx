// A run in the editor: a runner that checks the workflow with its rules,
// runs it, marks the drawing, keeps the log and the questions held steps
// put (`createRunner`), the Run button (Stop while a run is going or
// held), the list of what the rules find before a run, and the run's log,
// in words with times, under the questions with their answers. The runner holds
// the run for the editor's life, with no React, and the parts subscribe
// to it. It names no step type: what a run says comes from `lines`. The
// log's lines as plain data are in run-log.ts beside it, which a script
// with no page can import.

import type { DiagramDoc, DiagramNode, Id, Rule } from '@drawsmith/core';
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
  type RunFrom,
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
import { cn } from '@/lib/utils';

/** What the runner gives a setup: a line of its own for the log, and
 *  the questions waiting now. */
export interface RunContext {
  /** Adds a line to the log, timed by the run's clock. A line about a
   *  step without its name is given the step's name. */
  say(line: Omit<LogLine, 'at'>): void;
  /** The questions held steps wait on now. */
  asking(): readonly Asking[];
}

/** What a run is given: its handlers, and the clock it is timed by. A run
 *  held at a question and answered later goes on with the same setup. */
export interface RunSetup<T extends StepTypeMap> {
  handlers: StepHandlers<T>;
  /** Milliseconds. Absent: the wall clock. */
  now?: () => number;
  /** Called once the run is over or stopped, and no question waits. */
  stop?: () => void;
}

/** A question a held step puts to a person, and the answers it takes. */
export interface Question {
  text: string;
  /** Each answer's value, as the step's handler is given it, and its
   *  words. The first is drawn as the main one. */
  answers: readonly { value: string; label: string }[];
}

/** A held step's question, waiting for its answer. */
export interface Asking {
  step: Id;
  question: Question;
}

/** What a runner is doing, for the page to show. */
export interface RunState {
  /** True while a run goes on. */
  running: boolean;
  /** The questions held steps wait on, in the order they were put. While
   *  one waits after the run has ended, the run is held. */
  asking: readonly Asking[];
  log: readonly LogLine[];
}

export interface Runner {
  get(): RunState;
  subscribe(listener: () => void): () => void;
  /** Runs `doc` on `marks`, from the start; a workflow the rules find
   *  something in is refused, the findings in the log. */
  start(doc: DiagramDoc, marks: MarkStore): void;
  /** Answers a question: the run still going takes it at once, and a run
   *  that held at it goes on from where it held, every other held step
   *  put back as it was. Its handler sees `answered` true and the value
   *  as `answer`. */
  answer(step: Id, value: string): void;
  /** Ends the run where it is, leaving the marks as they are, and drops
   *  the questions. */
  stop(): void;
}

export interface RunnerOptions<T extends StepTypeMap> {
  stepTypes: StepTypes<T>;
  /** The rules a run is refused by. */
  rules: readonly Rule[];
  /** The handlers, or a setup made afresh for each run from the start. */
  handlers: StepHandlers<T> | ((context: RunContext) => RunSetup<T>);
  /** The value every call is given. */
  initial?: unknown;
  /** Most calls one run makes. */
  maxStepRuns?: number;
  /** The question a held step puts, or undefined for a step that asks
   *  nothing, such as a join waiting for its other lines. Absent: no step
   *  asks. */
  ask?: (doc: DiagramDoc, step: DiagramNode) => Question | undefined;
  /** The log's lines for an event. Absent: `eventLines`. A run that ends
   *  while a question waits says `ended` with `held` in place of
   *  `completed`. */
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

/** One press of Run: the drawing, its setup, and the runs it took. */
interface Session<T extends StepTypeMap> {
  doc: DiagramDoc;
  marks: MarkStore;
  setup: RunSetup<T>;
  clock: () => number;
  t0: number;
  /** The run going on, or the last one, held. */
  run: WorkflowRun | null;
  /** Where the run going on started, on the session's clock. */
  offset: number;
  /** For an answered step, how many times it is put back as it was before
   *  its answer comes: it holds then without asking again. */
  quiet: Map<Id, number>;
  over: boolean;
}

/** A runner for one editor's workflow. */
export function createRunner<T extends StepTypeMap>(
  options: RunnerOptions<T>
): Runner {
  let state: RunState = { running: false, asking: [], log: [] };
  const listeners = new Set<() => void>();
  let session: Session<T> | null = null;
  const set = (next: Partial<RunState>) => {
    state = { ...state, ...next };
    for (const l of [...listeners]) l();
  };
  const head = options.first ? [options.first] : [];

  /** Ends a session for good: its setup is told once. */
  function close(s: Session<T>): void {
    if (s.over) return;
    s.over = true;
    s.setup.stop?.();
  }

  function named(doc: DiagramDoc, line: Omit<LogLine, 'at'>) {
    if (line.step === undefined || line.name !== undefined) return line;
    const name = doc.nodes.find(n => n.id === line.step)?.label || line.step;
    return { ...line, name };
  }

  /** Starts a run of the session, from its starts or from `from`. */
  function go(s: Session<T>, from?: readonly RunFrom[]): void {
    s.offset = from ? s.clock() - s.t0 : 0;
    const offset = s.offset;
    const { doc, marks } = s;
    const mine: WorkflowRun = runWorkflow(
      options.stepTypes,
      doc,
      s.setup.handlers,
      {
        ...(options.initial === undefined ? {} : { initial: options.initial }),
        ...(options.maxStepRuns === undefined
          ? {}
          : { maxStepRuns: options.maxStepRuns }),
        ...(s.setup.now ? { now: s.setup.now } : {}),
        ...(from ? { from } : {}),
        onEvent: event => {
          // A run started again says nothing more to the page.
          if (session !== s || s.run !== mine) {
            if (event.type === 'ended' && session !== s) close(s);
            return;
          }
          const changes = options.marks?.(doc, event) ?? eventMarks(event);
          if (Object.keys(changes).length) marks.update(changes);
          let asking = state.asking;
          if (event.type === 'step-held' && options.ask) {
            // An answered step put back as it was holds quietly until its
            // answer comes.
            const quiet = s.quiet.get(event.step) ?? 0;
            if (quiet > 0) s.quiet.set(event.step, quiet - 1);
            const node = doc.nodes.find(n => n.id === event.step);
            const question = quiet === 0 && node && options.ask(doc, node);
            if (question && !asking.some(a => a.step === event.step))
              asking = [...asking, { step: event.step, question }];
          }
          if (event.type === 'step-finished' || event.type === 'step-failed')
            asking = asking.filter(a => a.step !== event.step);
          const ended = event.type === 'ended';
          if (ended && event.outcome !== 'completed') asking = [];
          const held = ended && asking.length > 0;
          const lines = (options.lines ?? eventLines)(doc, event).map(l => ({
            ...l,
            at: l.at + offset,
            ...(held && l.key === 'ended' && l.detail === 'completed'
              ? { detail: 'held' }
              : {}),
          }));
          if (lines.length || ended || asking !== state.asking)
            set({
              running: !ended,
              asking,
              log: lines.length ? [...state.log, ...lines] : state.log,
            });
          if (ended && !held) {
            s.run = null;
            close(s);
          }
        },
      }
    );
    s.run = mine;
  }

  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start(doc, marks) {
      const before = session;
      session = null;
      if (before?.run) before.run.cancel();
      else if (before) close(before);
      const found = runStepRules(doc, options.rules);
      if (found.length) {
        set({
          running: false,
          asking: [],
          log: [...head, ...(options.refused ?? refusedLines)(found)],
        });
        return;
      }
      const context: RunContext = {
        say(line) {
          const s = session;
          if (s !== next) return;
          const at = s.clock() - s.t0;
          set({ log: [...state.log, { ...named(doc, line), at }] });
        },
        asking: () => (session === next ? state.asking : []),
      };
      const setup =
        typeof options.handlers === 'function'
          ? options.handlers(context)
          : { handlers: options.handlers };
      const clock = setup.now ?? (() => Date.now());
      const next: Session<T> = {
        doc,
        marks,
        setup,
        clock,
        t0: clock(),
        run: null,
        offset: 0,
        quiet: new Map(),
        over: false,
      };
      session = next;
      marks.set(options.startMarks?.(doc) ?? {});
      set({ running: true, asking: [], log: head });
      go(next);
    },
    answer(step, value) {
      const s = session;
      if (!s || !state.asking.some(a => a.step === step)) return;
      const entry: RunFrom = { step, value, answer: true };
      if (state.running) {
        // Taken at once; a step being called again just now keeps its
        // question, to be answered once it holds.
        if (s.run?.arrive(entry))
          set({ asking: state.asking.filter(a => a.step !== step) });
        return;
      }
      // The run has ended, held: a new one goes on from where it held.
      const held = s.run?.resumeFrom() ?? [];
      s.quiet = new Map([[step, held.filter(f => f.step === step).length]]);
      const from = [...held, entry];
      set({ running: true, asking: state.asking.filter(a => a.step !== step) });
      go(s, from);
    },
    stop() {
      const s = session;
      if (!s) return;
      // A run going on says it stopped with its own `ended`, once every
      // call still running has seen its signal.
      if (state.running) {
        s.run?.cancel();
        return;
      }
      if (state.asking.length === 0) return;
      const at = s.clock() - s.t0;
      set({
        asking: [],
        log: [...state.log, { at, key: 'ended', detail: 'cancelled' }],
      });
      s.run = null;
      close(s);
    },
  };
}

function useRun(runner: Runner) {
  return React.useSyncExternalStore(runner.subscribe, runner.get, runner.get);
}

/** Run, or Stop while a run is going or held at a question. */
export function RunButton({
  runner,
  words,
}: {
  runner: Runner;
  words: { run: string; stop: string };
}): React.JSX.Element {
  const { running, asking } = useRun(runner);
  const store = useDiagramStore();
  const marks = useMarks();
  return running || asking.length > 0 ? (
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

/** A section of the lists column, with its heading. Its body scrolls by
 *  itself, so it takes the keyboard's focus too: a long list can be read
 *  without a pointer. `className` is laid over the section's own, for a
 *  section that should take more or less of the column. */
export function ListSection({
  title,
  aside,
  className,
  children,
  ...data
}: {
  title: string;
  aside?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
  [data: `data-${string}`]: string | undefined;
}): React.JSX.Element {
  const id = React.useId();
  return (
    <div
      className={cn(
        'flex min-h-[96px] flex-[2_1_0] flex-col border-t border-rule',
        className
      )}
      {...data}
    >
      <div className='flex h-9 shrink-0 items-center justify-between gap-2 px-3.5'>
        <h2 id={id} className='text-meta font-[650]'>
          {title}
        </h2>
        {aside}
      </div>
      <section
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a region that scrolls takes the focus, so keys can scroll it
        tabIndex={0}
        aria-labelledby={id}
        className='min-h-0 flex-1 overflow-y-auto px-2 pb-2 outline-none focus-visible:focus-ring'
      >
        {children}
      </section>
    </div>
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

/** The run's log, in words with times, under the questions held steps
 *  wait on, each with a button for every answer. `aside` sits by its
 *  heading, and `className` is laid over the section's own. */
export function RunLog({
  runner,
  words,
  aside,
  className,
}: {
  runner: Runner;
  words: {
    log: string;
    logEmpty: string;
    seconds(ms: number): string;
    line(line: LogLine): string;
  };
  aside?: React.ReactNode;
  className?: string;
}): React.JSX.Element {
  const { log, asking, running } = useRun(runner);
  return (
    <ListSection
      title={words.log}
      data-list='log'
      data-phase={running ? 'running' : asking.length ? 'held' : 'idle'}
      aside={aside}
      {...(className ? { className } : {})}
    >
      {asking.map(a => (
        <div
          key={a.step}
          data-asking={a.step}
          className='mb-2 grid gap-2 rounded-soft border border-rule-strong bg-ground-raised p-2.5'
        >
          <p className='text-meta text-ink'>{a.question.text}</p>
          <div className='flex flex-wrap gap-2'>
            {a.question.answers.map((answer, i) => (
              <Button
                key={answer.value}
                size='sm'
                {...(i === 0 ? {} : { variant: 'plain' as const })}
                data-answer={answer.value}
                onClick={() => runner.answer(a.step, answer.value)}
              >
                {answer.label}
              </Button>
            ))}
          </div>
        </div>
      ))}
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
