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
import { kinds, STEP_KINDS, type StepKindName } from '../../workflow/kinds';
import { STATUS_WORDS } from '../../workflow/run-look';

const ICONS: Record<StepKindName, React.ComponentType<{ size?: number }>> = {
  trigger: PlayIcon,
  action: CodeIcon,
  condition: BranchIcon,
  end: StopIcon,
};

/** A kind's icon, at the size a card and a menu draw it. */
export function kindIcon(kind: string): React.ReactNode {
  const Icon = ICONS[kind as StepKindName];
  return Icon ? <Icon size={16} /> : null;
}

// [!mark rail:17] [!note Each kind in the rail: a click arms it, a drag brings it in.]
export function StepRail() {
  return (
    <>
      {Object.keys(STEP_KINDS).map(kind => {
        const Icon = ICONS[kind as StepKindName];
        return (
          <RailItem
            key={kind}
            label={kinds.labelOf(kind as StepKindName)}
            spec={kinds.newStep(kind as StepKindName)}
            icon={<Icon />}
          />
        );
      })}
    </>
  );
}

/** One line on what a step is set to do, for its card. */
function summary(node: DiagramNode): string {
  const settings = kinds.settingsOf(node);
  switch (kinds.kindOf(node)) {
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
  kinds.kindOf(node) === undefined ? undefined : (
    <StepCard
      kinds={kinds}
      node={node}
      state={state}
      icon={kindIcon}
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
  if (!node || kinds.kindOf(node) === undefined)
    return (
      <p className='min-w-64 flex-1 border-t border-rule px-3.5 py-3 text-meta text-ink-soft'>
        Select a step to see its settings.
      </p>
    );
  return (
    <div className='max-h-56 min-w-64 flex-1 overflow-y-auto border-t border-rule'>
      <StepInspector
        kinds={kinds}
        fields={kind => STEP_KINDS[kind as StepKindName].data.fields} // [!note The fields each kind lists in its data.]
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
