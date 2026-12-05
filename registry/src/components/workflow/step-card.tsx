// A step's card, drawn by the editor in place of the node's label through
// `renderNode`: the type's icon, the step's name, one line on what it is
// set to do, its status chip, which follows the step's mark with no
// listener of its own, the names of its outs beside them, and a switch
// that turns the step off without selecting it. It reads everything about
// the step through `stepTypes`, so it names no type of its own.

import type { DiagramNode } from '@drawsmith/core';
import { patch } from '@drawsmith/core/edit';
import type { ContentState } from '@drawsmith/react';
import { useDiagramStore } from '@drawsmith/react/edit';
import type { StepTypes } from '@drawsmith/workflow';
import type * as React from 'react';
import { CheckIcon } from '@/components/icons/check';
import { CloseIcon } from '@/components/icons/close';
import { HistoryIcon } from '@/components/icons/history';
import { MinusIcon } from '@/components/icons/minus';
import { MoreIcon } from '@/components/icons/more';
import { PlayIcon } from '@/components/icons/play';
import { cn } from '@/lib/utils';

/** The icon each status shows in its chip. A status not here shows the
 *  quiet more icon. */
const STATUS_ICONS: Record<string, React.ComponentType<{ size?: number }>> = {
  waiting: MoreIcon,
  running: PlayIcon,
  held: HistoryIcon,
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
  status: string;
  words: string;
}): React.JSX.Element {
  const Icon = STATUS_ICONS[status] ?? MoreIcon;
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
        (status === 'skipped' || status === 'failed' || status === 'held') &&
          'border-dashed'
      )}
    >
      <Icon size={12} />
      {words}
    </span>
  );
}

/** The words of the switch in a card. */
export interface OnSwitchWords {
  /** The switch's name, for a step's name. */
  label(name: string): string;
  /** What the card says while the step is off. */
  off: string;
}

/** Whether a step is turned off, in its node's `meta.off`. */
export function isStepOff(node: DiagramNode): boolean {
  return node.meta?.off === true;
}

/** The switch that turns a step on and off. It takes its own presses
 *  (`data-drawsmith-own-input`), so the canvas never sees them and the
 *  selection stays as it is; the change is one undo step. */
function OnSwitch({
  node,
  words,
}: {
  node: DiagramNode;
  words: OnSwitchWords;
}): React.JSX.Element {
  const store = useDiagramStore();
  const on = !isStepOff(node);
  return (
    <button
      type='button'
      role='switch'
      aria-checked={on}
      aria-label={words.label(node.label ?? node.id)}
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

export interface StepCardProps {
  stepTypes: StepTypes;
  node: DiagramNode;
  state: ContentState;
  /** The type's icon. Absent: none. */
  icon?: (stepType: string) => React.ReactNode;
  /** One line on what the step is set to do. Absent: none. */
  summary?: (node: DiagramNode) => string;
  /** An out's name beside it. Absent: the types' words for it. */
  portLabel?: (node: DiagramNode, port: string) => string;
  /** The words of each status, by the mark that sets it; a mark with no
   *  words shows no chip. */
  statusWords?: Readonly<Record<string, string>>;
  /** The on switch's words. Absent: the card has no switch. */
  onSwitch?: OnSwitchWords;
}

/** The card of one step; nothing for a node that is not a step. */
export function StepCard({
  stepTypes,
  node,
  state,
  icon,
  summary,
  portLabel,
  statusWords = {},
  onSwitch,
}: StepCardProps): React.JSX.Element | null {
  const stepType = stepTypes.typeOf(node);
  if (stepType === undefined) return null;
  const off = onSwitch !== undefined && isStepOff(node);
  const mark = state.mark?.split(' ')[0] ?? '';
  const status = statusWords[mark] === undefined ? null : mark;
  const outs = stepTypes.portsOf(node).outs;
  const across = stepTypes.direction === 'TB' || stepTypes.direction === 'BT';
  return (
    <div
      data-card={node.id}
      data-off={off || undefined}
      className={cn(
        'relative flex h-full flex-col gap-1 px-3 pt-2.5 pb-2 font-text text-ink',
        off && 'opacity-60'
      )}
    >
      <div className='flex items-center gap-2'>
        {icon?.(stepType)}
        <span className='min-w-0 flex-1 truncate text-ui font-semibold'>
          {node.label}
        </span>
        {onSwitch ? <OnSwitch node={node} words={onSwitch} /> : null}
      </div>
      {summary ? (
        <p className='truncate pe-10 text-meta leading-snug text-ink-soft'>
          {summary(node)}
        </p>
      ) : null}
      <div className='mt-auto flex items-center gap-1.5'>
        <span className='text-key font-medium tracking-wide text-ink-soft uppercase'>
          {stepTypes.labelOf(stepType)}
        </span>
        {off && onSwitch ? (
          <span className='rounded-soft border border-dashed border-rule-strong px-1.5 text-key font-semibold text-ink-soft'>
            {onSwitch.off}
          </span>
        ) : status ? (
          <StatusChip status={status} words={statusWords[status] ?? ''} />
        ) : null}
      </div>
      {/* The outs' names, beside where each one sits. */}
      {outs.length > 1
        ? outs.map(port => (
            <span
              key={port.name}
              aria-hidden='true'
              className={cn(
                'absolute text-key leading-none text-ink-soft',
                across
                  ? '-translate-x-1/2 rtl:translate-x-1/2'
                  : 'end-1.5 -translate-y-1/2'
              )}
              style={
                across
                  ? {
                      insetInlineStart: `${port.at * 100}%`,
                      [stepTypes.direction === 'TB' ? 'bottom' : 'top']:
                        '0.25rem',
                    }
                  : { top: `${port.at * 100}%` }
              }
            >
              {portLabel?.(node, port.name) ??
                stepTypes.labelOf(stepType, port.name)}
            </span>
          ))
        : null}
    </div>
  );
}
