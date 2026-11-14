'use client';

import {
  connectedCopy,
  type EditorExtension,
  type KeyBinding,
} from '@drawsmith/react/edit';
import { NextStep } from '@workflow/ui/next-step';
import { NameNewSteps } from '@workflow/ui/step-inspector';
import { DELETE_STEPS, workflowCommands } from '@workflow/workflow/delete';
import { sampleWorkflow } from '@workflow/workflow/sample';
import { useMemo, useState } from 'react';
import { Editor } from '@/components/editor/editor';
import {
  renderStep,
  STEP_SHAPES,
  WORDS_EN,
  WORKFLOW_THEME,
} from './workflow-setup';

const EXTENSIONS: readonly EditorExtension[] = [connectedCopy];

// Every key that deletes runs the workflow's own delete.
function bindings(defaults: readonly KeyBinding[]): readonly KeyBinding[] {
  return defaults.map(b =>
    'command' in b && b.command === 'deleteElements'
      ? { ...b, command: DELETE_STEPS }
      : b
  );
}

// Select a step: a button floats beside it to add the next one. A click
// on a step's output point adds one of the same kind there. Delete a step
// with one line in and one out, and the lines either side are joined.
export function WorkflowAdding() {
  const [doc] = useState(() => sampleWorkflow('en'));
  const commands = useMemo(() => workflowCommands(WORDS_EN.deleteSteps), []);
  return (
    <div className='workflow-builder' style={{ height: 460 }}>
      <Editor
        defaultDoc={doc}
        shapes={STEP_SHAPES}
        theme={WORKFLOW_THEME}
        renderNode={renderStep}
        commands={commands}
        extensions={EXTENSIONS}
        bindings={bindings}
        lists={false}
        panels={false}
        minimap={false}
        toolRail={false}
      >
        <NameNewSteps words={WORDS_EN} />
        <NextStep words={WORDS_EN} />
      </Editor>
    </div>
  );
}
