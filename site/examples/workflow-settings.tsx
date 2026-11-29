'use client';

import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import { fieldsOf, type Kind } from '@workflow/workflow/kinds';
import { sampleWorkflow } from '@workflow/workflow/sample';
import { useState } from 'react';
import { StepInspector } from '@/components/workflow/step-inspector';
import {
  KINDS_EN,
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
        <StepInspector
          kinds={KINDS_EN}
          fields={kind => fieldsOf(KINDS_EN, kind as Kind)}
          words={{
            step: WORDS_EN.stepSettings,
            name: WORDS_EN.name,
            more: WORDS_EN.moreSettings,
            field: key => WORDS_EN.fields[key] ?? key,
            choice: value => WORDS_EN.choices[value] ?? value,
          }}
        />
      </EditorRoot>
    </div>
  );
}
