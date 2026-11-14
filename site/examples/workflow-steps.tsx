'use client';

import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import { sampleWorkflow } from '@workflow/workflow/sample';
import { useState } from 'react';
import { renderStep, STEP_SHAPES, WORKFLOW_THEME } from './workflow-setup';

// The steps alone: shapes of the host's own, each with a card drawn on
// it, inputs on one side and outputs on the other. Hover a step to see
// its points, and drag a line from an output to another step's input.
export function WorkflowSteps() {
  const [doc] = useState(() => sampleWorkflow('en'));
  return (
    <div className='workflow-builder'>
      <EditorRoot defaultDoc={doc} shapes={STEP_SHAPES} theme={WORKFLOW_THEME}>
        <Canvas style={{ height: 420 }} renderNode={renderStep} />
      </EditorRoot>
    </div>
  );
}
