// The run log: the run in view summed up on top, the runs of this session
// to switch between, and one row per step run on a shared time line.
// Each row opens to what the step was given and gave back, its tries, its
// error, or the question it holds the run for with Approve and Reject. A
// row picked selects its step on the canvas; a step selected on the
// canvas lights its rows here. Changes are said politely to a screen
// reader.

import type { Id } from '@drawsmith/core';
import * as React from 'react';
import {
  type RunRecord,
  type RunSession,
  type RunState,
  runJson,
  type StepRun,
  seconds,
} from '../flow/runs';
import { type StepTypeName, TYPE_WORDS } from '../flow/step-types';
import { Icon, type IconName } from './icons';
import { JsonView } from './json-view';

const STATE_WORDS: Record<RunState, string> = {
  running: 'Running',
  waiting: 'Waiting for approval',
  succeeded: 'Succeeded',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

const ROW_WORDS: Record<StepRun['status'], string> = {
  running: 'Running',
  held: 'Waiting',
  done: 'Done',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

const ROW_ICONS: Record<StepRun['status'], IconName> = {
  running: 'dot',
  held: 'pause',
  done: 'check',
  failed: 'cross',
  cancelled: 'minus',
};

/** The session's time, ticking while `on`. */
function useNow(session: RunSession, on: boolean): number {
  const [now, setNow] = React.useState(() => session.now());
  React.useEffect(() => {
    setNow(session.now());
    if (!on) return;
    const timer = setInterval(() => setNow(session.now()), 100);
    return () => clearInterval(timer);
  }, [session, on]);
  return now;
}

/** A wall clock time with milliseconds: `14:02:11.384`. */
function clock(ms: number): string {
  const d = new Date(ms);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, '0')}`;
}

function Summary({
  run,
  elapsed,
  session,
  onJson,
}: {
  run: RunRecord;
  elapsed: number;
  session: RunSession;
  onJson(): void;
}): React.JSX.Element {
  const stepsRun = new Map<Id, StepRun['status']>();
  for (const row of run.rows) stepsRun.set(row.step, row.status);
  const done = [...stepsRun.values()].filter(s => s === 'done').length;
  const over = run.state !== 'running' && run.state !== 'waiting';
  const skipped = over ? run.totalSteps - stepsRun.size : 0;
  const total = run.duration ?? elapsed;
  return (
    <section
      className='summary'
      data-state={run.state}
      aria-label='Run summary'
    >
      <div className='summary-top'>
        <span className='state' data-state={run.state}>
          <span className='chip-dot' aria-hidden='true' />
          {STATE_WORDS[run.state]}
        </span>
        <span className='summary-run'>
          Run {run.number} · started {clock(run.startedAt).slice(0, 8)}
        </span>
      </div>
      <dl className='stats'>
        <div>
          <dt>Total time</dt>
          <dd className='mono'>{seconds(total)}</dd>
        </div>
        <div>
          <dt>Steps done</dt>
          <dd className='mono'>
            {done}
            <span className='of'> of {run.totalSteps}</span>
          </dd>
        </div>
        <div>
          <dt>{skipped > 0 ? 'Skipped' : 'Events'}</dt>
          <dd className='mono'>{skipped > 0 ? skipped : run.events.length}</dd>
        </div>
      </dl>
      <div className='progress' aria-hidden='true'>
        {Object.keys(run.names).map(id => (
          <span
            key={id}
            data-status={stepsRun.get(id) ?? (over ? 'skipped' : 'waiting')}
          />
        ))}
      </div>
      {run.failure ? (
        <p className='summary-failure'>
          <Icon name='cross' size={14} />
          <span>
            <b>{run.names[run.failure.step] ?? run.failure.step}</b>{' '}
            {run.failure.message}
          </span>
        </p>
      ) : null}
      <div className='summary-actions'>
        {!over ? (
          <button
            type='button'
            className='button quiet'
            onClick={() => session.cancel(run.id)}
          >
            <Icon name='stop' size={13} /> Cancel run
          </button>
        ) : null}
        <button type='button' className='button quiet' onClick={onJson}>
          <Icon name='braces' size={15} /> Run as JSON
        </button>
      </div>
    </section>
  );
}

function Row({
  row,
  run,
  span,
  elapsed,
  open,
  onToggle,
  lit,
  dim,
  session,
}: {
  row: StepRun;
  run: RunRecord;
  span: number;
  elapsed: number;
  open: boolean;
  onToggle(): void;
  lit: boolean;
  dim: boolean;
  session: RunSession;
}): React.JSX.Element {
  const end = row.end ?? elapsed;
  const took = Math.max(0, end - row.start);
  const left = (row.start / span) * 100;
  const width = Math.max(0.6, (took / span) * 100);
  const waitFrom = row.heldAt;
  const waitTo =
    row.answer?.at ?? (row.status === 'held' ? elapsed : undefined);
  const bodyId = `row-${run.id}-${row.key}`;
  const tries = row.tries.length;
  return (
    <li
      className='row'
      data-status={row.status}
      data-lit={lit || undefined}
      data-dim={dim || undefined}
      data-row={row.step}
    >
      <button
        type='button'
        className='row-head'
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={onToggle}
      >
        <span className='row-icon' aria-hidden='true'>
          <Icon name={ROW_ICONS[row.status]} size={13} />
        </span>
        <span className='row-name'>
          <span className='row-title'>
            <span className='row-title-text'>{row.name}</span>
            {tries > 1 ? <span className='tries'>{tries} tries</span> : null}
          </span>
          <span className='row-meta'>
            <span className='sr-only'>{ROW_WORDS[row.status]}, </span>
            {TYPE_WORDS[row.stepType as StepTypeName] ?? row.stepType}
            <span className='mono'>&nbsp;· +{seconds(row.start)}</span>
          </span>
        </span>
        <span className='row-track' aria-hidden='true'>
          <span
            className='row-bar'
            style={{
              left: `${left}%`,
              width: `${Math.min(width, 100 - left)}%`,
            }}
          />
          {waitFrom !== undefined && waitTo !== undefined ? (
            <span
              className='row-wait'
              style={{
                left: `${(waitFrom / span) * 100}%`,
                width: `${Math.max(0.6, ((waitTo - waitFrom) / span) * 100)}%`,
              }}
            />
          ) : null}
        </span>
        <span className='row-took mono'>
          {row.status === 'held' ? 'waiting' : seconds(took)}
        </span>
        <span className='row-chevron' aria-hidden='true'>
          <Icon name='chevron' size={14} />
        </span>
      </button>
      {open ? (
        <div className='row-body' id={bodyId}>
          {row.status === 'held' && row.ask && !row.answer ? (
            <section className='ask' aria-label={`Approval for ${row.name}`}>
              <p className='ask-who'>
                <Icon name='approval' size={15} /> Waiting for{' '}
                {row.ask.approver}
              </p>
              <p className='ask-question'>{row.ask.question}</p>
              <div className='ask-actions'>
                <button
                  type='button'
                  className='button primary'
                  onClick={() => session.answer(run.id, row.step, 'approved')}
                >
                  <Icon name='check' size={15} /> Approve
                </button>
                <button
                  type='button'
                  className='button'
                  onClick={() => session.answer(run.id, row.step, 'rejected')}
                >
                  <Icon name='cross' size={15} /> Reject
                </button>
              </div>
            </section>
          ) : null}
          {row.error ? (
            <div className='error' role='note'>
              <p className='error-title'>
                <Icon name='cross' size={14} /> {row.name} failed
              </p>
              <p className='mono'>{row.error.message}</p>
            </div>
          ) : null}
          <dl className='facts'>
            <div>
              <dt>Started</dt>
              <dd className='mono'>{clock(run.startedAt + row.start)}</dd>
            </div>
            <div>
              <dt>Took</dt>
              <dd className='mono'>
                {row.end === undefined ? '…' : seconds(took)}
              </dd>
            </div>
            {row.answer ? (
              <div>
                <dt>Answer</dt>
                <dd>
                  {row.answer.value === 'approved' ? 'Approved' : 'Rejected'}{' '}
                  after {seconds(row.answer.at - (row.heldAt ?? row.start))}
                </dd>
              </div>
            ) : null}
            {row.outs && row.outs.length > 0 ? (
              <div>
                <dt>Left by</dt>
                <dd className='mono'>{row.outs.join(', ')}</dd>
              </div>
            ) : null}
          </dl>
          {tries > 0 ? (
            <ol className='try-list' aria-label='Tries'>
              {row.tries.map(t => (
                <li key={t.attempt} data-ok={t.error ? undefined : true}>
                  <span className='mono'>#{t.attempt}</span>
                  <span>{t.error ?? 'Answered'}</span>
                </li>
              ))}
            </ol>
          ) : null}
          <div className='io'>
            <div>
              <h4>Input</h4>
              <JsonView value={row.input} label={`Input of ${row.name}`} />
            </div>
            <div>
              <h4>Output</h4>
              <JsonView value={row.output} label={`Output of ${row.name}`} />
            </div>
          </div>
        </div>
      ) : null}
    </li>
  );
}

function JsonDialog({
  run,
  onClose,
}: {
  run: RunRecord;
  onClose(): void;
}): React.JSX.Element {
  const ref = React.useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = React.useState(false);
  const text = React.useMemo(() => runJson(run), [run]);
  React.useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className='dialog'
      aria-labelledby='json-heading'
      onClose={onClose}
    >
      <header className='dialog-head'>
        <h2 id='json-heading'>Run {run.number} as JSON</h2>
        <button
          type='button'
          className='button'
          onClick={() => {
            void navigator.clipboard
              ?.writeText(text)
              .then(() => setCopied(true));
          }}
        >
          <Icon name={copied ? 'check' : 'copy'} size={15} />
          {copied ? 'Copied' : 'Copy'}
        </button>
        <button
          type='button'
          className='icon-button'
          aria-label='Close'
          onClick={() => ref.current?.close()}
        >
          <Icon name='cross' size={16} />
        </button>
      </header>
      <span className='sr-only' role='status'>
        {copied ? 'Copied to the clipboard.' : ''}
      </span>
      <JsonView value={JSON.parse(text)} label={`Run ${run.number} as JSON`} />
    </dialog>
  );
}

export interface RunLogProps {
  session: RunSession;
  /** The runs of the workflow in view, oldest first. */
  runs: readonly RunRecord[];
  run: RunRecord | undefined;
  onView(id: string): void;
  /** The step selected on the canvas, if one is. */
  selected: Id | null;
  onPick(step: Id): void;
  onClearSelection(): void;
  workflowName: string;
}

export function RunLog({
  session,
  runs,
  run,
  onView,
  selected,
  onPick,
  onClearSelection,
  workflowName,
}: RunLogProps): React.JSX.Element {
  const live = run?.state === 'running' || run?.state === 'waiting';
  const now = useNow(session, live);
  const elapsed = run ? Math.max(0, now - run.startedAt) : 0;
  const [opened, setOpened] = React.useState<ReadonlySet<string>>(new Set());
  const [json, setJson] = React.useState(false);
  // Rows opened by hand close when another run is shown.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the run's id is what resets them
  React.useEffect(() => setOpened(new Set()), [run?.id]);
  const span = Math.max(1, run?.duration ?? elapsed);
  const rows = run?.rows ?? [];
  const lit = selected && rows.some(r => r.step === selected) ? selected : null;
  const list = React.useRef<HTMLOListElement>(null);
  React.useEffect(() => {
    if (!lit) return;
    list.current
      ?.querySelector(`[data-row="${CSS.escape(lit)}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [lit]);
  return (
    <div className='log'>
      <header className='log-head'>
        <h2 className='log-title'>Run log</h2>
        {runs.length > 0 ? (
          <fieldset className='history'>
            <legend className='sr-only'>Runs this session</legend>
            {[...runs].reverse().map(r => (
              <button
                key={r.id}
                type='button'
                className='history-item'
                data-state={r.state}
                aria-pressed={r.id === run?.id}
                aria-label={`Run ${r.number}, ${STATE_WORDS[r.state]}${r.duration === undefined ? '' : `, ${seconds(r.duration)}`}`}
                onClick={() => onView(r.id)}
              >
                <span className='chip-dot' aria-hidden='true' />
                <span className='mono'>#{r.number}</span>
              </button>
            ))}
          </fieldset>
        ) : null}
      </header>
      <div className='sr-only' aria-live='polite' aria-atomic='true'>
        {run?.said ?? ''}
      </div>
      {run ? (
        <>
          <Summary
            run={run}
            elapsed={elapsed}
            session={session}
            onJson={() => setJson(true)}
          />
          {lit ? (
            <p className='filter'>
              Lit: <b>{run.names[lit] ?? lit}</b>
              <button type='button' className='link' onClick={onClearSelection}>
                Show all
              </button>
            </p>
          ) : null}
          <ol
            className='rows'
            ref={list}
            aria-label={`Steps of run ${run.number}`}
          >
            {rows.map(row => {
              const held = row.status === 'held' && !!row.ask && !row.answer;
              const open = opened.has(row.key) !== held;
              return (
                <Row
                  key={row.key}
                  row={row}
                  run={run}
                  span={span}
                  elapsed={elapsed}
                  open={open}
                  lit={lit === row.step}
                  dim={lit !== null && lit !== row.step}
                  session={session}
                  onToggle={() => {
                    setOpened(prev => {
                      const next = new Set(prev);
                      if (next.has(row.key)) next.delete(row.key);
                      else next.add(row.key);
                      return next;
                    });
                    onPick(row.step);
                  }}
                />
              );
            })}
          </ol>
          {json ? (
            <JsonDialog run={run} onClose={() => setJson(false)} />
          ) : null}
        </>
      ) : (
        <div className='empty'>
          <p className='empty-title'>No runs of {workflowName} yet</p>
          <p>
            Press Run to try it with test data. Steps take real time, every one
            of them lands here, and a step that needs a person waits for your
            answer.
          </p>
        </div>
      )}
    </div>
  );
}
