'use client';

import type { CanConnect } from '@drawsmith/core/edit';
import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import { ProblemList } from '@workflow/ui/panels';
import { workflowCanConnect } from '@workflow/workflow/connections';
import { sampleWorkflow } from '@workflow/workflow/sample';
import { useState } from 'react';
import {
  renderStep,
  STEP_SHAPES,
  WORDS_EN,
  WORKFLOW_THEME,
} from './workflow-setup';

const canConnect: CanConnect = workflowCanConnect(WORDS_EN.reasons);

// Which lines may be drawn, and what is wrong with the drawing as it is.
// Try a line into a trigger, or delete a step's only line in: the list
// below says what a run would find.
export function WorkflowRules() {
  const [doc] = useState(() => sampleWorkflow('en'));
  return (
    <div className='workflow-builder workflow-piece'>
      <EditorRoot
        defaultDoc={doc}
        shapes={STEP_SHAPES}
        theme={WORKFLOW_THEME}
        canConnect={canConnect}
      >
        <Canvas style={{ height: 380 }} renderNode={renderStep} />
        <ProblemList words={WORDS_EN} />
      </EditorRoot>
    </div>
  );
}
