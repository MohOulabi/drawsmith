'use client';

import type { DiagramNode } from '@drawsmith/core';
import type { RenderNode } from '@drawsmith/react';
import { useNode, useSelection } from '@drawsmith/react/edit';
import type * as React from 'react';
import { RailItem } from '@/components/lineweight/editor/tool-rail';
import { BranchIcon } from '@/components/lineweight/icons/branch';
import { CodeIcon } from '@/components/lineweight/icons/code';
import { PlayIcon } from '@/components/lineweight/icons/play';
import { StopIcon } from '@/components/lineweight/icons/stop';
import { StepCard } from '@/components/lineweight/workflow/step-card';
import { StepInspector } from '@/components/lineweight/workflow/step-inspector';
import { STATUS_WORDS } from '../../workflow/run-look';
import {
  STEP_TYPES,
  type StepTypeName,
  stepTypes,
} from '../../workflow/step-types';

const ICONS: Record<StepTypeName, React.ComponentType<{ size?: number }>> = {
  trigger: PlayIcon,
  action: CodeIcon,
  condition: BranchIcon,
  end: StopIcon,
};

/** A type's icon, at the size a card and a menu draw it. */
export function stepTypeIcon(stepType: string): React.ReactNode {
  const Icon = ICONS[stepType as StepTypeName];
  return Icon ? <Icon size={16} /> : null;
}

// [!mark rail:17] [!note Each type in the rail: a click arms it, a drag brings it in.]
export function StepRail() {
  return (
    <>
      {Object.keys(STEP_TYPES).map(stepType => {
        const Icon = ICONS[stepType as StepTypeName];
        return (
          <RailItem
            key={stepType}
            label={stepTypes.labelOf(stepType as StepTypeName)}
            spec={stepTypes.newStep(stepType as StepTypeName)}
            icon={<Icon />}
          />
        );
      })}
    </>
  );
}

/** One line on what a step is set to do, for its card. */
function summary(node: DiagramNode): string {
  const settings = stepTypes.settingsOf(node);
  switch (stepTypes.typeOf(node)) {
    case 'trigger':
      return `From ${settings.source}`;
    case 'action':
      return `${settings.service}: ${settings.task}`;
    case 'condition':
      return String(settings.question);
    default:
      return '';
  }
}

// [!mark card:11] [!note A step is drawn as a card. Anything else is drawn as the editor draws it.]
export const renderStep: RenderNode = (node, state) =>
  stepTypes.typeOf(node) === undefined ? undefined : (
    <StepCard
      stepTypes={stepTypes}
      node={node}
      state={state}
      icon={stepTypeIcon}
      summary={summary}
      statusWords={STATUS_WORDS} // [!note The card shows its step's state in a word and an icon.]
    />
  );

const FIELD_NAMES: Record<string, string> = {
  source: 'Source',
  service: 'Service',
  task: 'Task',
  question: 'Question',
  answer: 'Answer',
};

// [!mark settings:25]
export function StepSettings() {
  const { ids } = useSelection();
  const node = useNode(ids.length === 1 ? (ids[0] as string) : '');
  if (!node || stepTypes.typeOf(node) === undefined)
    return (
      <p className='min-w-64 flex-1 border-t border-rule px-3.5 py-3 text-meta text-ink-soft'>
        Select a step to see its settings.
      </p>
    );
  return (
    <div className='max-h-56 min-w-64 flex-1 overflow-y-auto border-t border-rule'>
      <StepInspector
        stepTypes={stepTypes}
        fields={stepType => STEP_TYPES[stepType as StepTypeName].data.fields} // [!note The fields each type lists in its data.]
        words={{
          step: 'Step',
          name: 'Name',
          more: 'More settings',
          field: key => FIELD_NAMES[key] ?? key,
          choice: value => value,
        }}
      />
    </div>
  );
}
