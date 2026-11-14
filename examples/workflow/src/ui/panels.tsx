// What the page adds round the registry's editor: the five kinds in the
// tool rail, the bar's Open, Save and Auto layout, the Run button, and
// the problems and the run log in the lists column.

import { coerceDoc, type DiagramDoc } from '@drawsmith/core';
import {
  useCommand,
  useDiagramStore,
  useDoc,
  useEditorSession,
  useMarks,
} from '@drawsmith/react/edit';
import * as React from 'react';
import { BarButton } from '@/components/editor/bar-button';
import { type NodeChoice, NodePicker } from '@/components/editor/node-picker';
import { RailItem } from '@/components/editor/tool-rail';
import { ExportIcon } from '@/components/icons/export';
import { ImportIcon } from '@/components/icons/import';
import { PlayIcon } from '@/components/icons/play';
import { QueryIcon } from '@/components/icons/query';
import { StopIcon } from '@/components/icons/stop';
import { TidyIcon } from '@/components/icons/tidy';
import { Button } from '@/components/ui/button';
import type { Words } from '../words';
import { KINDS, newStep } from '../workflow/kinds';
import type { Runner } from '../workflow/player';
import { findProblems } from '../workflow/problems';
import { KIND_ICONS } from './step-card';

/** The five kinds of step, for the rail: a click arms one, a drag brings
 *  it in, Enter adds one in the middle of the view. */
export function StepItems({ words }: { words: Words }): React.JSX.Element {
  return (
    <>
      {KINDS.map(kind => {
        const Icon = KIND_ICONS[kind];
        return (
          <RailItem
            key={kind}
            data-step-kind={kind}
            label={words.kinds[kind]}
            spec={newStep(kind, words.newStep[kind])}
            icon={<Icon />}
          />
        );
      })}
    </>
  );
}

/** What a line dropped on empty canvas offers to make: every kind of step
 *  a line may arrive at (a trigger takes none), the kind it was drawn from
 *  first. The workflow's `canConnect` still decides each one. */
export function StepPicker({ words }: { words: Words }): React.JSX.Element {
  const choices = React.useMemo<NodeChoice[]>(
    () =>
      KINDS.filter(kind => kind !== 'trigger').map(kind => {
        const Icon = KIND_ICONS[kind];
        return {
          id: kind,
          label: words.kinds[kind],
          node: newStep(kind, words.newStep[kind]),
          icon: <Icon />,
        };
      }),
    [words]
  );
  return <NodePicker choices={choices} />;
}

/** The workflow as one JSON file: the document, settings in `meta`. */
export function workflowText(doc: DiagramDoc): string {
  return `${JSON.stringify(doc, null, 2)}\n`;
}

/** Open, Save and Auto layout, in the bar. Open replaces the workflow as
 *  one undo step; Save downloads it. */
export function FileButtons({
  words,
  say,
}: {
  words: Words;
  say(text: string): void;
}): React.JSX.Element {
  const store = useDiagramStore();
  const { doc } = useDoc();
  const layout = useCommand('autoLayout', {
    direction: doc.direction ?? 'LR',
  });
  const input = React.useRef<HTMLInputElement>(null);
  const save = () => {
    const url = URL.createObjectURL(
      new Blob([workflowText(store.getState().doc)], {
        type: 'application/json',
      })
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = words.fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const open = async (file: File | undefined) => {
    if (!file) return;
    try {
      const read = coerceDoc(JSON.parse(await file.text()));
      store.load(read.doc);
      say(words.opened);
    } catch {
      say(words.notOpened);
    }
  };
  return (
    <>
      <BarButton
        data-action='open'
        label={words.open}
        icon={<ImportIcon />}
        onClick={() => input.current?.click()}
      >
        <span className='@max-[720px]/editor:sr-only'>{words.open}</span>
      </BarButton>
      <input
        ref={input}
        type='file'
        accept='.json,application/json'
        hidden
        data-open-file
        onChange={e => {
          open(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <BarButton
        data-action='save'
        label={words.save}
        icon={<ExportIcon />}
        onClick={save}
      >
        <span className='@max-[720px]/editor:sr-only'>{words.save}</span>
      </BarButton>
      <BarButton
        data-action='auto-layout'
        label={words.autoLayout}
        icon={<TidyIcon />}
        enabled={layout.enabled}
        onClick={() => layout.run()}
      >
        <span className='@max-[720px]/editor:sr-only'>{words.autoLayout}</span>
      </BarButton>
    </>
  );
}

function useRun(runner: Runner) {
  return React.useSyncExternalStore(runner.subscribe, runner.get, runner.get);
}

/** Run, or Stop while a run is going. */
export function RunButton({
  runner,
  seed,
  words,
}: {
  runner: Runner;
  seed: number;
  words: Words;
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
      onClick={() => runner.start(store.getState().doc, seed, marks)}
    >
      <PlayIcon />
      {words.run}
    </Button>
  );
}

/** A section of the lists column, with its heading. */
function ListSection({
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

/** The problems the workflow has before a run, each with the query icon
 *  and words, never a colour; choosing one selects its step. */
export function ProblemList({ words }: { words: Words }): React.JSX.Element {
  const { doc } = useDoc();
  const store = useDiagramStore();
  const session = useEditorSession();
  const problems = React.useMemo(() => findProblems(doc), [doc]);
  const name = (id?: string) =>
    doc.nodes.find(n => n.id === id)?.label ?? id ?? '';
  return (
    <ListSection title={words.problems} data-list='problems'>
      {problems.length === 0 ? (
        <p className='px-1.5 py-1 text-meta text-ink-soft'>
          {words.noProblems}
        </p>
      ) : (
        <ul className='grid gap-0.5'>
          {problems.map(p => (
            <li key={`${p.code}:${p.step ?? ''}:${p.branch ?? ''}`}>
              <button
                type='button'
                data-problem={p.code}
                data-step={p.step}
                disabled={!p.step}
                onClick={() => {
                  if (!p.step) return;
                  store.select([p.step]);
                  session?.fitSelection();
                }}
                className='flex w-full items-start gap-2 rounded-soft px-1.5 py-1 text-start text-meta text-ink outline-none enabled:cursor-pointer enabled:hover:bg-ground-sunk focus-visible:focus-ring'
              >
                <QueryIcon size={14} className='mt-0.5' />
                <span>
                  {words.problem[p.code](
                    name(p.step),
                    words.ports[p.branch ?? ''] ?? p.branch ?? ''
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </ListSection>
  );
}

/** The run's log, in words with times, and the seed it runs with. */
export function RunLog({
  runner,
  seed,
  onSeed,
  words,
}: {
  runner: Runner;
  seed: number;
  onSeed(seed: number): void;
  words: Words;
}): React.JSX.Element {
  const { log } = useRun(runner);
  const seedId = React.useId();
  return (
    <ListSection
      title={words.log}
      data-list='log'
      aside={
        <label
          htmlFor={seedId}
          className='flex items-center gap-1.5 text-key text-ink-soft'
        >
          {words.seed}
          <input
            id={seedId}
            type='number'
            min={1}
            value={seed}
            data-seed
            onChange={e => onSeed(Math.max(1, Number(e.target.value) || 1))}
            className='h-6 w-14 rounded-soft border border-rule-strong bg-ground-raised px-1.5 text-key text-ink outline-none focus:border-hand'
          />
        </label>
      }
    >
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
              data-step={l.step}
              data-at={l.at}
              className='flex gap-2 px-1.5 py-0.5 text-meta'
            >
              <span className='w-12 shrink-0 text-end font-mono text-key leading-[1.45rem] text-ink-soft tabular-nums'>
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
