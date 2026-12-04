import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import type { WorkflowParts } from './workflow-parts';

export function Workflow({ workflow, steps, marks, card }: WorkflowParts) {
  return (
    <EditorRoot
      defaultDoc={workflow}
      shapes={steps}
      marks={marks}
      canConnect={({ to }) =>
        to.port === 'in'
          ? true
          : { allowed: false, reason: 'A line ends at an input.' }
      }
    >
      <Canvas renderNode={card} style={{ height: 420 }} />
    </EditorRoot>
  );
}

// A run says what happens as marks:
// marks.update({ charge: 'running', 'e-yes': 'passed' });
