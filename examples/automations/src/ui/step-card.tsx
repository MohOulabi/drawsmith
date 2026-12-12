// A step drawn as the app's card, through the canvas's `renderNode`: the
// type's icon, the step's name and type, one line on its settings, a
// status chip that follows the step's mark, the names of a branching
// step's outs, and a flag on a step set to fail in test runs. The card is
// drawn whole here, so nothing of the shape is drawn under it.

import type { DiagramNode } from '@drawsmith/core';
import type { ContentState, RenderNode } from '@drawsmith/react';
import type * as React from 'react';
import {
  type AutomationStepTypes,
  OUT_WORDS,
  type StepTypeName,
  summaryOf,
  TYPE_WORDS,
} from '../flow/step-types';
import { TypeIcon } from './icons';
import { useOutcomes } from './outcomes';

/** The words of each status a card shows, by the mark that sets it. */
export const STATUS_WORDS: Readonly<Record<string, string>> = {
  running: 'Running',
  held: 'Waiting',
  done: 'Done',
  failed: 'Failed',
  skipped: 'Skipped',
};

export function StatusChip({
  status,
  children,
}: {
  status: string;
  children?: React.ReactNode;
}): React.JSX.Element {
  return (
    <span className='chip' data-status={status}>
      <span className='chip-dot' aria-hidden='true' />
      {children ?? STATUS_WORDS[status] ?? status}
    </span>
  );
}

function StepCard({
  stepTypes,
  node,
  state,
}: {
  stepTypes: AutomationStepTypes;
  node: DiagramNode;
  state: ContentState;
}): React.JSX.Element {
  const type = stepTypes.typeOf(node) as StepTypeName;
  const family = stepTypes.byName[type].data.family;
  const mark = state.mark?.split(' ')[0];
  const status = mark && STATUS_WORDS[mark] ? mark : undefined;
  const outs = stepTypes.portsOf(node).outs;
  const outcome = useOutcomes().of(node.id);
  return (
    <div
      className='card'
      data-card={node.id}
      data-family={family}
      data-status={mark}
      data-selected={state.selected || undefined}
      data-hovered={state.hovered || undefined}
    >
      <span className='card-icon' aria-hidden='true'>
        <TypeIcon type={type} size={18} />
      </span>
      <span className='card-text'>
        <span className='card-type'>{TYPE_WORDS[type]}</span>
        <span className='card-name'>{node.label}</span>
        <span className='card-summary'>{summaryOf(stepTypes, node)}</span>
      </span>
      {status ? (
        <span className='card-chip'>
          <StatusChip status={status} />
        </span>
      ) : outcome !== 'succeeds' ? (
        <span className='card-chip'>
          <span className='chip' data-status='test'>
            {outcome === 'fails' ? 'Set to fail' : 'Fails once'}
          </span>
        </span>
      ) : null}
      {outs.length > 1
        ? outs.map(port => (
            <span
              key={port.name}
              className='card-out'
              aria-hidden='true'
              style={{ left: `${port.at * 100}%` }}
            >
              {OUT_WORDS[port.name] ?? port.name}
            </span>
          ))
        : null}
    </div>
  );
}

/** The canvas's `renderNode`: steps as cards, anything else as drawn. */
export function stepRenderNode(stepTypes: AutomationStepTypes): RenderNode {
  return (node, state) =>
    stepTypes.typeOf(node) === undefined
      ? undefined
      : {
          content: <StepCard stepTypes={stepTypes} node={node} state={state} />,
          under: 'nothing',
        };
}
