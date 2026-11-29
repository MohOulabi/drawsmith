'use client';

import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import { orderRunner } from '@workflow/order';
import { SeedField } from '@workflow/ui/panels';
import { sampleWorkflow } from '@workflow/workflow/sample';
import { useEffect, useRef, useState } from 'react';
import { RunButton, RunLog } from '@/components/workflow/run-panel';
import {
  KINDS_EN,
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
  const [seed, setSeed] = useState(1);
  const seedNow = useRef(seed);
  seedNow.current = seed;
  const [runner] = useState(() => orderRunner(KINDS_EN, () => seedNow.current));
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
          <RunButton runner={runner} words={WORDS_EN} />
        </div>
        <Canvas style={{ height: 380 }} renderNode={renderStep} />
        <RunLog
          runner={runner}
          words={WORDS_EN}
          aside={<SeedField seed={seed} onSeed={setSeed} words={WORDS_EN} />}
        />
      </EditorRoot>
    </div>
  );
}
