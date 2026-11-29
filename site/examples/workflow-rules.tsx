'use client';

import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import { orderCanConnect } from '@workflow/order';
import { sampleWorkflow } from '@workflow/workflow/sample';
import { useState } from 'react';
import { ProblemList } from '@/components/workflow/run-panel';
import {
  KINDS_EN,
  RULES_EN,
  renderStep,
  STEP_SHAPES,
  WORDS_EN,
  WORKFLOW_THEME,
} from './workflow-setup';

const canConnect = orderCanConnect(KINDS_EN, WORDS_EN.reasons.loop);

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
        <ProblemList rules={RULES_EN} words={WORDS_EN} />
      </EditorRoot>
    </div>
  );
}
