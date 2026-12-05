'use client';

import type { DiagramDoc } from '@drawsmith/core';
import type { CommandEntry } from '@drawsmith/core/edit';
import {
  connectedCopy,
  type EditorExtension,
  type KeyBinding,
} from '@drawsmith/react/edit';
import { DELETE_AND_JOIN, deleteAndJoin } from '@drawsmith/workflow/edit';
import { useRef, useState } from 'react';
import { Editor } from '@/components/lineweight/editor/editor';
import '@drawsmith/workflow/run.css'; // [!mark motion]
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

const EXTENSIONS: readonly EditorExtension[] = [connectedCopy];

export function WorkflowEditor({ initialDoc }: { initialDoc: DiagramDoc }) {
  const [saved, setSaved] = useState('Saved');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // [!mark save:16]
  function save(doc: DiagramDoc) {
    setSaved('Saving');
    // [!note A newer change cancels the save still waiting, so only the last one is sent.]
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const response = await fetch('/api/workflow', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(doc),
        });
        setSaved(response.ok ? 'Saved' : 'Not saved');
      } catch {
        setSaved('Not saved');
      }
    }, 500);
  }

  return (
    <div style={{ height: 760 }}>
      {/* [!mark editor:40] */}
      <Editor
        defaultDoc={initialDoc}
        // [!mark change:3]
        onChange={(doc, { source }) => {
          // [!note The editor placing steps that have no places yet is not an edit, so it is not saved.]
          if (source !== 'layout') save(doc);
        }}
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
        fileState={saved} // [!note Saving, Saved or Not saved, in the editor's top bar.]
        importButton={false}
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
