'use client';

import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import { StepInspector } from '@workflow/ui/step-inspector';
import { sampleWorkflow } from '@workflow/workflow/sample';
import { useState } from 'react';
import {
  renderStep,
  STEP_SHAPES,
  WORDS_EN,
  WORKFLOW_THEME,
} from './workflow-setup';

// Select a step: the inspector beside the canvas shows its settings, and
// each change is written onto the step as one undo step. The card shows
// the new values at once.
export function WorkflowSettings() {
  const [doc] = useState(() => sampleWorkflow('en'));
  return (
    <div className='workflow-builder workflow-piece workflow-columns'>
      <EditorRoot defaultDoc={doc} shapes={STEP_SHAPES} theme={WORKFLOW_THEME}>
        <Canvas style={{ height: 420 }} renderNode={renderStep} />
        <StepInspector words={WORDS_EN} />
      </EditorRoot>
    </div>
  );
}
