// A step's card, drawn by the editor in place of the node's label through
// `renderNode`: the kind's icon, the step's name, one line on what it is
// set to do, its status chip, which follows the step's mark with no
// listener of its own, the names of its output points beside them, and a
// switch that turns the step off without selecting it. Where the icon,
// the name and the kind sit is restated as `CARD_ROW` and `CARD_KIND` in
// ../workflow/kinds.ts, which the steps' shapes draw a picture from; the
// page's check holds a picture to the cards.

import type { DiagramNode } from '@drawsmith/core';
import { patch } from '@drawsmith/core/edit';
import type { ContentState } from '@drawsmith/react';
import { useDiagramStore } from '@drawsmith/react/edit';
import type * as React from 'react';
import { BranchIcon } from '@/components/icons/branch';
import { CheckIcon } from '@/components/icons/check';
import { CloseIcon } from '@/components/icons/close';
import { CodeIcon } from '@/components/icons/code';
import { HistoryIcon } from '@/components/icons/history';
import { MinusIcon } from '@/components/icons/minus';
import { MoreIcon } from '@/components/icons/more';
import { PlayIcon } from '@/components/icons/play';
import { StopIcon } from '@/components/icons/stop';
import { cn } from '@/lib/utils';
import type { Status, Words } from '../words';
import {
  KIND_INFO,
  type Kind,
  kindOf,
  metaOf,
  outputAt,
  settingsOf,
} from '../workflow/kinds';

export const KIND_ICONS: Record<
  Kind,
  React.ComponentType<{ size?: number }>
> = {
  trigger: PlayIcon,
  action: CodeIcon,
  condition: BranchIcon,
  wait: HistoryIcon,
  end: StopIcon,
};

const STATUS_ICONS: Record<Status, React.ComponentType<{ size?: number }>> = {
  waiting: MoreIcon,
  running: PlayIcon,
  done: CheckIcon,
  failed: CloseIcon,
  skipped: MinusIcon,
};

/** A status chip: an icon and a word, so the state never rests on a
 *  colour. Every state is in ink: the hand colour is kept for what a
 *  person does, and a run is not that. */
export function StatusChip({
  status,
  words,
}: {
  status: Status;
  words: Words;
}): React.JSX.Element {
  const Icon = STATUS_ICONS[status];
  return (
    <span
      data-status={status}
      className={cn(
        'inline-flex h-5 items-center gap-1 rounded-soft border px-1.5 text-key font-semibold leading-none',
        status === 'running' || status === 'failed'
          ? 'border-ink bg-ground-raised text-ink'
          : status === 'done'
            ? 'border-ink bg-ink text-ground-raised'
            : 'border-rule-strong bg-ground-raised text-ink-soft',
        (status === 'skipped' || status === 'failed') && 'border-dashed'
      )}
    >
      <Icon size={12} />
      {words.status[status]}
    </span>
  );
}

const STATUSES: readonly string[] = [
  'waiting',
  'running',
  'done',
  'failed',
  'skipped',
];

/** The switch that turns a step on and off. It takes its own presses
 *  (`data-drawsmith-own-input`), so the canvas never sees them and the
 *  selection stays as it is; the change is one undo step. */
function OnSwitch({
  node,
  words,
}: {
  node: DiagramNode;
  words: Words;
}): React.JSX.Element {
  const store = useDiagramStore();
  const on = !metaOf(node).off;
  return (
    <button
      type='button'
      role='switch'
      aria-checked={on}
      aria-label={words.enabled(node.label ?? node.id)}
      data-drawsmith-own-input
      data-switch={node.id}
      onClick={() =>
        store.run(patch, { id: node.id, set: { meta: { off: on || null } } })
      }
      className='relative h-4 w-7 shrink-0 cursor-pointer rounded-full border border-ink bg-ground-raised outline-none focus-visible:focus-ring aria-checked:bg-ink'
    >
      <span
        aria-hidden='true'
        className={cn(
          'absolute top-[2px] size-2.5 rounded-full transition-[inset-inline-start] duration-(--lw-duration-state)',
          on ? 'start-[13px] bg-ground-raised' : 'start-[2px] bg-ink'
        )}
      />
    </button>
  );
}

/** The card of one step. */
export function StepCard({
  node,
  state,
  words,
}: {
  node: DiagramNode;
  state: ContentState;
  words: Words;
}): React.JSX.Element | null {
  const kind = kindOf(node);
  if (!kind) return null;
  const Icon = KIND_ICONS[kind];
  const off = metaOf(node).off === true;
  const mark = state.mark?.split(' ')[0];
  const status = STATUSES.includes(mark ?? '') ? (mark as Status) : null;
  const outputs = KIND_INFO[kind].outputs;
  return (
    <div
      data-card={node.id}
      data-off={off || undefined}
      className={cn(
        'relative flex h-full flex-col gap-1 px-3 pt-2.5 pb-2 font-sans text-ink',
        off && 'opacity-60'
      )}
    >
      <div className='flex items-center gap-2'>
        <Icon size={16} />
        <span className='min-w-0 flex-1 truncate text-ui font-semibold'>
          {node.label}
        </span>
        <OnSwitch node={node} words={words} />
      </div>
      <p className='truncate pe-10 text-meta leading-snug text-ink-soft'>
        {words.summary[kind](settingsOf(node))}
      </p>
      <div className='mt-auto flex items-center gap-1.5'>
        <span className='text-key font-medium tracking-wide text-ink-soft uppercase'>
          {words.kinds[kind]}
        </span>
        {off ? (
          <span className='rounded-soft border border-dashed border-rule-strong px-1.5 text-key font-semibold text-ink-soft'>
            {words.off}
          </span>
        ) : status ? (
          <StatusChip status={status} words={words} />
        ) : null}
      </div>
      {/* The output points' names, beside where each one sits. */}
      {outputs.length > 1
        ? outputs.map((port, i) => (
            <span
              key={port}
              aria-hidden='true'
              className='absolute end-1.5 -translate-y-1/2 text-key leading-none text-ink-soft'
              style={{ top: `${outputAt(i, outputs.length) * 100}%` }}
            >
              {words.ports[port]}
            </span>
          ))
        : null}
    </div>
  );
}
