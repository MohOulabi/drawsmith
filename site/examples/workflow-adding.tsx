'use client';

import {
  connectedCopy,
  type EditorExtension,
  type KeyBinding,
} from '@drawsmith/react/edit';
import { DELETE_AND_JOIN } from '@drawsmith/workflow/edit';
import { orderCommands } from '@workflow/order';
import { kindIcon } from '@workflow/ui/kind-icons';
import { sampleWorkflow } from '@workflow/workflow/sample';
import { useMemo, useState } from 'react';
import { Editor } from '@/components/editor/editor';
import { NextStep } from '@/components/workflow/next-step';
import { NameNewSteps } from '@/components/workflow/step-inspector';
import {
  KINDS_EN,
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
      ? { ...b, command: DELETE_AND_JOIN }
      : b
  );
}

// Select a step: a button floats beside it to add the next one. A click
// on a step's output point adds one of the same kind there. Delete a step
// with one line in and one out, and the lines either side are joined.
export function WorkflowAdding() {
  const [doc] = useState(() => sampleWorkflow('en'));
  const commands = useMemo(() => orderCommands(WORDS_EN.deleteSteps), []);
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
        <NameNewSteps kinds={KINDS_EN} />
        <NextStep
          kinds={KINDS_EN}
          icon={kindIcon}
          words={{
            nextStep: WORDS_EN.nextStep,
            full: WORDS_EN.reasons.outputUsed,
          }}
        />
      </Editor>
    </div>
  );
}
