'use client';

import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import { RunButton, RunLog } from '@workflow/ui/panels';
import { createRunner } from '@workflow/workflow/player';
import { sampleWorkflow } from '@workflow/workflow/sample';
import { useEffect, useState } from 'react';
import {
  renderStep,
  STEP_SHAPES,
  WORDS_EN,
  WORKFLOW_THEME,
} from './workflow-setup';

// A run, played on the drawing: Run starts the example's runner with its
// simulated handlers, each event becomes marks, and the log says what
// happened. Change the seed for other choices at the conditions.
export function WorkflowRun() {
  const [doc] = useState(() => sampleWorkflow('en'));
  const [runner] = useState(createRunner);
  const [seed, setSeed] = useState(1);
  useEffect(() => () => runner.stop(), [runner]);
  return (
    <div className='workflow-builder workflow-piece'>
      <EditorRoot
        defaultDoc={doc}
        shapes={STEP_SHAPES}
        theme={WORKFLOW_THEME}
        readOnly
      >
        <div className='example-controls'>
          <RunButton runner={runner} seed={seed} words={WORDS_EN} />
        </div>
        <Canvas style={{ height: 380 }} renderNode={renderStep} />
        <RunLog runner={runner} seed={seed} onSeed={setSeed} words={WORDS_EN} />
      </EditorRoot>
    </div>
  );
}
