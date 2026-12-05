'use client';

import type { DiagramDoc } from '@drawsmith/core';
import type { CommandEntry } from '@drawsmith/core/edit';
import {
  connectedCopy,
  type EditorExtension,
  type KeyBinding,
} from '@drawsmith/react/edit';
import { DELETE_AND_JOIN, deleteAndJoin } from '@drawsmith/workflow/edit';
import { Editor } from '@/components/lineweight/editor/editor';
import '@drawsmith/workflow/run.css'; // [!mark motion] [!note Moves a flowing line, and holds it still for readers who ask for less motion.]
import { NextStep } from '@/components/lineweight/workflow/next-step';
import { NameNewSteps } from '@/components/lineweight/workflow/step-inspector';
import { WORKFLOW_THEME } from '../../workflow/run-look';
import { stepTypes } from '../../workflow/step-types';
import { Problems } from './problems';
import { RunControls } from './run-controls';
import { renderStep, StepRail, StepSettings, stepTypeIcon } from './step-parts';

// [!mark delete:16]
const COMMANDS: readonly CommandEntry[] = [
  {
    name: DELETE_AND_JOIN,
    run: deleteAndJoin,
    label: 'Delete, keeping the flow joined',
    needs: ['delete'],
  },
];

function bindings(defaults: readonly KeyBinding[]): readonly KeyBinding[] {
  return defaults.map(b =>
    'command' in b && b.command === 'deleteElements'
      ? { ...b, command: DELETE_AND_JOIN }
      : b
  );
}

// [!note A click on a step's connection point adds a step of the same type there, joined to it.]
const EXTENSIONS: readonly EditorExtension[] = [connectedCopy];

export function WorkflowEditor({ initialDoc }: { initialDoc: DiagramDoc }) {
  return (
    <div style={{ height: 760 }}>
      {/* [!mark editor:35] */}
      <Editor
        defaultDoc={initialDoc}
        shapes={stepTypes.pack.shapes}
        theme={WORKFLOW_THEME}
        canConnect={stepTypes.canConnect}
        renderNode={renderStep}
        railItems={<StepRail />}
        commands={COMMANDS}
        bindings={bindings}
        extensions={EXTENSIONS}
        templates={null}
        lists={false}
        panels={false}
        minimap={false}
        placeOnDoubleClick={false}
        fileName='Order workflow'
        pressToPan
      >
        <NameNewSteps stepTypes={stepTypes} />
        <NextStep
          stepTypes={stepTypes}
          icon={stepTypeIcon}
          words={{
            nextStep: 'Add the next step',
            full: 'Every out of this step has its line',
          }}
        />
        {/* [!mark footer:7] [!note Under the canvas, so the settings and Run show at any width.] */}
        <div className='flex h-56 shrink-0 flex-row-reverse flex-wrap overflow-y-auto'>
          <div className='flex min-w-64 flex-[2] flex-col border-s border-rule'>
            <RunControls />
            <Problems />
          </div>
          <StepSettings />
        </div>
      </Editor>
    </div>
  );
}
