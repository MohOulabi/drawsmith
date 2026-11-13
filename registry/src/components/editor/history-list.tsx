'use client';

import { useAction, useHistory } from '@drawsmith/react/edit';
import * as React from 'react';
import { useEditorLabels } from '@/components/editor/labels';
import { RedoIcon } from '@/components/icons/redo';
import { UndoIcon } from '@/components/icons/undo';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** One step of history, for a host that records its own steps. */
export interface HistoryStep {
  /** Unique among the steps. */
  readonly id: string;
  /** What the step did, in a few words. */
  readonly title: React.ReactNode;
  /** A line under it: who and when, say. */
  readonly note?: React.ReactNode;
  /** Whether the step was undone and can be redone. */
  readonly undone?: boolean;
}

/** What `HistoryList` takes. */
export interface HistoryListProps
  extends Omit<React.ComponentProps<'section'>, 'children'> {
  /**
   * The steps to list, newest first, for a host that keeps its own record
   * of them. Absent, the list shows what the editor knows: where the
   * diagram is in its history, with undo and redo. The editor does not
   * yet name its steps, count them or go back to one, so it lists none
   * of its own.
   */
  steps?: readonly HistoryStep[];
  /** Goes back or forward to a step of `steps`; absent, they are not
   *  buttons. */
  onJump?: (id: string) => void;
}

/** The mark at the start of a row: the diagram now in ink, the rest as
 *  hairline squares. */
function Mark({ now }: { now: boolean }): React.JSX.Element {
  return (
    <span
      aria-hidden='true'
      className={cn(
        'mt-[5px] block size-[9px]',
        now ? 'bg-ink' : 'border-[1.25px] border-rule-strong'
      )}
    />
  );
}

/** One row of the list. */
function Row({
  now = false,
  title,
  note,
  action,
  ...props
}: {
  now?: boolean;
  title: React.ReactNode;
  note: React.ReactNode;
  action?: React.ReactNode;
  [data: `data-${string}`]: string | undefined;
}): React.JSX.Element {
  return (
    <li
      aria-current={now ? 'step' : undefined}
      className='grid grid-cols-[16px_minmax(0,1fr)_auto] items-start gap-x-2 gap-y-0.5 border-b border-dotted border-rule py-2 leading-[1.45] last:border-b-0'
      {...props}
    >
      <Mark now={now} />
      <span className={cn('text-ink', now && 'font-semibold')}>{title}</span>
      <span className='row-span-2 self-center'>{action}</span>
      <span className='col-start-2 text-meta text-ink-soft'>{note}</span>
    </li>
  );
}

/**
 * The history list, for the lists column under the element list, newest
 * first. What the editor says of its history today is whether there is a
 * change to undo and one to redo, so that is what it lists, honestly:
 * the changes you undid (with redo) above the diagram as it is now, and
 * the earlier changes (with undo) below it, or the diagram as it was
 * opened when there is nothing to undo. A host that records its own
 * steps passes them as `steps`.
 */
export function HistoryList({
  steps,
  onJump,
  className,
  ...props
}: HistoryListProps): React.JSX.Element {
  const words = useEditorLabels();
  const { canUndo, canRedo } = useHistory();
  const undo = useAction('undo');
  const redo = useAction('redo');
  const id = React.useId();
  const small = (
    label: string,
    icon: React.ReactNode,
    run: () => void,
    name: string
  ) => (
    <Button
      variant='ghost'
      size='sm'
      data-action={name}
      className='h-7 gap-1 px-1.5 text-meta'
      onClick={run}
    >
      {icon}
      {label}
    </Button>
  );
  return (
    <section
      data-slot='history-list'
      aria-labelledby={`${id}-heading`}
      className={cn('flex min-h-0 flex-col', className)}
      {...props}
    >
      <h2
        id={`${id}-heading`}
        className='flex shrink-0 items-center justify-between px-3.5 pt-2.5 pb-1.5 text-meta font-[650] text-ink'
      >
        {words.history}
        <span className='font-medium text-ink-soft'>{words.newestFirst}</span>
      </h2>
      <ol className='m-0 min-h-0 flex-1 list-none overflow-y-auto px-3.5 pb-3.5 text-ui'>
        {steps
          ? steps.map(step => (
              <Row
                key={step.id}
                data-step={step.id}
                title={
                  onJump ? (
                    <button
                      type='button'
                      className='cursor-pointer rounded-soft text-start outline-none hover:text-hand-ink focus-visible:focus-ring'
                      onClick={() => onJump(step.id)}
                    >
                      {step.title}
                    </button>
                  ) : (
                    step.title
                  )
                }
                note={step.note}
              />
            ))
          : null}
        {steps ? null : (
          <>
            {canRedo ? (
              <Row
                data-history='redoable'
                title={words.historyRedoable}
                note={words.historyRedoableNote}
                action={small(
                  redo.label,
                  <RedoIcon size={16} />,
                  () => redo.run(),
                  'history-redo'
                )}
              />
            ) : null}
            <Row
              now
              data-history='now'
              title={words.historyNow}
              note={words.historyNowNote}
            />
            {canUndo ? (
              <Row
                data-history='undoable'
                title={words.historyUndoable}
                note={words.historyUndoableNote}
                action={small(
                  undo.label,
                  <UndoIcon size={16} />,
                  () => undo.run(),
                  'history-undo'
                )}
              />
            ) : (
              <Row
                data-history='start'
                title={words.historyStart}
                note={words.historyStartNote}
              />
            )}
          </>
        )}
      </ol>
    </section>
  );
}
